import { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  X,
  Download,
  Printer,
  Building2,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  Banknote,
  QrCode,
  Check,
  Loader2,
} from 'lucide-react';
import { ResumoCaixasUnidade } from '../services/conciliacaoCaixaFaturamentoService';
import {
  gerarRelatorioCaixasDevidosPdf,
  imprimirRelatorioCaixasDevidosPdf,
  formatarCompetenciaRotulo,
  formatarMoedaPdf,
} from '../utils/relatorioCaixasDevidosPdf';

export interface ModalRelatorioCaixasDevidosPdfProps {
  aberto: boolean;
  onFechar: () => void;
  competencia: string; // 'YYYY-MM'
  unidades: ResumoCaixasUnidade[];
  unidadeInicial?: string | null;
}

export default function ModalRelatorioCaixasDevidosPdf({
  aberto,
  onFechar,
  competencia,
  unidades,
  unidadeInicial,
}: ModalRelatorioCaixasDevidosPdfProps) {
  // Apenas as unidades que estão devendo caixas
  const unidadesComPendencia = useMemo(
    () => (unidades || []).filter((u) => u.totalCaixasDevendo > 0),
    [unidades]
  );

  const [unidadeSelecionada, setUnidadeSelecionada] = useState<string>(() => {
    if (unidadeInicial && unidadesComPendencia.some((u) => u.unidadeNome.toLowerCase() === unidadeInicial.toLowerCase())) {
      return unidadeInicial;
    }
    if (unidadesComPendencia.length === 1) return unidadesComPendencia[0].unidadeNome;
    if (unidadesComPendencia.length > 1) return 'todas_pendentes';
    return '';
  });

  const [incluirAssinatura, setIncluirAssinatura] = useState(true);
  const [gerando, setGerando] = useState(false);
  const [imprimindo, setImprimindo] = useState(false);
  const [sucesso, setSucesso] = useState(false);
  const [sucessoImpressao, setSucessoImpressao] = useState(false);

  // Sincroniza unidade inicial quando o modal abre garantindo foco em unidade devendo
  useEffect(() => {
    if (aberto) {
      if (
        unidadeInicial &&
        unidadesComPendencia.some(
          (u) => u.unidadeNome.toLowerCase() === unidadeInicial.toLowerCase()
        )
      ) {
        setUnidadeSelecionada(unidadeInicial);
      } else if (unidadesComPendencia.length === 1) {
        setUnidadeSelecionada(unidadesComPendencia[0].unidadeNome);
      } else if (unidadesComPendencia.length > 1) {
        setUnidadeSelecionada('todas_pendentes');
      } else {
        setUnidadeSelecionada('');
      }
      setSucesso(false);
      setSucessoImpressao(false);
    }
  }, [aberto, unidadeInicial, unidadesComPendencia]);

  // Objeto de resumo da unidade selecionada ou consolidado
  const resumoPreview = useMemo(() => {
    if (unidadeSelecionada === 'todas_pendentes' || unidadeSelecionada === 'todas') {
      const lista =
        unidadeSelecionada === 'todas_pendentes'
          ? unidadesComPendencia
          : unidades;

      const totalCaixas = lista.reduce((acc, u) => acc + u.totalCaixasDevendo, 0);
      const totalFaturado = lista.reduce(
        (acc, u) => acc + u.valorTotalFaturadoSemCaixa,
        0
      );
      const totalDinheiro = lista.reduce(
        (acc, u) => acc + u.valorTotalDinheiroSemCaixa,
        0
      );
      const maiorAtraso = lista.reduce(
        (max, u) => Math.max(max, u.maiorAtrasoDias),
        0
      );

      return {
        nome:
          unidadeSelecionada === 'todas_pendentes'
            ? `Todas as Unidades com Pendência (${lista.length} unidades)`
            : `Todas as Unidades (${lista.length} unidades)`,
        totalCaixas,
        totalFaturado,
        totalDinheiro,
        maiorAtraso,
        qtdUnidades: lista.length,
      };
    }

    const u = unidades.find(
      (item) =>
        item.unidadeNome.toLowerCase() === unidadeSelecionada.toLowerCase() ||
        item.unidadeCanonico.toLowerCase() === unidadeSelecionada.toLowerCase()
    );

    if (u) {
      return {
        nome: u.unidadeNome,
        totalCaixas: u.totalCaixasDevendo,
        totalFaturado: u.valorTotalFaturadoSemCaixa,
        totalDinheiro: u.valorTotalDinheiroSemCaixa,
        maiorAtraso: u.maiorAtrasoDias,
        qtdUnidades: 1,
      };
    }

    return null;
  }, [unidadeSelecionada, unidades, unidadesComPendencia]);

  if (!aberto) return null;

  const handleGerarPdf = () => {
    try {
      setGerando(true);
      const doc = gerarRelatorioCaixasDevidosPdf({
        competencia,
        unidadeSelecionada,
        unidades,
        apenasCaixasDevidos: true,
        incluirAssinatura,
      });

      // Nome do arquivo limpo e informativo
      const slugUnidade =
        unidadeSelecionada === 'todas_pendentes'
          ? 'unidades-pendentes'
          : unidadeSelecionada === 'todas'
          ? 'todas-unidades'
          : unidadeSelecionada.trim().toLowerCase().replace(/\s+/g, '-');

      const nomeArquivo = `Relatorio_Caixas_Nao_Enviados_${slugUnidade}_${competencia}.pdf`;
      doc.save(nomeArquivo);

      setSucesso(true);
      setTimeout(() => {
        setSucesso(false);
      }, 3000);
    } catch (err) {
      console.error('Erro ao gerar relatório PDF:', err);
    } finally {
      setGerando(false);
    }
  };

  const handleImprimirDireto = () => {
    try {
      setImprimindo(true);
      const sucessoEnvio = imprimirRelatorioCaixasDevidosPdf({
        competencia,
        unidadeSelecionada,
        unidades,
        apenasCaixasDevidos: true,
        incluirAssinatura,
      });

      if (sucessoEnvio) {
        setSucessoImpressao(true);
        setTimeout(() => {
          setSucessoImpressao(false);
        }, 4000);
      }
    } catch (err) {
      console.error('Erro ao disparar impressão direta:', err);
    } finally {
      setImprimindo(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 overflow-y-auto animate-in fade-in duration-150">
      <div className="w-full max-w-xl rounded-3xl bg-white p-6 sm:p-7 shadow-2xl border border-[#E5E8F0] my-8 animate-in zoom-in-95 duration-150">
        {/* Cabeçalho do Modal */}
        <div className="flex items-center justify-between pb-4 border-b border-[#F1F3F9]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-blue-50 text-[#2952F3]">
              <FileText className="w-5 h-5 text-[#2952F3]" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-gray-900">
                Relatório de Caixas Não Enviados (PDF)
              </h3>
              <p className="text-xs text-gray-500">
                Gere o documento de prestação de contas com os caixas diários pendentes de envio à matriz.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="p-1.5 rounded-xl hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition cursor-pointer"
            aria-label="Fechar modal de relatório"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4 py-4">
          {/* 1. Seleção da Unidade */}
          <div>
            <label
              htmlFor="select-unidade-relatorio"
              className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5"
            >
              Selecione a Unidade para o Relatório:
            </label>
            <div className="relative">
              <Building2 className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
              <select
                id="select-unidade-relatorio"
                aria-label="Selecione a Unidade para o Relatório"
                value={unidadeSelecionada}
                onChange={(e) => setUnidadeSelecionada(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#E5E8F0] bg-[#F8FAFC] text-xs font-semibold text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3] cursor-pointer"
              >
                {unidadesComPendencia.length > 1 && (
                  <option value="todas_pendentes">
                    Todas as Unidades com Caixas Não Enviados ({unidadesComPendencia.length} unidades)
                  </option>
                )}

                {unidadesComPendencia.map((u) => (
                  <option key={u.unidadeCanonico} value={u.unidadeNome}>
                    {u.unidadeNome} — {u.totalCaixasDevendo} caixa(s) devendo ({formatarMoedaPdf(u.valorTotalFaturadoSemCaixa)})
                  </option>
                ))}

                {unidadesComPendencia.length === 0 && (
                  <option value="" disabled>
                    Nenhuma unidade com caixas devendo nesta competência
                  </option>
                )}
              </select>
            </div>
            {unidadesComPendencia.length === 0 && (
              <p className="text-[11px] text-emerald-600 font-medium mt-1.5 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Todas as unidades estão com os envios de caixa em dia nesta competência.</span>
              </p>
            )}
          </div>


          {/* Opção de Protocolo de Assinatura de Malote */}
          <div>
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#E5E8F0] bg-[#F8FAFC] hover:bg-gray-50 cursor-pointer transition">
              <input
                type="checkbox"
                checked={incluirAssinatura}
                onChange={(e) => setIncluirAssinatura(e.target.checked)}
                className="mt-0.5 rounded text-[#2952F3] focus:ring-[#2952F3] cursor-pointer"
              />
              <div>
                <span className="text-xs font-semibold text-gray-800 block">
                  Incluir Protocolo e Campos de Assinatura para Malote
                </span>
                <span className="text-[11px] text-gray-500 block leading-tight mt-0.5">
                  Insere as linhas de conferência do responsável pelo envio da unidade e da equipe financeira da matriz.
                </span>
              </div>
            </label>
          </div>

          {/* 3. Card de Prévia dos Dados */}
          {resumoPreview && (
            <div className="rounded-2xl border border-blue-100 bg-linear-to-br from-blue-50/70 via-white to-indigo-50/40 p-4 shadow-2xs">
              <div className="flex items-center justify-between pb-2 border-b border-blue-100">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#2952F3]" />
                  <span className="text-xs font-bold text-gray-800">
                    Prévia do Relatório • {formatarCompetenciaRotulo(competencia)}
                  </span>
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                  {resumoPreview.nome}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3">
                <div>
                  <span className="text-[10px] text-gray-500 font-medium block">
                    Caixas Pendentes
                  </span>
                  <span
                    className={`text-base font-extrabold ${
                      resumoPreview.totalCaixas > 0 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {resumoPreview.totalCaixas} dia(s)
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-gray-500 font-medium block">
                    Maior Atraso
                  </span>
                  <span className="text-base font-extrabold text-amber-700">
                    {resumoPreview.maiorAtraso > 0 ? `${resumoPreview.maiorAtraso}d úteis` : 'Nenhum'}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-gray-500 font-medium block">
                    Total a Enviar
                  </span>
                  <span className="text-base font-extrabold text-gray-900 truncate block">
                    {formatarMoedaPdf(resumoPreview.totalFaturado)}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-gray-500 font-medium block">
                    Em Espécie (Dinheiro)
                  </span>
                  <span className="text-base font-extrabold text-emerald-800 truncate block">
                    {formatarMoedaPdf(resumoPreview.totalDinheiro)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {sucesso && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2 animate-in fade-in">
              <Check className="w-4 h-4 text-emerald-600" />
              <span>Relatório PDF baixado com sucesso!</span>
            </div>
          )}

          {sucessoImpressao && (
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs font-semibold flex items-center gap-2 animate-in fade-in">
              <Printer className="w-4 h-4 text-[#2952F3]" />
              <span>Diálogo de impressão aberto! Enviando relatório direto para a impressora...</span>
            </div>
          )}
        </div>

        {/* Rodapé com Botões de Ação */}
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-4 border-t border-[#F1F3F9]">
          <button
            type="button"
            onClick={onFechar}
            className="px-4 py-2.5 rounded-xl border border-[#E5E8F0] text-xs font-semibold text-gray-700 hover:bg-gray-50 transition cursor-pointer text-center"
          >
            Fechar
          </button>
          <button
            type="button"
            onClick={handleImprimirDireto}
            disabled={imprimindo || gerando || unidadesComPendencia.length === 0}
            className="inline-flex items-center justify-center p-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#2952F3] border border-blue-200 transition cursor-pointer disabled:opacity-60 shadow-2xs"
            title={imprimindo ? 'Enviando para impressão...' : 'Imprimir Direto'}
            aria-label="Imprimir Direto"
          >
            {imprimindo ? (
              <Loader2 className="w-4 h-4 text-[#2952F3] animate-spin" />
            ) : (
              <Printer className="w-4 h-4 text-[#2952F3]" />
            )}
          </button>
          <button
            type="button"
            onClick={handleGerarPdf}
            disabled={imprimindo || gerando || unidadesComPendencia.length === 0}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#2952F3] hover:bg-[#1F3C88] text-white text-xs font-bold shadow-md hover:shadow-lg transition cursor-pointer disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            <span>{gerando ? 'Gerando Relatório PDF...' : 'Baixar Relatório em PDF'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
