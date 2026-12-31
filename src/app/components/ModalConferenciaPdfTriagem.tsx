import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Building2,
  CheckCircle2,
  Download,
  FileText,
  History,
  Loader2,
  Send,
  Sparkles,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  baixarCsvRelatorioPendencias,
  compararEtiquetasComAmostrasDoDia,
  extrairEtiquetasPdfEmLotes,
  extrairTextoPdfPorPagina,
  listarHistoricoAlertasConferenciaPdf,
  notificarUnidadePendenciasPdf,
  type AlertaEtiquetasPendentesUnidade,
  type ComparacaoUnidadeConferencia,
  type EtiquetaWorklabExtraida,
  type RelatorioConferenciaPdfTriagem,
} from '../services/conferenciaPdfTriagemService';

import type { ColetaAtendimento } from '../types/coleta';

interface ModalConferenciaPdfTriagemProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dataReferenciaInicialIso?: string;
  coletasAtuais?: ColetaAtendimento[];
}

type EtapaProcesso = 'ocioso' | 'extraindo_pdf' | 'processando_ia' | 'comparando' | 'concluido' | 'erro';

const formatarDataBr = (iso: string): string => {
  const s = String(iso || '').trim();
  const intervalo = s.match(/^(\d{4}-\d{2}-\d{2})\s+a\s+(\d{4}-\d{2}-\d{2})$/);
  if (intervalo) {
    return `${formatarDataBr(intervalo[1])} a ${formatarDataBr(intervalo[2])}`;
  }
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
};

