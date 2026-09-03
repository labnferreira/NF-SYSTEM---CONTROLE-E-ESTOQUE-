import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router';
import {
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronRight,
  DollarSign,
  Landmark,
  Percent,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import {
  financeiroListarCaixasDiarios,
  CaixaDiarioItem,
} from '../../utils/financeiroApi';
import { listarUnidades, UnidadeResumo } from '../../utils/unidadesApi';
import { calcularTotalFaturadoCaixa } from './FinanceiroReceita';

const formatMoney = (val: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

const formatPercent = (val: number) =>
  `${(val * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

const currencyInputFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const formatCurrencyMask = (val: string | number | undefined | null): string => {
  if (val === undefined || val === null || val === '') return '';
  const str = String(val);
  const digits = str.replace(/\D/g, '');
  if (!digits) return '';
  const num = parseInt(digits, 10) / 100;
  return currencyInputFormatter.format(num);
};

const parseCurrencyValue = (val: string | number | undefined | null): number => {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  const digits = String(val).replace(/\D/g, '');
  if (!digits) return 0;
  return Number(digits) / 100;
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

export interface MetaConfigLocal {
  unidadeNome: string;
  ano: number;
  mes: number; // 1 a 12
  metaManual?: number; // Se o usuário quiser fixar meta manual
  pctAumentoManual?: number; // % aumento em relação ao mês anterior (ex: 0.05 para +5%)
  diasUteisManual?: number; // Dias úteis do mês (ex: 21)
}

export default function FinanceiroFaturamentoUnidades() {
  const agora = new Date();
  const [anoSelecionado, setAnoSelecionado] = useState<number>(agora.getFullYear());
  const [mesSelecionado, setMesSelecionado] = useState<number>(agora.getMonth() + 1);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [todosCaixas, setTodosCaixas] = useState<CaixaDiarioItem[]>([]);
  const [unidadesList, setUnidadesList] = useState<UnidadeResumo[]>([]);
  const [unidadeFoco, setUnidadeFoco] = useState<string | 'todas'>('todas');
  const [termoBusca, setTermoBusca] = useState<string>('');
  const [modoVisao, setModoVisao] = useState<'esquematico' | 'detalhado' | 'diario'>('esquematico');
  const [diaSelecionado, setDiaSelecionado] = useState<string | null>(null);
  const [dropdownUnidadesAberto, setDropdownUnidadesAberto] = useState<boolean>(false);

  const temFiltroUnidadeAtivo = useMemo(() => {
    return (unidadeFoco !== 'todas' && Boolean(unidadeFoco)) || Boolean(termoBusca.trim());
  }, [unidadeFoco, termoBusca]);

  // Configurações e metas personalizadas salvas no localStorage
  const [metasCustomizadas, setMetasCustomizadas] = useState<Record<string, MetaConfigLocal>>(() => {
    try {
      const salvo = localStorage.getItem('financeiro_faturamento_metas_config');
      return salvo ? JSON.parse(salvo) : {};
    } catch {
      return {};
    }
  });

  // Modal para editar meta / dias úteis / % de aumento
  const [modalMetaAberta, setModalMetaAberta] = useState<{
    unidadeNome: string;
    metaCalculada: number;
    metaManual: string;
    pctAumento: string;
    diasUteis: string;
  } | null>(null);

  const salvarMetaConfig = (unidadeNome: string, metaManualNum?: number, pctAumNum?: number, diasUteisNum?: number) => {
    const chave = `${unidadeNome}_${anoSelecionado}_${mesSelecionado}`;
    const novaConfig: MetaConfigLocal = {
      unidadeNome,
      ano: anoSelecionado,
      mes: mesSelecionado,
      metaManual: metaManualNum !== undefined ? metaManualNum : metasCustomizadas[chave]?.metaManual,
      pctAumentoManual: pctAumNum !== undefined ? pctAumNum : metasCustomizadas[chave]?.pctAumentoManual,
      diasUteisManual: diasUteisNum !== undefined ? diasUteisNum : metasCustomizadas[chave]?.diasUteisManual,
    };
    const novoMap = { ...metasCustomizadas, [chave]: novaConfig };
    setMetasCustomizadas(novoMap);
    localStorage.setItem('financeiro_faturamento_metas_config', JSON.stringify(novoMap));
  };

  const carregarDados = async () => {
    setCarregando(true);
    try {
      // Carrega todo o histórico de caixas para permitir comparações com mês anterior e ano anterior
      const [resCaixas, resUnidades] = await Promise.all([
        financeiroListarCaixasDiarios(),
        listarUnidades().catch(() => []),
      ]);
      setTodosCaixas(resCaixas?.items || []);
      setUnidadesList(resUnidades || []);
    } catch (err) {
      console.error('Erro ao carregar dados de faturamento:', err);
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregarDados();
  }, []);

  // Lista consolidada de nomes de unidades presentes no sistema
  const nomesUnidades = useMemo(() => {
    const setNomes = new Set<string>();
    setNomes.add('Matriz');
    unidadesList.forEach((u) => {
      if (u.nome) setNomes.add(u.nome.trim());
    });
    todosCaixas.forEach((c) => {
      if (c.unidadeNome) setNomes.add(c.unidadeNome.trim());
    });
    return Array.from(setNomes).sort((a, b) => a.localeCompare(b));
  }, [unidadesList, todosCaixas]);

  // Cálculos dinâmicos e esquemáticos por unidade no mês selecionado
  const dadosFaturamento = useMemo(() => {
    const mesStr = String(mesSelecionado).padStart(2, '0');
    const anoStr = String(anoSelecionado);
    const prefixoMesAtual = `${anoStr}-${mesStr}`;

    // Mês anterior
    let mesAntNum = mesSelecionado - 1;
    let anoAntNum = anoSelecionado;
    if (mesAntNum === 0) {
      mesAntNum = 12;
      anoAntNum = anoSelecionado - 1;
    }
    const prefixoMesAnt = `${anoAntNum}-${String(mesAntNum).padStart(2, '0')}`;

    // Mesmo mês do ano anterior
    const prefixoAnoAnt = `${anoSelecionado - 1}-${mesStr}`;

    // Dias do mês atual
    const ultimoDiaMes = new Date(anoSelecionado, mesSelecionado, 0).getDate();
    const diasMesAtual: string[] = [];
    for (let d = 1; d <= ultimoDiaMes; d++) {
      diasMesAtual.push(`${anoStr}-${mesStr}-${String(d).padStart(2, '0')}`);
    }

    // Calcula dias úteis padrão do mês (segunda a sábado ou dias com caixa)
    let diasUteisPadrao = 0;
    for (let d = 1; d <= ultimoDiaMes; d++) {
      const dataObj = new Date(anoSelecionado, mesSelecionado - 1, d);
      const diaSemana = dataObj.getDay(); // 0 = Domingo
      if (diaSemana !== 0) {
        diasUteisPadrao++;
      }
    }

    // Processamento por unidade
    const unidadesStats = nomesUnidades.map((unidade) => {
      const chaveConfig = `${unidade}_${anoSelecionado}_${mesSelecionado}`;
      const config = metasCustomizadas[chaveConfig] || {};

      // Caixas do mês atual para esta unidade
      const caixasMesAtual = todosCaixas.filter((c) => {
        const uNome = (c.unidadeNome || 'Matriz').trim().toLowerCase();
        const alvo = unidade.trim().toLowerCase();
        return uNome === alvo && c.dataCaixa?.startsWith(prefixoMesAtual);
      });

      // Faturamento total atual (entradas brutas sem dedução de saídas)
      const faturamentoAtual = caixasMesAtual.reduce(
        (acc, c) => acc + (calcularTotalFaturadoCaixa(c) || Number(c.valorTotal) || 0),
        0
      );

      // Faturamento Mês Anterior
      const caixasMesAnt = todosCaixas.filter((c) => {
        const uNome = (c.unidadeNome || 'Matriz').trim().toLowerCase();
        const alvo = unidade.trim().toLowerCase();
        return uNome === alvo && c.dataCaixa?.startsWith(prefixoMesAnt);
      });
      const faturamentoMesAnt = caixasMesAnt.reduce(
        (acc, c) => acc + (calcularTotalFaturadoCaixa(c) || Number(c.valorTotal) || 0),
        0
      );

      // Faturamento Ano Anterior
      const caixasAnoAnt = todosCaixas.filter((c) => {
        const uNome = (c.unidadeNome || 'Matriz').trim().toLowerCase();
        const alvo = unidade.trim().toLowerCase();
        return uNome === alvo && c.dataCaixa?.startsWith(prefixoAnoAnt);
      });
      const faturamentoAnoAnt = caixasAnoAnt.reduce(
        (acc, c) => acc + (calcularTotalFaturadoCaixa(c) || Number(c.valorTotal) || 0),
        0
      );

      // Definição da Meta Mensal:
      // Se tiver meta manual, usa meta manual.
      // Se não, calcula com base no Faturamento do Mês Anterior + % de aumento configurada (padrão 0% ou configurado)
      const pctAumento = config.pctAumentoManual !== undefined ? config.pctAumentoManual : 0;
      let metaCalculada = 0;
      if (config.metaManual && config.metaManual > 0) {
        metaCalculada = config.metaManual;
      } else if (faturamentoMesAnt > 0) {
        metaCalculada = faturamentoMesAnt * (1 + pctAumento);
      } else if (faturamentoAnoAnt > 0) {
        metaCalculada = faturamentoAnoAnt * (1 + pctAumento);
      } else {
        metaCalculada = faturamentoAtual > 0 ? faturamentoAtual * (1 + pctAumento) : 10000;
      }

      const diasUteis = config.diasUteisManual || diasUteisPadrao || 21;
      const metaDiariaMedia = diasUteis > 0 ? metaCalculada / diasUteis : 0;

      // Dias com faturamento registrado no mês
      const diasComFaturamento = new Set(
        caixasMesAtual.filter((c) => (Number(c.valorTotal) || 0) > 0).map((c) => c.dataCaixa)
      ).size;

      const diasRestantes = Math.max(0, diasUteis - diasComFaturamento);

      // Valor faltante para atingir a meta
      const valorFaltante = faturamentoAtual - metaCalculada;
      const metaBatida = faturamentoAtual >= metaCalculada;
      const pctMetaCompleta = metaCalculada > 0 ? faturamentoAtual / metaCalculada : 0;

      // Média da meta diária restante (quanto precisa faturar por dia útil restante para bater a meta)
      let mediaDiariaNecessaria = 0;
      if (!metaBatida && diasRestantes > 0) {
        mediaDiariaNecessaria = Math.abs(valorFaltante) / diasRestantes;
      }

      // Detalhamento diário do mês
      const mapaDiario = new Map<string, CaixaDiarioItem[]>();
      caixasMesAtual.forEach((c) => {
        if (!mapaDiario.has(c.dataCaixa)) mapaDiario.set(c.dataCaixa, []);
        mapaDiario.get(c.dataCaixa)!.push(c);
      });

      const evolucaoDias = diasMesAtual.map((dt) => {
        const caixasDoDia = mapaDiario.get(dt) || [];
        const faturadoDia = caixasDoDia.reduce(
          (acc, c) => acc + (Number(c.valorTotal) || 0),
          0
        );
        const diferencaMetaDiaria = faturadoDia > 0 ? faturadoDia - metaDiariaMedia : -metaDiariaMedia;
        const atingiuMetaDia = faturadoDia >= metaDiariaMedia && faturadoDia > 0;

        return {
          data: dt,
          faturadoDia,
          metaDiaria: metaDiariaMedia,
          diferenca: diferencaMetaDiaria,
          atingiuMetaDia,
          qtdCaixas: caixasDoDia.length,
          caixas: caixasDoDia,
        };
      });

      return {
        unidade,
        faturamentoAtual,
        meta: metaCalculada,
        pctAumento,
        faturamentoMesAnt,
        faturamentoAnoAnt,
        valorFaltante,
        metaBatida,
        pctMetaCompleta,
        diasUteis,
        diasComFaturamento,
        diasRestantes,
        metaDiariaMedia,
        mediaDiariaNecessaria,
        evolucaoDias,
        totalCaixasRegistrados: caixasMesAtual.length,
      };
    });

    // Totais Consolidados Gerais de todas as unidades
    const totalFaturadoGeral = unidadesStats.reduce((acc, u) => acc + u.faturamentoAtual, 0);
    const totalMetaGeral = unidadesStats.reduce((acc, u) => acc + u.meta, 0);
    const totalMesAntGeral = unidadesStats.reduce((acc, u) => acc + u.faturamentoMesAnt, 0);
    const totalAnoAntGeral = unidadesStats.reduce((acc, u) => acc + u.faturamentoAnoAnt, 0);
    const qtdMetasBatidas = unidadesStats.filter((u) => u.metaBatida).length;
    const totalUnidades = unidadesStats.length;

    return {
      unidadesStats,
      totalFaturadoGeral,
      totalMetaGeral,
      totalMesAntGeral,
      totalAnoAntGeral,
      qtdMetasBatidas,
      totalUnidades,
      pctMetaGeral: totalMetaGeral > 0 ? totalFaturadoGeral / totalMetaGeral : 0,
    };
  }, [todosCaixas, nomesUnidades, anoSelecionado, mesSelecionado, metasCustomizadas]);

  // Filtragem de busca e foco de unidade
  const unidadesFiltradas = useMemo(() => {
    return dadosFaturamento.unidadesStats.filter((u) => {
      if (unidadeFoco !== 'todas' && u.unidade !== unidadeFoco) return false;
      if (termoBusca) {
        const termo = termoBusca.toLowerCase();
        return u.unidade.toLowerCase().includes(termo);
      }
      return true;
    });
  }, [dadosFaturamento.unidadesStats, unidadeFoco, termoBusca]);

  // Anos disponíveis para filtro
  const anosDisponiveis = [2023, 2024, 2025, 2026, 2027];

  return (
    <div className="space-y-6">
      {/* CABEÇALHO COM BREADCRUMB E AÇÕES */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-[#E5E8F0] shadow-xs">
        <div className="flex items-center gap-4">
          <Link
            to="/app/financeiro"
            className="p-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-gray-600 hover:bg-[#2952F3] hover:text-white hover:border-[#2952F3] transition shadow-xs cursor-pointer group"
            title="Voltar ao Painel Financeiro"
          >
            <ArrowLeft className="w-5 h-5 transition-transform group-hover:-translate-x-0.5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#2952F3] border border-blue-200 text-[11px] font-bold uppercase tracking-wider">
                Rede Própria & Filiais
              </span>
              <span className="text-xs text-gray-400">•</span>
              <span className="text-xs font-semibold text-gray-500">
                Sincronizado com Caixas Diários
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 mt-1 flex items-center gap-2.5">
              <Building2 className="w-7 h-7 text-[#2952F3]" />
              Faturamento das Unidades & Metas
            </h1>
          </div>
        </div>

        {/* SELETORES DE ANO, MÊS E ATUALIZAR */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center bg-gray-50 border border-gray-200 rounded-2xl p-1 shadow-xs">
            <select
              value={mesSelecionado}
              onChange={(e) => setMesSelecionado(Number(e.target.value))}
              className="bg-transparent text-xs sm:text-sm font-bold text-gray-800 px-3 py-1.5 focus:outline-none cursor-pointer"
            >
              {mesesNomes.map((nome, idx) => (
                <option key={idx + 1} value={idx + 1}>
                  {nome}
                </option>
              ))}
            </select>
            <select
              value={anoSelecionado}
              onChange={(e) => setAnoSelecionado(Number(e.target.value))}
              className="bg-transparent text-xs sm:text-sm font-bold text-gray-800 px-3 py-1.5 border-l border-gray-200 focus:outline-none cursor-pointer"
            >
              {anosDisponiveis.map((ano) => (
                <option key={ano} value={ano}>
                  {ano}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={carregarDados}
            disabled={carregando}
            className="p-2.5 rounded-2xl bg-white border border-gray-200 text-gray-600 hover:text-[#2952F3] hover:border-[#2952F3] transition shadow-xs cursor-pointer flex items-center gap-1.5 text-xs font-bold"
            title="Atualizar dados"
          >
            <RefreshCw className={`w-4 h-4 ${carregando ? 'animate-spin text-[#2952F3]' : ''}`} />
            <span className="hidden sm:inline">Recarregar</span>
          </button>
        </div>
      </div>

      {/* KPI CARDS CONSOLIDADOS DO MÊS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Faturado no Mês */}
        <div className="rounded-3xl border border-blue-200 bg-linear-to-br from-blue-50/90 via-white to-indigo-50/50 p-6 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A]">
              Faturamento Consolidado
            </span>
            <span className="p-2.5 rounded-2xl bg-blue-100 text-[#2952F3]">
              <TrendingUp className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
              {formatMoney(dadosFaturamento.totalFaturadoGeral)}
            </h3>
            <div className="flex items-center gap-1.5 mt-2 text-xs text-blue-700 font-semibold">
              <span>Mês: {mesesNomes[mesSelecionado - 1]}/{anoSelecionado}</span>
            </div>
          </div>
        </div>

        {/* Card 2: Meta Geral Consolidada */}
        <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Meta Total do Mês
            </span>
            <span className="p-2.5 rounded-2xl bg-amber-50 text-amber-600">
              <Target className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
              {formatMoney(dadosFaturamento.totalMetaGeral)}
            </h3>
            <div className="flex items-center justify-between mt-2 text-xs text-gray-500">
              <span>Progresso geral:</span>
              <span className={`font-bold ${dadosFaturamento.pctMetaGeral >= 1 ? 'text-emerald-600' : 'text-amber-600'}`}>
                {formatPercent(dadosFaturamento.pctMetaGeral)}
              </span>
            </div>
            <div className="w-full bg-gray-100 h-2 rounded-full mt-1.5 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  dadosFaturamento.pctMetaGeral >= 1 ? 'bg-emerald-500' : 'bg-[#2952F3]'
                }`}
                style={{ width: `${Math.min(100, dadosFaturamento.pctMetaGeral * 100)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Card 3: Metas Batidas */}
        <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Unidades com Meta Batida
            </span>
            <span className="p-2.5 rounded-2xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
              {dadosFaturamento.qtdMetasBatidas} <span className="text-base text-gray-400 font-semibold">/ {dadosFaturamento.totalUnidades}</span>
            </h3>
            <p className="mt-2 text-xs text-emerald-700 font-medium">
              {dadosFaturamento.qtdMetasBatidas === dadosFaturamento.totalUnidades
                ? '🎉 100% das unidades bateram a meta!'
                : `${dadosFaturamento.totalUnidades - dadosFaturamento.qtdMetasBatidas} unidades ainda em busca da meta`}
            </p>
          </div>
        </div>

        {/* Card 4: Comparativo com Mês Anterior */}
        <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Mês Anterior (Realizado)
            </span>
            <span className="p-2.5 rounded-2xl bg-purple-50 text-purple-600">
              <Calendar className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
              {formatMoney(dadosFaturamento.totalMesAntGeral)}
            </h3>
            <div className="flex items-center gap-1.5 mt-2 text-xs">
              {dadosFaturamento.totalFaturadoGeral >= dadosFaturamento.totalMesAntGeral ? (
                <span className="text-emerald-700 font-bold flex items-center gap-0.5">
                  <TrendingUp className="w-3.5 h-3.5" />
                  +
                  {dadosFaturamento.totalMesAntGeral > 0
                    ? formatPercent((dadosFaturamento.totalFaturadoGeral - dadosFaturamento.totalMesAntGeral) / dadosFaturamento.totalMesAntGeral)
                    : '100%'} vs mês anterior
                </span>
              ) : (
                <span className="text-rose-700 font-bold flex items-center gap-0.5">
                  <TrendingDown className="w-3.5 h-3.5" />
                  {formatPercent((dadosFaturamento.totalFaturadoGeral - dadosFaturamento.totalMesAntGeral) / dadosFaturamento.totalMesAntGeral)} vs mês anterior
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* BARRA DE FILTROS E ALTERNÂNCIA DE VISÃO */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 sm:p-5 rounded-3xl border border-[#E5E8F0] shadow-xs">
        {/* CAMPO UNIFICADO E DIGITÁVEL DE SELEÇÃO POR UNIDADES */}
        <div className="relative min-w-[260px] sm:min-w-[320px]">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={termoBusca}
              onFocus={() => setDropdownUnidadesAberto(true)}
              onChange={(e) => {
                const val = e.target.value;
                setTermoBusca(val);
                setDropdownUnidadesAberto(true);
                if (!val.trim()) {
                  setUnidadeFoco('todas');
                }
              }}
              placeholder="Digite para buscar ou selecione a unidade..."
              className="w-full pl-9 pr-9 py-2.5 rounded-2xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3]"
            />
            {termoBusca ? (
              <button
                type="button"
                onClick={() => {
                  setTermoBusca('');
                  setUnidadeFoco('todas');
                  setDropdownUnidadesAberto(false);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5 cursor-pointer"
                title="Limpar seleção"
              >
                <XCircle className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setDropdownUnidadesAberto((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5 cursor-pointer"
              >
                <ChevronRight className={`w-4 h-4 transition-transform duration-200 ${dropdownUnidadesAberto ? 'rotate-90' : ''}`} />
              </button>
            )}
          </div>

          {/* LISTA SUSPENSA COM SUGESTÕES DIGITÁVEIS */}
          {dropdownUnidadesAberto && (
            <>
              <div
                className="fixed inset-0 z-20"
                onClick={() => setDropdownUnidadesAberto(false)}
              />
              <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-2xl border border-gray-200 shadow-xl z-30 max-h-60 overflow-y-auto divide-y divide-gray-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setUnidadeFoco('todas');
                    setTermoBusca('');
                    setDropdownUnidadesAberto(false);
                  }}
                  className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-between cursor-pointer ${
                    unidadeFoco === 'todas' && !termoBusca
                      ? 'bg-blue-50 text-[#2952F3]'
                      : 'text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <span>Todas as Unidades ({nomesUnidades.length})</span>
                  {unidadeFoco === 'todas' && !termoBusca && (
                    <CheckCircle2 className="w-4 h-4 text-[#2952F3]" />
                  )}
                </button>
                {nomesUnidades
                  .filter((u) => !termoBusca || u.toLowerCase().includes(termoBusca.toLowerCase()))
                  .map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => {
                        setUnidadeFoco(u);
                        setTermoBusca(u);
                        setDropdownUnidadesAberto(false);
                      }}
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-between cursor-pointer ${
                        unidadeFoco === u
                          ? 'bg-blue-50 text-[#2952F3]'
                          : 'text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Building2 className="w-3.5 h-3.5 text-gray-400" />
                        <span>{u}</span>
                      </div>
                      {unidadeFoco === u && (
                        <CheckCircle2 className="w-4 h-4 text-[#2952F3]" />
                      )}
                    </button>
                  ))}
              </div>
            </>
          )}
        </div>

        {/* Abas de Modo de Visualização */}
        <div className="flex items-center bg-gray-100 p-1 rounded-2xl self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setModoVisao('esquematico')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
              modoVisao === 'esquematico'
                ? 'bg-white text-[#2952F3] shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Esquemático (Planilha)
          </button>
          <button
            type="button"
            onClick={() => setModoVisao('detalhado')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
              modoVisao === 'detalhado'
                ? 'bg-white text-[#2952F3] shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Cards Detalhados
          </button>
          <button
            type="button"
            onClick={() => setModoVisao('diario')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
              modoVisao === 'diario'
                ? 'bg-white text-[#2952F3] shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Metas Diárias
          </button>
        </div>
      </div>

      {/* MODO 1: TABELA ESQUEMÁTICA E DINÂMICA (ESTILO DA PLANILHA ORIGINAL) */}
      {modoVisao === 'esquematico' && (
        <div className="rounded-3xl border border-[#E5E8F0] bg-white overflow-hidden shadow-sm">
          <div className="p-5 border-b border-gray-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-blue-50 text-[#2952F3]">
                <Target className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-base font-extrabold text-gray-900">
                  Quadro Esquemático de Metas e Faturamento Mensal
                </h3>
                <p className="text-xs text-gray-500">
                  Referência: {mesesNomes[mesSelecionado - 1]} de {anoSelecionado}
                </p>
              </div>
            </div>
            <span className="text-xs text-gray-400 font-medium hidden md:inline">
              Clique no botão de engrenagem para ajustar meta manual ou % de aumento
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-200 text-[11px] font-bold text-gray-600 uppercase tracking-wider">
                  <th className="py-3.5 px-4">Unidade</th>
                  <th className="py-3.5 px-4 text-center">Status Meta</th>
                  <th className="py-3.5 px-4 text-right">Faturamento Atual</th>
                  <th className="py-3.5 px-4 text-right">Meta Mensal</th>
                  <th className="py-3.5 px-4 text-center">% Aumento</th>
                  <th className="py-3.5 px-4 text-right">Faltante / Excedente</th>
                  <th className="py-3.5 px-4 text-center">% Atingido</th>
                  <th className="py-3.5 px-4 text-right">Mês Anterior</th>
                  <th className="py-3.5 px-4 text-right">Ano Anterior</th>
                  <th className="py-3.5 px-4 text-center">Dias Úteis Rest.</th>
                  <th className="py-3.5 px-4 text-right">Meta Diária Rest.</th>
                  <th className="py-3.5 px-4 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-xs">
                {unidadesFiltradas.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="py-12 text-center text-gray-400 font-medium">
                      Nenhuma unidade encontrada para os filtros aplicados.
                    </td>
                  </tr>
                ) : (
                  unidadesFiltradas.map((u) => {
                    return (
                      <tr key={u.unidade} className="hover:bg-blue-50/40 transition">
                        <td className="py-3.5 px-4 font-bold text-gray-900 flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-gray-400 shrink-0" />
                          <span>{u.unidade}</span>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                              u.metaBatida
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                : 'bg-amber-100 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {u.metaBatida ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                SIM
                              </>
                            ) : (
                              <>
                                <XCircle className="w-3.5 h-3.5 text-amber-600" />
                                NÃO
                              </>
                            )}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-extrabold text-gray-900">
                          {formatMoney(u.faturamentoAtual)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold text-blue-700">
                          {formatMoney(u.meta)}
                        </td>
                        <td className="py-3.5 px-4 text-center font-medium text-gray-600">
                          {u.pctAumento !== 0 ? (
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                u.pctAumento > 0
                                  ? 'bg-blue-50 text-blue-700'
                                  : 'bg-orange-50 text-orange-700'
                              }`}
                            >
                              {u.pctAumento > 0 ? `+${formatPercent(u.pctAumento)}` : formatPercent(u.pctAumento)}
                            </span>
                          ) : (
                            <span className="text-gray-400">-</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold">
                          <span
                            className={
                              u.valorFaltante >= 0
                                ? 'text-emerald-700 font-bold'
                                : 'text-rose-600 font-bold'
                            }
                          >
                            {u.valorFaltante >= 0 ? `+${formatMoney(u.valorFaltante)}` : formatMoney(u.valorFaltante)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center font-bold">
                          <span
                            className={
                              u.pctMetaCompleta >= 1
                                ? 'text-emerald-600 font-extrabold'
                                : 'text-gray-700'
                            }
                          >
                            {formatPercent(u.pctMetaCompleta)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right text-gray-600">
                          {formatMoney(u.faturamentoMesAnt)}
                        </td>
                        <td className="py-3.5 px-4 text-right text-gray-500">
                          {formatMoney(u.faturamentoAnoAnt)}
                        </td>
                        <td className="py-3.5 px-4 text-center text-gray-600 font-medium">
                          {u.diasRestantes} dias
                        </td>
                        <td className="py-3.5 px-4 text-right font-medium">
                          {u.metaBatida ? (
                            <span className="text-emerald-600 font-bold text-[11px]">
                              ALCANÇADA
                            </span>
                          ) : (
                            <span className="text-amber-700 font-bold">
                              {formatMoney(u.mediaDiariaNecessaria)}/dia
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              setModalMetaAberta({
                                unidadeNome: u.unidade,
                                metaCalculada: u.meta,
                                metaManual: currencyInputFormatter.format(u.meta || 0),
                                pctAumento: (u.pctAumento * 100).toString(),
                                diasUteis: u.diasUteis.toString(),
                              })
                            }
                            className="px-2.5 py-1 rounded-xl bg-gray-100 hover:bg-[#2952F3] hover:text-white text-gray-700 font-semibold text-[11px] transition cursor-pointer shadow-2xs"
                            title="Ajustar Meta / Dias Úteis"
                          >
                            Ajustar
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {unidadesFiltradas.length > 0 && (
                <tfoot>
                  <tr className="bg-gray-100/90 font-extrabold text-xs text-gray-900 border-t-2 border-gray-300">
                    <td className="py-4 px-4 uppercase tracking-wider">TOTAL GERAL</td>
                    <td className="py-4 px-4 text-center text-emerald-800">
                      {dadosFaturamento.qtdMetasBatidas} / {dadosFaturamento.totalUnidades} batidas
                    </td>
                    <td className="py-4 px-4 text-right text-[#1E3A8A] text-sm">
                      {formatMoney(dadosFaturamento.totalFaturadoGeral)}
                    </td>
                    <td className="py-4 px-4 text-right text-blue-800 text-sm">
                      {formatMoney(dadosFaturamento.totalMetaGeral)}
                    </td>
                    <td className="py-4 px-4 text-center text-gray-400">-</td>
                    <td className="py-4 px-4 text-right">
                      <span
                        className={
                          dadosFaturamento.totalFaturadoGeral >= dadosFaturamento.totalMetaGeral
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                        }
                      >
                        {formatMoney(dadosFaturamento.totalFaturadoGeral - dadosFaturamento.totalMetaGeral)}
                      </span>
                    </td>
                    <td className="py-4 px-4 text-center text-emerald-700 font-extrabold">
                      {formatPercent(dadosFaturamento.pctMetaGeral)}
                    </td>
                    <td className="py-4 px-4 text-right text-gray-700">
                      {formatMoney(dadosFaturamento.totalMesAntGeral)}
                    </td>
                    <td className="py-4 px-4 text-right text-gray-600">
                      {formatMoney(dadosFaturamento.totalAnoAntGeral)}
                    </td>
                    <td colSpan={3} className="py-4 px-4"></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* MODO 2: CARDS DETALHADOS POR UNIDADE (EXIBIDO APÓS FILTRAGEM OU SELEÇÃO) */}
      {modoVisao === 'detalhado' && (
        !temFiltroUnidadeAtivo ? (
          <div className="rounded-3xl border border-dashed border-gray-300 bg-white p-12 text-center shadow-xs">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#2952F3] mx-auto mb-3">
              <Search className="w-7 h-7" />
            </div>
            <h3 className="text-base font-extrabold text-gray-900">
              Selecione ou busque uma unidade para visualizar os Cards Detalhados
            </h3>
            <p className="text-xs text-gray-500 max-w-md mx-auto mt-1">
              Utilize o campo de busca acima para pesquisar pelo nome da unidade ou clique para selecionar na lista.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {unidadesFiltradas.map((u) => (
              <div
                key={u.unidade}
                className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm hover:shadow-md transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2.5 rounded-2xl bg-blue-50 text-[#2952F3]">
                        <Building2 className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="text-lg font-bold text-gray-900">{u.unidade}</h4>
                        <span className="text-xs text-gray-500">
                          {u.totalCaixasRegistrados} caixas no período
                        </span>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold ${
                        u.metaBatida
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {u.metaBatida ? 'Meta Batida 🎉' : 'Meta em Aberto'}
                    </span>
                  </div>

                  <div className="mt-5 space-y-3">
                    <div className="flex justify-between items-baseline">
                      <span className="text-xs font-semibold text-gray-500">Faturamento Realizado:</span>
                      <span className="text-xl font-extrabold text-gray-900">{formatMoney(u.faturamentoAtual)}</span>
                    </div>

                    <div className="flex justify-between items-baseline">
                      <span className="text-xs font-semibold text-gray-500">Meta Estabelecida:</span>
                      <span className="text-sm font-bold text-blue-700">{formatMoney(u.meta)}</span>
                    </div>

                    {/* Barra de Progresso */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-gray-400">Progresso da Meta</span>
                        <span className={`font-bold ${u.metaBatida ? 'text-emerald-600' : 'text-blue-700'}`}>
                          {formatPercent(u.pctMetaCompleta)}
                        </span>
                      </div>
                      <div className="w-full bg-gray-100 h-2.5 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            u.metaBatida ? 'bg-emerald-500' : 'bg-[#2952F3]'
                          }`}
                          style={{ width: `${Math.min(100, u.pctMetaCompleta * 100)}%` }}
                        />
                      </div>
                    </div>

                    <div className="pt-2 border-t border-gray-100 grid grid-cols-2 gap-2 text-xs">
                      <div className="bg-gray-50 p-2.5 rounded-2xl">
                        <span className="text-[10px] text-gray-400 font-semibold block uppercase">Mês Anterior</span>
                        <strong className="text-gray-800 font-bold">{formatMoney(u.faturamentoMesAnt)}</strong>
                      </div>
                      <div className="bg-gray-50 p-2.5 rounded-2xl">
                        <span className="text-[10px] text-gray-400 font-semibold block uppercase">Meta Diária Média</span>
                        <strong className="text-gray-800 font-bold">{formatMoney(u.metaDiariaMedia)}</strong>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-5 pt-3 border-t border-gray-100 flex items-center justify-between">
                  <span className="text-xs text-gray-500 font-medium">
                    {u.metaBatida
                      ? `Excedente: +${formatMoney(u.valorFaltante)}`
                      : `Faltam: ${formatMoney(Math.abs(u.valorFaltante))}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setUnidadeFoco(u.unidade);
                      setTermoBusca(u.unidade);
                      setModoVisao('diario');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#2952F3] hover:underline cursor-pointer"
                  >
                    Ver Metas Diárias <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* MODO 3: VISUALIZAÇÃO ESQUEMÁTICA DIÁRIA DO MÊS (EXIBIDO APÓS FILTRAGEM OU SELEÇÃO) */}
      {modoVisao === 'diario' && (
        !temFiltroUnidadeAtivo ? (
          <div className="rounded-3xl border border-dashed border-gray-300 bg-white p-12 text-center shadow-xs">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#2952F3] mx-auto mb-3">
              <Calendar className="w-7 h-7" />
            </div>
            <h3 className="text-base font-extrabold text-gray-900">
              Selecione ou busque uma unidade para visualizar as Metas Diárias
            </h3>
            <p className="text-xs text-gray-500 max-w-md mx-auto mt-1">
              Escolha uma unidade no campo de pesquisa acima para analisar o desempenho diário detalhado de cada dia do mês.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {unidadesFiltradas.map((u) => (
              <div key={u.unidade} className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-gray-100">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-2xl bg-blue-50 text-[#2952F3]">
                      <Building2 className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-lg font-extrabold text-gray-900">{u.unidade}</h3>
                      <p className="text-xs text-gray-500">
                        Faturamento total: <strong className="text-gray-900">{formatMoney(u.faturamentoAtual)}</strong> | Meta:{' '}
                        <strong className="text-blue-700">{formatMoney(u.meta)}</strong> | Meta Diária: <strong className="text-gray-700">{formatMoney(u.metaDiariaMedia)}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold ${
                        u.metaBatida ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {u.metaBatida ? 'Meta Batida' : 'Meta Não Batida'}
                    </span>
                  </div>
                </div>

                {/* Grid diário do mês */}
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7 gap-2.5">
                  {u.evolucaoDias.map((dia) => {
                    const diaNum = dia.data.split('-')[2];
                    const teveFaturamento = dia.faturadoDia > 0;
                    return (
                      <div
                        key={dia.data}
                        className={`p-3 rounded-2xl border text-center transition ${
                          dia.atingiuMetaDia
                            ? 'border-emerald-200 bg-emerald-50/50'
                            : teveFaturamento
                            ? 'border-amber-200 bg-amber-50/30'
                            : 'border-gray-100 bg-gray-50/50 opacity-60'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-bold text-gray-500">
                          <span>Dia {diaNum}</span>
                          {dia.atingiuMetaDia && <CheckCircle2 className="w-3 h-3 text-emerald-600" />}
                        </div>
                        <p className="mt-1 text-xs font-extrabold text-gray-900">
                          {teveFaturamento ? formatMoney(dia.faturadoDia) : '-'}
                        </p>
                        <span
                          className={`text-[9px] font-bold block mt-0.5 ${
                            dia.diferenca >= 0 ? 'text-emerald-700' : 'text-gray-400'
                          }`}
                        >
                          {teveFaturamento
                            ? dia.diferenca >= 0
                              ? `+${formatMoney(dia.diferenca)}`
                              : formatMoney(dia.diferenca)
                            : 'Sem caixa'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* MODAL DE AJUSTE DE METAS & DIAS ÚTEIS */}
      {modalMetaAberta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-white rounded-3xl p-6 shadow-xl border border-gray-100 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Target className="w-5 h-5 text-[#2952F3]" />
                <h3 className="text-lg font-bold text-gray-900">
                  Configurar Meta da Unidade
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalMetaAberta(null)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer p-1"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-gray-500">
              Ajuste as diretrizes de meta e dias úteis para a unidade{' '}
              <strong className="text-gray-900">{modalMetaAberta.unidadeNome}</strong> no mês{' '}
              {mesesNomes[mesSelecionado - 1]}/{anoSelecionado}.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Aumento/Diminuição da meta mensal em %
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.1"
                    value={modalMetaAberta.pctAumento}
                    onChange={(e) => {
                      const novoPctStr = e.target.value;
                      const pNum = parseFloat(novoPctStr) / 100;
                      // Recalcula o valor da Meta em R$ automaticamente na tela
                      const uAtual = dadosFaturamento.unidadesStats.find(
                        (item) => item.unidade === modalMetaAberta.unidadeNome
                      );
                      const baseAnt = uAtual?.faturamentoMesAnt || uAtual?.faturamentoAnoAnt || uAtual?.faturamentoAtual || 0;
                      const novaMetaCalculada = !isNaN(pNum) && baseAnt > 0 ? baseAnt * (1 + pNum) : baseAnt;

                      setModalMetaAberta({
                        ...modalMetaAberta,
                        pctAumento: novoPctStr,
                        metaManual: novaMetaCalculada > 0 ? currencyInputFormatter.format(novaMetaCalculada) : modalMetaAberta.metaManual,
                      });
                    }}
                    placeholder="Ex: 5 (para +5%) ou -5 (para -5%)"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]"
                  />
                  <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">
                    %
                  </span>
                </div>
                <span className="text-[10px] text-gray-400 mt-1 block">
                  Altera a meta proporcionalmente sobre o faturamento do mês anterior ({formatMoney(dadosFaturamento.unidadesStats.find((item) => item.unidade === modalMetaAberta.unidadeNome)?.faturamentoMesAnt || 0)}).
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Meta Mensal Resultante / Fixa (R$)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-500 select-none pointer-events-none">
                    R$
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={modalMetaAberta.metaManual}
                    onChange={(e) => {
                      const novoValorStr = formatCurrencyMask(e.target.value);
                      const valNum = parseCurrencyValue(novoValorStr);
                      const uAtual = dadosFaturamento.unidadesStats.find(
                        (item) => item.unidade === modalMetaAberta.unidadeNome
                      );
                      const baseAnt = uAtual?.faturamentoMesAnt || uAtual?.faturamentoAnoAnt || 0;
                      let novoPct = '';
                      if (baseAnt > 0 && valNum > 0) {
                        novoPct = (((valNum - baseAnt) / baseAnt) * 100).toFixed(1);
                      }
                      setModalMetaAberta({
                        ...modalMetaAberta,
                        metaManual: novoValorStr,
                        pctAumento: novoPct,
                      });
                    }}
                    placeholder="0,00"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]"
                  />
                </div>
                <span className="text-[10px] text-gray-400 mt-1 block">
                  Valor final em R$ estabelecido como meta mensal para esta unidade.
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Dias Úteis de Funcionamento
                </label>
                <input
                  type="number"
                  value={modalMetaAberta.diasUteis}
                  onChange={(e) =>
                    setModalMetaAberta({ ...modalMetaAberta, diasUteis: e.target.value })
                  }
                  placeholder="Ex: 21"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setModalMetaAberta(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const mNum = parseCurrencyValue(modalMetaAberta.metaManual);
                  const pNum = parseFloat(modalMetaAberta.pctAumento) / 100;
                  const dNum = parseInt(modalMetaAberta.diasUteis, 10);
                  salvarMetaConfig(
                    modalMetaAberta.unidadeNome,
                    mNum > 0 ? mNum : undefined,
                    !isNaN(pNum) ? pNum : undefined,
                    !isNaN(dNum) ? dNum : undefined
                  );
                  setModalMetaAberta(null);
                }}
                className="px-5 py-2.5 rounded-xl bg-[#2952F3] text-white text-xs font-bold hover:bg-[#1D4ED8] transition cursor-pointer shadow-sm"
              >
                Salvar Configuração
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
