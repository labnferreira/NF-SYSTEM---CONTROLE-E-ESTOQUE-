import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { getSession } from '../utils/session';

const SUPABASE_REST_URL = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;

export interface RegraComissaoUnidade {
  unidadeNome: string;
  divisaoId?: string;
  divisaoNome?: string;
  portoSeguro?: number;
  portoSeguroValor?: number;
  ajudaCusto?: number;
  ajudaCustoValor?: number;
  bonusMetaPercentual?: number;
  bonusFaturamentoValor?: number;
  valorAjusteManual?: number;
  observacao?: string;
}

export interface ResultadoCalculoComissao {
  bateuMeta: boolean;
  metaBatida: boolean;
  pctMeta: number;
  portoSeguroAtivo: boolean;
  foiPortoSeguro: boolean;
  portoSeguroValor: number;
  portoSeguro: number;
  bonusMeta: number;
  bonusMetaValor: number;
  bonusMetaPercentual: number;
  bonusFaturamento: number;
  bonusFaturamentoValor: number;
  ajudaCusto: number;
  ajudaCustoValor: number;
  valorAjusteManual: number;
  totalCalculado: number;
  totalRecebido: number;
  valorFinal: number;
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
 * Regra padrão básica corporativa:
 * - Porto Seguro piso mínimo: R$ 2.500,00
 * - Bônus ao bater a meta: 1.0% do faturamento
 */
export const REGRA_COMISSAO_PADRAO: RegraComissaoUnidade = {
  unidadeNome: '',
  portoSeguro: 2500,
  portoSeguroValor: 2500,
  ajudaCusto: 0,
  ajudaCustoValor: 0,
  bonusMetaPercentual: 1.0,
  bonusFaturamentoValor: 0,
  valorAjusteManual: 0,
};

/**
 * Calcula os valores de comissão com suporte tanto à assinatura simplificada (4 argumentos)
 * quanto à assinatura completa por unidade e divisão (7 argumentos).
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

  const portoSeguro = Number(regra?.portoSeguroValor ?? regra?.portoSeguro ?? REGRA_COMISSAO_PADRAO.portoSeguroValor);
  const ajudaCusto = Number(regra?.ajudaCustoValor ?? regra?.ajudaCusto ?? 0);
  const bonusMetaPercentual = Number(
    regra?.bonusMetaPercentual !== undefined ? regra.bonusMetaPercentual : REGRA_COMISSAO_PADRAO.bonusMetaPercentual
  );
  const bonusFaturamentoValor = Number(regra?.bonusFaturamentoValor ?? 0);
  const valorAjusteManual = Number(regra?.valorAjusteManual ?? 0);

  // Status Meta apurado: bateu se meta > 0 e faturamento alcançou a meta (com tolerância de centavos) OU se metaBatidaFlag for true
  const bateuMeta = meta > 0 ? faturamento >= (meta - 0.01) : Boolean(metaBatidaFlag);

  let bonusMeta = 0;
  let bonusFaturamento = 0;

  if (bateuMeta && faturamento > 0) {
    bonusMeta = Math.round(((faturamento * bonusMetaPercentual) / 100) * 100) / 100;
    bonusFaturamento = Math.round(bonusFaturamentoValor * 100) / 100;
  }

  const baseVariavel = bonusMeta + bonusFaturamento;
  // Porto Seguro é acionado se a meta não foi batida OU se a remuneração variável ficar abaixo do piso de porto seguro
  const foiPortoSeguro = !bateuMeta ? portoSeguro > 0 : portoSeguro > baseVariavel;
  const baseFinal = foiPortoSeguro ? portoSeguro : baseVariavel;
  const totalCalculado = Math.round((baseFinal + ajudaCusto) * 100) / 100;

  const pctMeta = meta > 0 ? faturamento / meta : 0;

  // Se chamado pelo modo simplificado (4 argumentos, como nos testes legados),
  // se valorAjusteManual for fornecido ele substitui diretamente o totalRecebido.
  // Se chamado pela interface (7 argumentos), o valorAjusteManual é um ajuste somado/subtraído ao totalCalculado.
  const isModoInterface = typeof arg0 === 'string';
  const totalRecebido =
    !isModoInterface && regra?.valorAjusteManual !== undefined && regra?.valorAjusteManual !== null && !isNaN(regra.valorAjusteManual)
      ? Number(regra.valorAjusteManual)
      : Math.round((totalCalculado + valorAjusteManual) * 100) / 100;

  const valorFinal = isModoInterface
    ? Math.round((totalCalculado + valorAjusteManual) * 100) / 100
    : totalRecebido;

  const regraAplicada: RegraComissaoUnidade = {
    unidadeNome,
    divisaoId,
    divisaoNome,
    portoSeguro,
    portoSeguroValor: portoSeguro,
    ajudaCusto,
    ajudaCustoValor: ajudaCusto,
    bonusMetaPercentual,
    bonusFaturamentoValor,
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
    bonusFaturamento,
    bonusFaturamentoValor,
    ajudaCusto,
    ajudaCustoValor: ajudaCusto,
    valorAjusteManual,
    totalCalculado,
    totalRecebido,
    valorFinal: totalRecebido,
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
