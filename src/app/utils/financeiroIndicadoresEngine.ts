import type {
  AuditoriaFinanceiraResumo,
  CanalReceitaFiltro,
  ComparativoIndicadorRow,
  DashboardDadosBrutos,
  DashboardFinanceiroConfig,
  DashboardFinanceiroResultado,
  DashboardFiltros,
  DesempenhoUnidadeRow,
  DiagnosticoItem,
  DreLinha,
  FonteFinanceiraResumoRow,
  IndicadorChave,
  NaturezaCustoGerencial,
  ProjecaoFluxoDia,
  ProjetoRoiCalculado,
  SerieMensalDashboard,
} from '../types/financeiroDashboard';
import type { FinanceiroDespesa, CaixaDiarioItem } from './financeiroApi';
import { deduplicarCaixas } from './financeiroApi';
import { extrairDataDespesa, unificarDespesasRepetidas } from './financeiroDeduplicacao';
import { normalizarNomeUnidade } from './unidadesOficiais';
import { calcularComissaoUnidade, obterChaveComissao } from '../services/comissoesService';
import { normalizarTexto, obterNomeCanonicoUnidade } from './planilhaFaturamentoParser';

export const criarConfigPadraoDashboard = (): DashboardFinanceiroConfig => ({
  parametros: {
    saldoCaixaBancos: 0,
    ativoCirculanteOutros: 0,
    passivoCirculanteOutros: 0,
    investimentoTotal: 0,
    patrimonioLiquido: 0,
    aliquotaImpostoPadraoPct: 0,
    depreciacaoAmortizacaoMensal: 0,
    pacientesPorAno: {},
  },
  classificacaoPorDespesaId: {},
  classificacaoPorTipo: {},
  classificacaoPorCusto: {},
  metas: {
    faturamento: { indicadorChave: 'faturamento', metaValor: null, referenciaMercado: null },
    lucro_bruto: { indicadorChave: 'lucro_bruto', metaValor: null, referenciaMercado: null },
    ponto_equilibrio: { indicadorChave: 'ponto_equilibrio', metaValor: null, referenciaMercado: null },
    margem_lucro: { indicadorChave: 'margem_lucro', metaValor: 15, referenciaMercado: 12 },
    margem_contribuicao: { indicadorChave: 'margem_contribuicao', metaValor: 55, referenciaMercado: 50 },
    liquidez_corrente: { indicadorChave: 'liquidez_corrente', metaValor: 1.5, referenciaMercado: 1.2 },
    ebitda: { indicadorChave: 'ebitda', metaValor: null, referenciaMercado: null },
    lucratividade: { indicadorChave: 'lucratividade', metaValor: 15, referenciaMercado: 12 },
    rentabilidade: { indicadorChave: 'rentabilidade', metaValor: 3, referenciaMercado: 2 },
    roi: { indicadorChave: 'roi', metaValor: 25, referenciaMercado: 20 },
    ticket_medio: { indicadorChave: 'ticket_medio', metaValor: null, referenciaMercado: null },
    giro_estoque: { indicadorChave: 'giro_estoque', metaValor: 2, referenciaMercado: 1.5 },
    custos_fixos_pct: { indicadorChave: 'custos_fixos_pct', metaValor: 35, referenciaMercado: 40 },
    roe: { indicadorChave: 'roe', metaValor: 18, referenciaMercado: 15 },
    cobertura_juros: { indicadorChave: 'cobertura_juros', metaValor: 3, referenciaMercado: 2.5 },
    tpv: { indicadorChave: 'tpv', metaValor: null, referenciaMercado: null },
  },
  projetosRoi: [],
  formulasPersonalizadas: [],
});

const normTexto = (v?: string | null) =>
  String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const escolherMelhorRotulo = (atual: string | undefined, candidato: string): string => {
  if (!atual) return candidato;
  const atualTodoMaiusculo = atual === atual.toUpperCase() && atual !== atual.toLowerCase();
  const candTodoMaiusculo = candidato === candidato.toUpperCase() && candidato !== candidato.toLowerCase();
  if (atualTodoMaiusculo && !candTodoMaiusculo) return candidato;
  return atual;
};

const acumularDetalheMapa = (
  mapa: Map<string, { label: string; valor: number }>,
  categoriaRaw: string,
  valor: number,
) => {
  const chave = normTexto(categoriaRaw) || 'outros';
  const cur = mapa.get(chave);
  if (!cur) {
    mapa.set(chave, { label: categoriaRaw, valor });
  } else {
    cur.label = escolherMelhorRotulo(cur.label, categoriaRaw);
    cur.valor += valor;
  }
};

const MESES_PT_ABREV: Record<string, string> = {
  jan: '01',
  fev: '02',
  mar: '03',
  abr: '04',
  mai: '05',
  jun: '06',
  jul: '07',
  ago: '08',
  set: '09',
  out: '10',
  nov: '11',
  dez: '12',
};

const parseIsoDate = (raw?: string | null): string => {
  const txt = String(raw || '').trim();
  if (!txt) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(txt)) return txt.slice(0, 10);
  if (/^\d{4}-\d{2}$/.test(txt)) return `${txt}-01`;
  const isoSlash = txt.match(/^(\d{4})\/(\d{2})\/(\d{2})/);
  if (isoSlash) return `${isoSlash[1]}-${isoSlash[2]}-${isoSlash[3]}`;
  const ymSlash = txt.match(/^(\d{4})\/(\d{2})$/);
  if (ymSlash) return `${ymSlash[1]}-${ymSlash[2]}-01`;
  const br = txt.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const mySlash = txt.match(/^(\d{2})\/(\d{4})$/);
  if (mySlash) return `${mySlash[2]}-${mySlash[1]}-01`;
  const mesPt = normTexto(txt).match(/^(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[\/\-](\d{4})$/);
  if (mesPt && MESES_PT_ABREV[mesPt[1]]) return `${mesPt[2]}-${MESES_PT_ABREV[mesPt[1]]}-01`;
  return '';
};

const calcularValorCaixaLiquido = (cx: Partial<CaixaDiarioItem> | null | undefined): number => {
  if (!cx) return 0;
  const entradas =
    (Number(cx.valorDinheiro) || 0) +
    (Number(cx.valorPix) || 0) +
    (Number(cx.valorDebito) || 0) +
    (Number(cx.valorCredito) || 0) +
    (Number(cx.valorOutros) || 0);
  const saidas = Number(cx.valorSaida) || 0;
  if (entradas > 0 || saidas > 0) {
    return Math.max(0, entradas - saidas);
  }
  return Math.max(0, Number(cx.valorTotal) || 0);
};

const isCaixaPendenteRecebimento = (status?: string | null): boolean => {
  const s = String(status || '').trim().toLowerCase();
  if (!s) return false;
  if (s === 'pendente') return true;
  const tokens = s.split('|').map((t) => t.trim()).filter(Boolean);
  if (tokens.includes('conferido') || tokens.includes('checked') || tokens.includes('received')) {
    return false;
  }
  return tokens.includes('not_received') || tokens.includes('not_sent');
};

const filtrarCaixasValidos = (
  caixas: CaixaDiarioItem[] = [],
  caixasExcluidos: DashboardDadosBrutos['caixasExcluidos'] = [],
): CaixaDiarioItem[] => {
  const idsExcluidos = new Set(
    (caixasExcluidos || []).map((e) => String(e?.id || '').trim()).filter(Boolean),
  );
  const validos = (caixas || []).filter((c) => {
    if (!c) return false;
    const resp = String(c.responsavel || '').trim();
    if (resp === 'Central Worklab (8188)' || resp === 'Lançamento Oficial Worklab') {
      return false;
    }
    const cId = String(c.id || '').trim();
    if (cId && idsExcluidos.has(cId)) return false;
    return true;
  });
  return deduplicarCaixas(validos);
};

const resolverUnidadePorVinculo = (
  unidadeExplicita: string | undefined | null,
  nomeParceiro: string | undefined | null,
  vinculos?: Record<string, string>,
): string => {
  const u = String(unidadeExplicita || '').trim();
  if (u) return u;
  const parceiroNorm = normTexto(nomeParceiro);
  if (!parceiroNorm || !vinculos) return '';
  for (const [k, v] of Object.entries(vinculos)) {
    if (normTexto(k) === parceiroNorm && v && v.trim()) {
      return v.trim();
    }
  }
  return '';
};

const dentroDoPeriodo = (dataIso: string, inicio: string, fim: string): boolean => {
  if (!dataIso) return false;
  if (inicio && dataIso < inicio) return false;
  if (fim && dataIso > fim) return false;
  return true;
};

const unidadeCorresponde = (
  unidadeItem: string | undefined | null,
  filtroUnidade: string,
  descricaoItem?: string | null,
): boolean => {
  if (!filtroUnidade || filtroUnidade === 'TODAS') return true;
  const normItem = normTexto(normalizarNomeUnidade(unidadeItem || 'Matriz', descricaoItem || undefined));
  const normFiltro = normTexto(normalizarNomeUnidade(filtroUnidade));
  return normItem === normFiltro;
};

export const FILTRO_CUSTO_ESPECIAL = {
  NAO_INFORMADO: '__NAO_INFORMADO__',
  INFERIDOS: '__INFERIDOS__',
  INFERIDO_FIXO: '__INFERIDO_FIXO__',
  INFERIDO_VARIAVEL: '__INFERIDO_VARIAVEL__',
  SEM_CLASSIFICACAO: '__SEM_CLASSIFICACAO__',
} as const;

export const OPCOES_FILTRO_CUSTO_ESPECIAL: Array<{ valor: string; rotulo: string }> = [
  { valor: FILTRO_CUSTO_ESPECIAL.NAO_INFORMADO, rotulo: 'Não informado (Custo em branco)' },
  { valor: FILTRO_CUSTO_ESPECIAL.INFERIDOS, rotulo: 'Inferidos pela categoria (sem Custo)' },
  { valor: FILTRO_CUSTO_ESPECIAL.INFERIDO_FIXO, rotulo: 'Inferidos como Fixo' },
  { valor: FILTRO_CUSTO_ESPECIAL.INFERIDO_VARIAVEL, rotulo: 'Inferidos como Variável' },
  { valor: FILTRO_CUSTO_ESPECIAL.SEM_CLASSIFICACAO, rotulo: 'Sem classificação (nem Fixo/Variável)' },
];

export const ROTULO_NATUREZA_GERENCIAL: Record<NaturezaCustoGerencial, string> = {
  fixo: 'Fixo',
  variavel: 'Variável',
  imposto: 'Imposto',
  juros: 'Juros',
  depreciacao_amortizacao: 'Depreciação/Amort.',
  investimento: 'Investimento',
  nao_classificado: 'Sem classificação',
};

export const despesaCorrespondeFiltroCusto = (
  despesa: FinanceiroDespesa,
  filtroCusto: string,
  config: DashboardFinanceiroConfig = criarConfigPadraoDashboard(),
): boolean => {
  const filtro = String(filtroCusto || '').trim();
  if (!filtro) return true;

  if (filtro === FILTRO_CUSTO_ESPECIAL.NAO_INFORMADO) {
    return !String(despesa.custo || '').trim();
  }

  if (
    filtro === FILTRO_CUSTO_ESPECIAL.INFERIDOS ||
    filtro === FILTRO_CUSTO_ESPECIAL.INFERIDO_FIXO ||
    filtro === FILTRO_CUSTO_ESPECIAL.INFERIDO_VARIAVEL ||
    filtro === FILTRO_CUSTO_ESPECIAL.SEM_CLASSIFICACAO
  ) {
    const { natureza, explicita } = classificarNaturezaDespesa(despesa, config);
    if (explicita) return false;
    if (filtro === FILTRO_CUSTO_ESPECIAL.INFERIDOS) return natureza !== 'nao_classificado';
    if (filtro === FILTRO_CUSTO_ESPECIAL.INFERIDO_FIXO) return natureza === 'fixo';
    if (filtro === FILTRO_CUSTO_ESPECIAL.INFERIDO_VARIAVEL) return natureza === 'variavel';
    return natureza === 'nao_classificado';
  }

  return String(despesa.custo || '').trim().toUpperCase() === filtro.toUpperCase();
};

