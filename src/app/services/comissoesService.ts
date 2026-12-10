import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { getSession } from '../utils/session';
import {
  obterEscoposMatrizFaturamento,
  obterEscoposAlvoPersistencia,
  isTestEnvSemMockFetch,
} from './faturamentoUnidadesService';

const SUPABASE_REST_URL = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;

export interface FaixaEscalonadaComissao {
  faturamentoMin: number;
  percentual: number; // ex: 0.5 para 0.5%, 10 para 10% ou valor numérico em R$
  rotulo?: string;
  operador?: 'maior_igual' | 'menor'; // 'maior_igual' (se passar de) ou 'menor' (se tiver abaixo de)
}

export interface FaixaBonusFaturamento {
  faturamentoMin: number;
  valorPremio: number; // ex: 50, 100, 200, 300, 400, 500
  rotulo?: string; // ex: "acima de 6000", "acima de 11000"
}

export type CategoriaComissaoEspecial =
  | 'plano_saude'
  | 'prefeitura'
  | 'ong'
  | 'hospital'
  | 'medico'
  | 'outro';

export const CATEGORIAS_COMISSAO_ESPECIAL: { id: CategoriaComissaoEspecial; rotulo: string }[] = [
  { id: 'plano_saude', rotulo: 'Plano de Saúde' },
  { id: 'prefeitura', rotulo: 'Prefeitura' },
  { id: 'ong', rotulo: 'ONG' },
  { id: 'hospital', rotulo: 'Hospital Parceiro' },
  { id: 'medico', rotulo: 'Médico Parceiro' },
  { id: 'outro', rotulo: 'Outro Contrato' },
];

export const PLANOS_SAUDE_PADRAO = [
  'AMIL',
  'BRADESCO SAÚDE',
  'CASSI',
  'GEAP',
  'HAPVIDA',
  'HSF',
  'IPÊ SAÚDE',
  'NOTREDAME INTERMÉDICA',
  'PASC',
  'POSTAL SAÚDE',
  'SULAMÉRICA',
  'UNIMED',
] as const;

export interface ItemComissaoEspecial {
  id: string;
  categoria: CategoriaComissaoEspecial;
  nome: string; // Ex: 'PASC', 'UNIMED', 'Prefeitura de Patos', 'Hospital São Francisco'
  percentual: number; // Ex: 5.0 (5%)
  base: number; // Valor base em R$
  valorCalculado?: number; // Preenchido no cálculo
  competenciaBase?: string; // Competência (YYYY-MM) em que a base foi lançada; não se repete em meses seguintes
}

export interface RegraComissaoUnidade {
  unidadeNome: string;
  divisaoId?: string;
  divisaoNome?: string;
  colaboradorId?: string;
  nomeColaborador?: string; // Nome do atendente / responsável pelo resumo salarial (ex: "CIDA", "LETÍCIA")
  cargoColaborador?: string;
  salarioBase?: number; // Salário base fixo contratual para contraste gerencial

  // Porto Seguro (Garantia mínima da parte variável)
  portoSeguro?: number;
  portoSeguroValor?: number;
  desativarPortoSeguro?: boolean; // Permite explicitamente desligar o porto seguro para unidades que não têm

  // Ajuda de Custo Fixa
  ajudaCusto?: number;
  ajudaCustoValor?: number;

  // Bônus de Meta (aplicado ao bater a meta ou não bater a meta, com faixas condicionais)
  bonusMetaPercentual?: number; // ex: 1.0 (1%), 2.0 (2%) ao BATER a meta
  bonusMetaPercentualNaoBateuMeta?: number; // ex: 0.5 (0.5%), 0 (0%) ao NÃO BATER a meta
  bonusMetaBaseCalculo?: 'meta' | 'faturamento'; // Base do cálculo ao bater a meta ('meta' ou 'faturamento')
  bonusMetaBaseCalculoNaoBateu?: 'meta' | 'faturamento'; // Base do cálculo ao não bater a meta ('meta' ou 'faturamento')
  bonusMetaFaixas?: FaixaEscalonadaComissao[]; // Faixas: ex: >= 10000 ganha 5%, >= 8000 ganha 4%
  bonusMetaFormula?: string;
  bonusMetaRegraTipo?: 'fixo' | 'escalonado' | 'formula';

  // Bônus de Faturamento (Faixas da Planilha NFSYSTEM ou Valor Fixo)
  bonusFaturamentoValor?: number;
  bonusFaturamentoThreshold?: number; // Limiar mínimo de faturamento para liberar o bônus
  bonusFaturamentoFaixas?: FaixaBonusFaturamento[]; // Faixas: 6k->50, 7k->100, 8k->200, 9k->300, 10k->400, 11k->500

  // COMISSÃO HOJE / % Base Comissão (Comissão Pessoal sobre Faturamento da Unidade)
  comissaoHojePercentual?: number; // ex: 0.5%, 7%, 10%
  comissaoHojeRegraTipo?: 'fixo' | 'escalonado' | 'formula';
  comissaoHojeFormula?: string; // ex: "=SE(B260>=10000;0,5%;SE(B260>=9000;0,5%;SE(B260>=8000;0,5%;0,5%)))"
  comissaoHojeFaixas?: FaixaEscalonadaComissao[];

  // Comissões Especiais Corporativas Dinâmicas (Planos de Saúde, Prefeituras, ONGs, Hospitais, Médicos)
  comissoesEspeciais?: ItemComissaoEspecial[];
  competenciaBaseEspeciais?: string; // Competência (YYYY-MM) dos valores de base de comissões especiais corporativas

  // Campos legados para retrocompatibilidade
  comissaoPascPercentual?: number; // Padrão: 5% (0.05)
  comissaoPascBase?: number; // Base informada ou faturamento específico
  comissaoMedicoPercentual?: number; // Padrão: 5% (0.05)
  comissaoMedicoBase?: number;
  comissaoPrefeituraPercentual?: number; // Padrão: 5% (0.05)
  comissaoPrefeituraBase?: number;

  // Desconto de Toxicológicos
  descontoToxicologicoAtivo?: boolean; // Permite ligar/desligar a dedução de toxicológicos nesta unidade
  toxicologicoPrecoUnitario?: number; // Preço unitário do exame toxicológico (R$)
  toxicologicoQuantidade?: number; // Quantidade de exames toxicológicos realizados no mês
  toxicologicoValorTotal?: number; // Preço unitário * quantidade de toxicológicos

  // Supervisor de Vendas (comissão sobre faturamento das filiais menos a matriz)
  supervisorVendasAtivo?: boolean;
  supervisorPercentualBateuMeta?: number; // % caso a filial bata a meta (mutável)
  supervisorPercentualNaoBateuMeta?: number; // % caso a filial NÃO bata a meta (mutável)
  supervisorValorTotal?: number;
  supervisorDetalhes?: ItemApuracaoUnidadeSupervisor[];

  // Ajustes e Observações
  valorAjusteManual?: number;
  observacao?: string;
}

export interface ResultadoCalculoComissao {
  bateuMeta: boolean;
  metaBatida: boolean;
  pctMeta: number;

  // Salário Base Fixo (somado integralmente)
  salarioBaseValor: number;
  salarioBase: number;

  // Porto Seguro / Garantia Mínima
  portoSeguroAtivo: boolean;
  foiPortoSeguro: boolean;
  portoSeguroValor: number;
  portoSeguro: number;

  // Bônus Meta (dividido em Bônus de Meta Padrão e Faixas Condicionais de Bônus de Meta)
  bonusMeta: number; // Total somado (Padrão + Faixas)
  bonusMetaValor: number; // Total somado (Padrão + Faixas)
  bonusMetaPercentual: number; // Percentual somado
  bonusMetaFormula?: string;

  // 1. Bônus de Meta Padrão (calculado sobre a Meta Estabelecida, sem desconto toxicológico)
  bonusMetaPadraoValor: number;
  bonusMetaPadraoPercentual: number;
  bonusMetaPadraoBase: number;
  bonusMetaPadraoCondicao?: 'bateu' | 'nao_bateu';

  // 2. Faixas Condicionais de Bônus de Meta (calculado sobre Faturamento com Desconto Toxicológico quando ativo)
  bonusMetaFaixasValor: number;
  bonusMetaFaixasPercentual: number;
  bonusMetaFaixasBase: number;

  // Bônus Faturamento
  bonusFaturamento: number;
  bonusFaturamentoValor: number;
  bonusFaturamentoFaixaRotulo?: string;