const formatarDataHoraBr = (iso: string): string => {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const obterDataHojeLocalIso = (): string => {
  const agora = new Date();
  const ano = agora.getFullYear();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
};

export default function ModalConferenciaPdfTriagem({
  open,
  onOpenChange,
  dataReferenciaInicialIso,
  coletasAtuais,
}: ModalConferenciaPdfTriagemProps) {
  const hojeIso = useMemo(() => obterDataHojeLocalIso(), []);
  const [abaAtiva, setAbaAtiva] = useState<'conferencia' | 'historico'>('conferencia');
  const [dataInicioIso, setDataInicioIso] = useState<string>(
    dataReferenciaInicialIso || hojeIso
  );
  const [dataFimIso, setDataFimIso] = useState<string>(
    dataReferenciaInicialIso || hojeIso
  );
  const [intervaloEditadoManual, setIntervaloEditadoManual] = useState<boolean>(false);
  const [ignorarMatriz, setIgnorarMatriz] = useState<boolean>(true);
  const [arquivoPdf, setArquivoPdf] = useState<File | null>(null);

  const [etapa, setEtapa] = useState<EtapaProcesso>('ocioso');
  const [progressoPct, setProgressoPct] = useState<number>(0);
  const [mensagemProgresso, setMensagemProgresso] = useState<string>('');
  const [erroMensagem, setErroMensagem] = useState<string>('');

  const [etiquetasExtraidas, setEtiquetasExtraidas] = useState<EtiquetaWorklabExtraida[]>([]);
  const [metaPdf, setMetaPdf] = useState<{
    totalPaginas: number;
    paginasComTexto: number;
    paginasCobertas: number;
    totalLotes: number;
    totalBrutas: number;
  } | null>(null);
  const [relatorio, setRelatorio] = useState<RelatorioConferenciaPdfTriagem | null>(null);
  const [siglaSelecionada, setSiglaSelecionada] = useState<string>('');

  const [notificandoSiglas, setNotificandoSiglas] = useState<Record<string, boolean>>({});
  const [notificadasInfo, setNotificadasInfo] = useState<
    Record<string, { usuariosNotificados: number; enviadoEm: string }>
  >({});
  const [notificandoTodas, setNotificandoTodas] = useState<boolean>(false);

  const [historicoAlertas, setHistoricoAlertas] = useState<AlertaEtiquetasPendentesUnidade[]>([]);
  const [carregandoHistorico, setCarregandoHistorico] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);
  const inputFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open && dataReferenciaInicialIso && !intervaloEditadoManual) {
      setDataInicioIso(dataReferenciaInicialIso);
      setDataFimIso(dataReferenciaInicialIso);
    }
  }, [open, dataReferenciaInicialIso, intervaloEditadoManual]);

  useEffect(() => {
    if (!open || abaAtiva !== 'historico') return;
    setCarregandoHistorico(true);
    void listarHistoricoAlertasConferenciaPdf()
      .then((lista) => setHistoricoAlertas(lista))
      .finally(() => setCarregandoHistorico(false));
  }, [open, abaAtiva]);

  // Re-executa comparação instantaneamente ao alternar o toggle de Matriz (MTZ) ou o intervalo de datas
  const recompararComConfigAtual = async (
    etiquetasBase: EtiquetaWorklabExtraida[],
    inicioIso: string,
    fimIso: string,
    ignorarMtz: boolean
  ) => {
    if (etiquetasBase.length === 0) return;
    setEtapa('comparando');
    setMensagemProgresso(
      'Comparando etiquetas sequencialmente (unidade após unidade) com Amostras no período selecionado...'
    );
    try {
      const res = await compararEtiquetasComAmostrasDoDia(etiquetasBase, inicioIso, {
        dataFimIso: fimIso,
        ignorarMatriz: ignorarMtz,
        coletasExtras: coletasAtuais,
      });
      setRelatorio(res);
      setSiglaSelecionada((prev) => {
        if (prev && res.unidades.some((u) => u.unidade_sigla === prev)) return prev;
        return res.unidades[0]?.unidade_sigla || '';
      });
      setEtapa('concluido');
      setProgressoPct(100);
      setMensagemProgresso('Conferência sequencial concluída com sucesso.');
    } catch (err: any) {
      setEtapa('erro');
      setErroMensagem(String(err?.message || 'Erro ao comparar com amostras do período.'));
    }
  };

  const handleSelecionarArquivo = (file: File | null) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      toast.error('Selecione um arquivo PDF válido exportado do WorkLab Web.');
      return;
    }
    setArquivoPdf(file);
    setErroMensagem('');
  };

  const handleIniciarConferencia = async () => {
    if (!arquivoPdf) {
      toast.error('Selecione o PDF de etiquetas do WorkLab Web primeiro.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setErroMensagem('');
    setRelatorio(null);
    setNotificadasInfo({});
    setEtapa('extraindo_pdf');
    setProgressoPct(5);
    setMensagemProgresso('Lendo páginas do PDF no navegador (pdfjs-dist)...');

    try {
      // 1. Extração client-side do texto por página
      const { totalPaginas, paginas } = await extrairTextoPdfPorPagina(
        arquivoPdf,
        (atual, total) => {
          const pct = Math.min(25, Math.round((atual / Math.max(1, total)) * 25));
          setProgressoPct(pct);
          setMensagemProgresso(`Extraindo texto da página ${atual} de ${total}...`);
        }
      );

      if (paginas.every((p) => !p.texto.trim())) {
        throw new Error(
          'Nenhum texto selecionável encontrado no PDF. Certifique-se de usar o PDF exportado pelo WorkLab Web (TCPDF).'
        );
      }

      // 2. Envio em lotes otimizados com processamento paralelo para a Edge Function com IA
      setEtapa('processando_ia');
      setMensagemProgresso(
        `Enviando ${totalPaginas} página(s) em lotes paralelos para estruturação rápida via IA...`
      );

      const extracao = await extrairEtiquetasPdfEmLotes(paginas, {
        tamanhoLote: 8,
        concorrencia: 4,
        signal: controller.signal,
        onLoteProgress: (loteAtual, totalLotes, etiquetasAcumuladas) => {
          const pct = 25 + Math.round((loteAtual / Math.max(1, totalLotes)) * 60);
          setProgressoPct(Math.min(85, pct));
          setMensagemProgresso(
            `Lote ${loteAtual} de ${totalLotes} processado pela IA (${etiquetasAcumuladas} etiquetas lidas)...`
          );
        },
      });

      setMetaPdf({
        totalPaginas: extracao.total_paginas,
        paginasComTexto: extracao.paginas_com_texto,
        paginasCobertas: extracao.paginas_cobertas,
        totalLotes: extracao.total_lotes,
        totalBrutas: extracao.total_etiquetas_brutas,
      });
      setEtiquetasExtraidas(extracao.etiquetas);

      let inicioFinal = dataInicioIso;
      let fimFinal = dataFimIso;
      if (!intervaloEditadoManual && extracao.data_referencia) {
        inicioFinal = extracao.data_referencia;
        fimFinal = extracao.data_referencia;
        setDataInicioIso(extracao.data_referencia);
        setDataFimIso(extracao.data_referencia);
      }

      // 3. Comparação sequencial unidade por unidade contra Amostras cadastradas no período
      setProgressoPct(92);
      await recompararComConfigAtual(extracao.etiquetas, inicioFinal, fimFinal, ignorarMatriz);
      toast.success(
        `Conferência concluída: ${extracao.etiquetas.length} etiqueta(s) consolidada(s) em ${extracao.total_lotes} lote(s).`
      );
    } catch (err: any) {
      if (controller.signal.aborted) {
        setEtapa('ocioso');
        setMensagemProgresso('');
        return;
      }
      setEtapa('erro');
      const msg = String(err?.message || 'Erro inesperado durante a conferência do PDF.');
      setErroMensagem(msg);
      toast.error(msg);
    }
  };

  const handleToggleIgnorarMatriz = (novoValor: boolean) => {
    setIgnorarMatriz(novoValor);
    if (etiquetasExtraidas.length > 0 && etapa === 'concluido') {
      void recompararComConfigAtual(etiquetasExtraidas, dataInicioIso, dataFimIso, novoValor);
    }
  };

  const handleNotificarUnidade = async (unidade: ComparacaoUnidadeConferencia) => {
    if (!relatorio || unidade.etiquetas_pendentes.length === 0) return;

    setNotificandoSiglas((prev) => ({ ...prev, [unidade.unidade_sigla]: true }));
    try {
      const resp = await notificarUnidadePendenciasPdf({
        unidade,
        dataReferencia: relatorio.data_referencia,
      });

      if (!resp.ok) {
        toast.error(resp.error || `Falha ao notificar ${unidade.unidade_nome}.`);
        return;
      }

      setNotificadasInfo((prev) => ({
        ...prev,
        [unidade.unidade_sigla]: {
          usuariosNotificados: resp.usuariosNotificados,
          enviadoEm: new Date().toISOString(),
        },
      }));

      toast.success(
        `Alerta enviado para ${unidade.unidade_nome} (${unidade.total_pendentes} pendência(s); ${resp.usuariosNotificados} usuário(s) notificado(s)).`
      );
    } finally {
      setNotificandoSiglas((prev) => ({ ...prev, [unidade.unidade_sigla]: false }));
    }
  };

  const handleNotificarTodasComPendencias = async () => {
    if (!relatorio) return;
    const alvos = relatorio.unidades.filter(
      (u) => u.total_pendentes > 0 && !u.eh_matriz && !notificadasInfo[u.unidade_sigla]
    );
    if (alvos.length === 0) {
      toast.info('Não há novas unidades externas com pendências para notificar.');
      return;
    }

    setNotificandoTodas(true);
    let enviadas = 0;
    try {
      for (const un of alvos) {
        const resp = await notificarUnidadePendenciasPdf({
          unidade: un,
          dataReferencia: relatorio.data_referencia,
        });
        if (resp.ok) {
          enviadas += 1;
          setNotificadasInfo((prev) => ({
            ...prev,
            [un.unidade_sigla]: {
              usuariosNotificados: resp.usuariosNotificados,
              enviadoEm: new Date().toISOString(),
            },
          }));
        }
      }
      toast.success(`Notificações disparadas para ${enviadas} de ${alvos.length} unidade(s) com pendências.`);
    } finally {
      setNotificandoTodas(false);
    }
  };

  const unidadeSelecionadaObj = useMemo(() => {
    if (!relatorio) return null;
    return (
      relatorio.unidades.find((u) => u.unidade_sigla === siglaSelecionada) ||
      relatorio.unidades[0] ||
      null
    );
  }, [relatorio, siglaSelecionada]);

  const unidadesComPendenciaNaoNotificadas = useMemo(() => {
    if (!relatorio) return 0;
    return relatorio.unidades.filter(
      (u) => u.total_pendentes > 0 && !u.eh_matriz && !notificadasInfo[u.unidade_sigla]
    ).length;
  }, [relatorio, notificadasInfo]);

  const emProcessamento =
    etapa === 'extraindo_pdf' || etapa === 'processando_ia' || etapa === 'comparando';

  return (
    <Dialog
      open={open}
      onOpenChange={(novo) => {
        if (!novo && emProcessamento) {
          abortRef.current?.abort();
        }
        onOpenChange(novo);
      }}
    >
      <DialogContent className="sm:max-w-6xl max-h-[92vh] flex flex-col p-0 overflow-hidden border-0 shadow-2xl rounded-2xl bg-white">
        {/* Cabeçalho */}
        <div className="bg-gradient-to-r from-indigo-700 via-blue-700 to-slate-900 px-6 py-5 text-white shrink-0">
          <div className="flex flex-wrap items-start justify-between gap-4 pr-6">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 border border-white/20 backdrop-blur-sm">
                <Sparkles className="w-5 h-5 text-indigo-200" />
              </div>
              <div>
                <DialogTitle className="text-lg sm:text-xl font-bold text-white tracking-tight">
                  Conferência Diária de Etiquetas via PDF + IA
                </DialogTitle>
                <DialogDescription className="text-indigo-100 text-xs sm:text-sm mt-0.5">
                  Importe o PDF do WorkLab Web para comparar sequencialmente (unidade após unidade) com as amostras cadastradas no dia e notificar pendências.
                </DialogDescription>
              </div>
            </div>

            {/* Alternador de abas */}
            <div className="inline-flex rounded-lg bg-white/10 p-1 border border-white/15">
              <button
                type="button"
                onClick={() => setAbaAtiva('conferencia')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${
                  abaAtiva === 'conferencia'
                    ? 'bg-white text-indigo-900 shadow-xs'
                    : 'text-indigo-100 hover:text-white'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Nova Conferência
              </button>
              <button
                type="button"
                onClick={() => setAbaAtiva('historico')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${
                  abaAtiva === 'historico'
                    ? 'bg-white text-indigo-900 shadow-xs'
                    : 'text-indigo-100 hover:text-white'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                Alertas Enviados
              </button>
            </div>
          </div>
        </div>

        {/* Conteúdo Principal */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-slate-50 space-y-5">
          {abaAtiva === 'historico' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-800">
                  Histórico de Alertas Disparados para Unidades
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setCarregandoHistorico(true);
                    void listarHistoricoAlertasConferenciaPdf()
                      .then((lista) => setHistoricoAlertas(lista))
                      .finally(() => setCarregandoHistorico(false));
                  }}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                >
                  Atualizar lista
                </button>
              </div>

              {carregandoHistorico ? (
                <div className="py-12 flex items-center justify-center gap-2 text-slate-500 text-xs">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Carregando histórico de alertas...
                </div>
              ) : historicoAlertas.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
                  <Bell className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-700">Nenhum alerta enviado ainda</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Quando você notificar uma unidade sobre etiquetas pendentes, o acompanhamento de ciência aparecerá aqui.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {historicoAlertas.map((al) => (
                    <div
                      key={al.id}
                      className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 font-mono text-xs font-bold border border-indigo-200">
                            {al.unidade_sigla}
                          </span>
                          <span className="text-sm font-bold text-slate-900">{al.unidade_nome}</span>
                          <span className="text-xs text-slate-500">
                            Ref: {formatarDataBr(al.data_referencia)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">
                          <strong>{al.total_pendentes}</strong> etiqueta(s) pendente(s) ({al.total_tubos_pendentes} tubo(s)) • Enviado em {formatarDataHoraBr(al.criado_em)} por {al.criado_por_nome}
                        </p>
                      </div>

                      <div>
                        {al.status === 'ciente' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Ciente ({al.ciente_por_nome})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Aguardando Ciência
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Painel de Upload e Parâmetros */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                  {/* Dropzone do PDF */}
                  <div className="lg:col-span-6">
                    <input
                      ref={inputFileRef}
                      type="file"
                      accept="application/pdf,.pdf"
                      className="hidden"
                      onChange={(e) => handleSelecionarArquivo(e.target.files?.[0] || null)}
                    />
                    <div
                      onClick={() => !emProcessamento && inputFileRef.current?.click()}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (emProcessamento) return;
                        handleSelecionarArquivo(e.dataTransfer.files?.[0] || null);
                      }}
                      className={`border-2 border-dashed rounded-xl p-4 transition flex items-center gap-3.5 ${
                        emProcessamento
                          ? 'border-slate-200 bg-slate-50 cursor-not-allowed opacity-70'
                          : 'border-indigo-300 bg-indigo-50/40 hover:bg-indigo-50 cursor-pointer'
                      }`}
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
                        <Upload className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        {arquivoPdf ? (
                          <>
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {arquivoPdf.name}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {(arquivoPdf.size / (1024 * 1024)).toFixed(2)} MB • Clique para trocar
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="text-xs font-bold text-indigo-950">
                              Selecione ou arraste o PDF de etiquetas do WorkLab Web
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Extração local de texto (até ~300+ páginas) e envio em lotes paralelos com auto-divisão para IA
                            </p>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Intervalo de datas e Toggle MTZ */}
                  <div className="lg:col-span-4 space-y-2.5">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                        Período de Amostras (De — Até)
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="block text-[10px] font-semibold text-slate-400 mb-0.5">
                            De
                          </span>
                          <input
                            type="date"
                            aria-label="Data inicial"
                            value={dataInicioIso}
                            disabled={emProcessamento}
                            onChange={(e) => {
                              const novoInicio = e.target.value;
                              setIntervaloEditadoManual(true);
                              setDataInicioIso(novoInicio);
                              const fimAjustado =
                                novoInicio && dataFimIso && novoInicio > dataFimIso
                                  ? novoInicio
                                  : dataFimIso;
                              if (fimAjustado !== dataFimIso) {
                                setDataFimIso(fimAjustado);
                              }
                              if (etiquetasExtraidas.length > 0 && etapa === 'concluido' && novoInicio) {
                                void recompararComConfigAtual(
                                  etiquetasExtraidas,
                                  novoInicio,
                                  fimAjustado || novoInicio,
                                  ignorarMatriz
                                );
                              }
                            }}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                          />
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold text-slate-400 mb-0.5">
                            Até
                          </span>
                          <input
                            type="date"
                            aria-label="Data final"
                            value={dataFimIso}
                            min={dataInicioIso || undefined}
                            disabled={emProcessamento}
                            onChange={(e) => {
                              const novoFim = e.target.value;
                              setIntervaloEditadoManual(true);
                              setDataFimIso(novoFim);
                              const inicioAjustado =
                                dataInicioIso && novoFim && novoFim < dataInicioIso
                                  ? novoFim
                                  : dataInicioIso;
                              if (inicioAjustado !== dataInicioIso) {
                                setDataInicioIso(inicioAjustado);
                              }
                              if (etiquetasExtraidas.length > 0 && etapa === 'concluido' && novoFim) {
                                void recompararComConfigAtual(
                                  etiquetasExtraidas,
                                  inicioAjustado || novoFim,
                                  novoFim,
                                  ignorarMatriz
                                );
                              }
                            }}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                          />
                        </div>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={ignorarMatriz}
                        disabled={emProcessamento}
                        onChange={(e) => handleToggleIgnorarMatriz(e.target.checked)}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="text-xs font-semibold text-slate-700">
                        Ignorar Matriz (<span className="font-mono">MTZ</span>) na fila de pendências
                      </span>
                    </label>
                  </div>

                  {/* Botão de execução */}
                  <div className="lg:col-span-2 flex justify-end">
                    <button
                      type="button"
                      disabled={!arquivoPdf || emProcessamento}
                      onClick={() => void handleIniciarConferencia()}
                      className="w-full px-4 py-3 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                    >
                      {emProcessamento ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Analisando...
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" />
                          Conferir PDF
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Barra de progresso */}
                {emProcessamento && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-indigo-900 flex items-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                        {mensagemProgresso}
                      </span>
                      <span className="font-mono font-bold text-indigo-700">{progressoPct}%</span>
                    </div>
                    <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-indigo-500 to-blue-600 transition-all duration-300"
                        style={{ width: `${progressoPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {erroMensagem && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{erroMensagem}</span>
                  </div>
                )}
              </div>

              {/* Resultado da Conferência Sequencial */}
              {relatorio && (
                <div className="space-y-4">
                  {/* KPIs do Relatório */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <div className="bg-white border border-slate-200 rounded-xl p-3">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Etiquetas no PDF
                      </div>
                      <div className="text-xl font-black text-slate-900 mt-0.5">
                        {relatorio.total_tubos_considerados}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {relatorio.total_etiquetas_consideradas} códigos únicos
                        {metaPdf ? ` • ${metaPdf.paginasCobertas}/${metaPdf.totalPaginas} pág` : ''}
                      </div>
                    </div>

                    <div className="bg-white border border-emerald-200 rounded-xl p-3">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                        Cadastradas em Amostras
                      </div>
                      <div className="text-xl font-black text-emerald-700 mt-0.5">
                        {relatorio.total_tubos_cadastrados}
                      </div>
                      <div className="text-[10px] text-emerald-600">
                        {relatorio.total_cadastradas} cód. completos • Ref: {formatarDataBr(relatorio.data_referencia)}
                      </div>
                    </div>

                    <div className="bg-white border border-rose-200 rounded-xl p-3">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
                        Pendentes de Cadastro
                      </div>
                      <div className="text-xl font-black text-rose-600 mt-0.5">
                        {relatorio.total_tubos_pendentes}
                      </div>
                      <div className="text-[10px] text-rose-500">
                        {relatorio.total_pendentes} código(s) com pendência
                      </div>
                    </div>

                    <div className="bg-white border border-amber-200 rounded-xl p-3">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                        Unidades c/ Pendência
                      </div>
                      <div className="text-xl font-black text-amber-700 mt-0.5">
                        {relatorio.unidades.filter((u) => u.total_tubos_pendentes > 0).length}
                        <span className="text-xs font-semibold text-slate-400">
                          {' '}
                          / {relatorio.unidades.length}
                        </span>
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-3">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Matriz (MTZ)
                      </div>
                      <div className="text-xl font-black text-slate-700 mt-0.5">
                        {relatorio.total_tubos_matriz}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {relatorio.total_etiquetas_matriz} cód. • {relatorio.ignorar_matriz ? 'Ignorada' : 'Incluída'}
                      </div>
                    </div>
                  </div>

                  {/* Barra de ações globais do relatório */}
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-4 py-3">
                    <div className="text-xs text-slate-600">
                      Comparação sequencial concluída para{' '}
                      <strong className="text-slate-900">{relatorio.unidades.length}</strong> unidade(s).
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={relatorio.total_pendentes === 0}
                        onClick={() => baixarCsvRelatorioPendencias(relatorio)}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 border border-slate-300 text-slate-800 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Exportar Relatório Geral (CSV)
                      </button>

                      {unidadesComPendenciaNaoNotificadas > 0 && (
                        <button
                          type="button"
                          disabled={notificandoTodas}
                          onClick={() => void handleNotificarTodasComPendencias()}
                          className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                        >
                          {notificandoTodas ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Bell className="w-3.5 h-3.5" />
                          )}
                          Notificar Todas com Pendências ({unidadesComPendenciaNaoNotificadas})
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Layout Sequencial Unidade por Unidade */}
                  {relatorio.unidades.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
                      <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                      <p className="text-sm font-bold text-slate-800">
                        Nenhuma etiqueta externa encontrada para conferência.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      {/* Lista lateral sequencial de unidades */}
                      <div className="lg:col-span-4 space-y-2 max-h-[420px] overflow-y-auto pr-1">
                        {relatorio.unidades.map((un) => {
                          const selecionada = unidadeSelecionadaObj?.unidade_sigla === un.unidade_sigla;
                          const notifInfo = notificadasInfo[un.unidade_sigla];
                          return (
                            <button
                              key={un.unidade_sigla}
                              type="button"
                              onClick={() => setSiglaSelecionada(un.unidade_sigla)}
                              className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                                selecionada
                                  ? 'bg-indigo-50 border-indigo-400 shadow-xs'
                                  : 'bg-white border-slate-200 hover:border-slate-300'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[11px] font-bold shrink-0">
                                    {un.unidade_sigla}
                                  </span>
                                  <span className="text-xs font-bold text-slate-900 truncate">
                                    {un.unidade_nome}
                                  </span>
                                </div>
                                {un.total_tubos_pendentes > 0 ? (
                                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700 border border-rose-200 shrink-0">
                                    {un.total_tubos_pendentes} pend.
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200 shrink-0">
                                    100% OK
                                  </span>
                                )}
                              </div>
                              <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                                <span>
                                  PDF: <strong>{un.total_tubos_pdf}</strong> • Cadastradas:{' '}
                                  <strong className="text-emerald-700">{un.total_tubos_cadastrados}</strong>
                                </span>
                                {notifInfo && (
                                  <span className="text-emerald-700 font-semibold flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" />
                                    Notificada
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Detalhe da unidade selecionada */}
                      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col max-h-[420px]">
                        {unidadeSelecionadaObj && (
                          <>
                            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <Building2 className="w-4 h-4 text-indigo-600" />
                                <span className="text-sm font-bold text-slate-900">
                                  {unidadeSelecionadaObj.unidade_nome} ({unidadeSelecionadaObj.unidade_sigla})
                                </span>
                                <span className="text-xs text-slate-500">
                                  • {unidadeSelecionadaObj.total_tubos_pendentes} etiqueta(s) pendente(s) ({unidadeSelecionadaObj.total_pendentes} cód.)
                                </span>
                              </div>

                              <div className="flex items-center gap-2">
                                {unidadeSelecionadaObj.total_pendentes > 0 && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        baixarCsvRelatorioPendencias(
                                          relatorio,
                                          unidadeSelecionadaObj.unidade_sigla
                                        )
                                      }
                                      className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                                    >
                                      <Download className="w-3 h-3" />
                                      CSV
                                    </button>

                                    <button
                                      type="button"
                                      disabled={
                                        Boolean(notificandoSiglas[unidadeSelecionadaObj.unidade_sigla]) ||
                                        Boolean(notificadasInfo[unidadeSelecionadaObj.unidade_sigla])
                                      }
                                      onClick={() => void handleNotificarUnidade(unidadeSelecionadaObj)}
                                      className={`px-3 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer ${
                                        notificadasInfo[unidadeSelecionadaObj.unidade_sigla]
                                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-200 cursor-default'
                                          : 'bg-rose-600 hover:bg-rose-700 text-white shadow-2xs'
                                      }`}
                                    >
                                      {notificandoSiglas[unidadeSelecionadaObj.unidade_sigla] ? (
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                      ) : notificadasInfo[unidadeSelecionadaObj.unidade_sigla] ? (
                                        <CheckCircle2 className="w-3 h-3" />
                                      ) : (
                                        <Send className="w-3 h-3" />
                                      )}
                                      {notificadasInfo[unidadeSelecionadaObj.unidade_sigla]
                                        ? 'Unidade Notificada'
                                        : 'Notificar Unidade'}
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="flex-1 overflow-y-auto">
                              {unidadeSelecionadaObj.etiquetas_pendentes.length === 0 ? (
                                <div className="py-12 px-4 text-center">
                                  <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
                                  <p className="text-sm font-bold text-slate-800">
                                    Todas as etiquetas desta unidade foram cadastradas!
                                  </p>
                                  <p className="text-xs text-slate-500 mt-1">
                                    {unidadeSelecionadaObj.total_cadastradas_amostras} de{' '}
                                    {unidadeSelecionadaObj.total_etiquetas_pdf} etiqueta(s) localizadas em Amostras.
                                  </p>
                                </div>
                              ) : (
                                <table className="w-full text-left border-collapse text-xs">
                                  <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500">
                                    <tr>
                                      <th className="py-2 px-3">Etiqueta / Atend.</th>
                                      <th className="py-2 px-3">Paciente</th>
                                      <th className="py-2 px-3">Material</th>
                                      <th className="py-2 px-3">Exames</th>
                                      <th className="py-2 px-3 text-center">Tubos</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {unidadeSelecionadaObj.etiquetas_pendentes.map((et) => (
                                      <tr key={et.codigo_etiqueta} className="hover:bg-rose-50/40">
                                        <td className="py-2.5 px-3 align-top">
                                          <div className="font-mono font-bold text-slate-900">
                                            {et.codigo_etiqueta}
                                          </div>
                                          {et.atendimento_id && (
                                            <div className="text-[10px] text-slate-400 font-mono">
                                              Atend: {et.atendimento_id}
                                            </div>
                                          )}
                                        </td>
                                        <td className="py-2.5 px-3 align-top">
                                          <div className="font-semibold text-slate-900">
                                            {et.paciente || '—'}
                                          </div>
                                          {et.data_nascimento && (
                                            <div className="text-[10px] text-slate-500">
                                              Nasc: {et.data_nascimento}
                                            </div>
                                          )}
                                        </td>
                                        <td className="py-2.5 px-3 align-top text-slate-700">
                                          {et.material || '—'}
                                        </td>
                                        <td className="py-2.5 px-3 align-top">
                                          <div className="flex flex-wrap gap-1">
                                            {et.exames.length > 0 ? (
                                              et.exames.map((ex) => (
                                                <span
                                                  key={ex}
                                                  className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-semibold"
                                                >
                                                  {ex}
                                                </span>
                                              ))
                                            ) : (
                                              <span className="text-slate-400">—</span>
                                            )}
                                          </div>
                                        </td>
                                        <td className="py-2.5 px-3 align-top text-center">
                                          <span className="inline-flex items-center justify-center min-w-[24px] px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-[11px]">
                                            {et.quantidade_tubos}
                                          </span>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