export const classificarNaturezaDespesa = (
  despesa: FinanceiroDespesa,
  config: DashboardFinanceiroConfig,
): { natureza: NaturezaCustoGerencial; explicita: boolean } => {
  const idKey = despesa.id != null ? String(despesa.id) : '';
  if (idKey && config.classificacaoPorDespesaId?.[idKey]) {
    return { natureza: config.classificacaoPorDespesaId[idKey], explicita: true };
  }

  const tipoKey = normTexto(despesa.tipo);
  const custoKey = normTexto(despesa.custo);
  const desc = normTexto(despesa.descricao);

  // 1. Se a despesa foi explicitamente lançada no módulo Despesas com Custo = Fixo / Variável (ou Imposto / Juros)
  if (custoKey) {
    if (custoKey.includes('depreci') || custoKey.includes('amortiz')) {
      return { natureza: 'depreciacao_amortizacao', explicita: true };
    }
    if (custoKey.includes('juro')) {
      return { natureza: 'juros', explicita: true };
    }
    if (custoKey.includes('impost') || custoKey.includes('tribut')) {
      return { natureza: 'imposto', explicita: true };
    }
    if (custoKey.includes('invest')) {
      return { natureza: 'investimento', explicita: true };
    }
    if (custoKey.includes('fix')) {
      // Se o tipo/descrição indicar imposto/juros/D&A, respeita exceção contábil se mapeada no tipo
      const tipoMapeado = Object.entries(config.classificacaoPorTipo || {}).find(
        ([k]) => normTexto(k) === tipoKey,
      )?.[1];
      if (tipoMapeado && tipoMapeado !== 'fixo' && tipoMapeado !== 'variavel') {
        return { natureza: tipoMapeado, explicita: true };
      }
      return { natureza: 'fixo', explicita: true };
    }
    if (custoKey.includes('var')) {
      const tipoMapeado = Object.entries(config.classificacaoPorTipo || {}).find(
        ([k]) => normTexto(k) === tipoKey,
      )?.[1];
      if (tipoMapeado && tipoMapeado !== 'fixo' && tipoMapeado !== 'variavel') {
        return { natureza: tipoMapeado, explicita: true };
      }
      return { natureza: 'variavel', explicita: true };
    }
  }

  for (const [k, nat] of Object.entries(config.classificacaoPorCusto || {})) {
    if (normTexto(k) === custoKey && nat) return { natureza: nat, explicita: true };
  }
  for (const [k, nat] of Object.entries(config.classificacaoPorTipo || {})) {
    if (normTexto(k) === tipoKey && nat) return { natureza: nat, explicita: true };
  }

  const combinado = `${custoKey} ${tipoKey} ${desc}`;

  if (!custoKey && /\b(depreciacao|amortizacao)\b/.test(combinado)) {
    return { natureza: 'depreciacao_amortizacao', explicita: false };
  }
  if (!custoKey && /\b(juros?|encargos? bancarios?|tarifas? bancarias?|iof|multas? financeiras?)\b/.test(combinado)) {
    return { natureza: 'juros', explicita: false };
  }
  if (!custoKey && /\b(impostos?|tributos?|das|iss|irpj|csll|pis|cofins|inss|fgts|icms|simples nacional|guias? tributarias?)\b/.test(combinado)) {
    return { natureza: 'imposto', explicita: false };
  }
  if (!custoKey && /\b(investimentos?|equipamentos?|reformas?|aquisic(?:ao|oes)|imobilizados?|capex)\b/.test(combinado)) {
    return { natureza: 'investimento', explicita: false };
  }
  if (
    !custoKey &&
    /\b(varia(?:vel|veis)|insumos?|reagentes?|materiais? hospitalar(?:es)?|coletas?|embalagens?|fretes?|comiss(?:ao|oes)|apoio|laboratorios? de apoio|terceirizados?|exames?|descartave(?:l|is)|seringas?|agulhas?|tubos?|fornecedores?)\b/.test(
      combinado,
    )
  ) {
    return { natureza: 'variavel', explicita: false };
  }
  if (
    !custoKey &&
    /\b(fixos?|alugu(?:el|eis)|salarios?|folhas?|pro-labore|prolabore|energia|agua|internet|telefonia|softwares?|sistemas?|contabilidade|seguros?|limpeza|seguranca|condominios?|manutenc(?:ao|oes))\b/.test(
      combinado,
    )
  ) {
    return { natureza: 'fixo', explicita: false };
  }

  // Fallback transparente: não mistura despesas sem classificação de custo dentro dos Custos Fixos
  return { natureza: 'nao_classificado', explicita: false };
};

const extrairValorUnitarioProduto = (p: DashboardDadosBrutos['produtosEstoque'][number]): number => {
  const candidatos = [
    p.custoUnitario,
    p.valorUnitario,
    p.precoUnitario,
    Number(p.nfeDetails?.valorUnitario),
  ];
  for (const c of candidatos) {
    if (typeof c === 'number' && Number.isFinite(c) && c > 0) return c;
  }
  const vTotal = Number(p.nfeDetails?.valorTotal);
  const qtd = Number(p.qtdDisponivel);
  if (Number.isFinite(vTotal) && vTotal > 0 && Number.isFinite(qtd) && qtd > 0) {
    return vTotal / qtd;
  }
  return 0;
};

const mesesNoIntervalo = (inicio: string, fim: string): number => {
  if (!inicio || !fim) return 1;
  const [ai, mi] = inicio.slice(0, 7).split('-').map(Number);
  const [af, mf] = fim.slice(0, 7).split('-').map(Number);
  if (!ai || !mi || !af || !mf) return 1;
  return Math.max(1, (af - ai) * 12 + (mf - mi) + 1);
};

const calcularPacientesAtendidosPeriodo = (
  pacientesPorAno: Record<string, number> | undefined,
  dataInicio: string,
  dataFim: string,
): number | null => {
  if (!pacientesPorAno || typeof pacientesPorAno !== 'object') return null;
  const ini = parseIsoDate(dataInicio);
  const fim = parseIsoDate(dataFim);
  if (!ini || !fim || ini > fim) return null;

  const dIni = new Date(`${ini}T00:00:00`);
  const dFim = new Date(`${fim}T00:00:00`);
  if (Number.isNaN(dIni.getTime()) || Number.isNaN(dFim.getTime())) return null;

  let totalPacientes = 0;
  let algumAnoConfigurado = false;
  const startYear = dIni.getFullYear();
  const startMonth = dIni.getMonth();
  const endYear = dFim.getFullYear();
  const endMonth = dFim.getMonth();

  for (let y = startYear; y <= endYear; y++) {
    const pacAno = Number(pacientesPorAno[String(y)]) || 0;
    const mStart = y === startYear ? startMonth : 0;
    const mEnd = y === endYear ? endMonth : 11;
    for (let m = mStart; m <= mEnd; m++) {
      if (pacAno <= 0) continue;
      algumAnoConfigurado = true;
      const daysInMonth = new Date(y, m + 1, 0).getDate();
      const firstDay = y === startYear && m === startMonth ? dIni.getDate() : 1;
      const lastDay = y === endYear && m === endMonth ? dFim.getDate() : daysInMonth;
      const overlapDays = Math.max(0, lastDay - firstDay + 1);
      totalPacientes += (pacAno / 12) * (overlapDays / daysInMonth);
    }
  }

  if (!algumAnoConfigurado) return null;
  return Math.max(1, Math.round(totalPacientes));
};

const obterPeriodoAnterior = (inicio: string, fim: string): { inicio: string; fim: string } => {
  if (!inicio || !fim) return { inicio: '', fim: '' };
  const dIni = new Date(`${inicio}T12:00:00`);
  const dFim = new Date(`${fim}T12:00:00`);
  if (Number.isNaN(dIni.getTime()) || Number.isNaN(dFim.getTime())) return { inicio: '', fim: '' };
  const diffDias = Math.max(1, Math.round((dFim.getTime() - dIni.getTime()) / 86_400_000) + 1);
  const prevFim = new Date(dIni.getTime() - 86_400_000);
  const prevIni = new Date(prevFim.getTime() - (diffDias - 1) * 86_400_000);
  return {
    inicio: prevIni.toISOString().slice(0, 10),
    fim: prevFim.toISOString().slice(0, 10),
  };
};

const adicionarDiasIso = (baseIso: string, dias: number): string => {
  const dt = new Date(`${baseIso}T12:00:00`);
  dt.setDate(dt.getDate() + dias);
  return dt.toISOString().slice(0, 10);
};

const fonteCorresponde = (fonteItem: string | undefined | null, filtroFonte?: string): boolean => {
  if (!filtroFonte || filtroFonte === 'TODAS') return true;
  return normTexto(fonteItem) === normTexto(filtroFonte);
};

