import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { getSession } from '../utils/session';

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

export interface RegraComissaoUnidade {
  unidadeNome: string;
  divisaoId?: string;
  divisaoNome?: string;
  nomeColaborador?: string; // Nome do atendente / responsável pelo resumo salarial (ex: "CIDA", "LETÍCIA")
  salarioBase?: number; // Salário base fixo contratual para contraste gerencial

  // Porto Seguro (Garantia mínima da parte variável)
  portoSeguro?: number;
  portoSeguroValor?: number;
  desativarPortoSeguro?: boolean; // Permite explicitamente desligar o porto seguro para unidades que não têm

  // Ajuda de Custo Fixa
  ajudaCusto?: number;
  ajudaCustoValor?: number;

  // Bônus de Meta (aplicado ao bater a meta de faturamento ou por faixas condicionais)
  bonusMetaPercentual?: number; // ex: 1.0 (1%), 2.0 (2%)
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

  // Comissões Especiais Corporativas
  comissaoPascPercentual?: number; // Padrão: 5% (0.05)
  comissaoPascBase?: number; // Base informada ou faturamento específico
  comissaoMedicoPercentual?: number; // Padrão: 5% (0.05)
  comissaoMedicoBase?: number;
  comissaoPrefeituraPercentual?: number; // Padrão: 5% (0.05)
  comissaoPrefeituraBase?: number;

  // Ajustes e Observações
  valorAjusteManual?: number;
  observacao?: string;
}

export interface ResultadoCalculoComissao {
  bateuMeta: boolean;
  metaBatida: boolean;
  pctMeta: number;

  // Porto Seguro
  portoSeguroAtivo: boolean;
  foiPortoSeguro: boolean;
  portoSeguroValor: number;
  portoSeguro: number;

  // Bônus Meta
  bonusMeta: number;
  bonusMetaValor: number;
  bonusMetaPercentual: number;
  bonusMetaFormula?: string;

  // Bônus Faturamento
  bonusFaturamento: number;
  bonusFaturamentoValor: number;
  bonusFaturamentoFaixaRotulo?: string;

  // Comissão Hoje (Pessoal)
  comissaoHojePercentual: number;
  comissaoHojeValor: number;
  comissaoHojeFormula: string;

  // Comissões Especiais (PASC, Médico, Prefeitura)
  comissaoPascPercentual: number;
  comissaoPascBase: number;
  comissaoPascValor: number;

  comissaoMedicoPercentual: number;
  comissaoMedicoBase: number;
  comissaoMedicoValor: number;

  comissaoPrefeituraPercentual: number;
  comissaoPrefeituraBase: number;
  comissaoPrefeituraValor: number;

  // Ajuda de Custo e Ajuste Manual
  ajudaCusto: number;
  ajudaCustoValor: number;
  valorAjusteManual: number;

  // Totais e Previsão Salarial
  totalCalculado: number;
  totalRecebido: number;
  valorFinal: number;
  salarioPrevisaoTotal: number;

  // Identificação do Colaborador
  nomeColaborador?: string;
  regraAplicada: RegraComissaoUnidade;
}

export type MapaRegrasComissao = Record<string, RegraComissaoUnidade>;

export const obterChaveComissao = (unidadeNome: string, divisaoId?: string): string => {
  const norm = (unidadeNome || '').trim().toLowerCase();
  return divisaoId ? `${norm}__${divisaoId}` : norm;
};

const obterStorageKey = (ano: number, mes: number): string => {
  const mesStr = String(mes).padStart(2, '0');
  return `financeiro_comissoes_unidades_${ano}_${mesStr}`;
};

