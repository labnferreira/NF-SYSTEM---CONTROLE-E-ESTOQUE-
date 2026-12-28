import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRightLeft,
  ArrowUpRight,
  Award,
  BarChart3,
  Building2,
  Calendar,
  CalendarRange,
  Check,
  CreditCard,
  DollarSign,
  Filter,
  PieChart as PieChartIcon,
  Receipt,
  RotateCcw,
  Search,
  Sparkles,
  Tag,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { FinanceiroCatalogos, FinanceiroDespesa } from '../utils/financeiroApi';
import type { DashboardFinanceiroConfig } from '../types/financeiroDashboard';
import {
  criarConfigPadraoDashboard,
  despesaCorrespondeFiltroCusto,
  OPCOES_FILTRO_CUSTO_ESPECIAL,
} from '../utils/financeiroIndicadoresEngine';
import { normalizarNomeUnidade, deduplicarUnidades } from '../utils/unidadesOficiais';
import { extrairDataDespesa, unificarDespesasRepetidas } from '../utils/financeiroDeduplicacao';

export interface FinanceiroDashboardFiltros {
  dataInicio?: string;
  dataFim?: string;
  unidade?: string;
  tipo?: string;
  custo?: string;
  fonteFinanceira?: string;
  formaPagamento?: string;
  buscaTexto?: string;
}

interface FinanceiroDespesasDashboardViewProps {
  despesas: FinanceiroDespesa[];
  unidadesOptions?: string[];
  catalogos?: FinanceiroCatalogos;
  dashboardConfig?: DashboardFinanceiroConfig;
  filtrosIniciais?: FinanceiroDashboardFiltros;
  onFiltrosChange?: (filtros: FinanceiroDashboardFiltros) => void;
  onNovaDespesa?: () => void;
  onExportarPlanilha?: () => void;
}

const PALETA_CORES = [
  '#2563EB', // Blue
  '#7C3AED', // Violet
  '#059669', // Emerald
  '#D97706', // Amber
  '#DC2626', // Red
  '#0891B2', // Cyan
  '#4F46E5', // Indigo
  '#DB2777', // Pink
  '#EA580C', // Orange
  '#16A34A', // Green
  '#9333EA', // Purple
  '#475569', // Slate
];

const formatMoney = (val?: number | null) => {
  if (val == null || Number.isNaN(val)) return 'R$ 0,00';
  return Number(val).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
};

const formatPercent = (val: number, total: number) => {
  if (!total || total <= 0) return '0,0%';
  return `${((val / total) * 100).toFixed(1).replace('.', ',')}%`;
};

