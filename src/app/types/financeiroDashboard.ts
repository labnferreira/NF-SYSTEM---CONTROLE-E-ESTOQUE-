import type { FinanceiroCatalogos, FinanceiroDespesa, CaixaDiarioItem } from '../utils/financeiroApi';
import type { ContaPagarItem } from './contasPagar';
import type { ContaReceberItem } from './contasReceber';
import type { FaturamentoPrefeituraItem } from '../utils/prefeiturasFaturamentoApi';
import type { FaturamentoPlanoSaudeItem } from '../utils/planosSaudeFaturamentoApi';
import type { FaturamentoOngItem } from '../utils/ongsFaturamentoApi';
import type { EstoqueHistoricoEvento } from '../utils/estoqueHistoricoApi';
import type {
  FaturamentoUnidadeMesItem,
  MapaConfiguracaoUnidades,
} from '../services/faturamentoUnidadesService';
import type { MapaRegrasComissao } from '../services/comissoesService';

export type RegimeContabil = 'competencia' | 'caixa';

export type CanalReceitaFiltro =
  | 'TODOS'
  | 'CAIXA_UNIDADES'
  | 'PREFEITURAS'
  | 'PLANOS_SAUDE'
  | 'ONGS_HOSPITAIS';

export type NaturezaCustoGerencial =
  | 'fixo'
  | 'variavel'
  | 'imposto'
  | 'juros'
  | 'depreciacao_amortizacao'
  | 'investimento'
  | 'nao_classificado';

export interface ParametrosPatrimoniaisConfig {
  saldoCaixaBancos: number;
  ativoCirculanteOutros: number;
  passivoCirculanteOutros: number;
  investimentoTotal: number;
  patrimonioLiquido: number;
  aliquotaImpostoPadraoPct: number;
  depreciacaoAmortizacaoMensal: number;
  pacientesPorAno?: Record<string, number>;
  updatedAt?: string;
}

export type IndicadorChave =
  | 'faturamento'
  | 'lucro_bruto'
  | 'ponto_equilibrio'
  | 'margem_lucro'
  | 'margem_contribuicao'
  | 'liquidez_corrente'
  | 'ebitda'
  | 'lucratividade'
  | 'rentabilidade'
  | 'roi'
  | 'ticket_medio'
  | 'giro_estoque'
  | 'custos_fixos_pct'
  | 'roe'
  | 'cobertura_juros'
  | 'tpv';

export interface MetaIndicadorConfig {
  indicadorChave: IndicadorChave;
  metaValor: number | null;
  referenciaMercado: number | null;
}

export type ProjetoRoiStatus = 'ativo' | 'concluido' | 'planejado' | 'pausado';

export interface ProjetoRoiItem {
  id: string;
  nome: string;
  categoria: string;
  unidadeNome: string;
  valorInvestido: number;
  retornoAcumulado: number;
  dataInicio: string;
  dataFim?: string;
  status: ProjetoRoiStatus;
  observacoes?: string;
  createdAt: string;
  updatedAt: string;
}

export type FormatoFormulaPersonalizada = 'moeda' | 'percentual' | 'indice' | 'numero';
export type TipoGraficoFormula = 'barra' | 'linha' | 'area' | 'nenhum';
export type DimensaoGraficoFormula = 'mensal' | 'unidade';