  // Comissão Hoje (Pessoal)
  comissaoHojePercentual: number;
  comissaoHojeValor: number;
  comissaoHojeFormula: string;

  // Comissões Especiais Corporativas Dinâmicas
  comissoesEspeciais: ItemComissaoEspecial[];
  comissoesEspeciaisTotal: number;

  // Comissões Especiais (PASC, Médico, Prefeitura) - Legados
  comissaoPascPercentual: number;
  comissaoPascBase: number;
  comissaoPascValor: number;

  comissaoMedicoPercentual: number;
  comissaoMedicoBase: number;
  comissaoMedicoValor: number;

  comissaoPrefeituraPercentual: number;
  comissaoPrefeituraBase: number;
  comissaoPrefeituraValor: number;

  // Desconto de Toxicológicos
  descontoToxicologicoAtivo: boolean;
  toxicologicoPrecoUnitario: number;
  toxicologicoQuantidade: number;
  toxicologicoValorTotal: number;
  baseFaturamentoHoje: number; // Faturamento considerado para Comissão por Faturamento (integral, sem desconto toxicológico)
  baseFaturamentoBonusMeta?: number; // Base considerada para o Bônus de Meta Padrão (meta estabelecida, sem desconto toxicológico)
  baseFaturamentoBonusMetaFaixas?: number; // Base considerada para as Faixas Condicionais de Bônus de Meta (com desconto toxicológico deduzido quando ativo)

  // Supervisor de Vendas
  supervisorVendasAtivo: boolean;
  supervisorPercentualBateuMeta: number;
  supervisorPercentualNaoBateuMeta: number;
  supervisorValorTotal: number;
  supervisorDetalhes?: ItemApuracaoUnidadeSupervisor[];

  // Ajuda de Custo e Ajuste Manual
  ajudaCusto: number;
  ajudaCustoValor: number;
  valorAjusteManual: number;

  // Totais e Previsão Salarial
  totalCalculado: number;
  totalRecebido: number;
  valorFinal: number;
  salarioPrevisaoTotal: number;

  colaboradorId?: string; // ID do colaborador específico (quando a unidade é separada por colaboradores)
  nomeColaborador?: string; // Nome do atendente / responsável pelo resumo salarial (ex: "CIDA", "LETÍCIA")
  cargoColaborador?: string; // Cargo (ex: "Atendente", "Recepcionista")
  regraAplicada?: RegraComissaoUnidade;
}

export interface ColaboradorComissaoConfig {
  id: string; // ex: 'colab_1', 'colab_172948293'
  nome: string; // Nome do colaborador
  cargo?: string; // Cargo (ex: 'Atendente', 'Recepcionista', 'Supervisor de Vendas')
  tipoFuncao?: 'atendente' | 'supervisor'; // Atendente (comissão da unidade) ou Supervisor de Vendas (comissão sobre filiais)
  ativo?: boolean; // Se está ativo na apuração (default: true)
  divisaoId?: string; // ID da divisão/meta vinculada nesta unidade (ex: 'div_1', 'div_2')
  divisaoNome?: string; // Nome da divisão/meta vinculada (ex: 'Recepção', 'Coleta')
  supervisorPercentualBateuMeta?: number; // % caso a filial bata a meta (padrão: 1.0)
  supervisorPercentualNaoBateuMeta?: number; // % caso a filial NÃO bata a meta (padrão: 0.5)
  regra?: RegraComissaoUnidade; // Regra individual pré-configurada
}

export interface UnidadeColaboradoresConfig {
  unidadeNome: string;
  divisaoId?: string;
  separarPorColaboradores: boolean; // Se esta unidade/divisão opera com divisão por colaboradores
  colaboradores: ColaboradorComissaoConfig[];
}

export type MapaConfiguracaoColaboradoresComissao = Record<string, UnidadeColaboradoresConfig>;

