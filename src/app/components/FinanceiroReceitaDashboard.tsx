import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  BarChart3,
  Boxes,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  DollarSign,
  Filter,
  PieChart,
  QrCode,
  Receipt,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { CaixaDiarioItem, calcularTotalCaixa } from '../pages/app/FinanceiroReceita';
import { financeiroListarCaixasDiarios } from '../utils/financeiroApi';

interface FinanceiroReceitaDashboardProps {
  unidadeSelecionada?: string;
  unidadesDisponiveis?: string[];
}

const SESSION_DASH_DATA_INICIO = 'financeiro_receita_dash_data_inicio';
const SESSION_DASH_DATA_FIM = 'financeiro_receita_dash_data_fim';
const SESSION_DASH_DADOS_CARREGADOS = 'financeiro_receita_dash_dados_carregados';
const SESSION_DASH_UNIDADE = 'financeiro_receita_dash_unidade';
const SESSION_DASH_ITEMS_CACHE = 'financeiro_receita_dash_items_cache';

const formatMoney = (val: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

const formatPercent = (val: number, total: number) => {
  if (!total || total <= 0) return '0,0%';
  return `${((val / total) * 100).toFixed(1).replace('.', ',')}%`;
};

const formatDateShort = (iso: string) => {
  if (!iso) return '—';
  const parts = iso.split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}`;
  return iso;
};

export default function FinanceiroReceitaDashboard({
  unidadeSelecionada: unidadeInicial = 'Todas',
  unidadesDisponiveis = [],
}: FinanceiroReceitaDashboardProps) {
  const [dataInicio, setDataInicio] = useState(() => {
    try {
      return sessionStorage.getItem(SESSION_DASH_DATA_INICIO) || '';
    } catch {
      return '';
    }
  });

  const [dataFim, setDataFim] = useState(() => {
    try {
      return sessionStorage.getItem(SESSION_DASH_DATA_FIM) || '';
    } catch {
      return '';
    }
  });

  const [dadosCarregados, setDadosCarregados] = useState(() => {
    try {
      return sessionStorage.getItem(SESSION_DASH_DADOS_CARREGADOS) === 'true';
    } catch {
      return false;
    }
  });

  const [carregando, setCarregando] = useState(false);

  const [caixas, setCaixas] = useState<CaixaDiarioItem[]>(() => {
    try {
      const cached = sessionStorage.getItem(SESSION_DASH_ITEMS_CACHE);
      if (cached) return JSON.parse(cached);
    } catch {
      // fallback
    }
    return [];
  });

  const [filtroUnidade, setFiltroUnidade] = useState(() => {
    try {
      return sessionStorage.getItem(SESSION_DASH_UNIDADE) || unidadeInicial;
    } catch {
      return unidadeInicial;
    }
  });

  const [pontoHoverIndex, setPontoHoverIndex] = useState<number | null>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION_DASH_UNIDADE, filtroUnidade);
    } catch {
      // ignore
    }
  }, [filtroUnidade]);

  const carregarDados = async (dIni: string, dFim: string) => {
    setCarregando(true);
    setDadosCarregados(true);
    try {
      sessionStorage.setItem(SESSION_DASH_DATA_INICIO, dIni || '');
      sessionStorage.setItem(SESSION_DASH_DATA_FIM, dFim || '');
      sessionStorage.setItem(SESSION_DASH_DADOS_CARREGADOS, 'true');
    } catch {
      // ignore
    }

    try {
      const res = await financeiroListarCaixasDiarios(dIni, dFim);
      const lista = Array.isArray(res?.items) ? res.items : [];
      setCaixas(lista);
      try {
        sessionStorage.setItem(SESSION_DASH_ITEMS_CACHE, JSON.stringify(lista));
      } catch {
        // ignore
      }
    } catch (err) {
      console.error('Erro ao carregar dados do dashboard de receitas:', err);
      setCaixas([]);
    } finally {
      setCarregando(false);
    }
  };

  const handleFiltrar = () => {
    void carregarDados(dataInicio, dataFim);
  };

  const handleCarregarPeriodo = (dIni: string, dFim: string) => {
    setDataInicio(dIni);
    setDataFim(dFim);
    void carregarDados(dIni, dFim);
  };

  const limparFiltro = () => {
    setDataInicio('');
    setDataFim('');
    setDadosCarregados(false);
    setCaixas([]);
    try {
      sessionStorage.removeItem(SESSION_DASH_DATA_INICIO);
      sessionStorage.removeItem(SESSION_DASH_DATA_FIM);
      sessionStorage.removeItem(SESSION_DASH_DADOS_CARREGADOS);
      sessionStorage.removeItem(SESSION_DASH_ITEMS_CACHE);
    } catch {
      // ignore
    }
  };

  // Caixas filtrados por unidade
  const caixasFiltrados = useMemo(() => {
    if (!filtroUnidade || filtroUnidade === 'Todas') return caixas;
    return caixas.filter((c) => (c.unidadeNome || 'Matriz') === filtroUnidade);
  }, [caixas, filtroUnidade]);

  // Consolidação de métricas globais do período
  const metricas = useMemo(() => {
    let faturamentoTotal = 0;
    let totalDinheiroFaturado = 0;
    let totalDinheiroEnviado = 0;
    let totalPix = 0;
    let totalDebito = 0;
    let totalCredito = 0;
    let totalOutros = 0;
    let totalSaidas = 0;
    let caixasConferidos = 0;
    let caixasPendentesConferencia = 0;

    const porDataMap = new Map<
      string,
      {
        data: string;
        total: number;
        dinheiro: number;
        pix: number;
        cartao: number;
        saida: number;
        qtd: number;
      }
    >();

    const porUnidadeMap = new Map<
      string,
      {
        unidade: string;
        total: number;
        dinheiro: number;
        pix: number;
        cartoes: number;
        outros: number;
        saidas: number;
        qtdCaixas: number;
      }
    >();

    for (const c of caixasFiltrados) {
      const valorTotal = calcularTotalCaixa(c);
      faturamentoTotal += valorTotal;

      const dFat = Number(c.valorDinheiro) || 0;
      const dEnv = Number(c.valorEnvioCaixa) || 0;
      const pix = Number(c.valorPix) || 0;
      const deb = Number(c.valorDebito) || 0;
      const cred = Number(c.valorCredito) || 0;
      const out = Number(c.valorOutros) || 0;
      const saida = Number(c.valorSaida) || 0;

      totalDinheiroFaturado += dFat;
      totalDinheiroEnviado += dEnv > 0 ? dEnv : dFat;
      totalPix += pix;
      totalDebito += deb;
      totalCredito += cred;
      totalOutros += out;
      totalSaidas += saida;

      if (c.status === 'conferido') {
        caixasConferidos++;
      } else {
        caixasPendentesConferencia++;
      }

      // Agrupamento por Data
      const dt = c.dataCaixa || 'Sem data';
      if (!porDataMap.has(dt)) {
        porDataMap.set(dt, {
          data: dt,
          total: 0,
          dinheiro: 0,
          pix: 0,
          cartao: 0,
          saida: 0,
          qtd: 0,
        });
      }
      const dataObj = porDataMap.get(dt)!;
      dataObj.total += valorTotal;
      dataObj.dinheiro += dEnv > 0 ? dEnv : dFat;
      dataObj.pix += pix;
      dataObj.cartao += deb + cred;
      dataObj.saida += saida;
      dataObj.qtd += 1;

      // Agrupamento por Unidade
      const uNome = c.unidadeNome || 'Matriz';
      if (!porUnidadeMap.has(uNome)) {
        porUnidadeMap.set(uNome, {
          unidade: uNome,
          total: 0,
          dinheiro: 0,
          pix: 0,
          cartoes: 0,
          outros: 0,
          saidas: 0,
          qtdCaixas: 0,
        });
      }
      const uObj = porUnidadeMap.get(uNome)!;
      uObj.total += valorTotal;
      uObj.dinheiro += dEnv > 0 ? dEnv : dFat;
      uObj.pix += pix;
      uObj.cartoes += deb + cred;
      uObj.outros += out;
      uObj.saidas += saida;
      uObj.qtdCaixas += 1;
    }

    const totalCartoes = totalDebito + totalCredito;
    const totalMeiosBruto = totalDinheiroEnviado + totalPix + totalCartoes + totalOutros;

    // Ordenação cronológica por data
    const evolucaoDiaria = Array.from(porDataMap.values()).sort((a, b) =>
      a.data.localeCompare(b.data)
    );

    // Ranking de unidades por faturamento decrescente
    const rankingUnidades = Array.from(porUnidadeMap.values()).sort(
      (a, b) => b.total - a.total
    );

    const ticketMedio = caixasFiltrados.length > 0 ? faturamentoTotal / caixasFiltrados.length : 0;

    return {
      faturamentoTotal,
      totalDinheiroFaturado,
      totalDinheiroEnviado,
      totalPix,
      totalDebito,
      totalCredito,
      totalCartoes,
      totalOutros,
      totalSaidas,
      totalMeiosBruto,
      caixasConferidos,
      caixasPendentesConferencia,
      totalCaixas: caixasFiltrados.length,
      ticketMedio,
      evolucaoDiaria,
      rankingUnidades,
    };
  }, [caixasFiltrados]);

  // Cálculos para o gráfico SVG de evolução diária
  const maxValorDiario = Math.max(
    ...metricas.evolucaoDiaria.map((d) => d.total),
    100
  );
  const svgWidth = 800;
  const svgHeight = 220;
  const paddingX = 40;
  const paddingY = 30;

  const pontosGrafico = metricas.evolucaoDiaria.map((item, idx) => {
    const totalPontos = metricas.evolucaoDiaria.length;
    const x =
      totalPontos <= 1
        ? svgWidth / 2
        : paddingX + (idx / (totalPontos - 1)) * (svgWidth - paddingX * 2);
    const y =
      svgHeight -
      paddingY -
      (item.total / maxValorDiario) * (svgHeight - paddingY * 2);
    return { ...item, x, y };
  });

  const pathD =
    pontosGrafico.length > 0
      ? pontosGrafico.reduce(
          (acc, p, idx) =>
            idx === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`,
          ''
        )
      : '';

  const areaD =
    pontosGrafico.length > 0
      ? `${pathD} L ${pontosGrafico[pontosGrafico.length - 1].x} ${
          svgHeight - paddingY
        } L ${pontosGrafico[0].x} ${svgHeight - paddingY} Z`
      : '';

  return (
    <div className="space-y-6">
      {/* FILTRO DEDICADO E INDEPENDENTE DO DASHBOARD */}
      <div className="rounded-2xl border border-[#E5E8F0] bg-white p-4 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-gray-700">
              <Calendar className="w-4 h-4 text-[#2952F3]" />
              <span>Intervalo de Datas (Dashboard):</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-[#F8FAFC] border border-[#E5E8F0] rounded-xl px-3 py-1.5 focus-within:border-[#2952F3] focus-within:ring-2 focus-within:ring-[#2952F3]/20 transition">
                <span className="text-xs text-gray-500 font-medium whitespace-nowrap">Data Início:</span>
                <input
                  type="date"
                  aria-label="Data Início Dashboard"
                  value={dataInicio}
                  onChange={(e) => setDataInicio(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-gray-800 focus:outline-none cursor-pointer"
                />
              </div>

              <span className="text-gray-400 text-xs font-medium">até</span>

              <div className="flex items-center gap-1.5 bg-[#F8FAFC] border border-[#E5E8F0] rounded-xl px-3 py-1.5 focus-within:border-[#2952F3] focus-within:ring-2 focus-within:ring-[#2952F3]/20 transition">
                <span className="text-xs text-gray-500 font-medium whitespace-nowrap">Data Fim:</span>
                <input
                  type="date"
                  aria-label="Data Fim Dashboard"
                  value={dataFim}
                  onChange={(e) => setDataFim(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-gray-800 focus:outline-none cursor-pointer"
                />
              </div>

              <button
                type="button"
                onClick={handleFiltrar}
                disabled={carregando}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2952F3] text-white text-xs font-semibold hover:bg-[#1F3C88] shadow-xs transition cursor-pointer disabled:opacity-60"
              >
                <Filter className="w-3.5 h-3.5" />
                {carregando ? 'Carregando...' : 'Filtrar Intervalo'}
              </button>

              {dadosCarregados || dataInicio || dataFim ? (
                <button
                  type="button"
                  onClick={limparFiltro}
                  className="px-2.5 py-1.5 text-xs text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-xl transition cursor-pointer"
                  title="Limpar filtro de data do dashboard"
                >
                  Limpar intervalo
                </button>
              ) : null}
            </div>
          </div>

          {/* Atalhos Rápidos para o Dashboard */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-gray-400 text-[11px] font-medium mr-1">Atalhos:</span>
            <button
              type="button"
              onClick={() => {
                const hoje = new Date().toISOString().slice(0, 10);
                handleCarregarPeriodo(hoje, hoje);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#F5F7FB] text-gray-700 hover:bg-blue-50 hover:text-[#2952F3] border border-[#E5E8F0] font-medium transition cursor-pointer"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() => {
                const d = new Date();
                d.setDate(d.getDate() - 7);
                const ini = d.toISOString().slice(0, 10);
                const fim = new Date().toISOString().slice(0, 10);
                handleCarregarPeriodo(ini, fim);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#F5F7FB] text-gray-700 hover:bg-blue-50 hover:text-[#2952F3] border border-[#E5E8F0] font-medium transition cursor-pointer"
            >
              Últimos 7 dias
            </button>
            <button
              type="button"
              onClick={() => {
                const d = new Date();
                d.setDate(d.getDate() - 30);
                const ini = d.toISOString().slice(0, 10);
                const fim = new Date().toISOString().slice(0, 10);
                handleCarregarPeriodo(ini, fim);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#F5F7FB] text-gray-700 hover:bg-blue-50 hover:text-[#2952F3] border border-[#E5E8F0] font-medium transition cursor-pointer"
            >
              Últimos 30 dias
            </button>
            <button
              type="button"
              onClick={() => {
                const agora = new Date();
                const primeiroDia = new Date(agora.getFullYear(), agora.getMonth(), 1)
                  .toISOString()
                  .slice(0, 10);
                const hoje = agora.toISOString().slice(0, 10);
                handleCarregarPeriodo(primeiroDia, hoje);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#F5F7FB] text-gray-700 hover:bg-blue-50 hover:text-[#2952F3] border border-[#E5E8F0] font-medium transition cursor-pointer"
            >
              Mês Atual
            </button>
          </div>
        </div>
      </div>

      {/* Modal de Carregamento de Intervalo de Datas (Dashboard) */}
      {carregando && (
        <div
          data-testid="loading-dashboard-intervalo"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-label="Carregando dados do dashboard"
        >
          <div className="bg-white rounded-3xl border border-[#E5E8F0] shadow-2xl p-6 sm:p-8 max-w-md w-full text-center space-y-6 transform scale-100 animate-in zoom-in-95 duration-200">
            {/* Ícone com pulso e anel animado */}
            <div className="relative mx-auto flex items-center justify-center w-20 h-20 rounded-3xl bg-linear-to-tr from-[#2952F3] via-[#3B82F6] to-[#60A5FA] text-white shadow-xl shadow-blue-500/25">
              <BarChart3 className="w-10 h-10 animate-pulse" />
              <div className="absolute -top-1.5 -right-1.5 flex h-5 w-5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-5 w-5 bg-emerald-500 border-2 border-white items-center justify-center text-[9px] font-bold text-white">
                  <Calendar className="w-2.5 h-2.5 text-white" />
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-center gap-2">
                <h3 className="text-lg font-bold text-gray-900">
                  Carregando Indicadores do Dashboard...
                </h3>
                <RefreshCw className="w-4 h-4 text-[#2952F3] animate-spin" />
              </div>
              <p className="text-xs text-gray-500 max-w-xs mx-auto leading-relaxed">
                {dataInicio && dataFim
                  ? `Processando faturamento, evolução diária e ranking de unidades de ${formatDateShort(dataInicio)} até ${formatDateShort(dataFim)}...`
                  : 'Sincronizando métricas, indicadores e gráficos de receita...'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Se não carregou ainda o dashboard, exibe tela de orientação com atalhos */}
      {!dadosCarregados && caixas.length === 0 ? (
        <div className="rounded-3xl border border-[#E5E8F0] bg-white p-12 text-center shadow-sm space-y-4">
          <div className="mx-auto w-16 h-16 rounded-3xl bg-blue-50 text-[#2952F3] flex items-center justify-center shadow-xs">
            <BarChart3 className="w-8 h-8" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h3 className="text-lg font-bold text-gray-900">Dashboard de Receitas</h3>
            <p className="text-xs text-gray-500">
              Selecione um intervalo de datas acima ou utilize os atalhos rápidos para carregar os indicadores gerenciais, gráficos de evolução e ranking das unidades.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                const agora = new Date();
                const primeiroDia = new Date(agora.getFullYear(), agora.getMonth(), 1)
                  .toISOString()
                  .slice(0, 10);
                const hoje = agora.toISOString().slice(0, 10);
                handleCarregarPeriodo(primeiroDia, hoje);
              }}
              className="px-4 py-2 rounded-xl bg-[#2952F3] text-white text-xs font-semibold hover:bg-[#1F3C88] transition shadow-xs cursor-pointer"
            >
              Carregar Mês Atual
            </button>
            <button
              type="button"
              onClick={() => {
                const d = new Date();
                d.setDate(d.getDate() - 7);
                const ini = d.toISOString().slice(0, 10);
                const fim = new Date().toISOString().slice(0, 10);
                handleCarregarPeriodo(ini, fim);
              }}
              className="px-4 py-2 rounded-xl bg-white border border-[#E5E8F0] text-gray-700 text-xs font-semibold hover:bg-blue-50 hover:text-[#2952F3] transition cursor-pointer"
            >
              Últimos 7 dias
            </button>
            <button
              type="button"
              onClick={() => {
                const d = new Date();
                d.setDate(d.getDate() - 30);
                const ini = d.toISOString().slice(0, 10);
                const fim = new Date().toISOString().slice(0, 10);
                handleCarregarPeriodo(ini, fim);
              }}
              className="px-4 py-2 rounded-xl bg-white border border-[#E5E8F0] text-gray-700 text-xs font-semibold hover:bg-blue-50 hover:text-[#2952F3] transition cursor-pointer"
            >
              Últimos 30 dias
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* SEÇÃO 1: Cards Principais de Indicadores (KPIs) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Card 1: Faturamento Total Líquido */}
            <div className="rounded-3xl border border-[#E5E8F0] bg-linear-to-br from-[#1E3A8A] via-[#2952F3] to-[#4F73FF] p-5 text-white shadow-md relative overflow-hidden">
              <div className="absolute right-0 top-0 translate-x-3 -translate-y-3 opacity-10 pointer-events-none">
                <Wallet className="w-32 h-32" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-blue-100">
                  Receita Líquida do Período
                </span>
                <span className="p-2 rounded-2xl bg-white/15 text-white backdrop-blur-xs">
                  <DollarSign className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-3">
                <h3 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                  {formatMoney(metricas.faturamentoTotal)}
                </h3>
                <p className="text-xs text-blue-100 mt-1 flex items-center gap-1.5">
                  <Boxes className="w-3.5 h-3.5" />
                  <span>
                    {metricas.totalCaixas} {metricas.totalCaixas === 1 ? 'caixa registrado' : 'caixas registrados'}
                  </span>
                </p>
              </div>
            </div>

            {/* Card 2: Total em PIX */}
            <div className="rounded-3xl border border-[#E5E8F0] bg-white p-5 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Recebimentos via PIX
                </span>
                <span className="p-2 rounded-2xl bg-teal-50 text-teal-600">
                  <QrCode className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-3">
                <h3 className="text-2xl font-bold text-gray-900">
                  {formatMoney(metricas.totalPix)}
                </h3>
                <div className="flex items-center justify-between mt-1 text-xs text-gray-500">
                  <span>Participação:</span>
                  <strong className="text-teal-700 font-bold">
                    {formatPercent(metricas.totalPix, metricas.totalMeiosBruto)}
                  </strong>
                </div>
              </div>
              <div className="w-full bg-gray-100 h-1.5 rounded-full mt-3 overflow-hidden">
                <div
                  className="bg-teal-500 h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${
                      metricas.totalMeiosBruto > 0
                        ? (metricas.totalPix / metricas.totalMeiosBruto) * 100
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>

            {/* Card 3: Cartões (Débito + Crédito) */}
            <div className="rounded-3xl border border-[#E5E8F0] bg-white p-5 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Cartões (Débito e Crédito)
                </span>
                <span className="p-2 rounded-2xl bg-purple-50 text-purple-600">
                  <CreditCard className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-3">
                <h3 className="text-2xl font-bold text-gray-900">
                  {formatMoney(metricas.totalCartoes)}
                </h3>
                <div className="flex items-center justify-between mt-1 text-xs text-gray-500">
                  <span>Débito: {formatMoney(metricas.totalDebito)}</span>
                  <span>Crédito: {formatMoney(metricas.totalCredito)}</span>
                </div>
              </div>
              <div className="w-full bg-gray-100 h-1.5 rounded-full mt-3 overflow-hidden">
                <div
                  className="bg-purple-500 h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${
                      metricas.totalMeiosBruto > 0
                        ? (metricas.totalCartoes / metricas.totalMeiosBruto) * 100
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>

            {/* Card 4: Dinheiro em Espécie e Saídas */}
            <div className="rounded-3xl border border-[#E5E8F0] bg-white p-5 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Dinheiro & Saídas
                </span>
                <span className="p-2 rounded-2xl bg-amber-50 text-amber-600">
                  <Banknote className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-3">
                <h3 className="text-2xl font-bold text-gray-900">
                  {formatMoney(metricas.totalDinheiroEnviado)}
                </h3>
                <div className="flex items-center justify-between mt-1 text-xs text-gray-500">
                  <span>Saídas/Despesas:</span>
                  <strong className="text-rose-600 font-semibold">
                    -{formatMoney(metricas.totalSaidas)}
                  </strong>
                </div>
              </div>
              <div className="w-full bg-gray-100 h-1.5 rounded-full mt-3 overflow-hidden">
                <div
                  className="bg-amber-500 h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${
                      metricas.totalMeiosBruto > 0
                        ? (metricas.totalDinheiroEnviado / metricas.totalMeiosBruto) * 100
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          </div>

          {/* SEÇÃO 2: Gráfico de Evolução Diária + Distribuição por Meio de Pagamento */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Gráfico de Linha / Área: Evolução do Faturamento Diário */}
            <div className="lg:col-span-2 rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                    <TrendingUp className="w-5 h-5 text-[#2952F3]" />
                    Evolução Diária da Receita
                  </h3>
                  <p className="text-xs text-gray-500">
                    Faturamento diário apurado dos caixas no período selecionado
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-xs text-gray-400">Média Diária por Caixa:</span>
                  <p className="text-sm font-bold text-emerald-600">
                    {formatMoney(metricas.ticketMedio)}
                  </p>
                </div>
              </div>

              {metricas.evolucaoDiaria.length === 0 ? (
                <div className="h-48 flex items-center justify-center text-gray-400 text-xs">
                  Nenhum dado diário registrado no período selecionado.
                </div>
              ) : (
                <div className="relative">
                  <svg
                    viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                    className="w-full h-56 overflow-visible"
                  >
                    <defs>
                      <linearGradient id="areaGradientDash" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#2952F3" stopOpacity="0.25" />
                        <stop offset="100%" stopColor="#2952F3" stopOpacity="0.0" />
                      </linearGradient>
                    </defs>

                    {/* Linhas de Grade de Fundo */}
                    {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                      const y =
                        paddingY + (1 - ratio) * (svgHeight - paddingY * 2);
                      const valorLinha = maxValorDiario * ratio;
                      return (
                        <g key={ratio}>
                          <line
                            x1={paddingX}
                            y1={y}
                            x2={svgWidth - paddingX}
                            y2={y}
                            stroke="#F1F3F9"
                            strokeDasharray="3 3"
                          />
                          <text
                            x={paddingX - 6}
                            y={y + 3}
                            fontSize="9"
                            fill="#94A3B8"
                            textAnchor="end"
                          >
                            {formatMoney(valorLinha).replace(',00', '')}
                          </text>
                        </g>
                      );
                    })}

                    {/* Área preenchida */}
                    {areaD ? <path d={areaD} fill="url(#areaGradientDash)" /> : null}

                    {/* Linha principal da curva */}
                    {pathD ? (
                      <path
                        d={pathD}
                        fill="none"
                        stroke="#2952F3"
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    ) : null}

                    {/* Pontos Interativos */}
                    {pontosGrafico.map((pt, i) => (
                      <g key={pt.data}>
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={pontoHoverIndex === i ? '6' : '4'}
                          fill="#FFFFFF"
                          stroke="#2952F3"
                          strokeWidth={pontoHoverIndex === i ? '3' : '2'}
                          className="transition-all duration-150 cursor-pointer"
                          onMouseEnter={() => setPontoHoverIndex(i)}
                          onMouseLeave={() => setPontoHoverIndex(null)}
                        />
                        {/* Rótulo de Data no Eixo X */}
                        <text
                          x={pt.x}
                          y={svgHeight - 8}
                          fontSize="9"
                          fill="#64748B"
                          textAnchor="middle"
                        >
                          {formatDateShort(pt.data)}
                        </text>
                      </g>
                    ))}
                  </svg>

                  {/* Tooltip ao passar o mouse */}
                  {pontoHoverIndex !== null && pontosGrafico[pontoHoverIndex] ? (
                    <div
                      className="absolute bg-gray-900 text-white p-2.5 rounded-xl text-xs shadow-xl pointer-events-none transform -translate-x-1/2 -translate-y-full z-10 space-y-1"
                      style={{
                        left: `${(pontosGrafico[pontoHoverIndex].x / svgWidth) * 100}%`,
                        top: `${(pontosGrafico[pontoHoverIndex].y / svgHeight) * 100}%`,
                      }}
                    >
                      <p className="font-bold border-b border-gray-700 pb-1">
                        {formatDateShort(pontosGrafico[pontoHoverIndex].data)}
                      </p>
                      <p className="text-emerald-400 font-semibold">
                        Total: {formatMoney(pontosGrafico[pontoHoverIndex].total)}
                      </p>
                      <div className="text-[10px] text-gray-300 space-y-0.5 pt-0.5">
                        <p>PIX: {formatMoney(pontosGrafico[pontoHoverIndex].pix)}</p>
                        <p>Cartão: {formatMoney(pontosGrafico[pontoHoverIndex].cartao)}</p>
                        <p>Espécie: {formatMoney(pontosGrafico[pontoHoverIndex].dinheiro)}</p>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            {/* Distribuição por Meio de Pagamento */}
            <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm flex flex-col justify-between space-y-4">
              <div>
                <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <PieChart className="w-5 h-5 text-purple-600" />
                  Meios de Pagamento
                </h3>
                <p className="text-xs text-gray-500">
                  Composição das entradas financeiras
                </p>
              </div>

              <div className="space-y-3.5">
                {/* PIX */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-gray-700 flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-teal-500" />
                      PIX
                    </span>
                    <span className="font-bold text-gray-900">
                      {formatMoney(metricas.totalPix)}{' '}
                      <span className="text-gray-400 font-normal">
                        ({formatPercent(metricas.totalPix, metricas.totalMeiosBruto)})
                      </span>
                    </span>
                  </div>
                  <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-teal-500 h-full rounded-full"
                      style={{
                        width: `${
                          metricas.totalMeiosBruto > 0
                            ? (metricas.totalPix / metricas.totalMeiosBruto) * 100
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>

                {/* Cartão de Crédito */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-gray-700 flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-purple-500" />
                      Cartão de Crédito
                    </span>
                    <span className="font-bold text-gray-900">
                      {formatMoney(metricas.totalCredito)}{' '}
                      <span className="text-gray-400 font-normal">
                        ({formatPercent(metricas.totalCredito, metricas.totalMeiosBruto)})
                      </span>
                    </span>
                  </div>
                  <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-purple-500 h-full rounded-full"
                      style={{
                        width: `${
                          metricas.totalMeiosBruto > 0
                            ? (metricas.totalCredito / metricas.totalMeiosBruto) * 100
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>

                {/* Cartão de Débito */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-gray-700 flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                      Cartão de Débito
                    </span>
                    <span className="font-bold text-gray-900">
                      {formatMoney(metricas.totalDebito)}{' '}
                      <span className="text-gray-400 font-normal">
                        ({formatPercent(metricas.totalDebito, metricas.totalMeiosBruto)})
                      </span>
                    </span>
                  </div>
                  <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-blue-500 h-full rounded-full"
                      style={{
                        width: `${
                          metricas.totalMeiosBruto > 0
                            ? (metricas.totalDebito / metricas.totalMeiosBruto) * 100
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>

                {/* Dinheiro / Espécie */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-gray-700 flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                      Espécie (Dinheiro)
                    </span>
                    <span className="font-bold text-gray-900">
                      {formatMoney(metricas.totalDinheiroEnviado)}{' '}
                      <span className="text-gray-400 font-normal">
                        ({formatPercent(metricas.totalDinheiroEnviado, metricas.totalMeiosBruto)})
                      </span>
                    </span>
                  </div>
                  <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-amber-500 h-full rounded-full"
                      style={{
                        width: `${
                          metricas.totalMeiosBruto > 0
                            ? (metricas.totalDinheiroEnviado / metricas.totalMeiosBruto) * 100
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>

                {/* Outros / Convênios */}
                {metricas.totalOutros > 0 ? (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-gray-700 flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-gray-500" />
                        Outros / Convênios
                      </span>
                      <span className="font-bold text-gray-900">
                        {formatMoney(metricas.totalOutros)}{' '}
                        <span className="text-gray-400 font-normal">
                          ({formatPercent(metricas.totalOutros, metricas.totalMeiosBruto)})
                        </span>
                      </span>
                    </div>
                    <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-gray-500 h-full rounded-full"
                        style={{
                          width: `${
                            metricas.totalMeiosBruto > 0
                              ? (metricas.totalOutros / metricas.totalMeiosBruto) * 100
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="p-3 bg-gray-50 rounded-2xl text-xs text-gray-600 flex items-center justify-between">
                <span>Total Bruto das Formas:</span>
                <strong className="font-bold text-gray-900">
                  {formatMoney(metricas.totalMeiosBruto)}
                </strong>
              </div>
            </div>
          </div>

          {/* SEÇÃO 3: Ranking e Desempenho por Unidade */}
          <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-[#2952F3]" />
                  Desempenho e Ranking por Unidade
                </h3>
                <p className="text-xs text-gray-500">
                  Comparativo de arrecadação, volume de caixas e saídas por filial
                </p>
              </div>
              <span className="text-xs font-semibold text-gray-600 bg-[#F5F7FB] px-3 py-1.5 rounded-xl border border-[#E5E8F0]">
                {metricas.rankingUnidades.length} {metricas.rankingUnidades.length === 1 ? 'unidade ativa' : 'unidades ativas'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E5E8F0] text-xs font-semibold text-gray-500 uppercase tracking-wider bg-[#F8FAFC]">
                    <th className="py-3 px-4 rounded-l-xl">Unidade</th>
                    <th className="py-3 px-4 text-center">Caixas</th>
                    <th className="py-3 px-4">Dinheiro / Espécie</th>
                    <th className="py-3 px-4">PIX</th>
                    <th className="py-3 px-4">Cartões</th>
                    <th className="py-3 px-4 text-rose-700">Saídas</th>
                    <th className="py-3 px-4 font-bold text-emerald-700">Receita Líquida</th>
                    <th className="py-3 px-4 text-right rounded-r-xl">% Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E8F0]">
                  {metricas.rankingUnidades.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-gray-400 text-xs">
                        Nenhuma unidade com caixas registrados no período.
                      </td>
                    </tr>
                  ) : (
                    metricas.rankingUnidades.map((u, index) => {
                      const perc = metricas.faturamentoTotal > 0
                        ? (u.total / metricas.faturamentoTotal) * 100
                        : 0;

                      return (
                        <tr key={u.unidade} className="hover:bg-[#F8FAFF] transition">
                          <td className="py-3.5 px-4 font-bold text-gray-900">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                                  index === 0
                                    ? 'bg-amber-100 text-amber-800'
                                    : index === 1
                                    ? 'bg-slate-200 text-slate-800'
                                    : index === 2
                                    ? 'bg-orange-100 text-orange-800'
                                    : 'bg-gray-100 text-gray-600'
                                }`}
                              >
                                {index + 1}º
                              </span>
                              <span>{u.unidade}</span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-800 border border-blue-200">
                              {u.qtdCaixas}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-gray-700">
                            {formatMoney(u.dinheiro)}
                          </td>
                          <td className="py-3.5 px-4 text-teal-700 font-medium">
                            {formatMoney(u.pix)}
                          </td>
                          <td className="py-3.5 px-4 text-purple-700 font-medium">
                            {formatMoney(u.cartoes)}
                          </td>
                          <td className="py-3.5 px-4 text-rose-600 font-medium">
                            {u.saidas > 0 ? `-${formatMoney(u.saidas)}` : 'R$ 0,00'}
                          </td>
                          <td className="py-3.5 px-4 font-bold text-emerald-600">
                            {formatMoney(u.total)}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <div className="w-16 bg-gray-100 h-2 rounded-full overflow-hidden hidden sm:block">
                                <div
                                  className="bg-[#2952F3] h-full rounded-full"
                                  style={{ width: `${Math.min(100, Math.max(0, perc))}%` }}
                                />
                              </div>
                              <span className="text-xs font-bold text-gray-800 min-w-10 text-right">
                                {perc.toFixed(1).replace('.', ',')}%
                              </span>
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
        </>
      )}
    </div>
  );
}