export interface FormulaPersonalizadaItem {
  id: string;
  nome: string;
  descricao?: string;
  expressao: string;
  formato: FormatoFormulaPersonalizada;
  tipoGrafico: TipoGraficoFormula;
  dimensaoGrafico?: DimensaoGraficoFormula;
  metaValor?: number | null;
  metaDirecao?: 'maior_melhor' | 'menor_melhor';
  cor?: string;
  incluirNaExportacao?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardFinanceiroConfig {
  parametros: ParametrosPatrimoniaisConfig;
  classificacaoPorDespesaId?: Record<string, NaturezaCustoGerencial>;
  classificacaoPorTipo: Record<string, NaturezaCustoGerencial>;
  classificacaoPorCusto: Record<string, NaturezaCustoGerencial>;
  metas: Record<IndicadorChave, MetaIndicadorConfig>;
  projetosRoi: ProjetoRoiItem[];
  formulasPersonalizadas?: FormulaPersonalizadaItem[];
  updatedAt?: string;
}

export interface ProdutoEstoqueResumo {
  id?: string;
  codigo?: string;
  nome?: string;
  qtdDisponivel?: number;
  unidade?: string;
  valorUnitario?: number;
  precoUnitario?: number;
  custoUnitario?: number;
  nfeDetails?: {
    valorUnitario?: number | string;
    valorTotal?: number | string;
    qtdPorApresentacao?: number | string;
  };
}

export type CriterioDataDespesa = 'competencia' | 'transacao';

export interface DashboardFiltros {
  dataInicio: string;
  dataFim: string;
  unidade: string;
  regime: RegimeContabil;
  canal: CanalReceitaFiltro;
  fonteFinanceira?: string;
  criterioDataDespesa?: CriterioDataDespesa;
}

export interface DashboardDadosBrutos {
  despesas: FinanceiroDespesa[];
  catalogos: FinanceiroCatalogos;
  caixas: CaixaDiarioItem[];
  caixasExcluidos?: Array<{ id: string; unidadeNome?: string; dataCaixa?: string; deletedAt?: string }>;
  faturamentosPrefeituras: FaturamentoPrefeituraItem[];
  faturamentosPlanos: FaturamentoPlanoSaudeItem[];
  faturamentosOngs: FaturamentoOngItem[];
  faturamentoUnidadesItens?: FaturamentoUnidadeMesItem[];
  configUnidadesFaturamento?: MapaConfiguracaoUnidades;
  metasUnidadesConfig?: Record<string, any>;
  regrasComissaoPorMes?: Record<string, MapaRegrasComissao>;
  amostrasPendentesLotesCount?: number;
  vinculosPrefeituras?: Record<string, string>;
  vinculosPlanos?: Record<string, string>;
  vinculosOngs?: Record<string, string>;
  contasPagar: ContaPagarItem[];
  despesasPrevistas: ContaReceberItem[];
  produtosEstoque: ProdutoEstoqueResumo[];
  estoqueHistorico: EstoqueHistoricoEvento[];
  unidadesDisponiveis: string[];
  config: DashboardFinanceiroConfig;
}

export interface DreLinha {
  chave: string;
  rotulo: string;
  valor: number;
  percentualSobreFaturamento: number;
  tipo: 'receita' | 'deducao' | 'subtotal' | 'despesa' | 'resultado' | 'informativo';
  destaque?: boolean;
  detalhes?: Array<{ categoria: string; valor: number }>;
  linkRota?: string;
  linkRotulo?: string;
}

export interface SerieMensalDashboard {
  competencia: string; // YYYY-MM
  rotulo: string; // MMM/AA
  faturamento: number;
  custosVariaveis: number;
  custosFixos: number;
  impostos: number;
  ebitda: number;
  lucroLiquido: number;
  entradasCaixa: number;
  saidasCaixa: number;
  saldoAcumulado: number;
}

export interface ProjecaoFluxoDia {
  horizonteDias: 30 | 60 | 90;
  rotulo: string;
  saldoInicial: number;
  recebimentosPrevistos: number;
  pagamentosPrevistos: number;
  saldoProjetado: number;
}

export interface TpvBreakdown {
  totalTpv: number;
  participacaoSobreFaturamentoPct: number;
  pix: number;
  debito: number;
  credito: number;
  outrosEletronicos: number;
  dinheiro: number;
}

export interface ProjetoRoiCalculado extends ProjetoRoiItem {
  lucroLiquidoProjeto: number;
  roiPct: number;
}

export interface DiagnosticoItem {
  id: string;
  nivel: 'forte' | 'atencao' | 'critico';
  titulo: string;
  descricao: string;
  acaoRecomendada: string;
  indicador?: IndicadorChave;
  linkRota?: string;
  linkRotulo?: string;
}

export interface DesempenhoUnidadeRow {
  unidade: string;
  receitaCaixas: number;
  receitaVinculada: number;
  receitaTotal: number;
  faturamentoWorklab: number;
  metaUnidade: number | null;
  atingimentoMetaPct: number | null;
  custosDespesas: number;
  resultadoLiquido: number;
  margemPct: number;
  caixasPendentesQtd: number;
  caixasPendentesValor: number;
  comissoesPrevistas: number;
}

export interface FonteFinanceiraResumoRow {
  fonte: string;
  entradas: number;
  saidas: number;
  saldoPeriodo: number;
  recebiveisPendentes: number;
}

export interface AuditoriaFinanceiraResumo {
  despesasPrevistasSemValorQtd: number;
  contasPagasSemDespesaQtd: number;
  contasPagasSemDespesaValor: number;
  despesasCompetenciaDivergenteQtd: number;
  amostrasPendentesLotesCount: number;
  comissoesPrevistasTotal: number;
  fontesDisponiveis: string[];
}

export interface ComparativoIndicadorRow {
  chave: IndicadorChave;
  nome: string;
  unidadeFormato: 'moeda' | 'percentual' | 'indice' | 'vezes';
  atual: number | null;
  anterior: number | null;
  meta: number | null;
  mercado: number | null;
  variacaoPct: number | null;
  status: 'acima_meta' | 'na_faixa' | 'abaixo_meta' | 'sem_referencia';
  formula: string;
}

export interface DashboardFinanceiroResultado {
  // Os 15 Indicadores da SumUp + TPV + Capital de Giro
  faturamento: number;
  lucroBruto: number;
  pontoEquilibrio: number | null;
  pontoEquilibrioAtingidoPct: number | null;
  faltaParaPontoEquilibrio: number;
  margemLucro: number;
  margemContribuicao: number;
  liquidezCorrente: number | null;
  ebitda: number;
  margemEbitda: number;
  lucratividade: number;
  rentabilidade: number | null;
  roiConsolidado: number | null;
  ticketMedio: number | null;
  pacientesAtendidosPeriodo?: number | null;
  ticketMedioBase?: 'pacientes' | 'lancamentos';
  quantidadeVendas: number;
  giroEstoque: number | null;
  custosFixos: number;
  custosVariaveis: number;
  custosFixosPct: number;
  custosVariaveisPct: number;
  roe: number | null;
  indiceCoberturaJuros: number | null;
  tpv: TpvBreakdown;
  capitalGiro: number;