export const isUnidadeMatriz = (nome: string): boolean => {
  const norm = (nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  return norm === 'matriz' || norm.startsWith('matriz') || norm.includes('matriz');
};

export interface ItemApuracaoUnidadeSupervisor {
  unidadeNome: string;
  divisaoId?: string;
  divisaoNome?: string;
  faturamento: number;
  meta: number;
  bateuMeta: boolean;
  percentualAplicado: number;
  valorComissao: number;
}

export interface ResultadoApuracaoSupervisorVendas {
  itens: ItemApuracaoUnidadeSupervisor[];
  totalFaturamento: number;
  totalComissao: number;
  qtdBatidas: number;
  qtdNaoBatidas: number;
}

export function calcularApuracaoSupervisorVendas(
  unidades: Array<{
    unidade: string;
    divisaoId?: string;
    divisaoNome?: string;
    meta: number;
    faturamentoAtual: number;
    metaBatida?: boolean;
    temMeta?: boolean;
    participaSupervisorVendas?: boolean;
  }>,
  percentualBateuMeta: number,
  percentualNaoBateuMeta: number
): ResultadoApuracaoSupervisorVendas {
  const pBateu = Number(percentualBateuMeta) || 0;
  const pNaoBateu = Number(percentualNaoBateuMeta) || 0;

  // Filtra as unidades: se participaSupervisorVendas estiver definido, respeita-o.
  // Caso contrário, exclui a matriz e inclui apenas as filiais com meta.
  const filiais = (unidades || []).filter((u) => {
    if (u.participaSupervisorVendas !== undefined) {
      return u.participaSupervisorVendas;
    }
    return !isUnidadeMatriz(u.unidade) && (u.temMeta === true || (Number(u.meta) || 0) > 0);
  });

  let totalFaturamento = 0;
  let totalComissao = 0;
  let qtdBatidas = 0;
  let qtdNaoBatidas = 0;

  const itens: ItemApuracaoUnidadeSupervisor[] = filiais.map((u) => {
    const fat = Number(u.faturamentoAtual) || 0;
    const m = Number(u.meta) || 0;
    const bateu = m > 0 ? fat >= (m - 0.01) : Boolean(u.metaBatida);

    if (bateu) {
      qtdBatidas++;
    } else {
      qtdNaoBatidas++;
    }

    const pct = bateu ? pBateu : pNaoBateu;
    const valor = Math.round(((fat * pct) / 100) * 100) / 100;

    totalFaturamento += fat;
    totalComissao += valor;

    return {
      unidadeNome: u.unidade,
      divisaoId: u.divisaoId,
      divisaoNome: u.divisaoNome,
      faturamento: fat,
      meta: m,
      bateuMeta: bateu,
      percentualAplicado: pct,
      valorComissao: valor,
    };
  });

  return {
    itens,
    totalFaturamento: Math.round(totalFaturamento * 100) / 100,
    totalComissao: Math.round(totalComissao * 100) / 100,
    qtdBatidas,
    qtdNaoBatidas,
  };
}

export const obterChaveUnidadeColaborador = (unidadeNome: string, divisaoId?: string): string => {
  const norm = (unidadeNome || '').trim().toLowerCase();
  return divisaoId ? `${norm}__${divisaoId}` : norm;
};

export type MapaRegrasComissao = Record<string, RegraComissaoUnidade>;

export const obterChaveComissao = (
  unidadeNome: string,
  divisaoId?: string,
  colaboradorId?: string
): string => {
  const norm = (unidadeNome || '').trim().toLowerCase();
  const base = divisaoId ? `${norm}__${divisaoId}` : norm;
  return colaboradorId ? `${base}__colab_${colaboradorId}` : base;
};

const obterStorageKey = (ano: number, mes: number): string => {
  const mesStr = String(mes).padStart(2, '0');
  return `financeiro_comissoes_unidades_${ano}_${mesStr}`;
};

const obterSupabaseKey = (ano: number, mes: number, escopoCustom?: string): string => {
  const session = getSession();
  const matrizSlug = escopoCustom || String(session?.matrizSlug || session?.matrizCodigo || 'laboratorio-teste').trim();
  const mesStr = String(mes).padStart(2, '0');
  return `tenant:${matrizSlug}:financeiro:comissoes_unidades:${ano}-${mesStr}`;
};

/**
 * Faixas de Bônus de Faturamento padrão identificadas na planilha NFSYSTEM
 * (Linha 265/298 das abas mensais)
 */
export const FAIXAS_BONUS_FATURAMENTO_PADRAO: FaixaBonusFaturamento[] = [
  { faturamentoMin: 11000, valorPremio: 500, rotulo: 'Acima de 11.000 (R$ 500)' },
  { faturamentoMin: 10000, valorPremio: 400, rotulo: 'Acima de 10.000 (R$ 400)' },
  { faturamentoMin: 9000, valorPremio: 300, rotulo: 'Acima de 9.000 (R$ 300)' },
  { faturamentoMin: 8000, valorPremio: 200, rotulo: 'Acima de 8.000 (R$ 200)' },
  { faturamentoMin: 7000, valorPremio: 100, rotulo: 'Acima de 7.000 (R$ 100)' },
  { faturamentoMin: 6000, valorPremio: 50, rotulo: 'Acima de 6.000 (R$ 50)' },
];

/**
 * Regra padrão básica corporativa NFSYSTEM:
 * - Porto Seguro piso mínimo: R$ 2.500,00
 * - Bônus ao bater a meta: 1.0% do faturamento
 * - Comissão Hoje pessoal padrão: 0% (ou ativável por unidade)
 */
export const REGRA_COMISSAO_PADRAO: RegraComissaoUnidade = {
  unidadeNome: '',
  portoSeguro: 2500,
  portoSeguroValor: 2500,
  desativarPortoSeguro: false,
  ajudaCusto: 0,
  ajudaCustoValor: 0,
  bonusMetaPercentual: 1.0,
  bonusMetaPercentualNaoBateuMeta: 0,
  bonusFaturamentoValor: 0,
  comissaoHojePercentual: 0,
  comissaoPascPercentual: 5.0,
  comissaoMedicoPercentual: 5.0,
  comissaoPrefeituraPercentual: 5.0,
  descontoToxicologicoAtivo: false,
  toxicologicoPrecoUnitario: 0,
  toxicologicoQuantidade: 0,
  toxicologicoValorTotal: 0,

};

/**
 * Constrói a fórmula Excel aninhada =SE(...) baseada nas faixas configuradas.
 * Exemplo: se o usuário cadastrar 10.000 -> 5% e 8.000 -> 4% (com base 0%), gera:
 * =SE(Fat>=10000;5%;SE(Fat>=8000;4%;0%))
 */
export function gerarFormulaExcelSe(
  faixas?: FaixaEscalonadaComissao[],
  percentualPadrao: number = 0,
  emPercentual: boolean = true
): string {
  if (!faixas || faixas.length === 0) {
    if (percentualPadrao > 0) {
      return emPercentual ? `${percentualPadrao.toString().replace('.', ',')}%` : `${percentualPadrao}`;
    }
    return '';
  }

  const faixasMenor = faixas.filter((f) => f.operador === 'menor').sort((a, b) => a.faturamentoMin - b.faturamentoMin);
  const faixasMaior = faixas.filter((f) => f.operador !== 'menor').sort((a, b) => b.faturamentoMin - a.faturamentoMin);

  let expr = emPercentual ? `${percentualPadrao.toString().replace('.', ',')}%` : `${percentualPadrao}`;

  for (let i = faixasMaior.length - 1; i >= 0; i--) {
    const f = faixasMaior[i];
    const valStr = emPercentual ? `${f.percentual.toString().replace('.', ',')}%` : `${f.percentual}`;
    expr = `SE(Fat>=${f.faturamentoMin};${valStr};${expr})`;
  }

  for (let i = faixasMenor.length - 1; i >= 0; i--) {
    const f = faixasMenor[i];
    const valStr = emPercentual ? `${f.percentual.toString().replace('.', ',')}%` : `${f.percentual}`;
    expr = `SE(Fat<${f.faturamentoMin};${valStr};${expr})`;
  }

  return `=${expr}`;
}

/**
 * Avalia o valor/percentual da COMISSÃO HOJE baseado no faturamento atual da unidade e nas faixas ou fórmulas configuradas.
 * Suporta faixas em valores numéricos normais somados ao total ou modelo percentual escalonado, com operadores 'se passar de' ou 'se tiver abaixo de'.
 */
export function avaliarComissaoHoje(
  faturamento: number,
  regra?: Partial<RegraComissaoUnidade>
): { percentual: number; valor: number; formulaDesc: string } {
  if (!regra) {
    return { percentual: 0, valor: 0, formulaDesc: '0%' };
  }

  // 1. Se tem faixas condicionais configuradas (valores numéricos normais somados ao total)
  if (Array.isArray(regra.comissaoHojeFaixas) && regra.comissaoHojeFaixas.length > 0) {
    const valPadrao = Number(regra.comissaoHojePercentual ?? 0);
    const faixasMenor = regra.comissaoHojeFaixas
      .filter((f) => f.operador === 'menor')
      .sort((a, b) => a.faturamentoMin - b.faturamentoMin);
    const faixasMaior = regra.comissaoHojeFaixas
      .filter((f) => f.operador !== 'menor')
      .sort((a, b) => b.faturamentoMin - a.faturamentoMin);

    let valApurado = valPadrao;
    let pctApurado = valPadrao;
    let encontrou = false;

    // 1. Verifica faixas 'menor que' (ex: se tiver abaixo de 6000 ganha R$ 0)
    for (const f of faixasMenor) {
      if (faturamento < f.faturamentoMin) {
        valApurado = f.percentual;
        pctApurado = f.percentual;
        encontrou = true;
        break;
      }
    }

    // 2. Se não caiu em nenhuma regra 'menor', verifica faixas 'maior ou igual' do maior para o menor
    if (!encontrou) {
      for (const f of faixasMaior) {
        if (faturamento >= f.faturamentoMin) {
          valApurado = f.percentual;
          pctApurado = f.percentual;
          encontrou = true;
          break;
        }
      }
    }

    const formulaMontada = gerarFormulaExcelSe(regra.comissaoHojeFaixas, valPadrao, false);

    return {
      percentual: pctApurado,
      valor: valApurado,
      formulaDesc: regra.comissaoHojeFormula?.trim() || formulaMontada,
    };
  }

  // 2. Se tem uma fórmula textual informada explicitamente
  if (regra.comissaoHojeFormula && regra.comissaoHojeFormula.trim()) {
    const formula = regra.comissaoHojeFormula.trim();
    // Tenta interpretar fórmulas comuns no padrão =SE(B260>=10000;0,5%;SE(B260>=9000;0,5%...))
    const regexFaixas = /(?:>=|>)\s*(\d+(?:[.,]\d+)?)\s*;\s*(\d+(?:[.,]\d+)?)\s*%/gi;
    let match: RegExpExecArray | null;
    const faixasExtraidas: Array<{ min: number; pct: number }> = [];

    while ((match = regexFaixas.exec(formula)) !== null) {
      const minVal = parseFloat(match[1].replace(',', '.'));
      const pctVal = parseFloat(match[2].replace(',', '.'));
      if (!isNaN(minVal) && !isNaN(pctVal)) {
        faixasExtraidas.push({ min: minVal, pct: pctVal });
      }
    }

    if (faixasExtraidas.length > 0) {
      faixasExtraidas.sort((a, b) => b.min - a.min);
      let pctEncontrado = faixasExtraidas[faixasExtraidas.length - 1].pct;
      for (const fx of faixasExtraidas) {
        if (faturamento >= fx.min) {
          pctEncontrado = fx.pct;
          break;
        }
      }
      return {
        percentual: pctEncontrado,
        valor: Math.round(((faturamento * pctEncontrado) / 100) * 100) / 100,
        formulaDesc: formula,
      };
    }
  }

  // 3. Percentual direto/fixo
  const pctFixo = Number(regra.comissaoHojePercentual ?? 0);
  return {
    percentual: pctFixo,
    valor: Math.round(((faturamento * pctFixo) / 100) * 100) / 100,
    formulaDesc: pctFixo > 0 ? `${pctFixo.toString().replace('.', ',')}% s/ Fat` : '—',
  };
}

/**
 * Avalia o Bônus de Meta (% sobre a Meta Estabelecida quando bate a meta, se somando a Faixas Condicionais de Bônus de Meta).
 * O Bônus de Meta Padrão é feito SEM os descontos de toxicológicos (calculado em cima da meta estabelecida).
 * Apenas as Faixas Condicionais de Bônus de Meta são feitas com o desconto de toxicológicos (faturamento atual - total de toxicológicos).
 */
export function avaliarBonusMeta(
  faturamento: number,
  bateuMeta: boolean,
  regra?: Partial<RegraComissaoUnidade>,
  meta?: number
): {
  percentual: number;
  valor: number;
  formulaDesc: string;
  padraoValor: number;
  padraoPercentual: number;
  padraoBase: number;
  faixasValor: number;
  faixasPercentual: number;
  faixasBase: number;
  baseBonusMeta?: number;
  baseBonusMetaFaixas?: number;
  valorPadrao?: number;
  valorFaixas?: number;
  condicaoAplicada?: 'bateu' | 'nao_bateu';
} {
  const pctBateu = Number(
    regra?.bonusMetaPercentual !== undefined ? regra.bonusMetaPercentual : REGRA_COMISSAO_PADRAO.bonusMetaPercentual
  );
  const pctNaoBateu = Number(regra?.bonusMetaPercentualNaoBateuMeta ?? 0);
  const pctPadrao = bateuMeta ? pctBateu : pctNaoBateu;
  const baseCalculoBateu = regra?.bonusMetaBaseCalculo === 'faturamento' ? faturamento : ((meta && meta > 0) ? meta : faturamento);
  const baseCalculoNaoBateu = regra?.bonusMetaBaseCalculoNaoBateu === 'faturamento' ? faturamento : ((meta && meta > 0) ? meta : faturamento);
  const baseBonusMetaPadrao = bateuMeta ? baseCalculoBateu : baseCalculoNaoBateu;

  if (!regra || faturamento <= 0) {
    return {
      percentual: pctBateu,
      valor: 0,
      formulaDesc: '0%',
      padraoValor: 0,
      padraoPercentual: pctBateu,
      padraoBase: baseBonusMetaPadrao,
      faixasValor: 0,
      faixasPercentual: 0,
      faixasBase: faturamento,
      baseBonusMeta: baseBonusMetaPadrao,
      baseBonusMetaFaixas: faturamento,
      valorPadrao: 0,
      valorFaixas: 0,
      condicaoAplicada: bateuMeta ? 'bateu' : 'nao_bateu',
    };
  }

  // Verifica se o desconto de exames toxicológicos está ativo
  const descontoToxicologicoAtivo = Boolean(regra.descontoToxicologicoAtivo);
  let toxicologicoValorTotal = 0;
  if (descontoToxicologicoAtivo) {
    if (regra.toxicologicoValorTotal !== undefined && Number(regra.toxicologicoValorTotal) > 0) {
      toxicologicoValorTotal = Number(regra.toxicologicoValorTotal);
    } else {
      const precoUnit = Number(regra.toxicologicoPrecoUnitario ?? 0);
      const qtd = Number(regra.toxicologicoQuantidade ?? 0);
      toxicologicoValorTotal = Math.round((precoUnit * qtd) * 100) / 100;
    }
  }

  // 1. O Bônus de Meta Padrão é feito SEM os descontos do toxicológico (calculado sobre a meta estabelecida)
  // Aplica pctBateu se bateuMeta ou pctNaoBateu se !bateuMeta
  const valorPadrao = pctPadrao > 0 ? Math.round(((baseBonusMetaPadrao * pctPadrao) / 100) * 100) / 100 : 0;

  // 2. As Faixas Condicionais de Bônus de Meta são calculadas sobre o faturamento alcançado mesmo se não bater a meta mensal (sofrem desconto toxicológico)
  const baseFaturamentoLiquidoToxicologico = Math.max(0, Math.round((faturamento - toxicologicoValorTotal) * 100) / 100);
  const baseFaixas = (descontoToxicologicoAtivo && toxicologicoValorTotal > 0)
    ? baseFaturamentoLiquidoToxicologico
    : faturamento;

  let valorFaixas = 0;
  let pctFaixaApurado = 0;
  const temFaixas = Array.isArray(regra.bonusMetaFaixas) && regra.bonusMetaFaixas.length > 0;

  // Avalia Faixas Condicionais de Bônus de Meta (com suporte a 'se passar de' e 'se tiver abaixo de')
  if (temFaixas && regra.bonusMetaFaixas) {
    const faixasMenor = regra.bonusMetaFaixas
      .filter((f) => f.operador === 'menor')
      .sort((a, b) => a.faturamentoMin - b.faturamentoMin);
    const faixasMaior = regra.bonusMetaFaixas
      .filter((f) => f.operador !== 'menor')
      .sort((a, b) => b.faturamentoMin - a.faturamentoMin);

    let encontrouFaixa = false;

    // 1. Verifica faixas 'menor que' (ex: se tiver abaixo de 8000 ganha 0% ou X%)
    for (const f of faixasMenor) {
      if (faturamento < f.faturamentoMin) {
        pctFaixaApurado = f.percentual;
        encontrouFaixa = true;
        break;
      }
    }

    // 2. Se não caiu em nenhuma regra 'menor', verifica faixas 'maior ou igual' do maior para o menor
    if (!encontrouFaixa) {
      for (const f of faixasMaior) {
        if (faturamento >= f.faturamentoMin) {
          pctFaixaApurado = f.percentual;
          encontrouFaixa = true;
          break;
        }
      }
    }

    if (pctFaixaApurado > 0) {
      valorFaixas = Math.round(((baseFaixas * pctFaixaApurado) / 100) * 100) / 100;
    }
  }

  // O Bônus de Meta Padrão (calculado sobre a meta) se soma às Faixas Condicionais (calculadas sobre a base líquida de toxicológicos)
  const valorTotal = Math.round((valorPadrao + valorFaixas) * 100) / 100;
  const percentualTotal = pctPadrao + pctFaixaApurado;

  let formulaDesc = '';
  const sufixoFaixa = (descontoToxicologicoAtivo && toxicologicoValorTotal > 0)
    ? `(s/ Fat Líq -${toxicologicoValorTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`
    : '';

  const rotuloBasePadrao = (bateuMeta && regra?.bonusMetaBaseCalculo === 'faturamento') || (!bateuMeta && regra?.bonusMetaBaseCalculoNaoBateu === 'faturamento')
    ? 's/ Fat'
    : 's/ Meta';

  if (temFaixas) {
    const descFaixa = pctFaixaApurado > 0 ? `${pctFaixaApurado.toString().replace('.', ',')}% Faixa ${sufixoFaixa}`.trim() : '';
    const descPadrao = pctPadrao > 0 ? `${pctPadrao.toString().replace('.', ',')}% ${rotuloBasePadrao}${!bateuMeta ? ' (Não Bateu)' : ''}` : '';

    if (descPadrao && descFaixa) {
      formulaDesc = `${descPadrao} + ${descFaixa}`;
    } else if (descFaixa) {
      formulaDesc = descFaixa;
    } else if (descPadrao) {
      formulaDesc = descPadrao;
    } else {
      formulaDesc = '0%';
    }
    if (regra.bonusMetaFormula?.trim()) {
      formulaDesc = regra.bonusMetaFormula.trim();
    }
  } else if (!bateuMeta) {
    formulaDesc = pctPadrao > 0 ? `${pctPadrao.toString().replace('.', ',')}% ${rotuloBasePadrao} (Não Bateu)` : '0%';
  } else {
    formulaDesc = pctPadrao > 0 ? `${pctPadrao.toString().replace('.', ',')}% ${rotuloBasePadrao}` : '—';
  }

  return {
    percentual: percentualTotal,
    valor: valorTotal,
    formulaDesc,
    padraoValor: valorPadrao,
    padraoPercentual: pctPadrao,
    padraoBase: baseBonusMetaPadrao,
    faixasValor: valorFaixas,
    faixasPercentual: pctFaixaApurado,
    faixasBase: baseFaixas,
    baseBonusMeta: baseBonusMetaPadrao,
    baseBonusMetaFaixas: baseFaixas,
    valorPadrao,
    valorFaixas,
    condicaoAplicada: bateuMeta ? 'bateu' : 'nao_bateu',
  };
}

/**
 * Avalia o Bônus de Faturamento (Faixas escalonadas ou threshold mínimo da planilha NFSYSTEM)
 */
export function avaliarBonusFaturamento(
  faturamento: number,
  bateuMeta: boolean,
  regra?: Partial<RegraComissaoUnidade>
): { valor: number; rotulo: string } {
  if (!regra) return { valor: 0, rotulo: '—' };

  // Se tem faixas configuradas (ex: 6k=50, 7k=100, 8k=200, 9k=300, 10k=400, 11k=500)
  if (Array.isArray(regra.bonusFaturamentoFaixas) && regra.bonusFaturamentoFaixas.length > 0) {
    const faixas = [...regra.bonusFaturamentoFaixas].sort((a, b) => b.faturamentoMin - a.faturamentoMin);
    for (const f of faixas) {
      if (faturamento >= f.faturamentoMin) {
        return {
          valor: f.valorPremio,
          rotulo: f.rotulo || `>= ${f.faturamentoMin.toLocaleString('pt-BR')} (R$ ${f.valorPremio})`,
        };
      }
    }
    return { valor: 0, rotulo: 'Abaixo da faixa mínima' };
  }

  // Se tem threshold configurado (GAP 5)
  if (regra.bonusFaturamentoThreshold && regra.bonusFaturamentoThreshold > 0) {
    if (faturamento >= regra.bonusFaturamentoThreshold) {
      const v = Number(regra.bonusFaturamentoValor ?? 0);
      return {
        valor: v,
        rotulo: `Atingiu ${regra.bonusFaturamentoThreshold.toLocaleString('pt-BR')} (R$ ${v})`,
      };
    }
    return { valor: 0, rotulo: `Abaixo de ${regra.bonusFaturamentoThreshold.toLocaleString('pt-BR')}` };
  }

  // Valor fixo padrão
  const vFixo = Number(regra.bonusFaturamentoValor ?? 0);
  if (vFixo > 0 && bateuMeta) {
    return { valor: vFixo, rotulo: `Bônus Adicional R$ ${vFixo}` };
  }

  return { valor: 0, rotulo: '—' };
}

/**
 * Calcula os valores de comissão com suporte à assinatura simplificada (4 argumentos)
 * e completa (7 argumentos), implementando rigorosamente todas as regras do Relatório Técnico NFSYSTEM.
 */
export function calcularComissaoUnidade(
  arg0: string | number,
  arg1?: any,
  arg2?: any,
  arg3?: any,
  arg4?: any,
  arg5?: any,
  arg6?: any
): ResultadoCalculoComissao {
  let unidadeNome = '';
  let divisaoId: string | undefined;
  let divisaoNome: string | undefined;
  let meta = 0;
  let faturamento = 0;
  let metaBatidaFlag = false;
  let regra: Partial<RegraComissaoUnidade> | undefined;

  if (typeof arg0 === 'string') {
    // Assinatura de 7 argumentos: (unidadeNome, divisaoId, divisaoNome, meta, faturamento, metaBatida, regra)
    unidadeNome = arg0;
    divisaoId = typeof arg1 === 'string' ? arg1 : undefined;
    divisaoNome = typeof arg2 === 'string' ? arg2 : undefined;
    meta = Number(arg3) || 0;
    faturamento = Number(arg4) || 0;
    metaBatidaFlag = Boolean(arg5);
    regra = typeof arg6 === 'object' ? arg6 : undefined;
  } else {
    // Assinatura de 4 argumentos: (faturamento, meta, metaBatida, regra)
    faturamento = Number(arg0) || 0;
    meta = Number(arg1) || 0;
    metaBatidaFlag = Boolean(arg2);
    regra = typeof arg3 === 'object' ? arg3 : undefined;
  }

  // Status Meta apurado
  const bateuMeta = meta > 0 ? faturamento >= (meta - 0.01) : Boolean(metaBatidaFlag);
  const pctMeta = meta > 0 ? faturamento / meta : 0;

  // 1. Salário Base Fixo e Garantia de Porto Seguro
  const salarioBase = Number(regra?.salarioBase ?? 0);
  const salarioBaseValor = salarioBase;

  const isPortoSeguroDesativado = Boolean(regra?.desativarPortoSeguro);
  let portoSeguroPiso = 0;
  if (!isPortoSeguroDesativado) {
    if (regra?.portoSeguroValor !== undefined && Number(regra.portoSeguroValor) > 0) {
      if (salarioBase === 0 || Number(regra.portoSeguroValor) !== salarioBase) {
        portoSeguroPiso = Number(regra.portoSeguroValor);
      }
    } else if (regra?.portoSeguro !== undefined && Number(regra.portoSeguro) > 0) {
      if (salarioBase === 0 || Number(regra.portoSeguro) !== salarioBase) {
        portoSeguroPiso = Number(regra.portoSeguro);
      }
    }
  }

  const portoSeguro = portoSeguroPiso;

  // 2. Ajuda de Custo Fixa
  const ajudaCusto = Number(regra?.ajudaCustoValor ?? regra?.ajudaCusto ?? 0);

  // 3. Bônus de Meta (calculado sobre a meta estabelecida ao bater a meta, somando-se a faixas condicionais)
  const bonusMetaInfo = avaliarBonusMeta(faturamento, bateuMeta, regra, meta);
  const bonusMetaPercentual = bonusMetaInfo.percentual;
  const bonusMeta = bonusMetaInfo.valor;

  // 4. Bônus de Faturamento (GAP 5: por faixas escalonadas ou threshold)
  const bonusFatInfo = avaliarBonusFaturamento(faturamento, bateuMeta, regra);
  const bonusFaturamento = Math.round(bonusFatInfo.valor * 100) / 100;

  // Desconto de Toxicológicos (se ativo e com valor, incide exclusivamente nas Faixas Condicionais de Bônus de Meta - Aba 4)
  const descontoToxicologicoAtivo = Boolean(regra?.descontoToxicologicoAtivo);
  const toxicologicoPrecoUnitario = Number(regra?.toxicologicoPrecoUnitario ?? 0);
  const toxicologicoQuantidade = Number(regra?.toxicologicoQuantidade ?? 0);
  const toxicologicoValorTotal =
    regra?.toxicologicoValorTotal !== undefined && Number(regra.toxicologicoValorTotal) > 0
      ? Number(regra.toxicologicoValorTotal)
      : Math.round((toxicologicoPrecoUnitario * toxicologicoQuantidade) * 100) / 100;

  const deduzirToxicologicos = descontoToxicologicoAtivo && toxicologicoValorTotal > 0;
  // Bônus de Meta Padrão: calculado em cima da meta estabelecida ou faturamento SEM desconto de toxicológicos
  const baseFaturamentoBonusMeta = bonusMetaInfo.padraoBase;
  // Apenas as Faixas Condicionais de Bônus de Meta são calculadas com o desconto toxicológico na base
  const baseFaturamentoBonusMetaFaixas = deduzirToxicologicos
    ? Math.max(0, Math.round((faturamento - toxicologicoValorTotal) * 100) / 100)
    : faturamento;

  // 5. COMISSÃO HOJE / Base Faturamento Integral (a comissão por faturamento da unidade não sofre dedução de toxicológicos)
  const baseFaturamentoHoje = faturamento;
  const comissaoHojeInfo = avaliarComissaoHoje(baseFaturamentoHoje, regra);
  const comissaoHojePercentual = comissaoHojeInfo.percentual;
  const temFaixasHoje = Array.isArray(regra?.comissaoHojeFaixas) && regra.comissaoHojeFaixas.length > 0;
  const comissaoHojeValor = temFaixasHoje
    ? Number(comissaoHojeInfo.valor ?? comissaoHojePercentual)
    : (comissaoHojePercentual > 0 && baseFaturamentoHoje > 0
        ? Math.round(((baseFaturamentoHoje * comissaoHojePercentual) / 100) * 100) / 100
        : 0);

  // 6. COMISSÃO PASC (GAP 2)
  const comissaoPascPercentual = Number(regra?.comissaoPascPercentual ?? 0);
  let comissaoPascBase = Number(regra?.comissaoPascBase ?? 0);
  // Proteção: caso o valor tenha sido inserido sem vírgula/em centavos (ex: 955820 quando a base real é 9.558,20)
  if (
    comissaoPascBase > 0 &&
    faturamento > 0 &&
    comissaoPascBase > faturamento * 2.5 &&
    (comissaoPascBase / 100) <= faturamento * 1.5
  ) {
    comissaoPascBase = Math.round((comissaoPascBase / 100) * 100) / 100;
  }
  const comissaoPascValor =
    comissaoPascPercentual > 0 && comissaoPascBase > 0
      ? Math.round(((comissaoPascBase * comissaoPascPercentual) / 100) * 100) / 100
      : 0;

  // 7. COMISSÃO MÉDICO (GAP 3)
  const comissaoMedicoPercentual = Number(regra?.comissaoMedicoPercentual ?? 0);
  let comissaoMedicoBase = Number(regra?.comissaoMedicoBase ?? 0);
  if (
    comissaoMedicoBase > 0 &&
    faturamento > 0 &&
    comissaoMedicoBase > faturamento * 2.5 &&
    (comissaoMedicoBase / 100) <= faturamento * 1.5
  ) {
    comissaoMedicoBase = Math.round((comissaoMedicoBase / 100) * 100) / 100;
  }
  const comissaoMedicoValor =
    comissaoMedicoPercentual > 0 && comissaoMedicoBase > 0
      ? Math.round(((comissaoMedicoBase * comissaoMedicoPercentual) / 100) * 100) / 100
      : 0;

  // 8. COMISSÃO PREFEITURA (GAP 4)
  const comissaoPrefeituraPercentual = Number(regra?.comissaoPrefeituraPercentual ?? 0);
  let comissaoPrefeituraBase = Number(regra?.comissaoPrefeituraBase ?? 0);
  if (
    comissaoPrefeituraBase > 0 &&
    faturamento > 0 &&
    comissaoPrefeituraBase > faturamento * 2.5 &&
    (comissaoPrefeituraBase / 100) <= faturamento * 1.5
  ) {
    comissaoPrefeituraBase = Math.round((comissaoPrefeituraBase / 100) * 100) / 100;
  }
  const comissaoPrefeituraValor =
    comissaoPrefeituraPercentual > 0 && comissaoPrefeituraBase > 0
      ? Math.round(((comissaoPrefeituraBase * comissaoPrefeituraPercentual) / 100) * 100) / 100
      : 0;

  // 8.1 COMISSÕES ESPECIAIS CORPORATIVAS DINÂMICAS (Planos de Saúde, Prefeituras, ONGs, Hospitais, Médicos)
  let listaComissoesEspeciais: ItemComissaoEspecial[] = [];
  let comissoesEspeciaisTotal = 0;

  if (Array.isArray(regra?.comissoesEspeciais)) {
    listaComissoesEspeciais = regra.comissoesEspeciais.map((item) => {
      let b = Number(item.base ?? 0);
      if (b > 0 && faturamento > 0 && b > faturamento * 2.5 && (b / 100) <= faturamento * 1.5) {
        b = Math.round((b / 100) * 100) / 100;
      }
      const p = Number(item.percentual ?? 0);
      const v = p > 0 && b > 0 ? Math.round(((b * p) / 100) * 100) / 100 : 0;
      return {
        ...item,
        base: b,
        percentual: p,
        valorCalculado: v,
      };
    });
    comissoesEspeciaisTotal = Math.round(
      listaComissoesEspeciais.reduce((acc, it) => acc + (it.valorCalculado || 0), 0) * 100
    ) / 100;
  } else {
    // Modo legado: constrói a lista a partir de PASC, Médico e Prefeitura
    const legados: ItemComissaoEspecial[] = [];
    if (comissaoPascBase > 0 || comissaoPascPercentual > 0) {
      legados.push({
        id: 'esp_pasc',
        categoria: 'plano_saude',
        nome: 'PASC',
        percentual: comissaoPascPercentual,
        base: comissaoPascBase,
        valorCalculado: comissaoPascValor,
      });
    }
    if (comissaoMedicoBase > 0 || comissaoMedicoPercentual > 0) {
      legados.push({
        id: 'esp_medico',
        categoria: 'medico',
        nome: 'Médico',
        percentual: comissaoMedicoPercentual,
        base: comissaoMedicoBase,
        valorCalculado: comissaoMedicoValor,
      });
    }
    if (comissaoPrefeituraBase > 0 || comissaoPrefeituraPercentual > 0) {
      legados.push({
        id: 'esp_prefeitura',
        categoria: 'prefeitura',
        nome: 'Prefeitura',
        percentual: comissaoPrefeituraPercentual,
        base: comissaoPrefeituraBase,
        valorCalculado: comissaoPrefeituraValor,
      });
    }
    listaComissoesEspeciais = legados;
    comissoesEspeciaisTotal = Math.round(
      (comissaoPascValor + comissaoMedicoValor + comissaoPrefeituraValor) * 100
    ) / 100;
  }

  // 9. Composição da Parte Variável & Regra do Porto Seguro
  const baseVariavel = bonusMeta + bonusFaturamento;
  const foiPortoSeguro = portoSeguro > 0 && (!bateuMeta || portoSeguro > baseVariavel);
  const baseFinal = foiPortoSeguro ? portoSeguro : baseVariavel;

  // Total Calculado Base (Salário Base + Porto Seguro/Bônus + Ajuda Custo + Comissão Hoje + Supervisor)
  const supervisorValorTotal = regra?.supervisorVendasAtivo
    ? Number(regra?.supervisorValorTotal ?? 0)
    : 0;

  const totalCalculado = Math.round(
    (salarioBaseValor + baseFinal + ajudaCusto + comissaoHojeValor + supervisorValorTotal) * 100
  ) / 100;

  // 10. Ajuste Manual — REMOVIDO: campo zerado permanentemente (não afeta mais a remuneração)
  const valorAjusteManual = 0;

  // 11. Remuneração Total / Salário Final (Soma completa das linhas da planilha NFSYSTEM)
  // Salário = Salário Base Fixo + max(Porto Seguro, Bônus Meta + Bônus Fat) + Ajuda de Custo + Comissão Hoje + Comissões Especiais Corporativas + Supervisor
  const salarioPrevisaoTotal = Math.round(
    (salarioBaseValor +
      baseFinal +
      ajudaCusto +
      comissaoHojeValor +
      (regra?.comissoesEspeciais !== undefined
        ? comissoesEspeciaisTotal
        : (comissaoPascValor + comissaoMedicoValor + comissaoPrefeituraValor)) +
      supervisorValorTotal) * 100
  ) / 100;

  const totalRecebido = salarioPrevisaoTotal;

  const valorFinal = totalRecebido;

  const regraAplicada: RegraComissaoUnidade = {
    unidadeNome,
    divisaoId,
    divisaoNome,
    nomeColaborador: regra?.nomeColaborador,
    cargoColaborador: regra?.cargoColaborador,
    salarioBase: salarioBaseValor,
    portoSeguro,
    portoSeguroValor: portoSeguro,
    desativarPortoSeguro: isPortoSeguroDesativado,
    ajudaCusto,
    ajudaCustoValor: ajudaCusto,
    bonusMetaPercentual,
    bonusMetaPercentualNaoBateuMeta: regra?.bonusMetaPercentualNaoBateuMeta,
    bonusMetaBaseCalculo: regra?.bonusMetaBaseCalculo,
    bonusMetaBaseCalculoNaoBateu: regra?.bonusMetaBaseCalculoNaoBateu,
    bonusMetaFaixas: regra?.bonusMetaFaixas,
    bonusMetaFormula: bonusMetaInfo.formulaDesc,
    bonusMetaRegraTipo: regra?.bonusMetaRegraTipo,
    bonusFaturamentoValor: bonusFaturamento,
    bonusFaturamentoFaixas: regra?.bonusFaturamentoFaixas,
    bonusFaturamentoThreshold: regra?.bonusFaturamentoThreshold,
    comissaoHojePercentual,
    comissaoHojeFormula: comissaoHojeInfo.formulaDesc,
    comissaoHojeFaixas: regra?.comissaoHojeFaixas,
    comissoesEspeciais: listaComissoesEspeciais,
    comissaoPascPercentual,
    comissaoPascBase,
    comissaoMedicoPercentual,
    comissaoMedicoBase,
    comissaoPrefeituraPercentual,
    comissaoPrefeituraBase,
    descontoToxicologicoAtivo,
    toxicologicoPrecoUnitario,
    toxicologicoQuantidade,
    toxicologicoValorTotal,
    valorAjusteManual: 0,
    observacao: regra?.observacao,
  };

  return {
    bateuMeta,
    metaBatida: bateuMeta,
    pctMeta,
    salarioBase: salarioBaseValor,
    salarioBaseValor,
    portoSeguroAtivo: foiPortoSeguro,
    foiPortoSeguro,
    portoSeguroValor: portoSeguro,
    portoSeguro,
    bonusMeta,
    bonusMetaValor: bonusMeta,
    bonusMetaPercentual,
    bonusMetaFormula: bonusMetaInfo.formulaDesc,
    bonusMetaPadraoValor: bonusMetaInfo.padraoValor,
    bonusMetaPadraoPercentual: bonusMetaInfo.padraoPercentual,
    bonusMetaPadraoBase: bonusMetaInfo.padraoBase,
    bonusMetaPadraoCondicao: bonusMetaInfo.condicaoAplicada,
    bonusMetaFaixasValor: bonusMetaInfo.faixasValor,
    bonusMetaFaixasPercentual: bonusMetaInfo.faixasPercentual,
    bonusMetaFaixasBase: bonusMetaInfo.faixasBase,
    bonusFaturamento,
    bonusFaturamentoValor: bonusFaturamento,
    bonusFaturamentoFaixaRotulo: bonusFatInfo.rotulo,
    comissaoHojePercentual,
    comissaoHojeValor,
    comissaoHojeFormula: comissaoHojeInfo.formulaDesc,
    comissoesEspeciais: listaComissoesEspeciais,
    comissoesEspeciaisTotal,
    comissaoPascPercentual,
    comissaoPascBase,
    comissaoPascValor,
    comissaoMedicoPercentual,
    comissaoMedicoBase,
    comissaoMedicoValor,
    comissaoPrefeituraPercentual,
    comissaoPrefeituraBase,
    comissaoPrefeituraValor,
    descontoToxicologicoAtivo,
    toxicologicoPrecoUnitario,
    toxicologicoQuantidade,
    toxicologicoValorTotal,
    baseFaturamentoHoje,
    baseFaturamentoBonusMeta,
    baseFaturamentoBonusMetaFaixas,
    supervisorVendasAtivo: Boolean(regra?.supervisorVendasAtivo),
    supervisorPercentualBateuMeta: Number(regra?.supervisorPercentualBateuMeta ?? 1.0),
    supervisorPercentualNaoBateuMeta: Number(regra?.supervisorPercentualNaoBateuMeta ?? 0.5),
    supervisorValorTotal,
    supervisorDetalhes: regra?.supervisorDetalhes,
    ajudaCusto,
    ajudaCustoValor: ajudaCusto,
    valorAjusteManual,
    totalCalculado,
    totalRecebido,
    valorFinal,
    salarioPrevisaoTotal,
    nomeColaborador: regra?.nomeColaborador,
    regraAplicada,
  };
}

/**
 * Garante que os valores de base das Comissões Especiais Corporativas não se repitam
 * em meses diferentes caso uma regra de outro mês tenha sido herdada ou carregada.
 */
export const sanitizarRegraComissaoEspeciaisParaMes = (
  regra: RegraComissaoUnidade,
  ano: number,
  mes: number
): RegraComissaoUnidade => {
  if (!regra || typeof regra !== 'object') return regra;
  const competenciaEsperada = `${ano}-${String(mes).padStart(2, '0')}`;
  const regraDeOutroMes = Boolean(
    regra.competenciaBaseEspeciais && regra.competenciaBaseEspeciais !== competenciaEsperada
  );
  const temItemDeOutroMes =
    Array.isArray(regra.comissoesEspeciais) &&
    regra.comissoesEspeciais.some(
      (esp) => Boolean(esp?.competenciaBase && esp.competenciaBase !== competenciaEsperada)
    );

  if (!regraDeOutroMes && !temItemDeOutroMes) {
    return regra;
  }

  const comissoesEspeciaisSanitizadas = Array.isArray(regra.comissoesEspeciais)
    ? regra.comissoesEspeciais.map((esp) => {
        const itemDeOutroMes =
          regraDeOutroMes || Boolean(esp?.competenciaBase && esp.competenciaBase !== competenciaEsperada);
        if (!itemDeOutroMes) return esp;
        return {
          ...esp,
          base: 0,
          valorCalculado: 0,
          competenciaBase: competenciaEsperada,
        };
      })
    : regra.comissoesEspeciais;

  return {
    ...regra,
    ...(regraDeOutroMes
      ? {
          comissaoPascBase: 0,
          comissaoMedicoBase: 0,
          comissaoPrefeituraBase: 0,
          competenciaBaseEspeciais: competenciaEsperada,
        }
      : {}),
    comissoesEspeciais: comissoesEspeciaisSanitizadas,
  };
};

export const sanitizarMapaRegrasComissaoParaMes = (
  mapa: MapaRegrasComissao,
  ano: number,
  mes: number
): MapaRegrasComissao => {
  if (!mapa || typeof mapa !== 'object') return {};
  const resultado: MapaRegrasComissao = { ...mapa };
  for (const [chave, regra] of Object.entries(resultado)) {
    if (chave.startsWith('_') || !regra || typeof regra !== 'object') continue;
    resultado[chave] = sanitizarRegraComissaoEspeciaisParaMes(regra, ano, mes);
  }
  return resultado;
};

/**
 * Carrega o mapa de regras de comissões para o mês especificado
 */
export const obterRegrasComissaoMes = async (
  ano: number,
  mes: number
): Promise<MapaRegrasComissao> => {
  const storageKey = obterStorageKey(ano, mes);
  let cacheLocal: MapaRegrasComissao = {};
  let tsLocal = 0;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const cacheLocalStr = localStorage.getItem(storageKey);
      if (cacheLocalStr) {
        cacheLocal = JSON.parse(cacheLocalStr);
        tsLocal = Number((cacheLocal as any)._atualizadoEm || 0);
      }
    }
  } catch (err) {
    console.warn('Falha ao ler cache local de comissões:', err);
  }

  if (isTestEnvSemMockFetch()) {
    return sanitizarMapaRegrasComissaoParaMes(cacheLocal || {}, ano, mes);
  }

  const escopos = obterEscoposMatrizFaturamento();
  let remotoMelhor: MapaRegrasComissao | null = null;
  let tsRemotoMax = 0;
  let maxRegrasRemotas = 0;

  for (const escopo of escopos) {
    try {
      const supabaseKey = obterSupabaseKey(ano, mes, escopo);
      const url = `${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(supabaseKey)}&select=value`;
      const res = await fetch(url, {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${publicAnonKey}`,
          apikey: publicAnonKey,
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });

      if (!res.ok) {
        continue;
      }

      const data = await res.json();
      if (Array.isArray(data) && data.length > 0 && data[0].value) {
        const remoto: MapaRegrasComissao =
          typeof data[0].value === 'string' ? JSON.parse(data[0].value) : data[0].value;
        if (remoto && typeof remoto === 'object') {
          const ts = Number((remoto as any)._atualizadoEm || 0);
          const qtdRegras = Object.keys(remoto).filter((k) => !k.startsWith('_')).length;

          if (
            !remotoMelhor ||
            ts > tsRemotoMax ||
            (ts === tsRemotoMax && qtdRegras > maxRegrasRemotas)
          ) {
            remotoMelhor = remoto;
            tsRemotoMax = ts;
            maxRegrasRemotas = qtdRegras;
          }
        }
      }
    } catch {
      continue;
    }
  }

  // Mescla inteligente: NUNCA descarta regras presentes no cacheLocal mais recente!
  const consolidado: MapaRegrasComissao = {
    ...(remotoMelhor || {}),
  };

  for (const [chave, regraLocal] of Object.entries(cacheLocal)) {
    if (chave === '_atualizadoEm') continue;
    const regraRemota = consolidado[chave];
    if (!regraRemota || tsLocal >= tsRemotoMax) {
      consolidado[chave] = regraLocal;
    }
  }

  for (const [chave, regra] of Object.entries(consolidado)) {
    if (chave.startsWith('_') || !regra || typeof regra !== 'object') continue;
    consolidado[chave] = sanitizarRegraComissaoEspeciaisParaMes(regra, ano, mes);
  }

  if (typeof window !== 'undefined' && window.localStorage && Object.keys(consolidado).length > 0) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(consolidado));
    } catch {}
  }

  return consolidado;
};

/**
 * Salva o mapa de regras de comissão para o mês com sincronização em nuvem multiescopo e localStorage
 */
export const salvarRegrasComissaoMes = async (
  ano: number,
  mes: number,
  mapa: MapaRegrasComissao
): Promise<MapaRegrasComissao> => {
  const agora = Date.now();
  const competenciaAtual = `${ano}-${String(mes).padStart(2, '0')}`;
  const mapaNormalizado: MapaRegrasComissao = {};

  for (const [chave, valor] of Object.entries(mapa || {})) {
    if (chave.startsWith('_') || !valor || typeof valor !== 'object') {
      (mapaNormalizado as any)[chave] = valor;
      continue;
    }
    const regraLimpa = sanitizarRegraComissaoEspeciaisParaMes(valor, ano, mes);
    mapaNormalizado[chave] = {
      ...regraLimpa,
      competenciaBaseEspeciais: regraLimpa.competenciaBaseEspeciais || competenciaAtual,
      comissoesEspeciais: Array.isArray(regraLimpa.comissoesEspeciais)
        ? regraLimpa.comissoesEspeciais.map((esp) => ({
            ...esp,
            competenciaBase: esp.competenciaBase || competenciaAtual,
          }))
        : regraLimpa.comissoesEspeciais,
    };
  }
  (mapaNormalizado as any)._atualizadoEm = agora;

  const storageKey = obterStorageKey(ano, mes);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(mapaNormalizado));
    } catch (err) {
      console.warn('Falha ao salvar comissões no localStorage:', err);
    }
  }

  if (isTestEnvSemMockFetch()) {
    return mapaNormalizado;
  }

  const escoposAlvo = obterEscoposAlvoPersistencia();
  await Promise.allSettled(
    escoposAlvo.map(async (escopo) => {
      try {
        const supabaseKey = obterSupabaseKey(ano, mes, escopo);
        const res = await fetch(SUPABASE_REST_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${publicAnonKey}`,
            apikey: publicAnonKey,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates',
          },
          body: JSON.stringify({
            key: supabaseKey,
            value: mapaNormalizado,
          }),
        });
        if (!res.ok) {
          console.warn(`Falha ao sincronizar comissões no Supabase (${escopo}):`, res.status, res.statusText);
        }
      } catch (err) {
        console.warn(`Falha ao sincronizar comissões no Supabase (${escopo}):`, err);
      }
    })
  );

  return mapaNormalizado;
};