const calcularNucleoPeriodo = (
  dados: DashboardDadosBrutos,
  filtros: DashboardFiltros,
) => {
  const despesasUnicas = unificarDespesasRepetidas(dados.despesas || []);
  const config = dados.config || criarConfigPadraoDashboard();
  const criterioData = filtros.criterioDataDespesa || 'competencia';

  let custosFixos = 0;
  let custosFixosExplicitos = 0;
  let custosFixosInferidos = 0;
  let custosVariaveis = 0;
  let custosVariaveisExplicitos = 0;
  let custosVariaveisInferidos = 0;
  let impostos = 0;
  let juros = 0;
  let depreciacaoAmortizacao = 0;
  let investimentosDespesa = 0;
  let despesasInferidasTotal = 0;
  let outrosInferidos = 0;
  let despesasNaoClassificadas = 0;
  let despesasSemClassificacaoExplicit = 0;
  let despesasCompetenciaDivergenteQtd = 0;

  const detalhesInferidos = new Map<string, { label: string; valor: number }>();
  const despesasPorTipoMap = new Map<string, { label: string; valor: number }>();

  const detalhesPorNatureza: Record<NaturezaCustoGerencial, Map<string, { label: string; valor: number }>> = {
    fixo: new Map(),
    variavel: new Map(),
    imposto: new Map(),
    juros: new Map(),
    depreciacao_amortizacao: new Map(),
    investimento: new Map(),
    nao_classificado: new Map(),
  };

  for (const d of despesasUnicas) {
    if (!unidadeCorresponde(d.unidade, filtros.unidade, d.descricao)) continue;
    if (!fonteCorresponde(d.fonte_financeira, filtros.fonteFinanceira)) continue;
    const compIso = parseIsoDate(d.competencia);
    const transIso = parseIsoDate(extrairDataDespesa(d));
    const dataRef =
      filtros.regime === 'caixa'
        ? parseIsoDate(d.data_pagamento) || parseIsoDate(d.data_transacao)
        : criterioData === 'transacao'
          ? transIso
          : compIso || transIso;

    if (filtros.regime === 'caixa' && !d.data_pagamento && !d.data_transacao) continue;
    if (!dentroDoPeriodo(dataRef, filtros.dataInicio, filtros.dataFim)) continue;
    if (compIso && transIso && compIso.slice(0, 7) !== transIso.slice(0, 7)) {
      despesasCompetenciaDivergenteQtd += 1;
    }

    const valor = Number(d.valor) || 0;
    if (valor <= 0) continue;

    const { natureza, explicita } = classificarNaturezaDespesa(d, config);
    if (!explicita) despesasSemClassificacaoExplicit += 1;

    const catNome = String(d.tipo || d.custo || 'Outros').trim();
    acumularDetalheMapa(despesasPorTipoMap, catNome, valor);

    if (!explicita && natureza !== 'nao_classificado') {
      despesasInferidasTotal += valor;
      if (natureza === 'fixo') custosFixosInferidos += valor;
      else if (natureza === 'variavel') custosVariaveisInferidos += valor;
      else outrosInferidos += valor;

      const labelInf = `${catNome} (Inferido: ${ROTULO_NATUREZA_GERENCIAL[natureza] || natureza})`;
      acumularDetalheMapa(detalhesInferidos, labelInf, valor);
      continue;
    }

    acumularDetalheMapa(detalhesPorNatureza[natureza], catNome, valor);

    switch (natureza) {
      case 'fixo':
        custosFixos += valor;
        custosFixosExplicitos += valor;
        break;
      case 'variavel':
        custosVariaveis += valor;
        custosVariaveisExplicitos += valor;
        break;
      case 'imposto':
        impostos += valor;
        break;
      case 'juros':
        juros += valor;
        break;
      case 'depreciacao_amortizacao':
        depreciacaoAmortizacao += valor;
        break;
      case 'investimento':
        investimentosDespesa += valor;
        break;
      case 'nao_classificado':
        despesasNaoClassificadas += valor;
        break;
    }
  }

  // Receitas por canal
  let recCaixas = 0;
  let recCaixasDinheiro = 0;
  let recCaixasEletronico = 0;
  let recPrefeituras = 0;
  let recPlanos = 0;
  let recOngs = 0;
  let quantidadeVendas = 0;
  const mesesComReceita = new Set<string>();
  const registrarReceitaMes = (dataRef: string | null, val: number) => {
    if (val > 0) {
      quantidadeVendas += 1;
      if (dataRef) mesesComReceita.add(dataRef.slice(0, 7));
    }
  };

  let tpvPix = 0;
  let tpvDebito = 0;
  let tpvCredito = 0;
  let tpvOutros = 0;
  let dinheiro = 0;

  const incluirCanal = (c: CanalReceitaFiltro) => filtros.canal === 'TODOS' || filtros.canal === c;
  const caixasValidos = filtrarCaixasValidos(dados.caixas, dados.caixasExcluidos);
  const fonteFiltroNorm = normTexto(filtros.fonteFinanceira);
  const incluirCaixaPorFonte =
    !filtros.fonteFinanceira ||
    filtros.fonteFinanceira === 'TODAS' ||
    fonteFiltroNorm.includes('caixa') ||
    fonteFiltroNorm.includes('especie') ||
    fonteFiltroNorm.includes('dinheiro') ||
    fonteFiltroNorm.includes('pix') ||
    fonteFiltroNorm.includes('maquininha') ||
    fonteFiltroNorm.includes('cartao');

  if (incluirCanal('CAIXA_UNIDADES') && incluirCaixaPorFonte) {
    for (const cx of caixasValidos) {
      if (!unidadeCorresponde(cx.unidadeNome, filtros.unidade)) continue;
      if (filtros.regime === 'caixa' && isCaixaPendenteRecebimento(cx.status)) continue;
      const dataRef =
        filtros.regime === 'caixa'
          ? parseIsoDate(cx.dataRecebimento) || parseIsoDate(cx.dataCaixa)
          : parseIsoDate(cx.dataCaixa);
      if (!dentroDoPeriodo(dataRef, filtros.dataInicio, filtros.dataFim)) continue;

      const pix = Number(cx.valorPix) || 0;
      const deb = Number(cx.valorDebito) || 0;
      const cred = Number(cx.valorCredito) || 0;
      const out = Number(cx.valorOutros) || 0;
      const din = Number(cx.valorDinheiro) || 0;
      const saidaCx = Number(cx.valorSaida) || 0;
      const total = calcularValorCaixaLiquido(cx);
      const dinLiquido = din > 0 ? Math.max(0, Math.min(total, din - saidaCx)) : 0;
      const eletLiquido = Math.max(0, total - dinLiquido);

      if (fonteFiltroNorm === 'dinheiro') {
        recCaixas += dinLiquido;
        recCaixasDinheiro += dinLiquido;
        dinheiro += dinLiquido;
        registrarReceitaMes(dataRef, dinLiquido);
      } else if (fonteFiltroNorm === 'pix') {
        const pixLiq = Math.min(total, pix);
        recCaixas += pixLiq;
        recCaixasEletronico += pixLiq;
        tpvPix += pixLiq;
        registrarReceitaMes(dataRef, pixLiq);
      } else {
        recCaixas += total;
        recCaixasDinheiro += dinLiquido;
        recCaixasEletronico += eletLiquido;
        tpvPix += pix;
        tpvDebito += deb;
        tpvCredito += cred;
        tpvOutros += out;
        dinheiro += din;
        registrarReceitaMes(dataRef, total);
      }
    }
  }

  if (incluirCanal('PREFEITURAS')) {
    for (const p of dados.faturamentosPrefeituras || []) {
      const unidPref = resolverUnidadePorVinculo(
        (p as { unidadeNome?: string }).unidadeNome,
        p.prefeitura,
        dados.vinculosPrefeituras,
      );
      if (filtros.unidade !== 'TODAS' && !unidadeCorresponde(unidPref, filtros.unidade)) continue;
      if (!fonteCorresponde(p.fonteFinanceira, filtros.fonteFinanceira)) continue;
      const dataRef =
        filtros.regime === 'caixa'
          ? parseIsoDate(p.dataPagamento)
          : parseIsoDate(p.dataEmissao) || parseIsoDate(p.periodoFinal) || parseIsoDate(p.periodoInicial);
      if (filtros.regime === 'caixa' && !(Number(p.valorPago) > 0)) continue;
      if (!dentroDoPeriodo(dataRef, filtros.dataInicio, filtros.dataFim)) continue;
      const val =
        filtros.regime === 'caixa'
          ? Number(p.valorPago) || 0
          : Number(p.valorTotal) || Number(p.valorFaturamento) || 0;
      recPrefeituras += val;
      registrarReceitaMes(dataRef, val);
    }
  }

  if (incluirCanal('PLANOS_SAUDE')) {
    for (const ps of dados.faturamentosPlanos || []) {
      const unidPlano = resolverUnidadePorVinculo(
        ps.unidadeNome || ps.unidade,
        ps.planoSaude,
        dados.vinculosPlanos,
      );
      if (filtros.unidade !== 'TODAS' && !unidadeCorresponde(unidPlano, filtros.unidade)) continue;
      if (!fonteCorresponde(ps.fonteFinanceira, filtros.fonteFinanceira)) continue;
      const dataRef =
        filtros.regime === 'caixa'
          ? parseIsoDate(ps.dataPagamento)
          : parseIsoDate(ps.dataEmissao) || parseIsoDate(ps.periodoFinal) || parseIsoDate(ps.periodoInicial);
      if (filtros.regime === 'caixa' && !(Number(ps.valorPago) > 0)) continue;
      if (!dentroDoPeriodo(dataRef, filtros.dataInicio, filtros.dataFim)) continue;
      const val =
        filtros.regime === 'caixa'
          ? Number(ps.valorPago) || 0
          : Number(ps.valorTotal) || Number(ps.valorFaturamento) || 0;
      recPlanos += val;
      registrarReceitaMes(dataRef, val);
    }
  }

  if (incluirCanal('ONGS_HOSPITAIS')) {
    for (const ong of dados.faturamentosOngs || []) {
      const unidOng = resolverUnidadePorVinculo(
        (ong as { unidadeNome?: string }).unidadeNome,
        ong.ong,
        dados.vinculosOngs,
      );
      if (filtros.unidade !== 'TODAS' && !unidadeCorresponde(unidOng, filtros.unidade)) continue;
      if (!fonteCorresponde(ong.fonteFinanceira, filtros.fonteFinanceira)) continue;
      const dataRef =
        filtros.regime === 'caixa'
          ? parseIsoDate(ong.dataPagamento)
          : parseIsoDate(ong.dataEmissao) || parseIsoDate(ong.periodoFinal) || parseIsoDate(ong.periodoInicial);
      if (filtros.regime === 'caixa' && !(Number(ong.valorPago) > 0)) continue;
      if (!dentroDoPeriodo(dataRef, filtros.dataInicio, filtros.dataFim)) continue;
      const val =
        filtros.regime === 'caixa'
          ? Number(ong.valorPago) || 0
          : Number(ong.valorTotal) || Number(ong.valorFaturamento) || 0;
      recOngs += val;
      registrarReceitaMes(dataRef, val);
    }
  }

  const faturamento = recCaixas + recPrefeituras + recPlanos + recOngs;
  const numMeses = mesesNoIntervalo(filtros.dataInicio, filtros.dataFim);

  // Se não houver despesas lançadas como imposto e o usuário configurou alíquota padrão, aplica estimativa
  if (impostos === 0 && (config.parametros?.aliquotaImpostoPadraoPct || 0) > 0 && faturamento > 0) {
    impostos = (faturamento * Number(config.parametros.aliquotaImpostoPadraoPct)) / 100;
  }

  const receitaLiquida = faturamento - impostos;
  const qtdMesesComReceita = mesesComReceita.size > 0 ? mesesComReceita.size : faturamento > 0 ? 1 : 0;
  const receitaLiquidaMensal = qtdMesesComReceita > 0 ? receitaLiquida / qtdMesesComReceita : 0;

  if (depreciacaoAmortizacao === 0 && (config.parametros?.depreciacaoAmortizacaoMensal || 0) > 0) {
    depreciacaoAmortizacao = Number(config.parametros.depreciacaoAmortizacaoMensal) * numMeses;
  }

  const lucroBruto = faturamento - custosVariaveis;
  const margemContribuicao = faturamento > 0 ? (lucroBruto / faturamento) * 100 : 0;

  const pontoEquilibrio =
    margemContribuicao > 0 ? custosFixos / (margemContribuicao / 100) : null;
  const pontoEquilibrioAtingidoPct =
    pontoEquilibrio && pontoEquilibrio > 0 ? (faturamento / pontoEquilibrio) * 100 : null;
  const faltaParaPontoEquilibrio =
    pontoEquilibrio && pontoEquilibrio > faturamento ? pontoEquilibrio - faturamento : 0;

  const ebitda =
    faturamento -
    custosVariaveis -
    custosFixos -
    despesasInferidasTotal -
    despesasNaoClassificadas -
    impostos;
  const margemEbitda = faturamento > 0 ? (ebitda / faturamento) * 100 : 0;

  const lucroOperacional = ebitda - depreciacaoAmortizacao;
  const lucroLiquido = lucroOperacional - juros;

  const margemLucro = faturamento > 0 ? (lucroLiquido / faturamento) * 100 : 0;
  const lucratividade = margemLucro;

  const totalTpv = tpvPix + tpvDebito + tpvCredito + tpvOutros;

  return {
    faturamento,
    recCaixas,
    recCaixasDinheiro,
    recCaixasEletronico,
    recPrefeituras,
    recPlanos,
    recOngs,
    quantidadeVendas,
    receitaLiquidaMensal,
    custosFixos,
    custosFixosExplicitos,
    custosFixosInferidos,
    custosVariaveis,
    custosVariaveisExplicitos,
    custosVariaveisInferidos,
    impostos,
    juros,
    depreciacaoAmortizacao,
    investimentosDespesa,
    despesasInferidasTotal,
    outrosInferidos,
    despesasNaoClassificadas,
    despesasSemClassificacaoExplicit,
    despesasCompetenciaDivergenteQtd,
    detalhesPorNatureza,
    detalhesInferidos,
    despesasPorTipoMap,
    lucroBruto,
    margemContribuicao,
    pontoEquilibrio,
    pontoEquilibrioAtingidoPct,
    faltaParaPontoEquilibrio,
    ebitda,
    margemEbitda,
    lucroOperacional,
    lucroLiquido,
    margemLucro,
    lucratividade,
    tpv: {
      totalTpv,
      participacaoSobreFaturamentoPct: faturamento > 0 ? (totalTpv / faturamento) * 100 : 0,
      pix: tpvPix,
      debito: tpvDebito,
      credito: tpvCredito,
      outrosEletronicos: tpvOutros,
      dinheiro,
    },
  };
};

