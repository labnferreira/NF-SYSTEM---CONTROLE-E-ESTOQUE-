export type CategoriaIndicador = 
  | 'lucratividade' 
  | 'rentabilidade' 
  | 'liquidez' 
  | 'endividamento' 
  | 'eficiencia';

export type StatusIndicador = 'otimo' | 'bom' | 'alerta' | 'critico';

export type TipoFormato = 'moeda' | 'percentual' | 'indice' | 'numero';

export interface IndicadorItem {
  id: string;
  codigo: string;
  titulo: string;
  categoria: CategoriaIndicador;
  valor: number;
  valorFormatado: string;
  tipoFormato: TipoFormato;
  variacaoMensal?: number; // Percentual vs mês anterior, ex: +2.5 ou -1.2
  status: StatusIndicador;
  meta?: number;
  descricao: string;
  formula: string;
  unidadeMedida?: string;
}

export interface IndicadoresFiltro {
  mes?: string; // '01' a '12'
  ano?: string; // '2026'
  unidadeId?: string; // 'todos' ou ID específico
}

export interface IndicadoresDadosBrutos {
  receitaBruta: number;
  deducoesReceita: number; // Impostos diretos / descontos
  cmv: number; // Custo de Mercadorias / Insumos Vendidos
  despesasOperacionais: number; // Aluguel, salários, energia, internet
  despesasFixas: number;
  despesasVariaveis: number;
  depreciacaoAmortizacao: number;
  jurosImpostos: number; // IRPJ/CSLL e despesas financeiras líquidas
  patrimonioLiquido: number; // Capital social + reservas
  ativoCirculante: number; // Caixa + bancos + contas a receber (< 1 ano)
  passivoCirculante: number; // Contas a pagar fornecedores + empréstimos (< 1 ano)
  ativoTotal: number;
  passivoTotal: number;
  estoqueMedio: number;
  totalVendasAtendimentos: number;
  investimentoProjetos?: number;
  ganhoProjetos?: number;
}

export interface GrupoIndicadores {
  categoria: CategoriaIndicador;
  titulo: string;
  descricao: string;
  indicadores: IndicadorItem[];
}

export interface IndicadoresFinanceirosConsolidado {
  filtro: IndicadoresFiltro;
  dataCalculo: string;
  resumo: {
    receitaLiquida: number;
    lucroBruto: number;
    ebitda: number;
    lucroLiquido: number;
    pontoEquilibrioValor: number;
  };
  itens: Record<string, IndicadorItem>;
  grupos: GrupoIndicadores[];
}