/**
 * GAP 11: Copia as regras de comissão do mês anterior para o mês de destino
 */
export const copiarRegrasComissaoMesAnterior = async (
  anoOrigem: number,
  mesOrigem: number,
  anoDestino: number,
  mesDestino: number
): Promise<MapaRegrasComissao> => {
  const regrasOrigem = await obterRegrasComissaoMes(anoOrigem, mesOrigem);
  const chavesValidas = Object.entries(regrasOrigem).filter(([k]) => !k.startsWith('_'));
  if (chavesValidas.length === 0) {
    throw new Error('Nenhuma regra encontrada no mês de origem para cópia.');
  }

  const competenciaDestino = `${anoDestino}-${String(mesDestino).padStart(2, '0')}`;

  // Clona as regras para o mês destino resetando os valores de base de TODAS as Comissões Especiais Corporativas
  const regrasDestino: MapaRegrasComissao = {};
  for (const [chave, regra] of chavesValidas) {
    const comissoesEspeciaisClonadas = Array.isArray(regra.comissoesEspeciais)
      ? regra.comissoesEspeciais.map((esp) => ({
          ...esp,
          base: 0,
          valorCalculado: 0,
          competenciaBase: competenciaDestino,
        }))
      : regra.comissoesEspeciais;

    regrasDestino[chave] = {
      ...regra,
      valorAjusteManual: 0,
      comissaoPascBase: 0,
      comissaoMedicoBase: 0,
      comissaoPrefeituraBase: 0,
      competenciaBaseEspeciais: competenciaDestino,
      comissoesEspeciais: comissoesEspeciaisClonadas,
    };
  }

  return await salvarRegrasComissaoMes(anoDestino, mesDestino, regrasDestino);
};