const normalizeText = (value?: string | null) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export default function FinanceiroDespesasDashboardView({
  despesas,
  unidadesOptions = [],
  catalogos,
  dashboardConfig,
  filtrosIniciais,
  onFiltrosChange,
  onNovaDespesa,
  onExportarPlanilha,
}: FinanceiroDespesasDashboardViewProps) {
  const anoAtual = new Date().getFullYear();

  // Filtros - sincronizados com filtrosIniciais (se fornecido) ou sem restrição por padrão
  const [dataInicio, setDataInicio] = useState<string>(() => filtrosIniciais?.dataInicio || '');
  const [dataFim, setDataFim] = useState<string>(() => filtrosIniciais?.dataFim || '');
  const [atalhoAtivo, setAtalhoAtivo] = useState<string | null>(null);
  const [unidadeFiltro, setUnidadeFiltro] = useState<string>(() =>
    filtrosIniciais?.unidade ? filtrosIniciais.unidade : 'TODAS',
  );
  const [tipoFiltro, setTipoFiltro] = useState<string>(() =>
    filtrosIniciais?.tipo ? filtrosIniciais.tipo : 'TODOS',
  );
  const [custoFiltro, setCustoFiltro] = useState<string>(() =>
    filtrosIniciais?.custo ? filtrosIniciais.custo : 'TODOS',
  );
  const [fonteFiltro, setFonteFiltro] = useState<string>(() =>
    filtrosIniciais?.fonteFinanceira ? filtrosIniciais.fonteFinanceira : 'TODAS',
  );
  const [formaPagamentoFiltro, setFormaPagamentoFiltro] = useState<string>(() =>
    filtrosIniciais?.formaPagamento ? filtrosIniciais.formaPagamento : 'TODAS',
  );
  const [buscaTexto, setBuscaTexto] = useState<string>(() => filtrosIniciais?.buscaTexto || '');

  // Sincroniza estados de filtro caso receba atualizações externas
  useEffect(() => {
    if (!filtrosIniciais) return;
    if (filtrosIniciais.dataInicio !== undefined) setDataInicio(filtrosIniciais.dataInicio);
    if (filtrosIniciais.dataFim !== undefined) setDataFim(filtrosIniciais.dataFim);
    if (filtrosIniciais.unidade !== undefined) setUnidadeFiltro(filtrosIniciais.unidade || 'TODAS');
    if (filtrosIniciais.tipo !== undefined) setTipoFiltro(filtrosIniciais.tipo || 'TODOS');
    if (filtrosIniciais.custo !== undefined) setCustoFiltro(filtrosIniciais.custo || 'TODOS');
    if (filtrosIniciais.fonteFinanceira !== undefined) setFonteFiltro(filtrosIniciais.fonteFinanceira || 'TODAS');
    if (filtrosIniciais.formaPagamento !== undefined) setFormaPagamentoFiltro(filtrosIniciais.formaPagamento || 'TODAS');
    if (filtrosIniciais.buscaTexto !== undefined) setBuscaTexto(filtrosIniciais.buscaTexto);
  }, [
    filtrosIniciais?.dataInicio,
    filtrosIniciais?.dataFim,
    filtrosIniciais?.unidade,
    filtrosIniciais?.tipo,
    filtrosIniciais?.custo,
    filtrosIniciais?.fonteFinanceira,
    filtrosIniciais?.formaPagamento,
    filtrosIniciais?.buscaTexto,
  ]);

  const notificarFiltros = (parciais: Partial<FinanceiroDashboardFiltros>) => {
    if (!onFiltrosChange) return;
    onFiltrosChange({
      dataInicio: parciais.dataInicio !== undefined ? parciais.dataInicio : dataInicio,
      dataFim: parciais.dataFim !== undefined ? parciais.dataFim : dataFim,
      unidade: parciais.unidade !== undefined ? parciais.unidade : (unidadeFiltro === 'TODAS' ? '' : unidadeFiltro),
      tipo: parciais.tipo !== undefined ? parciais.tipo : (tipoFiltro === 'TODOS' ? '' : tipoFiltro),
      custo: parciais.custo !== undefined ? parciais.custo : (custoFiltro === 'TODOS' ? '' : custoFiltro),
      fonteFinanceira:
        parciais.fonteFinanceira !== undefined
          ? parciais.fonteFinanceira
          : (fonteFiltro === 'TODAS' ? '' : fonteFiltro),
      formaPagamento:
        parciais.formaPagamento !== undefined
          ? parciais.formaPagamento
          : (formaPagamentoFiltro === 'TODAS' ? '' : formaPagamentoFiltro),
      buscaTexto: parciais.buscaTexto !== undefined ? parciais.buscaTexto : buscaTexto,
    });
  };

  // Atalhos de período
  const aplicarAtalho = (tipo: string) => {
    setAtalhoAtivo(tipo);
    const hoje = new Date();
    const a = hoje.getFullYear();
    const m = hoje.getMonth() + 1;

    let novoInicio = '';
    let novoFim = '';

    switch (tipo) {
      case 'mes_atual': {
        const dFimMes = new Date(a, m, 0).getDate();
        novoInicio = `${a}-${String(m).padStart(2, '0')}-01`;
        novoFim = `${a}-${String(m).padStart(2, '0')}-${String(dFimMes).padStart(2, '0')}`;
        break;
      }
      case 'mes_anterior': {
        const mA = m === 1 ? 12 : m - 1;
        const aA = m === 1 ? a - 1 : a;
        const dFimMes = new Date(aA, mA, 0).getDate();
        novoInicio = `${aA}-${String(mA).padStart(2, '0')}-01`;
        novoFim = `${aA}-${String(mA).padStart(2, '0')}-${String(dFimMes).padStart(2, '0')}`;
        break;
      }
      case 'ultimos_30': {
        const d30 = new Date();
        d30.setDate(d30.getDate() - 30);
        novoInicio = d30.toISOString().slice(0, 10);
        novoFim = hoje.toISOString().slice(0, 10);
        break;
      }
      case 'ultimos_90': {
        const d90 = new Date();
        d90.setDate(d90.getDate() - 90);
        novoInicio = d90.toISOString().slice(0, 10);
        novoFim = hoje.toISOString().slice(0, 10);
        break;
      }
      case 's1': {
        novoInicio = `${a}-01-01`;
        novoFim = `${a}-06-30`;
        break;
      }
      case 's2': {
        novoInicio = `${a}-07-01`;
        novoFim = `${a}-12-31`;
        break;
      }
      case 'ano_todo': {
        novoInicio = `${a}-01-01`;
        novoFim = `${a}-12-31`;
        break;
      }
      case 'ano_anterior': {
        novoInicio = `${a - 1}-01-01`;
        novoFim = `${a - 1}-12-31`;
        break;
      }
      default:
        break;
    }

    setDataInicio(novoInicio);
    setDataFim(novoFim);
    notificarFiltros({ dataInicio: novoInicio, dataFim: novoFim });
  };

  const limparFiltros = () => {
    setDataInicio('');
    setDataFim('');
    setAtalhoAtivo(null);
    setUnidadeFiltro('TODAS');
    setTipoFiltro('TODOS');
    setCustoFiltro('TODOS');
    setFonteFiltro('TODAS');
    setFormaPagamentoFiltro('TODAS');
    setBuscaTexto('');
    notificarFiltros({
      dataInicio: '',
      dataFim: '',
      unidade: '',
      tipo: '',
      custo: '',
      fonteFinanceira: '',
      formaPagamento: '',
      buscaTexto: '',
    });
  };

  // Opções consolidadas para os selects
  const tiposUnicos = useMemo(() => {
    const set = new Set<string>();
    if (catalogos?.tipo) catalogos.tipo.forEach((t) => t && set.add(t.trim().toUpperCase()));
    despesas.forEach((d) => d.tipo && set.add(d.tipo.trim().toUpperCase()));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [catalogos, despesas]);

  const unidadesUnicas = useMemo(() => {
    return deduplicarUnidades([
      ...(Array.isArray(unidadesOptions) ? unidadesOptions : []),
      ...(catalogos?.unidade || []),
      ...despesas.map((d) => d.unidade),
    ]);
  }, [unidadesOptions, catalogos, despesas]);

  const custosUnicos = useMemo(() => {
    const set = new Set<string>();
    if (catalogos?.custo) catalogos.custo.forEach((c) => c && set.add(c.trim()));
    despesas.forEach((d) => d.custo && set.add(d.custo.trim()));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [catalogos, despesas]);

  const fontesUnicas = useMemo(() => {
    const set = new Set<string>();
    if (catalogos?.fonte_financeira) catalogos.fonte_financeira.forEach((f) => f && set.add(f.trim()));
    despesas.forEach((d) => d.fonte_financeira && set.add(d.fonte_financeira.trim()));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [catalogos, despesas]);

  const formasPagamentoUnicas = useMemo(() => {
    const set = new Set<string>();
    if (catalogos?.forma_pagamento) catalogos.forma_pagamento.forEach((f) => f && set.add(f.trim()));
    despesas.forEach((d) => d.forma_pagamento && set.add(d.forma_pagamento.trim()));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [catalogos, despesas]);

  // Unifica despesas repetidas: cada despesa repetida (mesma data, descrição, valor e unidade) conta apenas como UMA conta
  const despesasUnificadas = useMemo(() => {
    return unificarDespesasRepetidas(despesas);
  }, [despesas]);

  // Itens filtrados baseados nas contas unificadas
  const despesasFiltradas = useMemo(() => {
    const buscaNorm = normalizeText(buscaTexto);

    return despesasUnificadas.filter((d) => {
      const data = extrairDataDespesa(d);
      if (dataInicio && data && data < dataInicio) return false;
      if (dataFim && data && data > dataFim) return false;
      if (dataInicio && !data) return false;

      if (unidadeFiltro !== 'TODAS') {
        const u = normalizarNomeUnidade(d.unidade, d.descricao);
        if (u.toUpperCase() !== unidadeFiltro.toUpperCase()) return false;
      }

      if (tipoFiltro !== 'TODOS') {
        const t = String(d.tipo || '').trim();
        if (t.toUpperCase() !== tipoFiltro.toUpperCase()) return false;
      }

      if (custoFiltro !== 'TODOS') {
        if (!despesaCorrespondeFiltroCusto(d, custoFiltro, dashboardConfig || criarConfigPadraoDashboard())) {
          return false;
        }
      }

      if (fonteFiltro !== 'TODAS') {
        const f = String(d.fonte_financeira || '').trim();
        if (f.toUpperCase() !== fonteFiltro.toUpperCase()) return false;
      }

      if (formaPagamentoFiltro !== 'TODAS') {
        const fp = String(d.forma_pagamento || '').trim();
        if (fp.toUpperCase() !== formaPagamentoFiltro.toUpperCase()) return false;
      }

      if (buscaNorm) {
        const desc = normalizeText(d.descricao);
        const uni = normalizeText(d.unidade);
        const tip = normalizeText(d.tipo);
        if (!desc.includes(buscaNorm) && !uni.includes(buscaNorm) && !tip.includes(buscaNorm)) {
          return false;
        }
      }

      return true;
    });
  }, [despesasUnificadas, dataInicio, dataFim, unidadeFiltro, tipoFiltro, custoFiltro, fonteFiltro, formaPagamentoFiltro, buscaTexto, dashboardConfig]);

  // KPIs
  const kpis = useMemo(() => {
    const total = despesasFiltradas.reduce((acc, d) => acc + (Number(d.valor) || 0), 0);
    const qtd = despesasFiltradas.length;
    const ticketMedio = qtd > 0 ? total / qtd : 0;
    const totalRegistrosOriginais = despesasFiltradas.reduce((acc, d) => acc + (d.quantidadeIguais || 1), 0);
    const totalDuplicadas = totalRegistrosOriginais - qtd;

    let maiorDespesa: FinanceiroDespesa | null = null;
    const mapaUnidades = new Map<string, number>();
    const mapaTipos = new Map<string, number>();
    const mesesComValor = new Set<string>();

    despesasFiltradas.forEach((d) => {
      const val = Number(d.valor) || 0;
      if (!maiorDespesa || val > (Number(maiorDespesa.valor) || 0)) {
        maiorDespesa = d;
      }

      const u = normalizarNomeUnidade(d.unidade, d.descricao);
      mapaUnidades.set(u, (mapaUnidades.get(u) || 0) + val);

      const t = (d.tipo && d.tipo.trim().toUpperCase()) || 'DIVERSOS';
      mapaTipos.set(t, (mapaTipos.get(t) || 0) + val);

      const dt = extrairDataDespesa(d).slice(0, 7);
      if (dt) mesesComValor.add(dt);
    });

    // Gastos específicos da Matriz
    let totalMatriz = 0;
    let qtdMatriz = 0;
    despesasFiltradas.forEach((d) => {
      const uNorm = normalizeText(d.unidade);
      if (uNorm.includes('matriz') || !uNorm) {
        totalMatriz += Number(d.valor) || 0;
        qtdMatriz += 1;
      }
    });

    const gastosMatriz = {
      total: Math.round(totalMatriz * 100) / 100,
      qtd: qtdMatriz,
      percentual: formatPercent(totalMatriz, total),
    };

    let topUnidade = { nome: '—', total: 0, percentual: '0%' };
    mapaUnidades.forEach((subTotal, nome) => {
      if (subTotal > topUnidade.total) {
        topUnidade = { nome, total: subTotal, percentual: formatPercent(subTotal, total) };
      }
    });

    let topTipo = { nome: '—', total: 0, percentual: '0%' };
    mapaTipos.forEach((subTotal, nome) => {
      if (subTotal > topTipo.total) {
        topTipo = { nome, total: subTotal, percentual: formatPercent(subTotal, total) };
      }
    });

    const qtdMesesAtivos = Math.max(mesesComValor.size, 1);
    const mediaMensal = total / qtdMesesAtivos;

    return {
      total,
      qtd,
      totalDuplicadas,
      ticketMedio,
      maiorDespesa,
      gastosMatriz,
      topUnidade,
      topTipo,
      mediaMensal,
      qtdMesesAtivos,
    };
  }, [despesasFiltradas]);

  // Gráfico 1: Evolução Mensal/Temporal
  const dadosEvolucaoMensal = useMemo(() => {
    const map = new Map<string, { total: number; qtd: number }>();
    const nomesMeses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

    despesasFiltradas.forEach((d) => {
      const dt = extrairDataDespesa(d).slice(0, 7);
      if (!dt || dt.length < 7) return;
      const cur = map.get(dt) || { total: 0, qtd: 0 };
      cur.total += Number(d.valor) || 0;
      cur.qtd += 1;
      map.set(dt, cur);
    });

    const chavesOrdenadas = Array.from(map.keys()).sort();

    // Se houver poucas chaves ou nenhuma, inicializa com os meses do ano filtrado
    if (chavesOrdenadas.length === 0) {
      return nomesMeses.map((m) => ({ mesLabel: m, total: 0, qtd: 0 }));
    }

    return chavesOrdenadas.map((chave) => {
      const [ano, mes] = chave.split('-');
      const mesNum = parseInt(mes, 10);
      const mesLabel = `${nomesMeses[mesNum - 1] || mes}/${ano.slice(2)}`;
      const cur = map.get(chave) || { total: 0, qtd: 0 };
      return {
        chave,
        mesLabel,
        total: Math.round(cur.total * 100) / 100,
        qtd: cur.qtd,
      };
    });
  }, [despesasFiltradas]);

  // Gráfico 2: Despesas por Categoria (Donut + Ranking)
  const dadosPorTipo = useMemo(() => {
    const map = new Map<string, { total: number; qtd: number }>();
    despesasFiltradas.forEach((d) => {
      const t = (d.tipo && d.tipo.trim().toUpperCase()) || 'SEM CATEGORIA';
      const cur = map.get(t) || { total: 0, qtd: 0 };
      cur.total += Number(d.valor) || 0;
      cur.qtd += 1;
      map.set(t, cur);
    });

    const lista = Array.from(map.entries())
      .map(([tipo, d]) => ({
        tipo,
        valor: Math.round(d.total * 100) / 100,
        qtd: d.qtd,
      }))
      .sort((a, b) => b.valor - a.valor);

    return lista;
  }, [despesasFiltradas]);

  // Top 5 Tipos com maiores gastos acumulados
  const top5Tipos = useMemo(() => {
    return dadosPorTipo.slice(0, 5);
  }, [dadosPorTipo]);

  // Gráfico 3: Comparativo de Custos por Unidade
  const dadosPorUnidade = useMemo(() => {
    const map = new Map<string, { total: number; qtd: number }>();
    despesasFiltradas.forEach((d) => {
      const u = normalizarNomeUnidade(d.unidade, d.descricao);
      const cur = map.get(u) || { total: 0, qtd: 0 };
      cur.total += Number(d.valor) || 0;
      cur.qtd += 1;
      map.set(u, cur);
    });

    return Array.from(map.entries())
      .map(([unidade, d]) => ({
        unidade,
        total: Math.round(d.total * 100) / 100,
        qtd: d.qtd,
      }))
      .sort((a, b) => b.total - a.total);
  }, [despesasFiltradas]);

  // Gráfico 4: Custos Fixos vs Variáveis
  const dadosCustoFixoVariavel = useMemo(() => {
    let fixo = 0;
    let variavel = 0;
    let outros = 0;

    despesasFiltradas.forEach((d) => {
      const c = normalizeText(d.custo);
      const val = Number(d.valor) || 0;
      if (c.includes('fix')) {
        fixo += val;
      } else if (c.includes('var')) {
        variavel += val;
      } else {
        outros += val;
      }
    });

    const total = fixo + variavel + outros;
    return [
      { name: 'Custo Fixo', valor: Math.round(fixo * 100) / 100, color: '#2563EB', percentual: formatPercent(fixo, total) },
      { name: 'Custo Variável', valor: Math.round(variavel * 100) / 100, color: '#059669', percentual: formatPercent(variavel, total) },
      ...(outros > 0
        ? [{ name: 'Não Definido', valor: Math.round(outros * 100) / 100, color: '#94A3B8', percentual: formatPercent(outros, total) }]
        : []),
    ].filter((item) => item.valor > 0);
  }, [despesasFiltradas]);

  // Top 5 maiores despesas individuais (mantido para consultas internas)
  const top5Despesas = useMemo(() => {
    return [...despesasFiltradas]
      .sort((a, b) => (Number(b.valor) || 0) - (Number(a.valor) || 0))
      .slice(0, 5);
  }, [despesasFiltradas]);

  // Lista de anos disponíveis no histórico de despesas para o comparativo anual
  const anosDisponiveis = useMemo(() => {
    const set = new Set<number>();
    despesas.forEach((d) => {
      const dt = String(d.data_transacao || d.vencimento || '').slice(0, 4);
      const a = parseInt(dt, 10);
      if (a >= 2000 && a <= 2100) set.add(a);
    });
    const curYear = new Date().getFullYear();
    set.add(curYear);
    set.add(curYear - 1);
    return Array.from(set).sort((a, b) => b - a);
  }, [despesas]);

  const [anoBaseComp, setAnoBaseComp] = useState<number>(() => anosDisponiveis[0] || new Date().getFullYear());
  const [anoComparadoComp, setAnoComparadoComp] = useState<number>(() => anosDisponiveis[1] || (new Date().getFullYear() - 1));
  const [unidadeComp, setUnidadeComp] = useState<string>('TODAS');

  // Dados mensais comparativos ano a ano
  const dadosComparativoAnual = useMemo(() => {
    const nomesMeses = [
      'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
      'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
    ];
    const nomesMesesCurtos = [
      'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
      'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'
    ];

    let totalAnoBase = 0;
    let totalAnoComp = 0;
    let qtdAnoBase = 0;
    let qtdAnoComp = 0;

    const meses = Array.from({ length: 12 }, (_, i) => {
      const mesNum = i + 1;
      const mesStr = String(mesNum).padStart(2, '0');

      let somaBase = 0;
      let countBase = 0;
      let somaComp = 0;
      let countComp = 0;

      despesasUnificadas.forEach((d) => {
        const u = normalizarNomeUnidade(d.unidade, d.descricao);
        if (unidadeComp !== 'TODAS' && u.toUpperCase() !== unidadeComp.toUpperCase()) {
          return;
        }

        const dt = extrairDataDespesa(d);
        if (!dt) return;

        const val = Number(d.valor) || 0;

        if (dt.startsWith(`${anoBaseComp}-${mesStr}`)) {
          somaBase += val;
          countBase += 1;
        } else if (dt.startsWith(`${anoComparadoComp}-${mesStr}`)) {
          somaComp += val;
          countComp += 1;
        }
      });

      totalAnoBase += somaBase;
      totalAnoComp += somaComp;
      qtdAnoBase += countBase;
      qtdAnoComp += countComp;

      const dif = somaBase - somaComp;
      let varPerc = 0;
      if (somaComp > 0) {
        varPerc = Math.round(((somaBase - somaComp) / somaComp) * 1000) / 10;
      } else if (somaBase > 0) {
        varPerc = 100;
      }

      return {
        mesIndex: mesNum,
        mesNome: nomesMeses[i],
        mesCurto: nomesMesesCurtos[i],
        [String(anoBaseComp)]: Math.round(somaBase * 100) / 100,
        [String(anoComparadoComp)]: Math.round(somaComp * 100) / 100,
        dif: Math.round(dif * 100) / 100,
        varPerc,
        countBase,
        countComp,
      };
    });

    const difTotal = totalAnoBase - totalAnoComp;
    let varPercTotal = 0;
    if (totalAnoComp > 0) {
      varPercTotal = Math.round(((totalAnoBase - totalAnoComp) / totalAnoComp) * 1000) / 10;
    } else if (totalAnoBase > 0) {
      varPercTotal = 100;
    }

    return {
      meses,
      totalAnoBase: Math.round(totalAnoBase * 100) / 100,
      totalAnoComp: Math.round(totalAnoComp * 100) / 100,
      difTotal: Math.round(difTotal * 100) / 100,
      varPercTotal,
      qtdAnoBase,
      qtdAnoComp,
      mediaBase: Math.round((totalAnoBase / 12) * 100) / 100,
      mediaComp: Math.round((totalAnoComp / 12) * 100) / 100,
    };
  }, [despesasUnificadas, anoBaseComp, anoComparadoComp, unidadeComp]);

  // Formatação customizada para Tooltip do Recharts
  const CustomTooltipCurrency = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const item = payload[0];
      return (
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl">
          <p className="text-xs font-semibold text-slate-500 mb-1">{label || item.name}</p>
          <p className="text-base font-bold text-slate-900">{formatMoney(item.value)}</p>
          {item.payload?.qtd !== undefined && (
            <p className="text-xs text-slate-500 mt-0.5">{item.payload.qtd} lançamento(s)</p>
          )}
          {item.payload?.percentual && (
            <p className="text-xs font-medium text-blue-600 mt-0.5">{item.payload.percentual} do total</p>
          )}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="space-y-6">
      {/* 1. Header do Dashboard com Ações Rápidas */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-lg relative overflow-hidden border border-blue-800/50">
        <div className="absolute top-0 right-0 -mt-10 -mr-10 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/3 -mb-10 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 space-y-1.5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-blue-200 text-xs font-medium">
            <Sparkles className="w-3.5 h-3.5 text-blue-300" />
            Gestão & Inteligência Financeira
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Dashboard Analítico de Despesas
          </h1>
          <p className="text-sm text-blue-200/80 max-w-2xl">
            Acompanhe a distribuição de custos por unidade, evolução mês a mês e categorias estratégicas em tempo real.
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-2.5">
          {onExportarPlanilha && (
            <button
              type="button"
              onClick={onExportarPlanilha}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-semibold border border-white/20 backdrop-blur-md transition-all shadow-sm active:scale-95 cursor-pointer"
            >
              <Receipt className="w-4 h-4 text-emerald-400" />
              Exportar Planilha Executiva
            </button>
          )}
          {onNovaDespesa && (
            <button
              type="button"
              onClick={onNovaDespesa}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 text-white text-xs sm:text-sm font-semibold transition-all shadow-md active:scale-95 cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              Nova Despesa
            </button>
          )}
        </div>
      </div>

      {/* 2. Barra de Filtros e Atalhos Rápidos */}
      <div className="rounded-3xl border border-[#E5E8F0] bg-white p-5 sm:p-6 shadow-sm space-y-4">
        {/* Linha superior de atalhos rápidos */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
            <Calendar className="w-4 h-4 text-[#2952F3]" />
            Atalhos de Período:
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'mes_atual', label: 'Mês Atual' },
              { id: 'mes_anterior', label: 'Mês Anterior' },
              { id: 'ultimos_30', label: 'Últimos 30 Dias' },
              { id: 'ultimos_90', label: 'Últimos 90 Dias' },
              { id: 's1', label: '1º Semestre' },
              { id: 's2', label: '2º Semestre' },
              { id: 'ano_todo', label: 'Ano Todo' },
              { id: 'ano_anterior', label: 'Ano Anterior' },
            ].map((at) => {
              const ativo = atalhoAtivo === at.id;
              return (
                <button
                  key={at.id}
                  type="button"
                  onClick={() => aplicarAtalho(at.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    ativo
                      ? 'bg-[#2952F3] text-white shadow-sm ring-2 ring-blue-500/20'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {at.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Linha de filtros avançados */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          {/* Data Início */}
          <div className="space-y-1">
            <label htmlFor="filtro-data-inicio" className="text-xs font-semibold text-slate-600">
              Data Inicial
            </label>
            <input
              id="filtro-data-inicio"
              type="date"
              value={dataInicio}
              onChange={(e) => {
                setDataInicio(e.target.value);
                setAtalhoAtivo(null);
                notificarFiltros({ dataInicio: e.target.value });
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition"
            />
          </div>

          {/* Data Fim */}
          <div className="space-y-1">
            <label htmlFor="filtro-data-fim" className="text-xs font-semibold text-slate-600">
              Data Final
            </label>
            <input
              id="filtro-data-fim"
              type="date"
              value={dataFim}
              onChange={(e) => {
                setDataFim(e.target.value);
                setAtalhoAtivo(null);
                notificarFiltros({ dataFim: e.target.value });
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition"
            />
          </div>

          {/* Unidade */}
          <div className="space-y-1">
            <label htmlFor="filtro-unidade" className="text-xs font-semibold text-slate-600">
              Unidade
            </label>
            <select
              id="filtro-unidade"
              value={unidadeFiltro}
              onChange={(e) => {
                const val = e.target.value;
                setUnidadeFiltro(val);
                notificarFiltros({ unidade: val === 'TODAS' ? '' : val });
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition"
            >
              <option value="TODAS">Todas as Unidades</option>
              {unidadesUnicas.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>

          {/* Tipo / Categoria */}
          <div className="space-y-1">
            <label htmlFor="filtro-tipo" className="text-xs font-semibold text-slate-600">
              Tipo de Despesa
            </label>
            <select
              id="filtro-tipo"
              value={tipoFiltro}
              onChange={(e) => {
                const val = e.target.value;
                setTipoFiltro(val);
                notificarFiltros({ tipo: val === 'TODOS' ? '' : val });
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition"
            >
              <option value="TODOS">Todos os Tipos</option>
              {tiposUnicos.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          {/* Custo */}
          <div className="space-y-1">
            <label htmlFor="filtro-custo" className="text-xs font-semibold text-slate-600">
              Tipo de Custo
            </label>
            <select
              id="filtro-custo"
              value={custoFiltro}
              onChange={(e) => {
                const val = e.target.value;
                setCustoFiltro(val);
                notificarFiltros({ custo: val === 'TODOS' ? '' : val });
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition"
            >
              <option value="TODOS">Fixo & Variável</option>
              <optgroup label="Não informados / Inferidos">
                {OPCOES_FILTRO_CUSTO_ESPECIAL.map((opt) => (
                  <option key={opt.valor} value={opt.valor}>
                    {opt.rotulo}
                  </option>
                ))}
              </optgroup>
              {custosUnicos.length > 0 && (
                <optgroup label="Custos cadastrados">
                  {custosUnicos.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {/* Forma de Pagamento */}
          <div className="space-y-1">
            <label htmlFor="filtro-forma-pagamento" className="text-xs font-semibold text-slate-600">
              Forma de Pagamento
            </label>
            <select
              id="filtro-forma-pagamento"
              value={formaPagamentoFiltro}
              onChange={(e) => {
                const val = e.target.value;
                setFormaPagamentoFiltro(val);
                notificarFiltros({ formaPagamento: val === 'TODAS' ? '' : val });
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition"
            >
              <option value="TODAS">Todas as Formas</option>
              {formasPagamentoUnicas.map((fp) => (
                <option key={fp} value={fp}>
                  {fp}
                </option>
              ))}
            </select>
          </div>

          {/* Busca e Reset */}
          <div className="space-y-1 flex flex-col justify-end">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Pesquisar..."
                  value={buscaTexto}
                  onChange={(e) => {
                    const val = e.target.value;
                    setBuscaTexto(val);
                    notificarFiltros({ buscaTexto: val });
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs text-slate-800 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition"
                />
              </div>
              <button
                type="button"
                onClick={limparFiltros}
                title="Limpar todos os filtros"
                className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Grid de Cards de KPIs Executivos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {/* Card 1: Total Gasto */}
        <div className="rounded-3xl border border-blue-100 bg-gradient-to-br from-blue-50/70 via-white to-blue-50/30 p-5 shadow-sm space-y-2 hover:shadow-md transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-blue-900 tracking-wide uppercase">Total no Período</span>
            <div className="p-2 rounded-2xl bg-blue-600 text-white shadow-sm">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="space-y-0.5">
            <div className="text-xl font-extrabold text-blue-950 truncate" title={formatMoney(kpis.total)}>
              {formatMoney(kpis.total)}
            </div>
            <p className="text-xs text-blue-700 font-medium">
              {kpis.qtd} lançamento(s) registrado(s)
              {kpis.totalDuplicadas > 0 && (
                <span className="block text-[11px] text-amber-700 font-semibold mt-0.5">
                  • {kpis.totalDuplicadas} duplicada(s) unificada(s) (1 conta)
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Card 2: Ticket Médio por Despesa */}
        <div className="rounded-3xl border border-indigo-100 bg-gradient-to-br from-indigo-50/70 via-white to-indigo-50/30 p-5 shadow-sm space-y-2 hover:shadow-md transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-indigo-900 tracking-wide uppercase">Média / Despesa</span>
            <div className="p-2 rounded-2xl bg-indigo-600 text-white shadow-sm">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="space-y-0.5">
            <div className="text-xl font-extrabold text-indigo-950 truncate">
              {formatMoney(kpis.ticketMedio)}
            </div>
            <p className="text-xs text-indigo-700 font-medium">Ticket médio por conta</p>
          </div>
        </div>

        {/* Card 3: Gastos da Matriz */}
        <div className="rounded-3xl border border-amber-100 bg-gradient-to-br from-amber-50/70 via-white to-amber-50/30 p-5 shadow-sm space-y-2 hover:shadow-md transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-900 tracking-wide uppercase">Gastos da Matriz</span>
            <div className="p-2 rounded-2xl bg-amber-600 text-white shadow-sm">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <div className="space-y-0.5">
            <div className="text-xl font-extrabold text-amber-950 truncate" title={formatMoney(kpis.gastosMatriz.total)}>
              {formatMoney(kpis.gastosMatriz.total)}
            </div>
            <p className="text-xs text-amber-700 font-medium">
              {kpis.gastosMatriz.qtd} lançamento(s) ({kpis.gastosMatriz.percentual} do total)
            </p>
          </div>
        </div>

        {/* Card 4: Top Categoria / Tipo */}
        <div className="rounded-3xl border border-violet-100 bg-gradient-to-br from-violet-50/70 via-white to-violet-50/30 p-5 shadow-sm space-y-2 hover:shadow-md transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-violet-900 tracking-wide uppercase">Top Categoria</span>
            <div className="p-2 rounded-2xl bg-violet-600 text-white shadow-sm">
              <Tag className="w-4 h-4" />
            </div>
          </div>
          <div className="space-y-0.5">
            <div className="text-lg font-bold text-violet-950 truncate" title={kpis.topTipo.nome}>
              {kpis.topTipo.nome}
            </div>
            <p className="text-xs text-violet-700 font-medium">
              {formatMoney(kpis.topTipo.total)} ({kpis.topTipo.percentual})
            </p>
          </div>
        </div>

        {/* Card 5: Maior Despesa Única */}
        <div className="rounded-3xl border border-emerald-100 bg-gradient-to-br from-emerald-50/70 via-white to-emerald-50/30 p-5 shadow-sm space-y-2 hover:shadow-md transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-900 tracking-wide uppercase">Maior Lançamento</span>
            <div className="p-2 rounded-2xl bg-emerald-600 text-white shadow-sm">
              <Award className="w-4 h-4" />
            </div>
          </div>
          <div className="space-y-0.5">
            <div className="text-lg font-bold text-emerald-950 truncate">
              {kpis.maiorDespesa ? formatMoney(kpis.maiorDespesa.valor) : '—'}
            </div>
            <p className="text-xs text-emerald-700 font-medium truncate" title={kpis.maiorDespesa?.descricao || ''}>
              {kpis.maiorDespesa?.unidade || '—'} • {kpis.maiorDespesa?.tipo || '—'}
            </p>
          </div>
        </div>

        {/* Card 6: Média Mensal */}
        <div className="rounded-3xl border border-cyan-100 bg-gradient-to-br from-cyan-50/70 via-white to-cyan-50/30 p-5 shadow-sm space-y-2 hover:shadow-md transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-cyan-900 tracking-wide uppercase">Média Mensal</span>
            <div className="p-2 rounded-2xl bg-cyan-600 text-white shadow-sm">
              <BarChart3 className="w-4 h-4" />
            </div>
          </div>
          <div className="space-y-0.5">
            <div className="text-xl font-extrabold text-cyan-950 truncate">
              {formatMoney(kpis.mediaMensal)}
            </div>
            <p className="text-xs text-cyan-700 font-medium">Distribuído em {kpis.qtdMesesAtivos} mês(es)</p>
          </div>
        </div>
      </div>

      {/* 4. Gráficos Principais: Linha de Evolução Temporal e Distribuição por Tipo */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Gráfico 1: Evolução Temporal (Área Gradiente) - Ocupa 2 colunas */}
        <div className="lg:col-span-2 rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-blue-600" />
                Evolução Mensal das Despesas
              </h3>
              <p className="text-xs text-slate-500">Tendência e volume financeiro consolidado ao longo do tempo</p>
            </div>
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-100">
              {dadosEvolucaoMensal.length} períodos
            </span>
          </div>

          <div className="h-72 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dadosEvolucaoMensal} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
                <defs>
                  <linearGradient id="corDespesa" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#38BDF8" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                <XAxis dataKey="mesLabel" tickLine={false} axisLine={{ stroke: '#E2E8F0' }} tick={{ fill: '#64748B', fontSize: 11 }} />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `R$ ${(v / 1000).toFixed(0)}k`}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                />
                <Tooltip content={<CustomTooltipCurrency />} />
                <Area
                  type="monotone"
                  dataKey="total"
                  stroke="#2563EB"
                  strokeWidth={3}
                  fillOpacity={1}
                  fill="url(#corDespesa)"
                  name="Total Gasto"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Gráfico 2: Despesas por Categoria (Donut + Ranking) - Ocupa 1 coluna */}
        <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm space-y-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <PieChartIcon className="w-4 h-4 text-violet-600" />
                Distribuição por Categoria
              </h3>
              <p className="text-xs text-slate-500">Participação percentual por tipo</p>
            </div>
          </div>

          <div className="h-56 w-full relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip content={<CustomTooltipCurrency />} />
                <Pie
                  data={dadosPorTipo}
                  dataKey="valor"
                  nameKey="tipo"
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={85}
                  paddingAngle={3}
                >
                  {dadosPorTipo.map((entry, index) => (
                    <Cell key={`cell-${entry.tipo}`} fill={PALETA_CORES[index % PALETA_CORES.length]} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-xs font-semibold text-slate-400">Total</span>
              <span className="text-sm font-extrabold text-slate-800">{formatMoney(kpis.total)}</span>
            </div>
          </div>

          {/* Ranking rápido das Top 4 Categorias com badges e barras */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            {dadosPorTipo.slice(0, 4).map((item, idx) => {
              const perc = formatPercent(item.valor, kpis.total);
              const cor = PALETA_CORES[idx % PALETA_CORES.length];
              return (
                <div key={item.tipo} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-slate-700 truncate max-w-[150px]">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: cor }} />
                      {item.tipo}
                    </span>
                    <span className="font-bold text-slate-900">
                      {formatMoney(item.valor)} <span className="text-slate-400 font-normal">({perc})</span>
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: perc,
                        backgroundColor: cor,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 5. Comparativo entre Unidades & Custos Fixos vs Variáveis */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Gráfico 3: Comparativo entre Unidades (Barras) - 2 colunas */}
        <div className="lg:col-span-2 rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-emerald-600" />
                Custos por Unidade / Filial
              </h3>
              <p className="text-xs text-slate-500">Comparativo financeiro entre centros de custo do laboratório</p>
            </div>
            <span className="text-xs font-semibold text-slate-500">{dadosPorUnidade.length} unidade(s)</span>
          </div>

          <div className="h-72 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dadosPorUnidade} margin={{ top: 10, right: 10, left: 10, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                <XAxis
                  dataKey="unidade"
                  tickLine={false}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tick={{ fill: '#475569', fontSize: 11 }}
                  interval={0}
                  angle={-15}
                  textAnchor="end"
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `R$ ${(v / 1000).toFixed(0)}k`}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                />
                <Tooltip content={<CustomTooltipCurrency />} />
                <Bar dataKey="total" radius={[8, 8, 0, 0]} name="Total da Unidade">
                  {dadosPorUnidade.map((entry, index) => (
                    <Cell key={`bar-${entry.unidade}`} fill={PALETA_CORES[index % PALETA_CORES.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Card / Donut: Custos Fixos vs Variáveis - 1 coluna */}
        <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm space-y-4 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Wallet className="w-4 h-4 text-blue-600" />
              Custos Fixos vs Variáveis
            </h3>
            <p className="text-xs text-slate-500">Classificação gerencial de despesas</p>
          </div>

          {dadosCustoFixoVariavel.length > 0 ? (
            <>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Tooltip content={<CustomTooltipCurrency />} />
                    <Pie
                      data={dadosCustoFixoVariavel}
                      dataKey="valor"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={70}
                      paddingAngle={4}
                    >
                      {dadosCustoFixoVariavel.map((entry) => (
                        <Cell key={`cost-${entry.name}`} fill={entry.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                {dadosCustoFixoVariavel.map((c) => (
                  <div key={c.name} className="flex items-center justify-between p-2.5 rounded-2xl bg-slate-50 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full" style={{ backgroundColor: c.color }} />
                      <span className="font-semibold text-slate-800">{c.name}</span>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-slate-900">{formatMoney(c.valor)}</span>
                      <span className="text-slate-500 ml-1">({c.percentual})</span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="h-48 flex flex-col items-center justify-center text-center text-slate-400 text-xs p-4">
              <Wallet className="w-8 h-8 text-slate-300 mb-2" />
              Nenhum dado com classificação de custo fixo/variável no período.
            </div>
          )}
        </div>
      </div>

      {/* 6. Top 5 Maiores Despesas e Tabela Analítica Sintética */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top 5 Tipos com Maiores Gastos */}
        <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Tag className="w-4 h-4 text-violet-600" />
              Top 5 Tipos com Maiores Gastos
            </h3>
            <span className="text-xs text-slate-400 font-medium">Categorias com maiores despesas</span>
          </div>

          <div className="divide-y divide-slate-100">
            {top5Tipos.length > 0 ? (
              top5Tipos.map((item, idx) => {
                const perc = formatPercent(item.valor, kpis.total);
                const cor = PALETA_CORES[idx % PALETA_CORES.length];
                return (
                  <div key={item.tipo} className="py-3 space-y-1.5 hover:bg-slate-50/70 transition rounded-xl px-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold shrink-0 text-white shadow-xs"
                          style={{ backgroundColor: cor }}
                        >
                          {idx + 1}º
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate" title={item.tipo}>
                            {item.tipo}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {item.qtd} lançamento(s) registrado(s)
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-extrabold text-blue-950">{formatMoney(item.valor)}</p>
                        <span className="text-xs font-semibold text-slate-500">
                          {perc} do total
                        </span>
                      </div>
                    </div>
                    {/* Barra de progresso visual */}
                    <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: perc,
                          backgroundColor: cor,
                        }}
                      />
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-xs text-slate-400 py-6 text-center">Nenhum tipo de despesa encontrado para os filtros aplicados.</p>
            )}
          </div>
        </div>

        {/* Resumo Analítico por Centro de Custos */}
        <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Receipt className="w-4 h-4 text-indigo-600" />
              Ranking por Unidade / Centro de Custo
            </h3>
            <span className="text-xs text-slate-400 font-medium">Ordenado por volume total</span>
          </div>

          <div className="divide-y divide-slate-100">
            {dadosPorUnidade.slice(0, 5).map((u, idx) => {
              const perc = formatPercent(u.total, kpis.total);
              return (
                <div key={u.unidade} className="py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition rounded-xl px-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: PALETA_CORES[idx % PALETA_CORES.length] }} />
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{u.unidade}</p>
                      <p className="text-xs text-slate-500">{u.qtd} conta(s) registrada(s)</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-slate-900">{formatMoney(u.total)}</p>
                    <p className="text-xs font-semibold text-blue-600">{perc} do total</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 7. Comparação Ano a Ano */}
      <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 sm:p-8 shadow-sm space-y-6">
        {/* Header da Seção Comparativa */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-700 text-xs font-semibold mb-1">
              <CalendarRange className="w-3.5 h-3.5" />
              Análise Histórica & Tendências
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
              <ArrowRightLeft className="w-5 h-5 text-indigo-600" />
              Comparativo de Despesas Ano a Ano
            </h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Compare a sazonalidade e o comportamento financeiro entre dois exercícios anuais completos.
            </p>
          </div>

          {/* Controles de Seleção de Anos e Unidade */}
          <div className="flex flex-wrap items-center gap-3 bg-slate-50 p-2.5 rounded-2xl border border-slate-200">
            {/* Ano Principal */}
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-600">Ano Principal:</span>
              <select
                value={anoBaseComp}
                onChange={(e) => setAnoBaseComp(Number(e.target.value))}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-blue-700 outline-none focus:ring-2 focus:ring-blue-100"
              >
                {anosDisponiveis.map((a) => (
                  <option key={`base-${a}`} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>

            <span className="text-xs font-bold text-slate-400">vs</span>

            {/* Ano Comparado */}
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-600">Comparar com:</span>
              <select
                value={anoComparadoComp}
                onChange={(e) => setAnoComparadoComp(Number(e.target.value))}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-700 outline-none focus:ring-2 focus:ring-amber-100"
              >
                {anosDisponiveis.map((a) => (
                  <option key={`comp-${a}`} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>

            {/* Unidade */}
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-600">Unidade:</span>
              <select
                value={unidadeComp}
                onChange={(e) => setUnidadeComp(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 outline-none focus:ring-2 focus:ring-slate-200"
              >
                <option value="TODAS">Todas as Unidades</option>
                {unidadesUnicas.map((u) => (
                  <option key={`comp-unit-${u}`} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Cards Resumo da Variação Ano a Ano */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Total Ano Base */}
          <div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-4 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-blue-900 uppercase">Exercício {anoBaseComp}</span>
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
            </div>
            <div className="text-xl font-extrabold text-blue-950">
              {formatMoney(dadosComparativoAnual.totalAnoBase)}
            </div>
            <p className="text-xs text-blue-700">{dadosComparativoAnual.qtdAnoBase} lançamentos no ano</p>
          </div>

          {/* Total Ano Comparado */}
          <div className="rounded-2xl border border-amber-100 bg-amber-50/50 p-4 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-900 uppercase">Exercício {anoComparadoComp}</span>
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            </div>
            <div className="text-xl font-extrabold text-amber-950">
              {formatMoney(dadosComparativoAnual.totalAnoComp)}
            </div>
            <p className="text-xs text-amber-700">{dadosComparativoAnual.qtdAnoComp} lançamentos no ano</p>
          </div>

          {/* Variação Nominal e Percentual */}
          <div
            className={`rounded-2xl border p-4 space-y-1 ${
              dadosComparativoAnual.difTotal > 0
                ? 'border-rose-200 bg-rose-50/50'
                : dadosComparativoAnual.difTotal < 0
                ? 'border-emerald-200 bg-emerald-50/50'
                : 'border-slate-200 bg-slate-50/50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 uppercase">Variação Anual</span>
              {dadosComparativoAnual.difTotal > 0 ? (
                <span className="flex items-center text-xs font-bold text-rose-700">
                  <ArrowUpRight className="w-4 h-4" /> Aumento
                </span>
              ) : dadosComparativoAnual.difTotal < 0 ? (
                <span className="flex items-center text-xs font-bold text-emerald-700">
                  <ArrowDownRight className="w-4 h-4" /> Economia
                </span>
              ) : (
                <span className="text-xs font-bold text-slate-500">— Estável</span>
              )}
            </div>
            <div
              className={`text-xl font-extrabold ${
                dadosComparativoAnual.difTotal > 0
                  ? 'text-rose-950'
                  : dadosComparativoAnual.difTotal < 0
                  ? 'text-emerald-950'
                  : 'text-slate-900'
              }`}
            >
              {dadosComparativoAnual.difTotal > 0 ? '+' : ''}
              {formatMoney(dadosComparativoAnual.difTotal)}
            </div>
            <p
              className={`text-xs font-bold ${
                dadosComparativoAnual.difTotal > 0
                  ? 'text-rose-700'
                  : dadosComparativoAnual.difTotal < 0
                  ? 'text-emerald-700'
                  : 'text-slate-500'
              }`}
            >
              {dadosComparativoAnual.varPercTotal > 0 ? '+' : ''}
              {dadosComparativoAnual.varPercTotal.toFixed(1).replace('.', ',')}% em relação a {anoComparadoComp}
            </p>
          </div>

          {/* Média Mensal Comparativa */}
          <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 space-y-1">
            <span className="text-xs font-bold text-indigo-900 uppercase">Média Mensal</span>
            <div className="text-lg font-extrabold text-indigo-950">
              {formatMoney(dadosComparativoAnual.mediaBase)}
            </div>
            <p className="text-xs text-indigo-700">
              vs {formatMoney(dadosComparativoAnual.mediaComp)} em {anoComparadoComp}
            </p>
          </div>
        </div>

        {/* Gráfico Comparativo Mês a Mês (Barras Duplas) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-indigo-600" />
              Comparativo Mês a Mês: {anoBaseComp} vs {anoComparadoComp}
            </h3>
            <div className="flex items-center gap-4 text-xs font-semibold">
              <span className="flex items-center gap-1.5 text-blue-700">
                <span className="w-3 h-3 rounded-full bg-blue-600" />
                {anoBaseComp}
              </span>
              <span className="flex items-center gap-1.5 text-amber-700">
                <span className="w-3 h-3 rounded-full bg-amber-500" />
                {anoComparadoComp}
              </span>
            </div>
          </div>

          <div className="h-72 w-full pt-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dadosComparativoAnual.meses} margin={{ top: 10, right: 10, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                <XAxis dataKey="mesCurto" tickLine={false} axisLine={{ stroke: '#E2E8F0' }} tick={{ fill: '#64748B', fontSize: 11 }} />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `R$ ${(v / 1000).toFixed(0)}k`}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                />
                <Tooltip
                  formatter={(value: any, name: any) => [formatMoney(value), `Ano ${name}`]}
                  labelFormatter={(label) => `Mês: ${label}`}
                  contentStyle={{ backgroundColor: '#FFFFFF', borderRadius: '16px', border: '1px solid #E2E8F0', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)' }}
                />
                <Bar dataKey={String(anoBaseComp)} fill="#2563EB" radius={[6, 6, 0, 0]} name={String(anoBaseComp)} />
                <Bar dataKey={String(anoComparadoComp)} fill="#F59E0B" radius={[6, 6, 0, 0]} name={String(anoComparadoComp)} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Tabela Sintética dos 12 Meses */}
        <div className="overflow-x-auto border border-slate-200 rounded-2xl">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-4 py-2.5 text-left font-bold text-slate-700 uppercase">Mês</th>
                <th className="px-4 py-2.5 text-right font-bold text-amber-700 uppercase">{anoComparadoComp}</th>
                <th className="px-4 py-2.5 text-right font-bold text-blue-700 uppercase">{anoBaseComp}</th>
                <th className="px-4 py-2.5 text-right font-bold text-slate-700 uppercase">Diferença (R$)</th>
                <th className="px-4 py-2.5 text-right font-bold text-slate-700 uppercase">Variação (%)</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-slate-100">
              {dadosComparativoAnual.meses.map((m) => {
                const valBase = Number(m[String(anoBaseComp)] ?? 0);
                const valComp = Number(m[String(anoComparadoComp)] ?? 0);
                return (
                  <tr key={m.mesNome} className="hover:bg-slate-50/60 transition">
                    <td className="px-4 py-2 font-semibold text-slate-900">{m.mesNome}</td>
                    <td className="px-4 py-2 text-right font-medium text-amber-900">{formatMoney(valComp)}</td>
                    <td className="px-4 py-2 text-right font-bold text-blue-950">{formatMoney(valBase)}</td>
                    <td
                      className={`px-4 py-2 text-right font-bold ${
                        m.dif > 0 ? 'text-rose-700' : m.dif < 0 ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {m.dif > 0 ? '+' : ''}
                      {formatMoney(m.dif)}
                    </td>
                    <td className="px-4 py-2 text-right font-bold">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] ${
                          m.dif > 0
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : m.dif < 0
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {m.varPerc > 0 ? '+' : ''}
                        {m.varPerc.toFixed(1).replace('.', ',')}%
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-slate-50 font-bold border-t-2 border-slate-200">
              <tr>
                <td className="px-4 py-3 text-slate-900 uppercase">Total Consolidado</td>
                <td className="px-4 py-3 text-right text-amber-900">{formatMoney(dadosComparativoAnual.totalAnoComp)}</td>
                <td className="px-4 py-3 text-right text-blue-950">{formatMoney(dadosComparativoAnual.totalAnoBase)}</td>
                <td
                  className={`px-4 py-3 text-right ${
                    dadosComparativoAnual.difTotal > 0
                      ? 'text-rose-700'
                      : dadosComparativoAnual.difTotal < 0
                      ? 'text-emerald-700'
                      : 'text-slate-600'
                  }`}
                >
                  {dadosComparativoAnual.difTotal > 0 ? '+' : ''}
                  {formatMoney(dadosComparativoAnual.difTotal)}
                </td>
                <td className="px-4 py-3 text-right">
                  <span
                    className={`inline-block px-2.5 py-1 rounded-full text-xs ${
                      dadosComparativoAnual.difTotal > 0
                        ? 'bg-rose-100 text-rose-800'
                        : dadosComparativoAnual.difTotal < 0
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-800'
                    }`}
                  >
                    {dadosComparativoAnual.varPercTotal > 0 ? '+' : ''}
                    {dadosComparativoAnual.varPercTotal.toFixed(1).replace('.', ',')}%
                  </span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
