import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Banknote,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  CreditCard,
  DollarSign,
  FileText,
  Filter,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import ModalRelatorioCaixasDevidosPdf from './ModalRelatorioCaixasDevidosPdf';
import { CalendarioCompetenciaInput } from './CalendarioCompetenciaInput';
import {
  CaixaDevidoItem,
  RelatorioCaixasDevidosGeral,
  ResumoCaixasUnidade,
  MapaRegrasDuplicidadesCaixa,
  RegraDuplicidadeCaixa,
  UnidadeComDuplicidadeInfo,
  encontrarRegraDuplicidade,
} from '../services/conciliacaoCaixaFaturamentoService';
import { normalizarTexto } from '../utils/planilhaFaturamentoParser';

interface ControleCaixasDevidosViewProps {
  relatorio: RelatorioCaixasDevidosGeral;
  carregando?: boolean;
  onRecarregar?: () => void;
  onLancarCaixa?: (unidadeNome: string, dataCaixaIso: string) => void;
  onLancarCaixaPendente?: (pendenteId: string) => void;
  onIrParaConferencia?: (unidadeNome: string) => void;
  onIrParaResolver?: () => void;
  competenciaSelecionada: string; // 'YYYY-MM'
  onMudarCompetencia: (novaCompetencia: string) => void;
  regrasDuplicidades?: MapaRegrasDuplicidadesCaixa;
  onSalvarRegrasDuplicidades?: (novasRegras: MapaRegrasDuplicidadesCaixa) => Promise<void> | void;
}

const formatMoney = (val: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

const formatarData = (iso: string) => {
  if (!iso) return '—';
  const parts = iso.slice(0, 10).split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return iso;
};

const obterDiaSemana = (iso: string) => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [a, m, d] = iso.split('-').map(Number);
  const data = new Date(a, m - 1, d, 12, 0, 0);
  const dias = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  return dias[data.getDay()] || '';
};

