import React, { useState, useRef, useMemo } from 'react';
import {
  X,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Upload,
  RefreshCw,
  Calendar,
  Layers,
  Info,
} from 'lucide-react';
import { UNIDADES_WORKLAB_8188 } from './constants';
import { processarLoteArquivosWorklab } from './worklabBatchParser';
import type { ResultadoLoteWorklab, UnidadeWorklabConfig } from './types';
import {
  salvarFaturamentoDiarioUnidadesMes,
  notificarSincronizacaoFaturamento,
  type FaturamentoDiarioUnidadeItem,
} from '../../services/faturamentoUnidadesService';

interface CentralWorklabModalProps {
  aberta: boolean;
  aoFechar: () => void;
  anoSelecionado: number;
  mesSelecionado: number;
  mesNome: string;
  nomesUnidadesCadastradas: string[];
  unidadesMapeamento?: UnidadeWorklabConfig[];
  aoSalvarSucesso?: (qtdItens: number) => void;
}

export const CentralWorklabModal: React.FC<CentralWorklabModalProps> = ({
  aberta,
  aoFechar,
  anoSelecionado,
  mesSelecionado,
  mesNome,
  nomesUnidadesCadastradas,
  unidadesMapeamento,
  aoSalvarSucesso,
}) => {
  const [processando, setProcessando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [resultadoLote, setResultadoLote] = useState<ResultadoLoteWorklab | null>(null);
  const [mensagemFeedback, setMensagemFeedback] = useState<{ tipo: 'sucesso' | 'erro'; texto: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const unidadesMapeadas = useMemo(() => {
    return unidadesMapeamento && unidadesMapeamento.length > 0
      ? unidadesMapeamento
      : UNIDADES_WORKLAB_8188;
  }, [unidadesMapeamento]);

  if (!aberta) return null;

  const handleArquivos = async (arquivos: FileList | File[]) => {
    if (!arquivos || arquivos.length === 0) return;
    setProcessando(true);
    setMensagemFeedback(null);

    try {
      const res = await processarLoteArquivosWorklab(
        arquivos,
        nomesUnidadesCadastradas,
        anoSelecionado,
        mesSelecionado,
        unidadesMapeadas
      );
      setResultadoLote(res);

      if (res.erros.length > 0 && res.totalReconhecidos === 0) {
        setMensagemFeedback({
          tipo: 'erro',
          texto: res.erros[0] || 'Nenhum arquivo reconhecido no formato esperado.',
        });
      } else {
        setMensagemFeedback({
          tipo: 'sucesso',
          texto: `${res.totalReconhecidos} de ${unidadesMapeadas.length} unidades identificadas com sucesso!`,
        });
      }
    } catch (err: any) {
      setMensagemFeedback({
        tipo: 'erro',
        texto: err?.message || 'Erro ao processar lote de arquivos do Worklab.',
      });
    } finally {
      setProcessando(false);
    }
  };

  const handleGravarNoSistema = async () => {
    if (!resultadoLote || resultadoLote.itensParaGravar.length === 0) return;
    setSalvando(true);
    setMensagemFeedback(null);

    try {
      const itensPorMes = new Map<string, FaturamentoDiarioUnidadeItem[]>();
      for (const it of resultadoLote.itensParaGravar) {
        const a = it.ano || anoSelecionado;
        const m = it.mes || mesSelecionado;
        const chave = `${a}-${m}`;
        if (!itensPorMes.has(chave)) {
          itensPorMes.set(chave, []);
        }
        itensPorMes.get(chave)!.push(it);
      }

      for (const [chave, itens] of itensPorMes.entries()) {
        const [aStr, mStr] = chave.split('-');
        const a = parseInt(aStr, 10);
        const m = parseInt(mStr, 10);

        await salvarFaturamentoDiarioUnidadesMes(
          a,
          m,
          itens,
          'Lote Worklab 8188',
          false
        );
      }

      notificarSincronizacaoFaturamento();

      if (aoSalvarSucesso) {
        aoSalvarSucesso(resultadoLote.itensParaGravar.length);
      }

      setMensagemFeedback({
        tipo: 'sucesso',
        texto: `${resultadoLote.itensParaGravar.length} lançamentos diários gravados com sucesso na Matriz 8188!`,
      });

      setTimeout(() => {
        aoFechar();
      }, 1500);
    } catch (err: any) {
      setMensagemFeedback({
        tipo: 'erro',
        texto: err?.message || 'Erro ao gravar os lançamentos diários no Supabase.',
      });
    } finally {
      setSalvando(false);
    }
  };

  const unidadesCarregadasCount = resultadoLote
    ? Object.values(resultadoLote.statusUnidades).filter((s) => s.arquivoRecebido).length
    : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-200 overflow-y-auto">
      <div className="w-full max-w-4xl max-h-[90vh] my-auto bg-white rounded-3xl shadow-2xl border border-slate-100 flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Modal Header */}
        <div className="p-4 sm:p-6 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-blue-600/30 border border-blue-400/30 flex items-center justify-center text-cyan-300 shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-white">Central Worklab</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                  Exclusivo Matriz 8188
                </span>
                <span className="text-slate-400 text-xs shrink-0">• Competência: {mesNome}/{anoSelecionado}</span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5 line-clamp-2 sm:line-clamp-none">
                Captação, reconciliação e lançamento em lote das {unidadesMapeadas.length} unidades com tratamento nativo de Sábados e CFS
              </p>
            </div>
          </div>
          <button
            onClick={aoFechar}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0 ml-2"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Feedback message banner */}
          {mensagemFeedback && (
            <div
              className={`p-3.5 rounded-2xl flex items-center gap-3 text-xs font-medium ${
                mensagemFeedback.tipo === 'sucesso'
                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border border-rose-200 text-rose-800'
              }`}
            >
              {mensagemFeedback.tipo === 'sucesso' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{mensagemFeedback.texto}</span>
            </div>
          )}

          {/* Dropzone */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files) {
                handleArquivos(e.dataTransfer.files);
              }
            }}
            className="relative rounded-2xl border-2 border-dashed border-indigo-200 hover:border-indigo-400 bg-indigo-50/30 hover:bg-indigo-50/60 p-6 text-center transition flex flex-col items-center justify-center cursor-pointer"
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".xls,.xlsx"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) {
                  handleArquivos(e.target.files);
                }
              }}
            />
            <div className="w-12 h-12 rounded-2xl bg-white shadow-sm border border-indigo-100 flex items-center justify-center text-indigo-600 mb-2">
              <Upload className="w-6 h-6" />
            </div>
            <h4 className="text-sm font-bold text-slate-800">
              Arraste os {unidadesMapeadas.length} relatórios do Worklab aqui ou clique para selecionar em lote
            </h4>
            <p className="text-xs text-slate-500 mt-1 max-w-lg">
              O sistema reconhece os arquivos pelos prefixos (ex: <code>movimento_diario_CAC.xls</code>,{' '}
              <code>movimento_diario_SNE_CFS.xls</code>) e aplica a divisão do Cartão Fidelidade automaticamente.
            </p>

            {processando && (
              <div className="mt-3 flex items-center gap-2 text-xs font-bold text-indigo-700 bg-white/80 px-4 py-1.5 rounded-full shadow-xs">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                <span>Processando e validando planilhas em lote...</span>
              </div>
            )}
          </div>

          {/* Status das Unidades em Grid */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-indigo-600" />
                Mapeamento das {unidadesMapeadas.length} Unidades (Matriz 8188)
              </h4>
              <span className="text-xs font-semibold text-slate-500">
                {unidadesCarregadasCount} de {unidadesMapeadas.length} relatórios carregados
              </span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
              {unidadesMapeadas.map((u) => {
                const st = resultadoLote?.statusUnidades[u.codigo];
                const recebido = !!st?.arquivoRecebido;
                const ehCFS = u.codigo === 'SNE_CFS';

                return (
                  <div
                    key={u.codigo}
                    className={`p-3 rounded-2xl border transition flex flex-col justify-between ${
                      recebido
                        ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
                        : 'bg-slate-50 border-slate-200/80 text-slate-600'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <div>
                        <span
                          className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                            recebido ? 'bg-emerald-200/70 text-emerald-800' : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {u.codigo}
                        </span>
                        <div className="text-xs font-bold mt-1 line-clamp-1">{u.nomeNFSystem}</div>
                        {ehCFS && (
                          <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-1.5 py-0.2 rounded-md inline-block mt-0.5">
                            CARTÃO FIDELIDADE
                          </span>
                        )}
                      </div>
                      {recebido ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <div className="w-2 h-2 rounded-full bg-slate-300 shrink-0 mt-1" />
                      )}
                    </div>

                    <div className="mt-2 pt-2 border-t border-slate-200/60 flex items-center justify-between text-[11px]">
                      <span className="text-slate-400 font-medium">{u.abreAosSabados ? 'Abre Sáb' : 'Seg-Sex'}</span>
                      <span className="font-bold">
                        {recebido
                          ? `R$ ${st.valorTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                          : 'Pendente'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* KPI Cards Consolidado */}
          {resultadoLote && resultadoLote.totalReconhecidos > 0 && (
            <div className="bg-gradient-to-br from-slate-900 to-indigo-950 text-white rounded-3xl p-5 shadow-lg">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <span className="text-xs font-semibold text-indigo-300">Total Consolidado do Lote</span>
                  <div className="text-2xl font-black tracking-tight text-white mt-0.5">
                    R$ {resultadoLote.totalGeral.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                {resultadoLote.dataReferencia && (
                  <div className="flex items-center gap-2 bg-white/10 px-3 py-1.5 rounded-xl text-xs font-semibold">
                    <Calendar className="w-3.5 h-3.5 text-cyan-300" />
                    <span>Data Alvo: {resultadoLote.dataReferencia.split('-').reverse().join('/')}</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-3">
                <div className="bg-white/5 rounded-2xl p-2.5 border border-white/5">
                  <span className="text-[10px] text-slate-300 uppercase font-semibold">Dinheiro</span>
                  <div className="text-xs font-bold text-emerald-300 mt-0.5">
                    R$ {resultadoLote.totalDinheiro.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="bg-white/5 rounded-2xl p-2.5 border border-white/5">
                  <span className="text-[10px] text-slate-300 uppercase font-semibold">PIX</span>
                  <div className="text-xs font-bold text-cyan-300 mt-0.5">
                    R$ {resultadoLote.totalPix.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="bg-white/5 rounded-2xl p-2.5 border border-white/5">
                  <span className="text-[10px] text-slate-300 uppercase font-semibold">Débito</span>
                  <div className="text-xs font-bold text-blue-300 mt-0.5">
                    R$ {resultadoLote.totalDebito.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="bg-white/5 rounded-2xl p-2.5 border border-white/5">
                  <span className="text-[10px] text-slate-300 uppercase font-semibold">Crédito</span>
                  <div className="text-xs font-bold text-indigo-300 mt-0.5">
                    R$ {resultadoLote.totalCredito.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="bg-white/5 rounded-2xl p-2.5 border border-white/5">
                  <span className="text-[10px] text-slate-300 uppercase font-semibold">Convênios / Outros</span>
                  <div className="text-xs font-bold text-amber-300 mt-0.5">
                    R$ {resultadoLote.totalOutros.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/80 flex items-center justify-between">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <Info className="w-4 h-4 text-slate-400" />
            <span>Gravação direta na chave de nuvem da Matriz 8188</span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={aoFechar}
              disabled={salvando}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-semibold transition cursor-pointer"
            >
              Cancelar
            </button>

            <button
              type="button"
              onClick={handleGravarNoSistema}
              disabled={salvando || !resultadoLote || resultadoLote.totalReconhecidos === 0}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-bold transition shadow-md shadow-emerald-600/20 flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {salvando ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin text-white" />
                  <span>Gravando no Supabase...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-200" />
                  <span>Gravar Faturamento Diário ({unidadesCarregadasCount} Unidades)</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