  // Componentes auxiliares para auditoria / tooltips
  impostos: number;
  juros: number;
  depreciacaoAmortizacao: number;
  investimentosDespesa: number;
  despesasInferidasTotal?: number;
  outrosInferidos?: number;
  despesasNaoClassificadas?: number;
  custosFixosExplicitos?: number;
  custosFixosInferidos?: number;
  custosVariaveisExplicitos?: number;
  custosVariaveisInferidos?: number;
  lucroOperacional: number;
  lucroLiquido: number;
  ativoCirculante: number;
  passivoCirculante: number;
  recebiveisPendentesTotal: number;
  recebiveisAtrasadosTotal: number;
  obrigacoesPendentesTotal: number;
  valorEstoqueAtual: number;
  cmvPeriodo: number;
  estoqueTemValorUnitario: boolean;
  despesasSemClassificacaoExplicit: number;

  // Receitas por canal
  receitaPorCanal: Array<{
    canal: CanalReceitaFiltro;
    nome: string;
    valor: number;
    pendente: number;
  }>;

  // Estruturas analíticas
  dre: DreLinha[];
  serieMensal: SerieMensalDashboard[];
  projecaoFluxo: ProjecaoFluxoDia[];
  projetosRoiCalculados: ProjetoRoiCalculado[];
  comparativoIndicadores: ComparativoIndicadorRow[];
  diagnosticos: DiagnosticoItem[];
  desempenhoPorUnidade?: DesempenhoUnidadeRow[];
  receitaSemVinculoUnidade?: {
    total: number;
    prefeituras: number;
    planos: number;
    ongs: number;
  };
  resumoPorFonteFinanceira?: FonteFinanceiraResumoRow[];
  auditoria?: AuditoriaFinanceiraResumo;
  contextoFormulas?: {
    variaveisPeriodo: Record<string, number>;
    variaveisAnterior: Record<string, number> | null;
    despesasPorTipoPeriodo: Record<string, number>;
    despesasPorTipoAnterior: Record<string, number> | null;
    fontesEntradaPeriodo: Record<string, number>;
    fontesSaidaPeriodo: Record<string, number>;
    tiposDespesaDisponiveis: string[];
    seriesMensais: Array<{
      competencia: string;
      rotulo: string;
      variaveis: Record<string, number>;
      despesasPorTipo: Record<string, number>;
    }>;
    unidadesSeries: Array<{
      unidade: string;
      variaveis: Record<string, number>;
      despesasPorTipo: Record<string, number>;
    }>;
  };
  completude: {
    temParametrosPatrimoniais: boolean;
    temPatrimonioLiquido: boolean;
    temInvestimentoTotal: boolean;
    temSaldoCaixa: boolean;
    temProjetosRoi: boolean;
    temEstoqueValorado: boolean;
  };
}