const STORAGE_KEY_CONFIG_COLABORADORES = 'financeiro_comissoes_config_colaboradores';

const obterSupabaseKeyColaboradores = (escopoCustom?: string): string => {
  const session = getSession();
  const matrizSlug = escopoCustom || String(session?.matrizSlug || session?.matrizCodigo || 'laboratorio-teste').trim();
  return `tenant:${matrizSlug}:financeiro:comissoes_config_colaboradores`;
};

/**
 * Carrega a configuração de colaboradores por unidade para o módulo de comissões com busca multiescopo e mescla segura
 */
export const obterConfiguracaoColaboradoresComissao = async (): Promise<MapaConfiguracaoColaboradoresComissao> => {
  let cacheLocal: MapaConfiguracaoColaboradoresComissao = {};
  let tsLocal = 0;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const cacheLocalStr = localStorage.getItem(STORAGE_KEY_CONFIG_COLABORADORES);
      if (cacheLocalStr) {
        cacheLocal = JSON.parse(cacheLocalStr);
        tsLocal = Number((cacheLocal as any)._atualizadoEm || 0);
      }
    }
  } catch (err) {
    console.warn('Falha ao ler cache local de configuração de colaboradores:', err);
  }

  if (isTestEnvSemMockFetch()) {
    return cacheLocal || {};
  }

  const escopos = obterEscoposMatrizFaturamento();
  let remotoMelhor: MapaConfiguracaoColaboradoresComissao | null = null;
  let tsRemotoMax = 0;
  let maxUnidadesRemotas = 0;

  for (const escopo of escopos) {
    try {
      const supabaseKey = obterSupabaseKeyColaboradores(escopo);
      const url = `${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(supabaseKey)}&select=value`;
      const res = await fetch(url, {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${publicAnonKey}`,
          apikey: publicAnonKey,
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });

      if (!res.ok) {
        continue;
      }

      const data = await res.json();
      if (Array.isArray(data) && data.length > 0 && data[0]?.value) {
        const remoto: MapaConfiguracaoColaboradoresComissao =
          typeof data[0].value === 'string' ? JSON.parse(data[0].value) : data[0].value;
        if (remoto && typeof remoto === 'object') {
          const ts = Number((remoto as any)._atualizadoEm || 0);
          const qtdUnidadesAtivas = Object.values(remoto).filter(
            (c) => c && typeof c === 'object' && (c as any).separarPorColaboradores
          ).length;

          if (
            !remotoMelhor ||
            ts > tsRemotoMax ||
            (ts === tsRemotoMax && qtdUnidadesAtivas > maxUnidadesRemotas)
          ) {
            remotoMelhor = remoto;
            tsRemotoMax = ts;
            maxUnidadesRemotas = qtdUnidadesAtivas;
          }
        }
      }
    } catch {
      continue;
    }
  }

  // Mescla inteligente: NUNCA descarta unidades com separação ativa ou colaboradores configurados localmente
  const consolidado: MapaConfiguracaoColaboradoresComissao = {
    ...(remotoMelhor || {}),
  };

  // Se o cache local tem unidades com separação ativa ou mais colaboradores, preserva com prioridade
  for (const [chave, itemLocal] of Object.entries(cacheLocal)) {
    if (chave === '_atualizadoEm') continue;
    const itemRemoto = consolidado[chave];
    if (
      !itemRemoto ||
      (itemLocal.separarPorColaboradores && !itemRemoto.separarPorColaboradores) ||
      (itemLocal.colaboradores && itemLocal.colaboradores.length > (itemRemoto.colaboradores?.length || 0)) ||
      tsLocal >= tsRemotoMax
    ) {
      consolidado[chave] = itemLocal;
    }
  }

  if (typeof window !== 'undefined' && window.localStorage && Object.keys(consolidado).length > 0) {
    try {
      localStorage.setItem(STORAGE_KEY_CONFIG_COLABORADORES, JSON.stringify(consolidado));
    } catch {}
  }

  return consolidado;
};

/**
 * Salva a configuração de colaboradores por unidade para o módulo de comissões com replicação multiescopo e timestamp
 */
export const salvarConfiguracaoColaboradoresComissao = async (
  config: MapaConfiguracaoColaboradoresComissao
): Promise<MapaConfiguracaoColaboradoresComissao> => {
  const agora = Date.now();
  const configNormalizada: MapaConfiguracaoColaboradoresComissao = { ...config };
  (configNormalizada as any)._atualizadoEm = agora;

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.setItem(STORAGE_KEY_CONFIG_COLABORADORES, JSON.stringify(configNormalizada));
    } catch (err) {
      console.warn('Falha ao salvar configuração de colaboradores no cache local:', err);
    }
  }

  if (isTestEnvSemMockFetch()) {
    return configNormalizada;
  }

  const escoposAlvo = obterEscoposAlvoPersistencia();
  await Promise.allSettled(
    escoposAlvo.map(async (escopo) => {
      try {
        const supabaseKey = obterSupabaseKeyColaboradores(escopo);
        const res = await fetch(SUPABASE_REST_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${publicAnonKey}`,
            apikey: publicAnonKey,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates',
          },
          body: JSON.stringify({
            key: supabaseKey,
            value: configNormalizada,
          }),
        });
        if (!res.ok) {
          console.warn(`Falha ao sincronizar configuração de colaboradores no Supabase (${escopo}):`, res.status, res.statusText);
        }
      } catch (err) {
        console.warn(`Falha ao sincronizar configuração de colaboradores no Supabase (${escopo}):`, err);
      }
    })
  );

  return configNormalizada;
};