const obterSupabaseKey = (ano: number, mes: number): string => {
  const session = getSession();
  const matrizSlug = String(session?.matrizSlug || session?.matrizCodigo || 'laboratorio-teste').trim();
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
  bonusFaturamentoValor: 0,
  comissaoHojePercentual: 0,
  comissaoPascPercentual: 5.0,
  comissaoMedicoPercentual: 5.0,
  comissaoPrefeituraPercentual: 5.0,
  valorAjusteManual: 0,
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
 * Avalia o Bônus de Meta (% sobre Faturamento quando bate a meta ou conforme faixas condicionais)
 */
export function avaliarBonusMeta(
  faturamento: number,
  bateuMeta: boolean,
  regra?: Partial<RegraComissaoUnidade>
): { percentual: number; valor: number; formulaDesc: string } {
  const pctPadrao = Number(
    regra?.bonusMetaPercentual !== undefined ? regra.bonusMetaPercentual : REGRA_COMISSAO_PADRAO.bonusMetaPercentual
  );

  if (!regra || !bateuMeta || faturamento <= 0) {
    return { percentual: pctPadrao, valor: 0, formulaDesc: '0%' };
  }

  // Se tem faixas escalonadas configuradas para Bônus de Meta
  if (Array.isArray(regra.bonusMetaFaixas) && regra.bonusMetaFaixas.length > 0) {
    const ordenadas = [...regra.bonusMetaFaixas].sort((a, b) => b.faturamentoMin - a.faturamentoMin);
    let pctApurado = pctPadrao;
    for (const f of ordenadas) {
      if (faturamento >= f.faturamentoMin) {
        pctApurado = f.percentual;
        break;
      }
    }

    const valor = pctApurado > 0 ? Math.round(((faturamento * pctApurado) / 100) * 100) / 100 : 0;
    const formulaMontada = gerarFormulaExcelSe(ordenadas, pctPadrao);

    return {
      percentual: pctApurado,
      valor,
      formulaDesc: regra.bonusMetaFormula?.trim() || formulaMontada,
    };
  }

  // Bônus padrão / direto ao bater a meta
  const valor = pctPadrao > 0 ? Math.round(((faturamento * pctPadrao) / 100) * 100) / 100 : 0;
  return {
    percentual: pctPadrao,
    valor,
    formulaDesc: pctPadrao > 0 ? `${pctPadrao.toString().replace('.', ',')}% s/ Fat` : '—',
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

  // 1. Porto Seguro (GAP 6: Respeita desativação explícita ou valor 0)
  const isPortoSeguroDesativado =
    regra?.desativarPortoSeguro === true ||
    regra?.portoSeguroValor === 0 ||
    regra?.portoSeguro === 0;

  const portoSeguro = isPortoSeguroDesativado
    ? 0
    : Number(regra?.portoSeguroValor ?? regra?.portoSeguro ?? REGRA_COMISSAO_PADRAO.portoSeguroValor);

  // 2. Ajuda de Custo Fixa
  const ajudaCusto = Number(regra?.ajudaCustoValor ?? regra?.ajudaCusto ?? 0);

  // 3. Bônus de Meta (% sobre Faturamento quando bate a meta ou faixas condicionais)
  const bonusMetaInfo = avaliarBonusMeta(faturamento, bateuMeta, regra);
  const bonusMetaPercentual = bonusMetaInfo.percentual;
  const bonusMeta = bonusMetaInfo.valor;

  // 4. Bônus de Faturamento (GAP 5: por faixas escalonadas ou threshold)
  const bonusFatInfo = avaliarBonusFaturamento(faturamento, bateuMeta, regra);
  const bonusFaturamento = Math.round(bonusFatInfo.valor * 100) / 100;

  // 5. COMISSÃO HOJE / Base Comissão (valores numéricos normais somados ao total ou percentual pessoal)
  const comissaoHojeInfo = avaliarComissaoHoje(faturamento, regra);
  const comissaoHojePercentual = comissaoHojeInfo.percentual;
  const temFaixasHoje = Array.isArray(regra?.comissaoHojeFaixas) && regra.comissaoHojeFaixas.length > 0;
  const comissaoHojeValor = temFaixasHoje
    ? Number(comissaoHojeInfo.valor ?? comissaoHojePercentual)
    : (comissaoHojePercentual > 0 && faturamento > 0
        ? Math.round(((faturamento * comissaoHojePercentual) / 100) * 100) / 100
        : 0);

  // 6. COMISSÃO PASC (GAP 2)
  const comissaoPascPercentual = Number(regra?.comissaoPascPercentual ?? 0);
  const comissaoPascBase = Number(regra?.comissaoPascBase ?? 0);
  const comissaoPascValor =
    comissaoPascPercentual > 0 && comissaoPascBase > 0
      ? Math.round(((comissaoPascBase * comissaoPascPercentual) / 100) * 100) / 100
      : 0;

  // 7. COMISSÃO MÉDICO (GAP 3)
  const comissaoMedicoPercentual = Number(regra?.comissaoMedicoPercentual ?? 0);
  const comissaoMedicoBase = Number(regra?.comissaoMedicoBase ?? 0);
  const comissaoMedicoValor =
    comissaoMedicoPercentual > 0 && comissaoMedicoBase > 0
      ? Math.round(((comissaoMedicoBase * comissaoMedicoPercentual) / 100) * 100) / 100
      : 0;

  // 8. COMISSÃO PREFEITURA (GAP 4)
  const comissaoPrefeituraPercentual = Number(regra?.comissaoPrefeituraPercentual ?? 0);
  const comissaoPrefeituraBase = Number(regra?.comissaoPrefeituraBase ?? 0);
  const comissaoPrefeituraValor =
    comissaoPrefeituraPercentual > 0 && comissaoPrefeituraBase > 0
      ? Math.round(((comissaoPrefeituraBase * comissaoPrefeituraPercentual) / 100) * 100) / 100
      : 0;

  // 9. Composição da Parte Variável & Regra do Porto Seguro
  const baseVariavel = bonusMeta + bonusFaturamento;
  const foiPortoSeguro = portoSeguro > 0 && (!bateuMeta || portoSeguro > baseVariavel);
  const baseFinal = foiPortoSeguro ? portoSeguro : baseVariavel;

  // Total Calculado Base (Porto Seguro/Bônus + Ajuda Custo + Comissão Hoje)
  const totalCalculado = Math.round((baseFinal + ajudaCusto + comissaoHojeValor) * 100) / 100;

  // 10. Ajuste Manual
  const valorAjusteManual = Number(regra?.valorAjusteManual ?? 0);

  // 11. Remuneração Total / Salário Final (Soma completa das 7 linhas da planilha NFSYSTEM)
  // Salário = Ajuda de Custo + max(Porto Seguro, Bônus Meta + Bônus Fat) + Comissão Hoje + PASC + Médico + Prefeitura + Ajuste
  const salarioPrevisaoTotal = Math.round(
    (baseFinal +
      ajudaCusto +
      comissaoHojeValor +
      comissaoPascValor +
      comissaoMedicoValor +
      comissaoPrefeituraValor +
      valorAjusteManual) * 100
  ) / 100;

  const isModoInterface = typeof arg0 === 'string';
  const totalRecebido =
    !isModoInterface && regra?.valorAjusteManual !== undefined && regra?.valorAjusteManual !== null && !isNaN(regra.valorAjusteManual)
      ? Number(regra.valorAjusteManual)
      : isModoInterface
        ? salarioPrevisaoTotal
        : Math.round((totalCalculado + valorAjusteManual) * 100) / 100;

  const valorFinal = totalRecebido;

  const regraAplicada: RegraComissaoUnidade = {
    unidadeNome,
    divisaoId,
    divisaoNome,
    nomeColaborador: regra?.nomeColaborador,
    salarioBase: regra?.salarioBase,
    portoSeguro,
    portoSeguroValor: portoSeguro,
    desativarPortoSeguro: isPortoSeguroDesativado,
    ajudaCusto,
    ajudaCustoValor: ajudaCusto,
    bonusMetaPercentual,
    bonusMetaFaixas: regra?.bonusMetaFaixas,
    bonusMetaFormula: bonusMetaInfo.formulaDesc,
    bonusMetaRegraTipo: regra?.bonusMetaRegraTipo,
    bonusFaturamentoValor: bonusFaturamento,
    bonusFaturamentoFaixas: regra?.bonusFaturamentoFaixas,
    bonusFaturamentoThreshold: regra?.bonusFaturamentoThreshold,
    comissaoHojePercentual,
    comissaoHojeFormula: comissaoHojeInfo.formulaDesc,
    comissaoHojeFaixas: regra?.comissaoHojeFaixas,
    comissaoPascPercentual,
    comissaoPascBase,
    comissaoMedicoPercentual,
    comissaoMedicoBase,
    comissaoPrefeituraPercentual,
    comissaoPrefeituraBase,
    valorAjusteManual,
    observacao: regra?.observacao,
  };

  return {
    bateuMeta,
    metaBatida: bateuMeta,
    pctMeta,
    portoSeguroAtivo: foiPortoSeguro,
    foiPortoSeguro,
    portoSeguroValor: portoSeguro,
    portoSeguro,
    bonusMeta,
    bonusMetaValor: bonusMeta,
    bonusMetaPercentual,
    bonusMetaFormula: bonusMetaInfo.formulaDesc,
    bonusFaturamento,
    bonusFaturamentoValor: bonusFaturamento,
    bonusFaturamentoFaixaRotulo: bonusFatInfo.rotulo,
    comissaoHojePercentual,
    comissaoHojeValor,
    comissaoHojeFormula: comissaoHojeInfo.formulaDesc,
    comissaoPascPercentual,
    comissaoPascBase,
    comissaoPascValor,
    comissaoMedicoPercentual,
    comissaoMedicoBase,
    comissaoMedicoValor,
    comissaoPrefeituraPercentual,
    comissaoPrefeituraBase,
    comissaoPrefeituraValor,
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
 * Carrega o mapa de regras de comissões para o mês especificado
 */
export const obterRegrasComissaoMes = async (
  ano: number,
  mes: number
): Promise<MapaRegrasComissao> => {
  const storageKey = obterStorageKey(ano, mes);
  let cacheLocal: MapaRegrasComissao = {};
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const cacheLocalStr = localStorage.getItem(storageKey);
      if (cacheLocalStr) {
        cacheLocal = JSON.parse(cacheLocalStr);
      }
    }
  } catch (err) {
    console.warn('Falha ao ler cache local de comissões:', err);
  }

  try {
    const supabaseKey = obterSupabaseKey(ano, mes);
    const url = `${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(supabaseKey)}&select=value`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
      },
    });

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0 && data[0].value) {
        const remoto: MapaRegrasComissao =
          typeof data[0].value === 'string' ? JSON.parse(data[0].value) : data[0].value;
        if (typeof window !== 'undefined' && window.localStorage) {
          localStorage.setItem(storageKey, JSON.stringify(remoto));
        }
        return remoto;
      }
    }
  } catch (err) {
    console.warn('Falha ao obter comissões remotas, usando cache local:', err);
  }

  return cacheLocal || {};
};