export const calcularDashboardFinanceiro = (
  dados: DashboardDadosBrutos,
  filtros: DashboardFiltros,
): DashboardFinanceiroResultado => {
  const config = dados.config || criarConfigPadraoDashboard();
  const atual = calcularNucleoPeriodo(dados, filtros);
  const prevRange = obterPeriodoAnterior(filtros.dataInicio, filtros.dataFim);
  const anterior = prevRange.inicio
    ? calcularNucleoPeriodo(dados, { ...filtros, dataInicio: prevRange.inicio, dataFim: prevRange.fim })
    : null;

  // Recebíveis pendentes e atrasados (independente do filtro de data, pois compõem o Ativo Circulante atual)
  const caixasValidos = filtrarCaixasValidos(dados.caixas, dados.caixasExcluidos);
  let pendCaixas = 0;
  for (const cx of caixasValidos) {
    if (!unidadeCorresponde(cx.unidadeNome, filtros.unidade)) continue;
    if (isCaixaPendenteRecebimento(cx.status)) pendCaixas += calcularValorCaixaLiquido(cx);
  }
  let pendPrefeituras = 0;
  let atrasPrefeituras = 0;
  const hojeIso = new Date().toISOString().slice(0, 10);

  for (const p of dados.faturamentosPrefeituras || []) {
    const unidPref = resolverUnidadePorVinculo(
      (p as { unidadeNome?: string }).unidadeNome,
      p.prefeitura,
      dados.vinculosPrefeituras,
    );
    if (filtros.unidade !== 'TODAS' && !unidadeCorresponde(unidPref, filtros.unidade)) continue;
    const stUpper = String(p.status || '').toUpperCase();
    const tot = Number(p.valorTotal) || Number(p.valorFaturamento) || 0;
    const pag = Number(p.valorPago) || 0;
    const pend = p.valorPendente != null ? Math.max(0, Number(p.valorPendente) || 0) : Math.max(0, tot - pag);
    if (pend > 0 && stUpper !== 'PAGO') {
      pendPrefeituras += pend;
      const vencIso = parseIsoDate(p.vencimento);
      if (stUpper === 'VENCIDO' || (vencIso && vencIso < hojeIso)) atrasPrefeituras += pend;
    }
  }
  let pendPlanos = 0;
  let atrasPlanos = 0;
  for (const ps of dados.faturamentosPlanos || []) {
    const unidPlano = resolverUnidadePorVinculo(
      ps.unidadeNome || ps.unidade,
      ps.planoSaude,
      dados.vinculosPlanos,
    );
    if (filtros.unidade !== 'TODAS' && !unidadeCorresponde(unidPlano, filtros.unidade)) continue;
    const stUpper = String(ps.status || '').toUpperCase();
    const tot = Number(ps.valorTotal) || Number(ps.valorFaturamento) || 0;
    const pag = Number(ps.valorPago) || 0;
    const pend = ps.valorPendente != null ? Math.max(0, Number(ps.valorPendente) || 0) : Math.max(0, tot - pag);
    if (pend > 0 && stUpper !== 'PAGO') {
      pendPlanos += pend;
      const vencIso = parseIsoDate(ps.vencimento);
      if (stUpper === 'VENCIDO' || (vencIso && vencIso < hojeIso)) atrasPlanos += pend;
    }
  }
  let pendOngs = 0;
  let atrasOngs = 0;
  for (const ong of dados.faturamentosOngs || []) {
    const unidOng = resolverUnidadePorVinculo(
      (ong as { unidadeNome?: string }).unidadeNome,
      ong.ong,
      dados.vinculosOngs,
    );
    if (filtros.unidade !== 'TODAS' && !unidadeCorresponde(unidOng, filtros.unidade)) continue;
    const stUpper = String(ong.status || '').toUpperCase();
    const tot = Number(ong.valorTotal) || Number(ong.valorFaturamento) || 0;
    const pag = Number(ong.valorPago) || 0;
    const pend = ong.valorPendente != null ? Math.max(0, Number(ong.valorPendente) || 0) : Math.max(0, tot - pag);
    if (pend > 0 && stUpper !== 'PAGO') {
      pendOngs += pend;
      const vencIso = parseIsoDate(ong.vencimento);
      if (stUpper === 'VENCIDO' || (vencIso && vencIso < hojeIso)) atrasOngs += pend;
    }
  }

  const recebiveisPendentesTotal = pendCaixas + pendPrefeituras + pendPlanos + pendOngs;
  const recebiveisAtrasadosTotal = atrasPrefeituras + atrasPlanos + atrasOngs;

  // Obrigações pendentes (Contas a Pagar + Despesas Previstas não vinculadas/não cadastradas)
  const idsPrevistasVinculadas = new Set(
    (dados.contasPagar || [])
      .map((cp) => String(cp.contaReceberVinculadaId || '').trim())
      .filter(Boolean),
  );
  let obrigacoesPendentesTotal = 0;
  for (const cp of dados.contasPagar || []) {
    if (!unidadeCorresponde(cp.unidadeNome, filtros.unidade)) continue;
    const stUpper = String(cp.status || '').toUpperCase();
    if (stUpper === 'PENDENTE' || stUpper === 'VENCIDO') {
      obrigacoesPendentesTotal += Math.max(0, Number(cp.valor) || 0);
    }
  }
  for (const dp of dados.despesasPrevistas || []) {
    if (!unidadeCorresponde(dp.unidadeNome, filtros.unidade)) continue;
    if (dp.contaPagarVinculadaId || (dp.id && idsPrevistasVinculadas.has(String(dp.id)))) continue;
    const stUpper = String(dp.status || '').toUpperCase();
    if (stUpper === 'CADASTRADO' || dp.dataRecebimentoEfetivo) continue;
    if (stUpper === 'PENDENTE' || stUpper === 'ATRASADO' || stUpper === 'A_VENCER') {
      obrigacoesPendentesTotal += Math.max(0, Number(dp.valorPrevisto) || 0);
    }
  }

  // Estoque & Giro de Estoque
  let valorEstoqueAtual = 0;
  let estoqueTemValorUnitario = false;
  const mapaValorUnitario = new Map<string, number>();

  for (const prod of dados.produtosEstoque || []) {
    const vUnit = extrairValorUnitarioProduto(prod);
    const qtd = Number(prod.qtdDisponivel) || 0;
    if (vUnit > 0) {
      estoqueTemValorUnitario = true;
      if (prod.id) mapaValorUnitario.set(String(prod.id), vUnit);
      if (prod.nome) mapaValorUnitario.set(normTexto(prod.nome), vUnit);
      if (qtd > 0) valorEstoqueAtual += vUnit * qtd;
    }
  }

  let cmvPeriodo = 0;
  for (const ev of dados.estoqueHistorico || []) {
    if (filtros.unidade !== 'TODAS' && ev.unidadeSlug && !unidadeCorresponde(ev.unidadeSlug, filtros.unidade)) continue;
    const dataEv = parseIsoDate(ev.at);
    if (!dentroDoPeriodo(dataEv, filtros.dataInicio, filtros.dataFim)) continue;
    if (ev.movimento === 'saida' || ev.type === 'movimentacao') {
      if (ev.produtoId && ev.quantidade) {
        const vu = mapaValorUnitario.get(String(ev.produtoId)) || 0;
        if (vu > 0) cmvPeriodo += vu * Math.abs(Number(ev.quantidade));
      }
      for (const it of ev.itens || []) {
        const vu =
          (it.id ? mapaValorUnitario.get(String(it.id)) : 0) ||
          (it.nome ? mapaValorUnitario.get(normTexto(it.nome)) : 0) ||
          0;
        if (vu > 0 && it.quantidade) cmvPeriodo += vu * Math.abs(Number(it.quantidade));
      }
    }
  }
  if (cmvPeriodo === 0 && atual.custosVariaveis > 0) {
    cmvPeriodo = atual.custosVariaveis;
  }

  const giroEstoque = valorEstoqueAtual > 0 ? cmvPeriodo / valorEstoqueAtual : null;

  // Balanço simplificado & Liquidez Corrente
  const p = config.parametros || criarConfigPadraoDashboard().parametros;
  const saldoCaixa = Number(p.saldoCaixaBancos) || 0;
  const ativoCirculante = saldoCaixa + recebiveisPendentesTotal + valorEstoqueAtual + (Number(p.ativoCirculanteOutros) || 0);
  const passivoCirculante = obrigacoesPendentesTotal + (Number(p.passivoCirculanteOutros) || 0);

  const liquidezCorrente = passivoCirculante > 0 ? ativoCirculante / passivoCirculante : null;
  const capitalGiro = ativoCirculante - passivoCirculante;

  const investimentoTotal = Number(p.investimentoTotal) || 0;
  const patrimonioLiquido = Number(p.patrimonioLiquido) || 0;

  const rentabilidade = investimentoTotal > 0 ? (atual.lucroLiquido / investimentoTotal) * 100 : null;
  const roe = patrimonioLiquido > 0 ? (atual.lucroLiquido / patrimonioLiquido) * 100 : null;
  const indiceCoberturaJuros = atual.juros > 0 ? atual.lucroOperacional / atual.juros : null;
  const usarPacientesNoTicket = filtros.unidade === 'TODAS' && filtros.canal === 'TODOS';
  const pacientesAtendidosPeriodo = usarPacientesNoTicket
    ? calcularPacientesAtendidosPeriodo(p.pacientesPorAno, filtros.dataInicio, filtros.dataFim)
    : null;
  const pacientesAnteriorPeriodo =
    usarPacientesNoTicket && prevRange.inicio
      ? calcularPacientesAtendidosPeriodo(p.pacientesPorAno, prevRange.inicio, prevRange.fim)
      : null;
  const ticketMedioBase: 'pacientes' | 'lancamentos' =
    pacientesAtendidosPeriodo && pacientesAtendidosPeriodo > 0 ? 'pacientes' : 'lancamentos';
  const ticketMedio =
    ticketMedioBase === 'pacientes' && pacientesAtendidosPeriodo
      ? atual.faturamento / pacientesAtendidosPeriodo
      : atual.quantidadeVendas > 0
        ? atual.faturamento / atual.quantidadeVendas
        : null;
  const ticketMedioAnterior =
    pacientesAnteriorPeriodo && pacientesAnteriorPeriodo > 0
      ? anterior
        ? anterior.faturamento / pacientesAnteriorPeriodo
        : null
      : anterior && anterior.quantidadeVendas > 0
        ? anterior.faturamento / anterior.quantidadeVendas
        : null;

  // Projetos ROI
  const projetosRoiCalculados: ProjetoRoiCalculado[] = (config.projetosRoi || []).map((proj) => {
    const inv = Number(proj.valorInvestido) || 0;
    const ret = Number(proj.retornoAcumulado) || 0;
    const lucro = ret - inv;
    return {
      ...proj,
      lucroLiquidoProjeto: lucro,
      roiPct: inv > 0 ? (lucro / inv) * 100 : 0,
    };
  });
  const totalInvRoi = projetosRoiCalculados.reduce((acc, item) => acc + (Number(item.valorInvestido) || 0), 0);
  const totalRetRoi = projetosRoiCalculados.reduce((acc, item) => acc + (Number(item.retornoAcumulado) || 0), 0);
  const roiConsolidado = totalInvRoi > 0 ? ((totalRetRoi - totalInvRoi) / totalInvRoi) * 100 : null;

  // DRE Gerencial
  const pctFat = (v: number) => (atual.faturamento > 0 ? (v / atual.faturamento) * 100 : 0);
  const toDetalhes = (m: Map<string, { label: string; valor: number }>) =>
    Array.from(m.values())
      .map(({ label, valor }) => ({ categoria: label, valor }))
      .sort((a, b) => b.valor - a.valor);

  const receitaLiquida = atual.faturamento - atual.impostos;
  const dre: DreLinha[] = [
    { chave: 'receita_bruta', rotulo: '(+) Receita Bruta / Faturamento', valor: atual.faturamento, percentualSobreFaturamento: 100, tipo: 'receita', destaque: true },
    { chave: 'impostos', rotulo: '(-) Impostos e Deduções', valor: -atual.impostos, percentualSobreFaturamento: pctFat(atual.impostos), tipo: 'deducao', detalhes: toDetalhes(atual.detalhesPorNatureza.imposto) },
    { chave: 'receita_liquida', rotulo: '(=) Receita Líquida', valor: receitaLiquida, percentualSobreFaturamento: pctFat(receitaLiquida), tipo: 'subtotal' },
    { chave: 'custos_variaveis', rotulo: '(-) Custos Variáveis', valor: -atual.custosVariaveis, percentualSobreFaturamento: pctFat(atual.custosVariaveis), tipo: 'despesa', detalhes: toDetalhes(atual.detalhesPorNatureza.variavel), linkRota: '/app/financeiro/listagem', linkRotulo: 'Ver em Despesas' },
    { chave: 'lucro_bruto', rotulo: '(=) Lucro Bruto / Margem de Contribuição', valor: atual.lucroBruto, percentualSobreFaturamento: atual.margemContribuicao, tipo: 'subtotal', destaque: true },
    { chave: 'custos_fixos', rotulo: '(-) Custos e Despesas Fixas', valor: -atual.custosFixos, percentualSobreFaturamento: pctFat(atual.custosFixos), tipo: 'despesa', detalhes: toDetalhes(atual.detalhesPorNatureza.fixo), linkRota: '/app/financeiro/listagem', linkRotulo: 'Ver em Despesas' },
    ...(atual.despesasInferidasTotal > 0
      ? [
          {
            chave: 'despesas_inferidas',
            rotulo: '(-) Custos Inferidos pela Categoria (Custo em branco)',
            valor: -atual.despesasInferidasTotal,
            percentualSobreFaturamento: pctFat(atual.despesasInferidasTotal),
            tipo: 'despesa' as const,
            detalhes: toDetalhes(atual.detalhesInferidos),
            linkRota: '/app/financeiro/listagem',
            linkRotulo: 'Revisar Inferidos em Despesas',
          },
        ]
      : []),
    ...(atual.despesasNaoClassificadas > 0
      ? [
          {
            chave: 'despesas_nao_classificadas',
            rotulo: '(-) Outras Despesas (Sem Classificação Fixo/Variável)',
            valor: -atual.despesasNaoClassificadas,
            percentualSobreFaturamento: pctFat(atual.despesasNaoClassificadas),
            tipo: 'despesa' as const,
            detalhes: toDetalhes(atual.detalhesPorNatureza.nao_classificado),
            linkRota: '/app/financeiro/listagem',
            linkRotulo: 'Classificar em Despesas',
          },
        ]
      : []),
    { chave: 'ebitda', rotulo: '(=) EBITDA', valor: atual.ebitda, percentualSobreFaturamento: atual.margemEbitda, tipo: 'subtotal', destaque: true },
    { chave: 'da', rotulo: '(-) Depreciação e Amortização', valor: -atual.depreciacaoAmortizacao, percentualSobreFaturamento: pctFat(atual.depreciacaoAmortizacao), tipo: 'deducao', detalhes: toDetalhes(atual.detalhesPorNatureza.depreciacao_amortizacao) },
    { chave: 'lajir', rotulo: '(=) Lucro Operacional (LAJIR)', valor: atual.lucroOperacional, percentualSobreFaturamento: pctFat(atual.lucroOperacional), tipo: 'subtotal' },
    { chave: 'juros', rotulo: '(-) Juros e Encargos Financeiros', valor: -atual.juros, percentualSobreFaturamento: pctFat(atual.juros), tipo: 'despesa', detalhes: toDetalhes(atual.detalhesPorNatureza.juros) },
    { chave: 'lucro_liquido', rotulo: '(=) Lucro Líquido do Período', valor: atual.lucroLiquido, percentualSobreFaturamento: atual.margemLucro, tipo: 'resultado', destaque: true },
    ...(atual.investimentosDespesa > 0
      ? [
          {
            chave: 'investimentos_capex',
            rotulo: '(i) Investimentos / CapEx (Saídas Patrimoniais)',
            valor: -atual.investimentosDespesa,
            percentualSobreFaturamento: pctFat(atual.investimentosDespesa),
            tipo: 'informativo' as const,
            detalhes: toDetalhes(atual.detalhesPorNatureza.investimento),
            linkRota: '/app/financeiro/listagem',
            linkRotulo: 'Ver em Despesas',
          },
        ]
      : []),
  ];

  // Série Mensal dinâmica (cobre o período filtrado; mínimo de 6 meses encerrando em dataFim, máximo 24)
  const refFim = filtros.dataFim || hojeIso;
  const [anoFimRef, mesFimRef] = refFim.slice(0, 7).split('-').map(Number);
  const qtdMesesFiltro = mesesNoIntervalo(filtros.dataInicio, refFim);
  const janelaMeses = Math.min(24, Math.max(6, qtdMesesFiltro));
  const serieMensal: SerieMensalDashboard[] = [];
  const nucleosMensais: Array<{
    competencia: string;
    rotulo: string;
    nucleo: ReturnType<typeof calcularNucleoPeriodo>;
    pacientesMes: number | null;
  }> = [];
  let saldoAcumulado = saldoCaixa;
  const nomesMeses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

  for (let i = janelaMeses - 1; i >= 0; i--) {
    const dt = new Date(anoFimRef || 2026, (mesFimRef || 1) - 1 - i, 1);
    const comp = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    const lastDay = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
    const mInicio = `${comp}-01`;
    const mFim = `${comp}-${String(lastDay).padStart(2, '0')}`;
    const rComp = calcularNucleoPeriodo(dados, { ...filtros, regime: 'competencia', dataInicio: mInicio, dataFim: mFim });
    const rCaixa = calcularNucleoPeriodo(dados, { ...filtros, regime: 'caixa', dataInicio: mInicio, dataFim: mFim });
    const saidasCaixa =
      rCaixa.custosFixos +
      rCaixa.custosVariaveis +
      rCaixa.despesasInferidasTotal +
      rCaixa.despesasNaoClassificadas +
      rCaixa.impostos +
      rCaixa.juros +
      rCaixa.investimentosDespesa;
    saldoAcumulado += rCaixa.faturamento - saidasCaixa;

    const rotuloMes = `${nomesMeses[dt.getMonth()]}/${String(dt.getFullYear()).slice(-2)}`;
    const pacientesMes = usarPacientesNoTicket
      ? calcularPacientesAtendidosPeriodo(p.pacientesPorAno, mInicio, mFim)
      : null;
    nucleosMensais.push({
      competencia: comp,
      rotulo: rotuloMes,
      nucleo: filtros.regime === 'caixa' ? rCaixa : rComp,
      pacientesMes,
    });

    serieMensal.push({
      competencia: comp,
      rotulo: rotuloMes,
      faturamento: rComp.faturamento,
      custosVariaveis: rComp.custosVariaveis,
      custosFixos: rComp.custosFixos,
      impostos: rComp.impostos,
      ebitda: rComp.ebitda,
      lucroLiquido: rComp.lucroLiquido,
      entradasCaixa: rCaixa.faturamento,
      saidasCaixa,
      saldoAcumulado,
    });
  }

  // Projeção de Fluxo de Caixa (30 / 60 / 90 dias)
  const calcularProjecao = (dias: 30 | 60 | 90): ProjecaoFluxoDia => {
    const limiteIso = adicionarDiasIso(hojeIso, dias);
    let recPrev = pendCaixas;
    let pagPrev = 0;

    for (const p of dados.faturamentosPrefeituras || []) {
      const unidPref = resolverUnidadePorVinculo(
        (p as { unidadeNome?: string }).unidadeNome,
        p.prefeitura,
        dados.vinculosPrefeituras,
      );
      if (filtros.unidade !== 'TODAS' && !unidadeCorresponde(unidPref, filtros.unidade)) continue;
      const tot = Number(p.valorTotal) || Number(p.valorFaturamento) || 0;
      const pag = Number(p.valorPago) || 0;
      const pend = p.valorPendente != null ? Math.max(0, Number(p.valorPendente) || 0) : Math.max(0, tot - pag);
      const vencIso = parseIsoDate(p.vencimento);
      if (String(p.status || '').toUpperCase() !== 'PAGO' && pend > 0 && (!vencIso || vencIso <= limiteIso)) {
        recPrev += pend;
      }
    }
    for (const ps of dados.faturamentosPlanos || []) {
      const unidPlano = resolverUnidadePorVinculo(
        ps.unidadeNome || ps.unidade,
        ps.planoSaude,
        dados.vinculosPlanos,
      );
      if (filtros.unidade !== 'TODAS' && !unidadeCorresponde(unidPlano, filtros.unidade)) continue;
      const tot = Number(ps.valorTotal) || Number(ps.valorFaturamento) || 0;
      const pag = Number(ps.valorPago) || 0;
      const pend = ps.valorPendente != null ? Math.max(0, Number(ps.valorPendente) || 0) : Math.max(0, tot - pag);
      const vencIso = parseIsoDate(ps.vencimento);
      if (String(ps.status || '').toUpperCase() !== 'PAGO' && pend > 0 && (!vencIso || vencIso <= limiteIso)) {
        recPrev += pend;
      }
    }
    for (const ong of dados.faturamentosOngs || []) {
      const unidOng = resolverUnidadePorVinculo(
        (ong as { unidadeNome?: string }).unidadeNome,
        ong.ong,
        dados.vinculosOngs,
      );
      if (filtros.unidade !== 'TODAS' && !unidadeCorresponde(unidOng, filtros.unidade)) continue;
      const tot = Number(ong.valorTotal) || Number(ong.valorFaturamento) || 0;
      const pag = Number(ong.valorPago) || 0;
      const pend = ong.valorPendente != null ? Math.max(0, Number(ong.valorPendente) || 0) : Math.max(0, tot - pag);
      const vencIso = parseIsoDate(ong.vencimento);
      if (String(ong.status || '').toUpperCase() !== 'PAGO' && pend > 0 && (!vencIso || vencIso <= limiteIso)) {
        recPrev += pend;
      }
    }
    for (const cp of dados.contasPagar || []) {
      if (!unidadeCorresponde(cp.unidadeNome, filtros.unidade)) continue;
      const stUpper = String(cp.status || '').toUpperCase();
      const vencIso = parseIsoDate(cp.dataVencimento);
      if ((stUpper === 'PENDENTE' || stUpper === 'VENCIDO') && (!vencIso || vencIso <= limiteIso)) {
        pagPrev += Math.max(0, Number(cp.valor) || 0);
      }
    }
    for (const dp of dados.despesasPrevistas || []) {
      if (!unidadeCorresponde(dp.unidadeNome, filtros.unidade)) continue;
      if (dp.contaPagarVinculadaId || (dp.id && idsPrevistasVinculadas.has(String(dp.id)))) continue;
      const stUpper = String(dp.status || '').toUpperCase();
      if (stUpper === 'CADASTRADO' || dp.dataRecebimentoEfetivo) continue;
      const vencIso = parseIsoDate(dp.dataVencimentoPrevista) || parseIsoDate(dp.dataEmissao);
      if ((stUpper === 'PENDENTE' || stUpper === 'ATRASADO' || stUpper === 'A_VENCER') && (!vencIso || vencIso <= limiteIso)) {
        pagPrev += Math.max(0, Number(dp.valorPrevisto) || 0);
      }
    }

    return {
      horizonteDias: dias,
      rotulo: `Próximos ${dias} dias`,
      saldoInicial: saldoCaixa,
      recebimentosPrevistos: recPrev,
      pagamentosPrevistos: pagPrev,
      saldoProjetado: saldoCaixa + recPrev - pagPrev,
    };
  };

  const projecaoFluxo: ProjecaoFluxoDia[] = [30, 60, 90].map((d) => calcularProjecao(d as 30 | 60 | 90));

  const custosFixosPct = atual.faturamento > 0 ? (atual.custosFixos / atual.faturamento) * 100 : 0;
  const custosVariaveisPct = atual.faturamento > 0 ? (atual.custosVariaveis / atual.faturamento) * 100 : 0;

  // Tabela comparativa (Realizado vs Anterior vs Meta vs Mercado)
  const calcVar = (a: number | null, b: number | null): number | null => {
    if (a == null || b == null || b === 0) return null;
    return ((a - b) / Math.abs(b)) * 100;
  };
  const evalStatus = (
    val: number | null,
    meta: number | null,
    menorMelhor = false,
  ): ComparativoIndicadorRow['status'] => {
    if (val == null || meta == null) return 'sem_referencia';
    if (menorMelhor) {
      if (val <= meta) return 'acima_meta';
      if (val <= meta * 1.15) return 'na_faixa';
      return 'abaixo_meta';
    }
    if (val >= meta) return 'acima_meta';
    if (val >= meta * 0.85) return 'na_faixa';
    return 'abaixo_meta';
  };

  const metas = config.metas || criarConfigPadraoDashboard().metas;
  const row = (
    chave: IndicadorChave,
    nome: string,
    unidadeFormato: ComparativoIndicadorRow['unidadeFormato'],
    val: number | null,
    valAnt: number | null,
    formula: string,
    menorMelhor = false,
  ): ComparativoIndicadorRow => {
    const m = metas[chave];
    const metaVal = m?.metaValor ?? null;
    const mercVal = m?.referenciaMercado ?? null;
    return {
      chave,
      nome,
      unidadeFormato,
      atual: val,
      anterior: valAnt,
      meta: metaVal,
      mercado: mercVal,
      variacaoPct: calcVar(val, valAnt),
      status: evalStatus(val, metaVal, menorMelhor),
      formula,
    };
  };

  const comparativoIndicadores: ComparativoIndicadorRow[] = [
    row('faturamento', '1. Faturamento (Receita Bruta)', 'moeda', atual.faturamento, anterior?.faturamento ?? null, 'Soma das receitas brutas no período'),
    row('lucro_bruto', '2. Lucro Bruto', 'moeda', atual.lucroBruto, anterior?.lucroBruto ?? null, 'Faturamento − Custos variáveis'),
    row('ponto_equilibrio', '3. Ponto de Equilíbrio', 'moeda', atual.pontoEquilibrio, anterior?.pontoEquilibrio ?? null, 'Custos fixos ÷ Margem de contribuição (%)', true),
    row('margem_lucro', '4. Margem de Lucro', 'percentual', atual.margemLucro, anterior?.margemLucro ?? null, '(Lucro líquido ÷ Faturamento) × 100'),
    row('margem_contribuicao', '5. Margem de Contribuição', 'percentual', atual.margemContribuicao, anterior?.margemContribuicao ?? null, '(Lucro bruto ÷ Faturamento) × 100'),
    row('liquidez_corrente', '6. Liquidez Corrente', 'indice', liquidezCorrente, null, 'Ativo circulante ÷ Passivo circulante'),
    row('ebitda', '7. EBITDA', 'moeda', atual.ebitda, anterior?.ebitda ?? null, 'Lucro líquido + Juros + Impostos + Depreciação + Amortização'),
    row('lucratividade', '8. Lucratividade', 'percentual', atual.lucratividade, anterior?.lucratividade ?? null, '(Lucro líquido ÷ Faturamento) × 100'),
    row('rentabilidade', '9. Rentabilidade', 'percentual', rentabilidade, null, '(Lucro líquido ÷ Investimento total) × 100'),
    row('roi', '10. ROI (Projetos / Ações)', 'percentual', roiConsolidado, null, '((Retorno − Investimento) ÷ Investimento) × 100'),
    row(
      'ticket_medio',
      '11. Ticket Médio',
      'moeda',
      ticketMedio,
      ticketMedioAnterior,
      ticketMedioBase === 'pacientes'
        ? 'Faturamento ÷ Pacientes atendidos no período'
        : 'Faturamento ÷ Quantidade de vendas/lançamentos',
    ),
    row('giro_estoque', '12. Giro de Estoque', 'vezes', giroEstoque, null, 'Custo das mercadorias consumidas ÷ Estoque médio'),
    row('custos_fixos_pct', '13. Peso dos Custos Fixos', 'percentual', custosFixosPct, anterior && anterior.faturamento > 0 ? (anterior.custosFixos / anterior.faturamento) * 100 : null, '(Custos fixos ÷ Faturamento) × 100', true),
    row('roe', '14. ROE (Retorno s/ Patrimônio)', 'percentual', roe, null, '(Lucro líquido ÷ Patrimônio líquido) × 100'),
    row('cobertura_juros', '15. Cobertura de Juros', 'vezes', indiceCoberturaJuros, null, 'Lucro operacional ÷ Despesas com juros'),
    row('tpv', 'TPV (Pagamentos Eletrônicos)', 'moeda', atual.tpv.totalTpv, anterior?.tpv.totalTpv ?? null, 'Pix + Débito + Crédito + Outros meios eletrônicos'),
  ];

  // Diagnóstico Automático (7 passos da avaliação)
  const diagnosticos: DiagnosticoItem[] = [];

  if (liquidezCorrente != null) {
    if (liquidezCorrente < 1) {
      diagnosticos.push({
        id: 'liq-baixa',
        nivel: 'critico',
        indicador: 'liquidez_corrente',
        titulo: `Liquidez corrente em ${liquidezCorrente.toFixed(2)} (abaixo de 1,00)`,
        descricao: 'As obrigações de curto prazo superam os ativos circulantes disponíveis.',
        acaoRecomendada: 'Priorizar cobrança de recebíveis pendentes, renegociar vencimentos e conter novas saídas.',
      });
    } else if (liquidezCorrente >= (metas.liquidez_corrente?.metaValor || 1.5)) {
      diagnosticos.push({
        id: 'liq-ok',
        nivel: 'forte',
        indicador: 'liquidez_corrente',
        titulo: `Liquidez corrente saudável (${liquidezCorrente.toFixed(2)})`,
        descricao: 'Capacidade confortável de honrar compromissos financeiros de curto prazo.',
        acaoRecomendada: 'Avaliar reserva de caixa para investimentos de maior retorno ou antecipação com desconto.',
      });
    }
  }

  if (atual.pontoEquilibrio != null && atual.pontoEquilibrio > 0) {
    if (atual.faturamento < atual.pontoEquilibrio) {
      diagnosticos.push({
        id: 'pe-pendente',
        nivel: 'atencao',
        indicador: 'ponto_equilibrio',
        titulo: `Abaixo do ponto de equilíbrio (${(atual.pontoEquilibrioAtingidoPct || 0).toFixed(1)}%)`,
        descricao: `Ainda faltam R$ ${atual.faltaParaPontoEquilibrio.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} em faturamento para cobrir os custos fixos do período.`,
        acaoRecomendada: 'Acelerar campanhas comerciais ou revisar custos fixos não essenciais.',
      });
    } else {
      diagnosticos.push({
        id: 'pe-atingido',
        nivel: 'forte',
        indicador: 'ponto_equilibrio',
        titulo: 'Ponto de equilíbrio superado no período',
        descricao: 'A operação já cobriu os custos fixos e variáveis e está gerando margem operacional positiva.',
        acaoRecomendada: 'Focar em expansão de margem de contribuição nos canais de maior rentabilidade.',
      });
    }
  }

  if (atual.faturamento > 0 && atual.margemLucro < (metas.margem_lucro?.metaValor ?? 10)) {
    diagnosticos.push({
      id: 'margem-baixa',
      nivel: atual.margemLucro < 0 ? 'critico' : 'atencao',
      indicador: 'margem_lucro',
      titulo: `Margem líquida de ${atual.margemLucro.toFixed(1)}% abaixo da meta`,
      descricao: 'Custos operacionais, despesas fixas ou deduções estão comprimindo o lucro final.',
      acaoRecomendada: 'Revisar tabela de preços, renegociar insumos variáveis e auditar despesas classificadas como fixas.',
    });
  }

  if (recebiveisAtrasadosTotal > 0) {
    diagnosticos.push({
      id: 'recebiveis-atrasados',
      nivel: 'atencao',
      titulo: `Recebíveis em atraso somam R$ ${recebiveisAtrasadosTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      descricao: 'Há faturas de convênios, prefeituras ou parceiros vencidas e ainda não liquidadas.',
      acaoRecomendada: 'Acionar cobrança nos módulos de Faturamento para converter pendências em caixa real.',
      linkRota: '/app/financeiro?visao=faturamento',
      linkRotulo: 'Abrir Hub de Faturamento',
    });
  }

  if (atual.despesasInferidasTotal > 0 || atual.despesasNaoClassificadas > 0) {
    diagnosticos.push({
      id: 'despesas-sem-custo-explicito',
      nivel: 'atencao',
      titulo: `${atual.despesasSemClassificacaoExplicit} despesa(s) sem classificação explícita de Custo (Fixo/Variável)`,
      descricao: `Custos Fixos (Custo = Fixo): R$ ${atual.custosFixosExplicitos.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} | Custos Variáveis (Custo = Variável): R$ ${atual.custosVariaveisExplicitos.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} | Inferidos pela categoria (sem Custo): R$ ${atual.despesasInferidasTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} | Sem classificação: R$ ${atual.despesasNaoClassificadas.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`,
      acaoRecomendada: 'Use o filtro Custo -> "Não informado" ou "Inferidos" em /app/financeiro/listagem para padronizar em lote.',
      linkRota: '/app/financeiro/listagem',
      linkRotulo: 'Revisar em Despesas',
    });
  }

  // Auditoria transversal entre módulos financeiros
  const despesasPrevistasSemValorQtd = (dados.despesasPrevistas || []).filter((dp) => {
    if (!unidadeCorresponde(dp.unidadeNome, filtros.unidade)) return false;
    if (dp.contaPagarVinculadaId || (dp.id && idsPrevistasVinculadas.has(String(dp.id)))) return false;
    const stUpper = String(dp.status || '').toUpperCase();
    if (stUpper === 'CADASTRADO' || dp.dataRecebimentoEfetivo) return false;
    return (stUpper === 'PENDENTE' || stUpper === 'ATRASADO' || stUpper === 'A_VENCER') && !(Number(dp.valorPrevisto) > 0);
  }).length;

  const contasPagasSemDespesaLista = (dados.contasPagar || []).filter((cp) => {
    if (!unidadeCorresponde(cp.unidadeNome, filtros.unidade)) return false;
    return String(cp.status || '').toUpperCase() === 'PAGO' && Boolean(cp.arquivoComprovante) && !cp.despesaId;
  });
  const contasPagasSemDespesaQtd = contasPagasSemDespesaLista.length;
  const contasPagasSemDespesaValor = contasPagasSemDespesaLista.reduce(
    (acc, cp) => acc + (Number(cp.valorPago) || Number(cp.valor) || 0),
    0,
  );
  const amostrasPendentesLotesCount = Number(dados.amostrasPendentesLotesCount) || 0;

  if (contasPagasSemDespesaQtd > 0) {
    diagnosticos.push({
      id: 'contas-pagas-pendentes-despesas',
      nivel: 'atencao',
      titulo: `${contasPagasSemDespesaQtd} conta(s) paga(s) aguardam conferência no módulo Despesas`,
      descricao: `Somam R$ ${contasPagasSemDespesaValor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} em comprovantes pagos em Contas a Pagar ainda sem vínculo em /app/financeiro/despesas.`,
      acaoRecomendada: 'Conferir e lançar os comprovantes pendentes para não subestimar os custos da DRE.',
      linkRota: '/app/financeiro/despesas',
      linkRotulo: 'Conferir em Despesas',
    });
  }

  if (despesasPrevistasSemValorQtd > 0) {
    diagnosticos.push({
      id: 'despesas-previstas-sem-valor',
      nivel: 'atencao',
      titulo: `${despesasPrevistasSemValorQtd} despesa(s) prevista(s) em aberto sem valor estimado`,
      descricao: 'Há previsões pendentes em Despesas Previstas sem valor informado, portanto não somam no Passivo Circulante nem na Projeção.',
      acaoRecomendada: 'Informar os valores estimados ou concluir o vínculo com Contas a Pagar.',
      linkRota: '/app/financeiro/contas-a-receber',
      linkRotulo: 'Abrir Despesas Previstas',
    });
  }

  if (amostrasPendentesLotesCount > 0) {
    diagnosticos.push({
      id: 'amostras-lotes-pendentes-caixa',
      nivel: 'atencao',
      titulo: `${amostrasPendentesLotesCount} lote(s) de unidades aguardam conferência de caixa`,
      descricao: 'Existem envios registrados pelas unidades ainda pendentes de recebimento/conferência na Receita.',
      acaoRecomendada: 'Conferir os lotes em Receita para atualizar as entradas e o status das unidades.',
      linkRota: '/app/financeiro/receita/pendentes',
      linkRotulo: 'Conferir Caixas',
    });
  }

  // Ranking & Resultado por Unidade (Matriz x Filiais)
  const unidadesSet = new Set<string>();
  const regUnidade = (u?: string | null) => {
    const nome = normalizarNomeUnidade(String(u || '').trim() || 'Matriz');
    if (nome) unidadesSet.add(nome);
    return nome;
  };
  for (const u of dados.unidadesDisponiveis || []) {
    if (u && u.trim()) regUnidade(u);
  }

  const mapaUnidade = new Map<string, DesempenhoUnidadeRow>();
  const getRowUnidade = (uNomeRaw?: string | null): DesempenhoUnidadeRow => {
    const uNome = regUnidade(uNomeRaw);
    let r = mapaUnidade.get(uNome);
    if (!r) {
      r = {
        unidade: uNome,
        receitaCaixas: 0,
        receitaVinculada: 0,
        receitaTotal: 0,
        faturamentoWorklab: 0,
        metaUnidade: null,
        atingimentoMetaPct: null,
        custosDespesas: 0,
        resultadoLiquido: 0,
        margemPct: 0,
        caixasPendentesQtd: 0,
        caixasPendentesValor: 0,
        comissoesPrevistas: 0,
      };
      mapaUnidade.set(uNome, r);
    }
    return r;
  };
  for (const u of Array.from(unidadesSet)) getRowUnidade(u);

  const criterioData = filtros.criterioDataDespesa || 'competencia';
  for (const d of unificarDespesasRepetidas(dados.despesas || [])) {
    if (!fonteCorresponde(d.fonte_financeira, filtros.fonteFinanceira)) continue;
    const compIso = parseIsoDate(d.competencia);
    const transIso = parseIsoDate(extrairDataDespesa(d));
    const dataRef =
      filtros.regime === 'caixa'
        ? parseIsoDate(d.data_pagamento) || parseIsoDate(d.data_transacao)
        : criterioData === 'transacao'
          ? transIso
          : compIso || transIso;
    if (filtros.regime === 'caixa' && !d.data_pagamento && !d.data_transacao) continue;
    if (!dentroDoPeriodo(dataRef, filtros.dataInicio, filtros.dataFim)) continue;
    const valor = Number(d.valor) || 0;
    if (valor <= 0) continue;
    getRowUnidade(normalizarNomeUnidade(d.unidade || 'Matriz', d.descricao)).custosDespesas += valor;
  }

  for (const cx of caixasValidos) {
    if (isCaixaPendenteRecebimento(cx.status)) {
      const row = getRowUnidade(cx.unidadeNome);
      row.caixasPendentesQtd += 1;
      row.caixasPendentesValor += calcularValorCaixaLiquido(cx);
      if (filtros.regime === 'caixa') continue;
    }
    const dataRef =
      filtros.regime === 'caixa'
        ? parseIsoDate(cx.dataRecebimento) || parseIsoDate(cx.dataCaixa)
        : parseIsoDate(cx.dataCaixa);
    if (!dentroDoPeriodo(dataRef, filtros.dataInicio, filtros.dataFim)) continue;
    getRowUnidade(cx.unidadeNome).receitaCaixas += calcularValorCaixaLiquido(cx);
  }

  const acumularReceitaVinculadaUnidade = (unidNome: string, val: number) => {
    if (val <= 0) return;
    getRowUnidade(unidNome || 'Matriz').receitaVinculada += val;
  };
  const receitaSemVinculoUnidade = {
    total: 0,
    prefeituras: 0,
    planos: 0,
    ongs: 0,
  };
  for (const p of dados.faturamentosPrefeituras || []) {
    if (!fonteCorresponde(p.fonteFinanceira, filtros.fonteFinanceira)) continue;
    const dataRef =
      filtros.regime === 'caixa'
        ? parseIsoDate(p.dataPagamento)
        : parseIsoDate(p.dataEmissao) || parseIsoDate(p.periodoFinal) || parseIsoDate(p.periodoInicial);
    if (filtros.regime === 'caixa' && !(Number(p.valorPago) > 0)) continue;
    if (!dentroDoPeriodo(dataRef, filtros.dataInicio, filtros.dataFim)) continue;
    const val = filtros.regime === 'caixa' ? Number(p.valorPago) || 0 : Number(p.valorTotal) || Number(p.valorFaturamento) || 0;
    const unid = resolverUnidadePorVinculo((p as { unidadeNome?: string }).unidadeNome, p.prefeitura, dados.vinculosPrefeituras);
    if (!unid) {
      receitaSemVinculoUnidade.prefeituras += val;
      receitaSemVinculoUnidade.total += val;
    }
    acumularReceitaVinculadaUnidade(unid || 'Sem Vínculo de Unidade', val);
  }
  for (const ps of dados.faturamentosPlanos || []) {
    if (!fonteCorresponde(ps.fonteFinanceira, filtros.fonteFinanceira)) continue;
    const dataRef =
      filtros.regime === 'caixa'
        ? parseIsoDate(ps.dataPagamento)
        : parseIsoDate(ps.dataEmissao) || parseIsoDate(ps.periodoFinal) || parseIsoDate(ps.periodoInicial);
    if (filtros.regime === 'caixa' && !(Number(ps.valorPago) > 0)) continue;
    if (!dentroDoPeriodo(dataRef, filtros.dataInicio, filtros.dataFim)) continue;
    const val = filtros.regime === 'caixa' ? Number(ps.valorPago) || 0 : Number(ps.valorTotal) || Number(ps.valorFaturamento) || 0;
    const unid = resolverUnidadePorVinculo(ps.unidadeNome || ps.unidade, ps.planoSaude, dados.vinculosPlanos);
    if (!unid) {
      receitaSemVinculoUnidade.planos += val;
      receitaSemVinculoUnidade.total += val;
    }
    acumularReceitaVinculadaUnidade(unid || 'Sem Vínculo de Unidade', val);
  }
  for (const ong of dados.faturamentosOngs || []) {
    if (!fonteCorresponde(ong.fonteFinanceira, filtros.fonteFinanceira)) continue;
    const dataRef =
      filtros.regime === 'caixa'
        ? parseIsoDate(ong.dataPagamento)
        : parseIsoDate(ong.dataEmissao) || parseIsoDate(ong.periodoFinal) || parseIsoDate(ong.periodoInicial);
    if (filtros.regime === 'caixa' && !(Number(ong.valorPago) > 0)) continue;
    if (!dentroDoPeriodo(dataRef, filtros.dataInicio, filtros.dataFim)) continue;
    const val = filtros.regime === 'caixa' ? Number(ong.valorPago) || 0 : Number(ong.valorTotal) || Number(ong.valorFaturamento) || 0;
    const unid = resolverUnidadePorVinculo((ong as { unidadeNome?: string }).unidadeNome, ong.ong, dados.vinculosOngs);
    if (!unid) {
      receitaSemVinculoUnidade.ongs += val;
      receitaSemVinculoUnidade.total += val;
    }
    acumularReceitaVinculadaUnidade(unid || 'Sem Vínculo de Unidade', val);
  }

  // Faturamento Worklab (Faturamento das Unidades) + Metas + Comissões
  const inicioComp = (filtros.dataInicio || '').slice(0, 7);
  const fimComp = (filtros.dataFim || '').slice(0, 7);
  const faturamentoWorklabPorUnidadeMes = new Map<string, { total: number; meta: number; itens: Array<{ divisaoId?: string; divisaoNome?: string; valorTotal: number }> }>();
  for (const item of dados.faturamentoUnidadesItens || []) {
    const comp = `${item.ano}-${String(item.mes).padStart(2, '0')}`;
    if (inicioComp && comp < inicioComp) continue;
    if (fimComp && comp > fimComp) continue;
    const uNorm = normalizarNomeUnidade(item.unidadeNome || 'Matriz');
    const row = getRowUnidade(uNorm);
    const v = Number(item.valorTotal) || 0;
    row.faturamentoWorklab += v;
    const metaItem = Number(item.metaPlanilha) || Number((dados.metasUnidadesConfig || {})[uNorm]?.meta) || 0;
    if (metaItem > 0) {
      row.metaUnidade = (row.metaUnidade || 0) + metaItem;
    }
    const chaveUm = `${uNorm}__${comp}`;
    const cur = faturamentoWorklabPorUnidadeMes.get(chaveUm) || { total: 0, meta: 0, itens: [] };
    cur.total += v;
    cur.meta += metaItem;
    cur.itens.push({ divisaoId: item.divisaoId, divisaoNome: item.divisaoNome, valorTotal: v });
    faturamentoWorklabPorUnidadeMes.set(chaveUm, cur);
  }

  let comissoesPrevistasTotal = 0;
  for (const [chaveUm, info] of faturamentoWorklabPorUnidadeMes.entries()) {
    const [uNorm, comp] = chaveUm.split('__');
    const regrasMes = dados.regrasComissaoPorMes?.[comp];
    if (!regrasMes) continue;
    let totalCom = 0;
    for (const it of info.itens) {
      const k = obterChaveComissao(uNorm, it.divisaoId);
      const regra = regrasMes[k] || regrasMes[uNorm];
      if (!regra) continue;
      const calc = calcularComissaoUnidade(uNorm, it.divisaoId, it.divisaoNome, info.meta, it.valorTotal, info.meta > 0 && info.total >= info.meta, regra);
      totalCom += Number(calc?.valorFinal ?? calc?.totalCalculado ?? 0) || 0;
    }
    if (totalCom > 0) {
      getRowUnidade(uNorm).comissoesPrevistas += totalCom;
      comissoesPrevistasTotal += totalCom;
    }
  }

  const cfgUnidadesMap = dados.configUnidadesFaturamento || {};
  const temConfigUnidadesExplicitas = Object.keys(cfgUnidadesMap).length > 0;
  const isUnidadePrefixoPm = (nome?: string | null): boolean => /^pm(?:\s+|[-_/]|$)/.test(normTexto(nome));
  const isUnidadeMarcadaFaturamento = (uNome: string): boolean => {
    if (!uNome || uNome === 'Sem Vínculo de Unidade') return false;
    const canon = obterNomeCanonicoUnidade(uNome);
    if (isUnidadePrefixoPm(uNome) || isUnidadePrefixoPm(canon)) return false;
    if (!temConfigUnidadesExplicitas) return true;
    const keyCanon = normalizarTexto(canon);
    const keyRaw = normalizarTexto(uNome);
    const cfg = cfgUnidadesMap[keyCanon] || cfgUnidadesMap[keyRaw];
    if (!cfg) return false;
    return cfg.temFaturamento !== false;
  };

  const desempenhoPorUnidade: DesempenhoUnidadeRow[] = Array.from(mapaUnidade.values())
    .map((r) => {
      const receitaTotal = r.receitaCaixas + r.receitaVinculada;
      const resultadoLiquido = receitaTotal - r.custosDespesas;
      const baseMargem = receitaTotal > 0 ? receitaTotal : r.faturamentoWorklab;
      return {
        ...r,
        receitaTotal,
        resultadoLiquido,
        margemPct: baseMargem > 0 ? (resultadoLiquido / baseMargem) * 100 : 0,
        atingimentoMetaPct: r.metaUnidade && r.metaUnidade > 0 ? (r.faturamentoWorklab / r.metaUnidade) * 100 : null,
      };
    })
    .filter(
      (r) =>
        isUnidadeMarcadaFaturamento(r.unidade) &&
        (r.receitaTotal > 0 ||
          r.faturamentoWorklab > 0 ||
          r.custosDespesas > 0 ||
          r.caixasPendentesQtd > 0 ||
          r.comissoesPrevistas > 0),
    )
    .sort((a, b) => (b.receitaTotal + b.faturamentoWorklab) - (a.receitaTotal + a.faturamentoWorklab));

  // Resumo por Fonte Financeira / Banco (agrupado sem diferenciar maiúsculas/minúsculas ou acentos)
  const fontesMap = new Map<string, FonteFinanceiraResumoRow>();
  const fontesNomesMap = new Map<string, string>();
  const registrarNomeFonteDisponivel = (raw?: string | null) => {
    const label = String(raw || '').trim();
    if (!label) return;
    const key = normTexto(label);
    if (!key || key === 'nao informada') return;
    fontesNomesMap.set(key, escolherMelhorRotulo(fontesNomesMap.get(key), label));
  };
  for (const fCat of dados.catalogos?.fonte_financeira || []) {
    registrarNomeFonteDisponivel(fCat);
  }
  const getFonteRow = (fonteRaw?: string | null): FonteFinanceiraResumoRow => {
    const label = String(fonteRaw || '').trim() || 'Não informada';
    const key = normTexto(label) || 'nao informada';
    if (label !== 'Não informada') registrarNomeFonteDisponivel(label);
    let r = fontesMap.get(key);
    if (!r) {
      r = {
        fonte: fontesNomesMap.get(key) || label,
        entradas: 0,
        saidas: 0,
        saldoPeriodo: 0,
        recebiveisPendentes: 0,
      };
      fontesMap.set(key, r);
    } else if (label !== 'Não informada') {
      r.fonte = escolherMelhorRotulo(r.fonte, label);
    }
    return r;
  };
  for (const d of unificarDespesasRepetidas(dados.despesas || [])) {
    if (!unidadeCorresponde(d.unidade, filtros.unidade, d.descricao)) continue;
    const compIso = parseIsoDate(d.competencia);
    const transIso = parseIsoDate(extrairDataDespesa(d));
    const dataRef =
      filtros.regime === 'caixa'
        ? parseIsoDate(d.data_pagamento) || parseIsoDate(d.data_transacao)
        : criterioData === 'transacao'
          ? transIso
          : compIso || transIso;
    if (filtros.regime === 'caixa' && !d.data_pagamento && !d.data_transacao) continue;
    if (!dentroDoPeriodo(dataRef, filtros.dataInicio, filtros.dataFim)) continue;
    const val = Number(d.valor) || 0;
    if (val > 0) getFonteRow(d.fonte_financeira).saidas += val;
  }
  if (atual.recCaixasDinheiro > 0) {
    getFonteRow('Dinheiro').entradas += atual.recCaixasDinheiro;
  }
  if (atual.recCaixasEletronico > 0) {
    getFonteRow('Caixas & Maquininha (Pix/Cartão)').entradas += atual.recCaixasEletronico;
  }
  const registrarReceitaFonte = (
    fonte: string | undefined,
    val: number,
    inPeriod: boolean,
    pend: number,
    isPago: boolean,
  ) => {
    const row = getFonteRow(fonte);
    if (inPeriod && val > 0) row.entradas += val;
    if (!isPago && pend > 0) row.recebiveisPendentes += pend;
  };
  for (const p of dados.faturamentosPrefeituras || []) {
    const unid = resolverUnidadePorVinculo((p as { unidadeNome?: string }).unidadeNome, p.prefeitura, dados.vinculosPrefeituras);
    if (filtros.unidade !== 'TODAS' && !unidadeCorresponde(unid, filtros.unidade)) continue;
    const dataRef = filtros.regime === 'caixa' ? parseIsoDate(p.dataPagamento) : parseIsoDate(p.dataEmissao) || parseIsoDate(p.periodoFinal) || parseIsoDate(p.periodoInicial);
    const inPeriod = !(filtros.regime === 'caixa' && !(Number(p.valorPago) > 0)) && dentroDoPeriodo(dataRef, filtros.dataInicio, filtros.dataFim);
    const val = filtros.regime === 'caixa' ? Number(p.valorPago) || 0 : Number(p.valorTotal) || Number(p.valorFaturamento) || 0;
    const tot = Number(p.valorTotal) || Number(p.valorFaturamento) || 0;
    const pend = p.valorPendente != null ? Math.max(0, Number(p.valorPendente) || 0) : Math.max(0, tot - (Number(p.valorPago) || 0));
    registrarReceitaFonte(p.fonteFinanceira, val, inPeriod, pend, String(p.status || '').toUpperCase() === 'PAGO');
  }
  for (const ps of dados.faturamentosPlanos || []) {
    const unid = resolverUnidadePorVinculo(ps.unidadeNome || ps.unidade, ps.planoSaude, dados.vinculosPlanos);
    if (filtros.unidade !== 'TODAS' && !unidadeCorresponde(unid, filtros.unidade)) continue;
    const dataRef = filtros.regime === 'caixa' ? parseIsoDate(ps.dataPagamento) : parseIsoDate(ps.dataEmissao) || parseIsoDate(ps.periodoFinal) || parseIsoDate(ps.periodoInicial);
    const inPeriod = !(filtros.regime === 'caixa' && !(Number(ps.valorPago) > 0)) && dentroDoPeriodo(dataRef, filtros.dataInicio, filtros.dataFim);
    const val = filtros.regime === 'caixa' ? Number(ps.valorPago) || 0 : Number(ps.valorTotal) || Number(ps.valorFaturamento) || 0;
    const tot = Number(ps.valorTotal) || Number(ps.valorFaturamento) || 0;
    const pend = ps.valorPendente != null ? Math.max(0, Number(ps.valorPendente) || 0) : Math.max(0, tot - (Number(ps.valorPago) || 0));
    registrarReceitaFonte(ps.fonteFinanceira, val, inPeriod, pend, String(ps.status || '').toUpperCase() === 'PAGO');
  }
  for (const ong of dados.faturamentosOngs || []) {
    const unid = resolverUnidadePorVinculo((ong as { unidadeNome?: string }).unidadeNome, ong.ong, dados.vinculosOngs);
    if (filtros.unidade !== 'TODAS' && !unidadeCorresponde(unid, filtros.unidade)) continue;
    const dataRef = filtros.regime === 'caixa' ? parseIsoDate(ong.dataPagamento) : parseIsoDate(ong.dataEmissao) || parseIsoDate(ong.periodoFinal) || parseIsoDate(ong.periodoInicial);
    const inPeriod = !(filtros.regime === 'caixa' && !(Number(ong.valorPago) > 0)) && dentroDoPeriodo(dataRef, filtros.dataInicio, filtros.dataFim);
    const val = filtros.regime === 'caixa' ? Number(ong.valorPago) || 0 : Number(ong.valorTotal) || Number(ong.valorFaturamento) || 0;
    const tot = Number(ong.valorTotal) || Number(ong.valorFaturamento) || 0;
    const pend = ong.valorPendente != null ? Math.max(0, Number(ong.valorPendente) || 0) : Math.max(0, tot - (Number(ong.valorPago) || 0));
    registrarReceitaFonte(ong.fonteFinanceira, val, inPeriod, pend, String(ong.status || '').toUpperCase() === 'PAGO');
  }

  const resumoPorFonteFinanceira: FonteFinanceiraResumoRow[] = Array.from(fontesMap.values())
    .map((f) => ({ ...f, saldoPeriodo: f.entradas - f.saidas }))
    .filter((f) => f.entradas > 0 || f.saidas > 0 || f.recebiveisPendentes > 0)
    .sort((a, b) => (b.entradas + b.saidas) - (a.entradas + a.saidas));

  const auditoria: AuditoriaFinanceiraResumo = {
    despesasPrevistasSemValorQtd,
    contasPagasSemDespesaQtd,
    contasPagasSemDespesaValor,
    despesasCompetenciaDivergenteQtd: atual.despesasCompetenciaDivergenteQtd,
    amostrasPendentesLotesCount,
    comissoesPrevistasTotal,
    fontesDisponiveis: Array.from(fontesNomesMap.values())
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, 'pt-BR')),
  };

  const montarMapaVariaveisNucleo = (
    n: ReturnType<typeof calcularNucleoPeriodo>,
    pacientesScope: number | null = null,
  ): Record<string, number> => {
    const despesasTotais =
      n.custosFixos +
      n.custosVariaveis +
      n.despesasInferidasTotal +
      n.despesasNaoClassificadas +
      n.impostos +
      n.juros +
      n.depreciacaoAmortizacao;
    return {
      faturamento: n.faturamento,
      receita_liquida: n.faturamento - n.impostos,
      receita_caixas: n.recCaixas,
      receita_prefeituras: n.recPrefeituras,
      receita_planos: n.recPlanos,
      receita_ongs: n.recOngs,
      tpv: n.tpv.totalTpv,
      tpv_pix: n.tpv.pix,
      tpv_debito: n.tpv.debito,
      tpv_credito: n.tpv.credito,
      dinheiro_caixas: n.recCaixasDinheiro,
      ticket_medio:
        pacientesScope && pacientesScope > 0
          ? n.faturamento / pacientesScope
          : n.quantidadeVendas > 0
            ? n.faturamento / n.quantidadeVendas
            : 0,
      receita_liquida_mensal: n.receitaLiquidaMensal,
      qtd_pacientes: pacientesScope ?? 0,
      qtd_vendas: n.quantidadeVendas,
      custos_fixos: n.custosFixos,
      custos_variaveis: n.custosVariaveis,
      despesas_totais: despesasTotais,
      impostos: n.impostos,
      juros: n.juros,
      depreciacao: n.depreciacaoAmortizacao,
      investimentos_capex: n.investimentosDespesa,
      lucro_bruto: n.lucroBruto,
      margem_contribuicao: n.margemContribuicao,
      ebitda: n.ebitda,
      margem_ebitda: n.margemEbitda,
      lucro_operacional: n.lucroOperacional,
      lucro_liquido: n.lucroLiquido,
      margem_lucro: n.margemLucro,
      ponto_equilibrio: n.pontoEquilibrio ?? 0,
      saldo_caixa_bancos: saldoCaixa,
      ativo_circulante: ativoCirculante,
      passivo_circulante: passivoCirculante,
      capital_giro: capitalGiro,
      liquidez_corrente: liquidezCorrente ?? 0,
      recebiveis_pendentes: recebiveisPendentesTotal,
      recebiveis_atrasados: recebiveisAtrasadosTotal,
      obrigacoes_pendentes: obrigacoesPendentesTotal,
      valor_estoque: valorEstoqueAtual,
      cmv_periodo: cmvPeriodo,
      giro_estoque: giroEstoque ?? 0,
      investimento_total: investimentoTotal,
      patrimonio_liquido: patrimonioLiquido,
      roe: roe ?? 0,
      rentabilidade: rentabilidade ?? 0,
      roi_projetos: roiConsolidado ?? 0,
    };
  };

  const toDespesasPorTipoObj = (m: Map<string, { label: string; valor: number }>): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const { label, valor } of m.values()) {
      out[label] = valor;
    }
    return out;
  };

  const fontesEntradaPeriodo: Record<string, number> = {};
  const fontesSaidaPeriodo: Record<string, number> = {};
  for (const f of resumoPorFonteFinanceira) {
    fontesEntradaPeriodo[f.fonte] = f.entradas;
    fontesSaidaPeriodo[f.fonte] = f.saidas;
  }

  const tiposDespesaMap = new Map<string, string>();
  for (const t of dados.catalogos?.tipo || []) {
    const limpo = String(t || '').trim();
    if (limpo) tiposDespesaMap.set(normTexto(limpo), limpo);
  }
  for (const [k, { label }] of atual.despesasPorTipoMap.entries()) {
    tiposDespesaMap.set(k, escolherMelhorRotulo(tiposDespesaMap.get(k), label));
  }

  const contextoFormulas = {
    variaveisPeriodo: montarMapaVariaveisNucleo(atual, pacientesAtendidosPeriodo),
    variaveisAnterior: anterior ? montarMapaVariaveisNucleo(anterior, pacientesAnteriorPeriodo) : null,
    despesasPorTipoPeriodo: toDespesasPorTipoObj(atual.despesasPorTipoMap),
    despesasPorTipoAnterior: anterior ? toDespesasPorTipoObj(anterior.despesasPorTipoMap) : null,
    fontesEntradaPeriodo,
    fontesSaidaPeriodo,
    tiposDespesaDisponiveis: Array.from(tiposDespesaMap.values()).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    seriesMensais: nucleosMensais.map((m) => ({
      competencia: m.competencia,
      rotulo: m.rotulo,
      variaveis: montarMapaVariaveisNucleo(m.nucleo, m.pacientesMes),
      despesasPorTipo: toDespesasPorTipoObj(m.nucleo.despesasPorTipoMap),
    })),
    unidadesSeries: desempenhoPorUnidade.map((u) => {
      const nUnid = calcularNucleoPeriodo(dados, { ...filtros, unidade: u.unidade });
      return {
        unidade: u.unidade,
        variaveis: montarMapaVariaveisNucleo(nUnid),
        despesasPorTipo: toDespesasPorTipoObj(nUnid.despesasPorTipoMap),
      };
    }),
  };

  return {
    faturamento: atual.faturamento,
    lucroBruto: atual.lucroBruto,
    pontoEquilibrio: atual.pontoEquilibrio,
    pontoEquilibrioAtingidoPct: atual.pontoEquilibrioAtingidoPct,
    faltaParaPontoEquilibrio: atual.faltaParaPontoEquilibrio,
    margemLucro: atual.margemLucro,
    margemContribuicao: atual.margemContribuicao,
    liquidezCorrente,
    ebitda: atual.ebitda,
    margemEbitda: atual.margemEbitda,
    lucratividade: atual.lucratividade,
    rentabilidade,
    roiConsolidado,
    ticketMedio,
    pacientesAtendidosPeriodo,
    ticketMedioBase,
    quantidadeVendas: atual.quantidadeVendas,
    giroEstoque,
    custosFixos: atual.custosFixos,
    custosVariaveis: atual.custosVariaveis,
    custosFixosPct,
    custosVariaveisPct,
    roe,
    indiceCoberturaJuros,
    tpv: atual.tpv,
    capitalGiro,
    impostos: atual.impostos,
    juros: atual.juros,
    depreciacaoAmortizacao: atual.depreciacaoAmortizacao,
    investimentosDespesa: atual.investimentosDespesa,
    despesasInferidasTotal: atual.despesasInferidasTotal,
    outrosInferidos: atual.outrosInferidos,
    despesasNaoClassificadas: atual.despesasNaoClassificadas,
    custosFixosExplicitos: atual.custosFixosExplicitos,
    custosFixosInferidos: atual.custosFixosInferidos,
    custosVariaveisExplicitos: atual.custosVariaveisExplicitos,
    custosVariaveisInferidos: atual.custosVariaveisInferidos,
    lucroOperacional: atual.lucroOperacional,
    lucroLiquido: atual.lucroLiquido,
    ativoCirculante,
    passivoCirculante,
    recebiveisPendentesTotal,
    recebiveisAtrasadosTotal,
    obrigacoesPendentesTotal,
    valorEstoqueAtual,
    cmvPeriodo,
    estoqueTemValorUnitario,
    despesasSemClassificacaoExplicit: atual.despesasSemClassificacaoExplicit,
    receitaPorCanal: [
      { canal: 'CAIXA_UNIDADES', nome: 'Caixas & Receita Direta', valor: atual.recCaixas, pendente: pendCaixas },
      { canal: 'PREFEITURAS', nome: 'Prefeituras', valor: atual.recPrefeituras, pendente: pendPrefeituras },
      { canal: 'PLANOS_SAUDE', nome: 'Planos de Saúde', valor: atual.recPlanos, pendente: pendPlanos },
      { canal: 'ONGS_HOSPITAIS', nome: 'ONGs e Hospitais', valor: atual.recOngs, pendente: pendOngs },
    ],
    dre,
    serieMensal,
    projecaoFluxo,
    projetosRoiCalculados,
    comparativoIndicadores,
    diagnosticos,
    desempenhoPorUnidade,
    receitaSemVinculoUnidade,
    resumoPorFonteFinanceira,
    auditoria,
    contextoFormulas,
    completude: {
      temParametrosPatrimoniais: saldoCaixa > 0 || investimentoTotal > 0 || patrimonioLiquido > 0,
      temPatrimonioLiquido: patrimonioLiquido > 0,
      temInvestimentoTotal: investimentoTotal > 0,
      temSaldoCaixa: saldoCaixa > 0,
      temProjetosRoi: projetosRoiCalculados.length > 0,
      temEstoqueValorado: estoqueTemValorUnitario,
    },
  };
};