const mesesNomes = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export default function ControleCaixasDevidosView({
  relatorio,
  carregando = false,
  onRecarregar,
  onLancarCaixa,
  onLancarCaixaPendente,
  onIrParaConferencia,
  onIrParaResolver,
  competenciaSelecionada,
  onMudarCompetencia,
  regrasDuplicidades,
  onSalvarRegrasDuplicidades,
}: ControleCaixasDevidosViewProps) {
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<'todos' | 'criticos' | 'com_pendencia' | 'em_dia'>('todos');
  const [unidadeModalAberta, setUnidadeModalAberta] = useState<ResumoCaixasUnidade | null>(null);

  // Estados do Modal de Configuração de Duplicidades
  const [modalDuplicidadesAberto, setModalDuplicidadesAberto] = useState(false);
  const [salvandoDuplicidades, setSalvandoDuplicidades] = useState(false);
  const [regrasRascunho, setRegrasRascunho] = useState<MapaRegrasDuplicidadesCaixa>({});
  const [buscaDuplicidades, setBuscaDuplicidades] = useState('');
  const [unidadeFocoChave, setUnidadeFocoChave] = useState<string | null>(null);

  // Estados do Modal de Relatório PDF
  const [modalPdfAberto, setModalPdfAberto] = useState(false);
  const [unidadeFocoPdf, setUnidadeFocoPdf] = useState<string | null>(null);

  const abrirModalRelatorioPdf = (unidadeNome?: string) => {
    setUnidadeFocoPdf(unidadeNome || null);
    setModalPdfAberto(true);
  };

  // Mês e Ano selecionados com base na competência ('YYYY-MM')
  const [anoCompetencia, mesCompetencia] = useMemo(() => {
    if (competenciaSelecionada && /^\d{4}-\d{2}$/.test(competenciaSelecionada)) {
      const [a, m] = competenciaSelecionada.split('-').map(Number);
      return [a, m];
    }
    const hoje = new Date();
    return [hoje.getFullYear(), hoje.getMonth() + 1];
  }, [competenciaSelecionada]);

  const anosDisponiveis = useMemo(() => {
    const anos = [2023, 2024, 2025, 2026, 2027, 2028];
    if (!anos.includes(anoCompetencia)) {
      anos.push(anoCompetencia);
      anos.sort((a, b) => a - b);
    }
    return anos;
  }, [anoCompetencia]);

  const handleMudarMes = (novoMes: number) => {
    const mesStr = String(novoMes).padStart(2, '0');
    onMudarCompetencia(`${anoCompetencia}-${mesStr}`);
  };

  const handleMudarAno = (novoAno: number) => {
    const mesStr = String(mesCompetencia).padStart(2, '0');
    onMudarCompetencia(`${novoAno}-${mesStr}`);
  };

  // Filtra as unidades da lista
  const unidadesFiltradas = useMemo(() => {
    return (relatorio?.unidades || []).filter((u) => {
      if (busca.trim()) {
        const termo = busca.toLowerCase().trim();
        const nomeBate = u.unidadeNome.toLowerCase().includes(termo);
        if (!nomeBate) return false;
      }

      if (filtroStatus === 'criticos') {
        return u.statusGeral === 'critico';
      }
      if (filtroStatus === 'com_pendencia') {
        return u.totalCaixasDevendo > 0;
      }
      if (filtroStatus === 'em_dia') {
        return u.totalCaixasDevendo === 0;
      }

      return true;
    });
  }, [relatorio?.unidades, busca, filtroStatus]);

  const totalEmDia = useMemo(() => {
    return (relatorio?.unidades || []).filter((u) => u.totalCaixasDevendo === 0).length;
  }, [relatorio?.unidades]);

  const totalCriticos = useMemo(() => {
    return (relatorio?.unidades || []).filter((u) => u.statusGeral === 'critico').length;
  }, [relatorio?.unidades]);

  // Mantém a unidade aberta sincronizada caso o relatório mude
  const unidadeAtualModal = useMemo(() => {
    if (!unidadeModalAberta) return null;
    return (
      relatorio?.unidades.find(
        (u) => u.unidadeCanonico === unidadeModalAberta.unidadeCanonico
      ) || unidadeModalAberta
    );
  }, [unidadeModalAberta, relatorio?.unidades]);

  // Lista unificada de todas as unidades que possuem duplicidades/divisões
  const todasUnidadesDuplicadas = useMemo(() => {
    const mapa = new Map<string, UnidadeComDuplicidadeInfo>();

    // 1. Unidades identificadas pelo relatório
    (relatorio?.unidadesComDuplicidades || []).forEach((u) => {
      mapa.set(normalizarTexto(u.unidadeCanonico), u);
    });

    // 2. Unidades consolidadas na lista de resumo
    (relatorio?.unidades || []).forEach((u) => {
      if (u.temDuplicidades && u.duplicidadesIdentificadas && u.duplicidadesIdentificadas.length > 1) {
        const norm = normalizarTexto(u.unidadeCanonico);
        if (!mapa.has(norm)) {
          mapa.set(norm, {
            unidadeCanonico: u.unidadeCanonico,
            unidadeNome: u.unidadeNome,
            divisoes: u.duplicidadesIdentificadas,
            regraAtiva: u.duplicidadeConfigurada,
          });
        }
      }
    });

    return Array.from(mapa.values()).sort((a, b) =>
      a.unidadeNome.localeCompare(b.unidadeNome, 'pt-BR')
    );
  }, [relatorio?.unidadesComDuplicidades, relatorio?.unidades]);

  const abrirModalDuplicidades = (unidadeFoco?: string) => {
    const inicial: MapaRegrasDuplicidadesCaixa = regrasDuplicidades ? { ...regrasDuplicidades } : {};
    todasUnidadesDuplicadas.forEach((u) => {
      const chave = normalizarTexto(u.unidadeCanonico);
      if (!inicial[chave] && u.regraAtiva) {
        inicial[chave] = { ...u.regraAtiva };
      }
    });
    setRegrasRascunho(inicial);
    setUnidadeFocoChave(unidadeFoco ? normalizarTexto(unidadeFoco) : null);
    setBuscaDuplicidades('');
    setModalDuplicidadesAberto(true);
  };

  const handleSalvarRegras = async () => {
    setSalvandoDuplicidades(true);
    try {
      await onSalvarRegrasDuplicidades?.(regrasRascunho);
      setModalDuplicidadesAberto(false);
    } catch (err) {
      console.error('Erro ao salvar regras de duplicidades:', err);
    } finally {
      setSalvandoDuplicidades(false);
    }
  };

  const handleAtualizarRegraUnidade = (
    unidadeCanonico: string,
    unidadeNome: string,
    modoEnvio: 'todas' | 'apenas_divisao',
    divisaoId?: string,
    divisaoNome?: string
  ) => {
    const chave = normalizarTexto(unidadeCanonico);
    setRegrasRascunho((prev) => ({
      ...prev,
      [chave]: {
        unidadeNome,
        modoEnvio,
        divisaoId,
        divisaoNome,
      },
    }));
  };

  const handleAplicarPresetGeral = () => {
    const novoMapa: MapaRegrasDuplicidadesCaixa = { ...regrasRascunho };
    todasUnidadesDuplicadas.forEach((u) => {
      const primeiraDiv = u.divisoes[0];
      const chave = normalizarTexto(u.unidadeCanonico);
      novoMapa[chave] = {
        unidadeNome: u.unidadeNome,
        modoEnvio: 'apenas_divisao',
        divisaoId: primeiraDiv?.id || 'div_1',
        divisaoNome: primeiraDiv?.nome || 'Geral / Base',
      };
    });
    setRegrasRascunho(novoMapa);
  };

  return (
    <div className="space-y-6">
      {/* CABEÇALHO & FILTRO DE COMPETÊNCIA NO PADRÃO RECEITAS (PHOTO 1) */}
      <div className="rounded-2xl border border-[#E5E8F0] bg-white p-4 sm:p-5 shadow-xs space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#F1F3F9] pb-3">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-blue-50 text-[#2952F3]">
              <Clock className="w-5 h-5 text-[#2952F3]" />
            </span>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-gray-900 tracking-tight">
                Controle de Caixas Não Enviados pelas Unidades
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Unidades com faturamento em /app/financeiro/faturamento/unidades, identificando as que faltam mandar ou não seus caixas.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-gray-700">
              <Calendar className="w-4 h-4 text-[#2952F3]" />
              <span>Competência (Caixas Não Enviados):</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <CalendarioCompetenciaInput
                mes={mesCompetencia}
                ano={anoCompetencia}
                onChange={(novoMes, novoAno) => {
                  const mesStr = String(novoMes).padStart(2, '0');
                  onMudarCompetencia(`${novoAno}-${mesStr}`);
                }}
                ariaLabel="Selecionar competência de caixas devidos"
              />

              {/* Botão Configurar Duplicidades */}
              <button
                type="button"
                onClick={() => abrirModalDuplicidades()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-semibold shadow-xs transition cursor-pointer"
                title="Configurar qual atendente/duplicidade de cada unidade envia caixa para a matriz"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-amber-600" />
                <span>Configurar Duplicidades</span>
                {todasUnidadesDuplicadas.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-amber-950 font-black text-[10px]">
                    {todasUnidadesDuplicadas.length}
                  </span>
                )}
              </button>

              {/* Botão Relatório PDF */}
              <button
                type="button"
                onClick={() => abrirModalRelatorioPdf()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#2952F3] text-xs font-semibold shadow-xs transition cursor-pointer"
                title="Gerar e baixar relatório de caixas não enviados em PDF por unidade"
              >
                <FileText className="w-3.5 h-3.5 text-[#2952F3]" />
                <span>Relatório PDF</span>
              </button>
            </div>
          </div>

          {/* Atalhos Rápidos */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-gray-400 text-[11px] font-medium mr-1">Atalhos:</span>
            <button
              type="button"
              onClick={() => {
                const hoje = new Date();
                const m = String(hoje.getMonth() + 1).padStart(2, '0');
                onMudarCompetencia(`${hoje.getFullYear()}-${m}`);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#F5F7FB] text-gray-700 hover:bg-blue-50 hover:text-[#2952F3] border border-[#E5E8F0] font-medium transition cursor-pointer"
            >
              Mês Atual
            </button>
            <button
              type="button"
              onClick={() => {
                const hoje = new Date();
                hoje.setMonth(hoje.getMonth() - 1);
                const m = String(hoje.getMonth() + 1).padStart(2, '0');
                onMudarCompetencia(`${hoje.getFullYear()}-${m}`);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#F5F7FB] text-gray-700 hover:bg-blue-50 hover:text-[#2952F3] border border-[#E5E8F0] font-medium transition cursor-pointer"
            >
              Mês Anterior
            </button>
          </div>
        </div>
      </div>

      {/* CARDS DE KPI (INDICADORES RÁPIDOS) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Card 1: Total de Caixas Devendo */}
        <div className="rounded-2xl border border-rose-200 bg-linear-to-br from-rose-50/80 via-white to-red-50/40 p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-rose-800">
              Caixas Não Enviados (Atraso)
            </span>
            <span
              className={`p-2 rounded-xl shrink-0 ${
                relatorio.totalGeralCaixasDevendo > 0
                  ? 'bg-rose-100 text-rose-700 animate-pulse'
                  : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              {relatorio.totalGeralCaixasDevendo > 0 ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <CheckCircle2 className="w-5 h-5" />
              )}
            </span>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-extrabold text-rose-950">
                {relatorio.totalGeralCaixasDevendo}
              </span>
              <span className="text-xs font-semibold text-rose-700">
                {relatorio.totalGeralCaixasDevendo === 1 ? 'caixa pendente' : 'caixas pendentes'}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 mt-1">
              Dias com faturamento sem envio registrado na matriz
            </p>
          </div>
        </div>

        {/* Card 2: Unidades em Débito */}
        <div className="rounded-2xl border border-amber-200 bg-linear-to-br from-amber-50/80 via-white to-orange-50/40 p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
              Unidades com Pendência
            </span>
            <span className="p-2 rounded-xl bg-amber-100 text-amber-700 shrink-0">
              <Building2 className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-extrabold text-amber-950">
                {relatorio.totalUnidadesComAtraso}
              </span>
              <span className="text-xs font-semibold text-zinc-500">
                de {relatorio.unidades.length} com faturamento
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 mt-1">
              {relatorio.totalUnidadesComAtraso === 0
                ? 'Todas as unidades estão com envios em dia (não falta mandar)!'
                : `${totalEmDia} em dia (não falta mandar) · ${relatorio.totalUnidadesComAtraso} falta(m) mandar`}
            </p>
          </div>
        </div>

        {/* Card 3: Valor Faturado sem Envio */}
        <div className="rounded-2xl border border-blue-200 bg-linear-to-br from-blue-50/80 via-white to-indigo-50/40 p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-900">
              Total Faturado sem Caixa
            </span>
            <span className="p-2 rounded-xl bg-blue-100 text-blue-700 shrink-0">
              <DollarSign className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-3">
            <div className="text-xl sm:text-2xl font-extrabold text-blue-950 truncate">
              {formatMoney(relatorio.valorGeralRetidoSemEnvio)}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-blue-700 font-medium mt-1">
              <Banknote className="w-3.5 h-3.5 text-emerald-600" />
              <span>Espécie: {formatMoney(relatorio.valorGeralDinheiroSemEnvio)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* FILTROS & BUSCA */}
      <div className="rounded-2xl border border-[#E5E8F0] bg-white p-4 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nome da unidade..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#E5E8F0] text-xs focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3]"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-500 font-medium whitespace-nowrap">Filtrar:</span>
          <div className="flex items-center gap-1 bg-[#F8FAFC] p-1 rounded-xl border border-[#E5E8F0] text-xs">
            <button
              type="button"
              onClick={() => setFiltroStatus('todos')}
              className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                filtroStatus === 'todos' ? 'bg-white shadow-2xs text-blue-900 font-bold' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Todas ({relatorio.unidades.length})
            </button>
            <button
              type="button"
              onClick={() => setFiltroStatus('com_pendencia')}
              className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                filtroStatus === 'com_pendencia'
                  ? 'bg-amber-500 text-white shadow-2xs font-bold'
                  : 'text-amber-800 hover:text-amber-950'
              }`}
            >
              Faltam Mandar ({relatorio.totalUnidadesComAtraso})
            </button>
            <button
              type="button"
              onClick={() => setFiltroStatus('em_dia')}
              className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                filtroStatus === 'em_dia'
                  ? 'bg-emerald-600 text-white shadow-2xs font-bold'
                  : 'text-emerald-700 hover:text-emerald-900'
              }`}
            >
              Não Faltam Mandar ({totalEmDia})
            </button>
            <button
              type="button"
              onClick={() => setFiltroStatus('criticos')}
              className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                filtroStatus === 'criticos'
                  ? 'bg-rose-600 text-white shadow-2xs font-bold'
                  : 'text-rose-700 hover:text-rose-900'
              }`}
            >
              Críticos ({totalCriticos})
            </button>
          </div>
        </div>
      </div>

      {/* TABELA CONSOLIDADA POR UNIDADE */}
      <div className="rounded-2xl border border-[#E5E8F0] bg-white overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5E8F0] text-[11px] font-bold text-gray-500 uppercase tracking-wider bg-[#F8FAFC]">
                <th className="py-3 px-4">Unidade</th>
                <th className="py-3 px-4 text-center">Dias / Faturamento</th>
                <th className="py-3 px-4 text-center">Caixas Entregues</th>
                <th className="py-3 px-4 text-center">Caixas Não Enviados (Falta Mandar)</th>
                <th className="py-3 px-4 text-center">Maior Atraso</th>
                <th className="py-3 px-4 text-right">Faturamento sem Caixa</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E8F0]">
              {unidadesFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-gray-500 text-xs">
                    <div className="flex flex-col items-center justify-center space-y-2">
                      <div className="p-3 rounded-full bg-emerald-50 text-emerald-600">
                        <CheckCircle2 className="w-6 h-6" />
                      </div>
                      <p className="font-semibold text-gray-800">
                        {filtroStatus === 'com_pendencia'
                          ? 'Nenhuma unidade possui caixas não enviados neste filtro!'
                          : 'Nenhuma unidade encontrada para os critérios selecionados.'}
                      </p>
                      <p className="text-gray-400 text-[11px]">
                        Todos os fechamentos de caixa conferem com os dias de faturamento.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                unidadesFiltradas.map((u) => {
                  const isCritico = u.statusGeral === 'critico';
                  const isAtencao = u.statusGeral === 'atencao';
                  const isEmDia = u.statusGeral === 'em_dia';

                  return (
                    <tr
                      key={u.unidadeCanonico}
                      className={`hover:bg-blue-50/40 transition-colors ${
                        isCritico ? 'bg-rose-50/20' : isAtencao ? 'bg-amber-50/15' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 font-semibold text-gray-900">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-2">
                            <Building2 className="w-4 h-4 text-gray-400 shrink-0" />
                            <span>{u.unidadeNome}</span>
                          </div>
                          {u.temDuplicidades && (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {u.duplicidadeConfigurada?.modoEnvio === 'apenas_divisao' ? (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-semibold"
                                  title={`Configuração: Apenas a divisão "${u.duplicidadeConfigurada.divisaoNome || u.duplicidadeConfigurada.divisaoId}" envia caixa à matriz.`}
                                >
                                  <SlidersHorizontal className="w-2.5 h-2.5 text-indigo-500" />
                                  <span>Envia caixa: <strong>{u.duplicidadeConfigurada.divisaoNome || 'Geral / Base'}</strong></span>
                                </span>
                              ) : (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-medium"
                                  title="Todas as divisões/duplicidades desta unidade são cobradas individualmente."
                                >
                                  <SlidersHorizontal className="w-2.5 h-2.5 text-amber-600" />
                                  <span>Duplicidades: Todas enviam</span>
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => abrirModalDuplicidades(u.unidadeCanonico)}
                                className="text-[10px] text-blue-600 hover:text-blue-800 hover:underline cursor-pointer font-semibold"
                              >
                                Alterar
                              </button>
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-center font-medium text-gray-700">
                        {u.totalDiasFaturados} {u.totalDiasFaturados === 1 ? 'dia' : 'dias'}
                      </td>

                      <td className="py-3.5 px-4 text-center font-medium text-emerald-700">
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          {u.totalCaixasEnviados}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        {u.totalCaixasDevendo > 0 ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-100 border border-rose-200 text-rose-800 font-bold text-xs animate-pulse">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                            <span>{u.totalCaixasDevendo} {u.totalCaixasDevendo === 1 ? 'caixa' : 'caixas'}</span>
                            <span className="text-[10px] text-rose-700 font-semibold">(Falta mandar)</span>
                          </span>
                        ) : (u.totalCaixasNaoRecebidos || 0) > 0 ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-semibold">
                            <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                            <span>{u.totalCaixasNaoRecebidos} a resolver</span>
                          </span>
                        ) : (u.totalCaixasEmConferencia || 0) > 0 ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 text-[11px] font-semibold">
                            <Clock className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                            <span>{u.totalCaixasEmConferencia} em conferência</span>
                          </span>
                        ) : u.totalCaixasNoPrazo > 0 ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-100 border border-blue-200 text-blue-800 text-[11px] font-semibold">
                            <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                            <span>{u.totalCaixasNoPrazo} no prazo</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>Não falta mandar</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-center font-medium">
                        {u.maiorAtrasoDias > 0 ? (
                          <span
                            className={`font-bold ${
                              u.maiorAtrasoDias >= 3 ? 'text-rose-700' : 'text-amber-700'
                            }`}
                          >
                            {u.maiorAtrasoDias} {u.maiorAtrasoDias === 1 ? 'dia' : 'dias'}
                          </span>
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right font-bold">
                        {u.valorTotalFaturadoSemCaixa > 0 ? (
                          <div className="text-rose-900 font-extrabold">
                            {formatMoney(u.valorTotalFaturadoSemCaixa)}
                            {u.valorTotalDinheiroSemCaixa > 0 && (
                              <div className="text-[10px] text-amber-700 font-medium">
                                Dinheiro: {formatMoney(u.valorTotalDinheiroSemCaixa)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-zinc-400 font-medium">R$ 0,00</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        {isCritico ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 border border-rose-200 text-rose-800 font-bold text-[11px]">
                            <span>Crítico</span>
                            <span className="text-[10px] text-rose-700 font-normal">(Falta Mandar)</span>
                          </span>
                        ) : isAtencao ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 border border-amber-200 text-amber-900 font-bold text-[11px]">
                            <span>Atenção</span>
                            <span className="text-[10px] text-amber-800 font-normal">(Falta Mandar)</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 border border-emerald-200 text-emerald-800 font-semibold text-[11px]">
                            <span>Em Dia</span>
                            <span className="text-[10px] text-emerald-700 font-normal">(Não Falta Mandar)</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => abrirModalRelatorioPdf(u.unidadeNome)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50/50 hover:bg-blue-100 text-[#2952F3] text-xs font-semibold shadow-2xs transition cursor-pointer"
                            title={`Gerar relatório PDF dos caixas não enviados de ${u.unidadeNome}`}
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setUnidadeModalAberta(u)}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 text-xs font-semibold shadow-2xs transition cursor-pointer"
                          >
                            <span>Ver Detalhes</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL / DRAWER DE DETALHAMENTO DE DIAS DA UNIDADE */}
      {unidadeAtualModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in"
        >
          <div className="bg-white rounded-3xl border border-[#E5E8F0] shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95">
            {/* Topo do Modal */}
            <div className="p-5 border-b border-[#E5E8F0] flex items-center justify-between bg-linear-to-r from-blue-50/70 via-white to-indigo-50/50">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-indigo-600 text-white shadow-xs">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">
                    {unidadeAtualModal.unidadeNome}
                  </h3>
                  <p className="text-xs text-gray-500">
                    Histórico diário de conciliação de faturamento e envios de caixa
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => abrirModalRelatorioPdf(unidadeAtualModal.unidadeNome)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-blue-200 bg-white hover:bg-blue-50 text-[#2952F3] text-xs font-semibold shadow-2xs transition cursor-pointer"
                  title="Baixar Relatório PDF desta Unidade"
                >
                  <FileText className="w-3.5 h-3.5 text-[#2952F3]" />
                  <span className="hidden sm:inline">Relatório PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setUnidadeModalAberta(null)}
                  className="p-2 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition cursor-pointer"
                  title="Fechar"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Resumo Rápido da Unidade */}
            <div className="p-4 bg-gray-50 border-b border-[#E5E8F0] grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-white p-2.5 border border-[#E5E8F0] shadow-2xs">
                <span className="text-[10px] uppercase font-bold text-gray-500">Dias Faturados</span>
                <p className="text-sm font-extrabold text-gray-800 mt-0.5">
                  {unidadeAtualModal.totalDiasFaturados}
                </p>
              </div>
              <div className="rounded-xl bg-white p-2.5 border border-[#E5E8F0] shadow-2xs">
                <span className="text-[10px] uppercase font-bold text-emerald-600">Caixas Entregues</span>
                <p className="text-sm font-extrabold text-emerald-800 mt-0.5">
                  {unidadeAtualModal.totalCaixasEnviados}
                </p>
              </div>
              <div className="rounded-xl bg-white p-2.5 border border-rose-200 shadow-2xs bg-rose-50/50">
                <span className="text-[10px] uppercase font-bold text-rose-700">Caixas Não Enviados</span>
                <p className="text-sm font-extrabold text-rose-900 mt-0.5">
                  {unidadeAtualModal.totalCaixasDevendo}
                </p>
              </div>
            </div>

            {/* Informação sobre Duplicidades (se aplicável) */}
            {unidadeAtualModal.temDuplicidades && (
              <div className="mx-5 mt-4 p-3.5 rounded-2xl bg-indigo-50/90 border border-indigo-200/80 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-indigo-600 text-white shrink-0">
                    <SlidersHorizontal className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="font-bold text-indigo-950 block">
                      Unidade com Duplicidades / Múltiplas Divisões
                    </span>
                    <span className="text-indigo-800 text-[11px]">
                      {unidadeAtualModal.duplicidadeConfigurada?.modoEnvio === 'apenas_divisao' ? (
                        <>
                          Obrigatoriedade de caixa apenas para <strong>{unidadeAtualModal.duplicidadeConfigurada.divisaoNome || 'divisão principal'}</strong>.
                        </>
                      ) : (
                        <>
                          Todas as divisões que faturam geram obrigatoriedade de envio de caixa.
                        </>
                      )}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const uCanon = unidadeAtualModal.unidadeCanonico;
                    setUnidadeModalAberta(null);
                    abrirModalDuplicidades(uCanon);
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-white border border-indigo-300 text-indigo-700 hover:bg-indigo-100 font-bold text-xs shrink-0 cursor-pointer shadow-2xs transition"
                >
                  Configurar Duplicidade
                </button>
              </div>
            )}

            {/* Lista dos Dias da Unidade */}
            <div className="p-5 overflow-y-auto space-y-3 flex-1">
              {unidadeAtualModal.todosOsDias.length === 0 ? (
                <div className="py-8 text-center text-gray-400 text-xs">
                  Nenhum dia de faturamento registrado nesta competência.
                </div>
              ) : (
                unidadeAtualModal.todosOsDias.map((item) => {
                  const isAtrasado = item.status === 'em_atraso';
                  const isNoPrazo = item.status === 'no_prazo';
                  const isEnviado = item.status === 'enviado';
                  const isEmConferencia = item.status === 'em_conferencia';
                  const isNaoRecebido = item.status === 'nao_recebido';

                  return (
                    <div
                      key={item.dataFaturamento}
                      className={`p-3.5 rounded-2xl border transition-all ${
                        isAtrasado || isNaoRecebido
                          ? 'border-rose-300 bg-rose-50/40'
                          : isEmConferencia
                          ? 'border-indigo-200 bg-indigo-50/35'
                          : isNoPrazo
                          ? 'border-blue-200 bg-blue-50/30'
                          : 'border-emerald-200 bg-emerald-50/20'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-gray-900">
                              {formatarData(item.dataFaturamento)}
                            </span>
                            <span className="text-xs text-gray-500 font-medium">
                              ({obterDiaSemana(item.dataFaturamento)})
                            </span>
                            {isAtrasado && (
                              <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold">
                                {item.diasEmAtraso} {item.diasEmAtraso === 1 ? 'dia de atraso' : 'dias de atraso'}
                              </span>
                            )}
                            {isEmConferencia && (
                              <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                                {item.statusPendenteAmostras === 'conferido'
                                  ? 'Enviado — Conferido (Pronto p/ Lançar)'
                                  : item.statusPendenteAmostras === 'recebido'
                                  ? 'Enviado — Recebido na Matriz'
                                  : 'Enviado — Pendente na Matriz'}
                              </span>
                            )}
                            {isNaoRecebido && (
                              <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold">
                                Marcado como Não Recebido (A Resolver)
                              </span>
                            )}
                            {isNoPrazo && (
                              <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-semibold">
                                Prazo D+1 (até {formatarData(item.dataLimiteEnvio)})
                              </span>
                            )}
                            {isEnviado && (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                Caixa entregue {item.dataRecebimentoCaixa ? `em ${formatarData(item.dataRecebimentoCaixa)}` : ''}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600 pt-0.5">
                            <span>Total faturado: <strong className="text-gray-900">{formatMoney(item.valorFaturadoTotal)}</strong></span>
                            {item.valorDinheiro > 0 && (
                              <span className="text-amber-800 font-medium">
                                Dinheiro: {formatMoney(item.valorDinheiro)}
                              </span>
                            )}
                            {item.valorPix > 0 && (
                              <span className="text-teal-800">PIX: {formatMoney(item.valorPix)}</span>
                            )}
                            {(item.valorDebito > 0 || item.valorCredito > 0) && (
                              <span className="text-blue-800">
                                Cartões: {formatMoney(item.valorDebito + item.valorCredito)}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Ações contextuais conforme status */}
                        {isEmConferencia ? (
                          item.statusPendenteAmostras === 'conferido' &&
                          onLancarCaixaPendente &&
                          item.pendenteCaixaId ? (
                            <button
                              type="button"
                              onClick={() => {
                                onLancarCaixaPendente(item.pendenteCaixaId!);
                                setUnidadeModalAberta(null);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#2952F3] hover:bg-[#1F3C88] text-white text-xs font-semibold shadow-xs transition cursor-pointer self-start sm:self-center"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Lançar Caixa</span>
                            </button>
                          ) : onIrParaConferencia ? (
                            <button
                              type="button"
                              onClick={() => {
                                onIrParaConferencia(item.unidadeNome);
                                setUnidadeModalAberta(null);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-xs font-semibold shadow-2xs transition cursor-pointer self-start sm:self-center"
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                              <span>Ir para Conferência</span>
                            </button>
                          ) : null
                        ) : isNaoRecebido ? (
                          onIrParaResolver ? (
                            <button
                              type="button"
                              onClick={() => {
                                onIrParaResolver();
                                setUnidadeModalAberta(null);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-xs font-semibold shadow-2xs transition cursor-pointer self-start sm:self-center"
                            >
                              <AlertCircle className="w-3.5 h-3.5" />
                              <span>Ver em Caixas a Resolver</span>
                            </button>
                          ) : null
                        ) : (
                          !isEnviado &&
                          onLancarCaixa && (
                            <button
                              type="button"
                              onClick={() => {
                                onLancarCaixa(item.unidadeNome, item.dataFaturamento);
                                setUnidadeModalAberta(null);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition cursor-pointer self-start sm:self-center"
                              title="Lançar e conferir o caixa referente a este dia"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Lançar este Caixa</span>
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Rodapé do Modal */}
            <div className="p-4 border-t border-[#E5E8F0] bg-gray-50 flex items-center justify-between text-xs">
              <span className="text-gray-500">
                Prazos calculados automaticamente com tolerância para fins de semana.
              </span>
              <button
                type="button"
                onClick={() => setUnidadeModalAberta(null)}
                className="px-4 py-2 rounded-xl bg-white border border-[#E5E8F0] text-gray-700 font-semibold hover:bg-gray-100 transition cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CONFIGURAR DUPLICIDADES */}
      {modalDuplicidadesAberto && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in"
        >
          <div className="bg-white rounded-3xl border border-[#E5E8F0] shadow-2xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95">
            {/* Topo do Modal */}
            <div className="p-5 border-b border-[#E5E8F0] flex items-center justify-between bg-linear-to-r from-blue-900 via-indigo-900 to-slate-900 text-white shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-white/10 backdrop-blur-md text-amber-300 shadow-xs">
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white tracking-tight">
                    Configuração de Duplicidades e Envio de Caixas
                  </h3>
                  <p className="text-xs text-blue-200/80">
                    Escolha qual divisão ou atendente de cada unidade é responsável pelo envio do caixa à matriz.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalDuplicidadesAberto(false)}
                className="p-2 rounded-xl text-blue-200 hover:text-white hover:bg-white/10 transition cursor-pointer"
                title="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Barra de Filtro e Ação Rápida */}
            <div className="p-4 bg-gray-50 border-b border-[#E5E8F0] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shrink-0">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  value={buscaDuplicidades}
                  onChange={(e) => setBuscaDuplicidades(e.target.value)}
                  placeholder="Buscar unidade com duplicidades..."
                  className="w-full pl-9 pr-4 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <button
                type="button"
                onClick={handleAplicarPresetGeral}
                className="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-xs font-bold transition cursor-pointer shrink-0 inline-flex items-center gap-1.5"
                title="Define a divisão principal (Geral / Base) como a única pagadora em todas as unidades com 1 clique"
              >
                <Check className="w-3.5 h-3.5 text-indigo-600" />
                <span>Aplicar 1ª Divisão em Todas</span>
              </button>
            </div>

            {/* Conteúdo com Lista de Unidades com Duplicidades */}
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {todasUnidadesDuplicadas.length === 0 ? (
                <div className="py-12 text-center text-gray-500 text-xs">
                  <div className="flex flex-col items-center justify-center space-y-2">
                    <div className="p-3 rounded-full bg-blue-50 text-blue-600">
                      <SlidersHorizontal className="w-6 h-6" />
                    </div>
                    <p className="font-semibold text-gray-800">
                      Nenhuma unidade com divisões ou duplicidades detectada nesta competência.
                    </p>
                    <p className="text-gray-400 text-[11px] max-w-md">
                      As unidades operam com caixa único corporativo. Ao importar planilhas ou configurar divisões de atendentes em Faturamento, as unidades aparecerão aqui para escolha do responsável pelo envio.
                    </p>
                  </div>
                </div>
              ) : (
                todasUnidadesDuplicadas
                  .filter((u) => {
                    if (!buscaDuplicidades.trim()) return true;
                    const termo = buscaDuplicidades.toLowerCase().trim();
                    return (
                      u.unidadeNome.toLowerCase().includes(termo) ||
                      u.divisoes.some((d) => d.nome.toLowerCase().includes(termo))
                    );
                  })
                  .map((u) => {
                    const normChave = normalizarTexto(u.unidadeCanonico);
                    const regra = encontrarRegraDuplicidade(regrasRascunho, u.unidadeNome, u.unidadeCanonico);
                    const modoEnvio = regra?.modoEnvio || 'todas';
                    const divisaoSelecionadaId = regra?.divisaoId || u.divisoes[0]?.id;
                    const isFocada = unidadeFocoChave === normChave;

                    return (
                      <div
                        key={normChave}
                        className={`rounded-2xl border p-4.5 transition-all ${
                          isFocada
                            ? 'border-indigo-500 bg-indigo-50/20 ring-2 ring-indigo-500/20 shadow-md'
                            : 'border-gray-200 bg-white hover:border-indigo-200 shadow-2xs'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-gray-100">
                          <div className="flex items-center gap-2.5">
                            <div className="p-2 rounded-xl bg-indigo-50 text-indigo-700">
                              <Building2 className="w-4 h-4" />
                            </div>
                            <div>
                              <h4 className="font-bold text-gray-900 text-sm">
                                {u.unidadeNome}
                              </h4>
                              <p className="text-[11px] text-gray-500">
                                {u.divisoes.length} divisões/duplicidades identificadas
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {u.divisoes.map((d) => (
                              <span
                                key={d.id}
                                className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 text-[10px] font-medium"
                              >
                                {d.nome}
                                {d.faturamentoTotal !== undefined && d.faturamentoTotal > 0 ? (
                                  <span className="text-gray-400 ml-1">({formatMoney(d.faturamentoTotal)})</span>
                                ) : null}
                              </span>
                            ))}
                          </div>
                        </div>

                        {/* Opções de Modo de Envio */}
                        <div className="mt-3.5 space-y-3">
                          {/* Opção 1: Apenas uma divisão específica envia caixa */}
                          <div
                            onClick={() => {
                              const primeira = u.divisoes.find((d) => d.id === divisaoSelecionadaId) || u.divisoes[0];
                              handleAtualizarRegraUnidade(
                                u.unidadeCanonico,
                                u.unidadeNome,
                                'apenas_divisao',
                                primeira.id,
                                primeira.nome
                              );
                            }}
                            className={`p-3.5 rounded-xl border transition cursor-pointer ${
                              modoEnvio === 'apenas_divisao'
                                ? 'border-indigo-400 bg-indigo-50/40'
                                : 'border-gray-200 bg-gray-50/50 hover:bg-gray-50'
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              <input
                                type="radio"
                                id={`radio-apenas-${normChave}`}
                                name={`modo-envio-${normChave}`}
                                checked={modoEnvio === 'apenas_divisao'}
                                onChange={() => {
                                  const primeira = u.divisoes.find((d) => d.id === divisaoSelecionadaId) || u.divisoes[0];
                                  handleAtualizarRegraUnidade(
                                    u.unidadeCanonico,
                                    u.unidadeNome,
                                    'apenas_divisao',
                                    primeira.id,
                                    primeira.nome
                                  );
                                }}
                                className="mt-0.5 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                              />
                              <div className="flex-1">
                                <label
                                  htmlFor={`radio-apenas-${normChave}`}
                                  className="text-xs font-bold text-gray-900 cursor-pointer block"
                                >
                                  Apenas uma duplicidade/divisão manda caixa para a matriz
                                </label>
                                <p className="text-[11px] text-gray-500 mt-0.5">
                                  As outras divisões (ex: atendentes específicas) faturam normalmente, mas não geram obrigação nem pendência de caixa à matriz.
                                </p>

                                {/* Seleção de qual divisão envia */}
                                {modoEnvio === 'apenas_divisao' && (
                                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {u.divisoes.map((d) => {
                                      const isSel = divisaoSelecionadaId === d.id;
                                      return (
                                        <button
                                          key={d.id}
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleAtualizarRegraUnidade(
                                              u.unidadeCanonico,
                                              u.unidadeNome,
                                              'apenas_divisao',
                                              d.id,
                                              d.nome
                                            );
                                          }}
                                          className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                                            isSel
                                              ? 'border-indigo-600 bg-white shadow-xs text-indigo-950 font-bold'
                                              : 'border-gray-200 bg-white/70 hover:bg-white text-gray-700'
                                          }`}
                                        >
                                          <div className="flex items-center gap-2">
                                            <div
                                              className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                                                isSel
                                                  ? 'border-indigo-600 bg-indigo-600 text-white'
                                                  : 'border-gray-300'
                                              }`}
                                            >
                                              {isSel && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                                            </div>
                                            <span className="text-xs">{d.nome}</span>
                                          </div>
                                          {isSel && (
                                            <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-indigo-100 text-indigo-800">
                                              Envia Caixa
                                            </span>
                                          )}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Opção 2: Todas as divisões enviam caixa */}
                          <div
                            onClick={() => {
                              handleAtualizarRegraUnidade(
                                u.unidadeCanonico,
                                u.unidadeNome,
                                'todas'
                              );
                            }}
                            className={`p-3 rounded-xl border transition cursor-pointer ${
                              modoEnvio === 'todas'
                                ? 'border-amber-400 bg-amber-50/40'
                                : 'border-gray-200 bg-gray-50/50 hover:bg-gray-50'
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              <input
                                type="radio"
                                id={`radio-todas-${normChave}`}
                                name={`modo-envio-${normChave}`}
                                checked={modoEnvio === 'todas'}
                                onChange={() => {
                                  handleAtualizarRegraUnidade(
                                    u.unidadeCanonico,
                                    u.unidadeNome,
                                    'todas'
                                  );
                                }}
                                className="mt-0.5 text-amber-600 focus:ring-amber-500 cursor-pointer"
                              />
                              <div>
                                <label
                                  htmlFor={`radio-todas-${normChave}`}
                                  className="text-xs font-bold text-gray-900 cursor-pointer block"
                                >
                                  Todas as divisões enviam caixa individualmente
                                </label>
                                <p className="text-[11px] text-gray-500 mt-0.5">
                                  Cada divisão que registrar faturamento no dia deverá enviar um caixa correspondente à matriz.
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
              )}
            </div>

            {/* Rodapé com Botões de Ação */}
            <div className="p-4 border-t border-[#E5E8F0] bg-gray-50 flex items-center justify-between shrink-0">
              <span className="text-[11px] text-gray-500">
                As regras são salvas na nuvem e aplicadas imediatamente ao cálculo de conciliação.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalDuplicidadesAberto(false)}
                  className="px-4 py-2 rounded-xl bg-white border border-[#E5E8F0] text-gray-700 font-semibold hover:bg-gray-100 text-xs transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSalvarRegras}
                  disabled={salvandoDuplicidades}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition cursor-pointer shadow-md disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  {salvandoDuplicidades ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Salvando...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Salvar Configurações</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE RELATÓRIO PDF DE CAIXAS DEVIDOS */}
      <ModalRelatorioCaixasDevidosPdf
        aberto={modalPdfAberto}
        onFechar={() => setModalPdfAberto(false)}
        competencia={competenciaSelecionada}
        unidades={relatorio?.unidades || []}
        unidadeInicial={unidadeFocoPdf}
      />
    </div>
  );
}