/**
 * Salva o mapa de regras de comissão para o mês com sincronização em nuvem e localStorage
 */
export const salvarRegrasComissaoMes = async (
  ano: number,
  mes: number,
  mapa: MapaRegrasComissao
): Promise<MapaRegrasComissao> => {
  const storageKey = obterStorageKey(ano, mes);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(mapa));
    } catch (err) {
      console.warn('Falha ao salvar comissões no localStorage:', err);
    }
  }

  try {
    const supabaseKey = obterSupabaseKey(ano, mes);
    await fetch(SUPABASE_REST_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        key: supabaseKey,
        value: mapa,
        updated_at: new Date().toISOString(),
      }),
    });
  } catch (err) {
    console.warn('Falha ao sincronizar comissões no Supabase:', err);
  }

  return mapa;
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
  if (!regrasOrigem || Object.keys(regrasOrigem).length === 0) {
    throw new Error('Nenhuma regra encontrada no mês de origem para cópia.');
  }

  // Clona as regras para o mês destino zerando ajustes manuais temporários
  const regrasDestino: MapaRegrasComissao = {};
  for (const [chave, regra] of Object.entries(regrasOrigem)) {
    regrasDestino[chave] = {
      ...regra,
      valorAjusteManual: 0, // zera o ajuste avulso do mês anterior
    };
  }

  return await salvarRegrasComissaoMes(anoDestino, mesDestino, regrasDestino);
};
