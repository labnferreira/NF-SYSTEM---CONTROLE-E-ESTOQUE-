/**
 * Serviço de Gerenciamento e Cálculo de Regras de Comissão / Bônus das Unidades e Divisões
 * Regras de Negócio:
 * - Meta Batida: Bônus de 1% (ou percentual customizado) sobre o Faturamento da Unidade/Divisão
 * - Meta Não Batida: Garantia Mínima "Porto Seguro" de R$ 2.500,00 (ou valor customizado)
 * - Suporte a Ajuda de Custo Fixa, Bônus Extra de Campanha e Ajustes Manuais
 * - Persistência em Nuvem (Supabase KV) com fallback transparente para localStorage
 */

import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { getSession } from '../utils/session';

export interface RegraComissaoUnidade {
  unidadeNome: string;
  divisaoId?: string;
  divisaoNome?: string;
  portoSeguroValor?: number; // Padrão corporativo: R$ 2.500,00
  bonusMetaPercentual?: number; // Padrão corporativo: 1.0 (%)
  ajudaCustoValor?: number; // Padrão: 0
  bonusFaturamentoValor?: number; // Padrão: 0
  valorAjusteManual?: number; // Padrão: 0
  observacao?: string;
}

export interface ResultadoComissaoUnidade {
  unidadeNome: string;
  divisaoId?: string;
  divisaoNome?: string;
  metaEstabelecida: number;
  faturamentoRealizado: number;
  metaBatida: boolean;
  portoSeguroAtivo: boolean;
  portoSeguroValor: number;
  bonusMetaPercentual: number;
  bonusMetaValor: number;
  ajudaCustoValor: number;
  bonusFaturamentoValor: number;
  valorAjusteManual: number;
  valorFinal: number;
  observacao?: string;
}

const SUPABASE_REST_URL = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;
const STORAGE_PREFIX = 'sistema_regras_comissao_unidades_';

const gerarChaveStorage = (ano: number, mes: number) =>
  `${STORAGE_PREFIX}${ano}_${String(mes).padStart(2, '0')}`;

const gerarChaveSupabase = (ano: number, mes: number) => {
  const session = getSession();
  const matrizSlug = String(session?.matrizSlug || session?.matrizCodigo || 'laboratorio-teste').trim();
  const mesStr = String(mes).padStart(2, '0');
  return `tenant:${matrizSlug}:financeiro:regras_comissao_unidades:${ano}-${mesStr}`;
};

/**
 * Recupera todas as regras de comissão configuradas para as unidades no mês/ano
 */
export async function obterRegrasComissaoUnidadesMes(
  ano: number,
  mes: number
): Promise<RegraComissaoUnidade[]> {
  const chaveStorage = gerarChaveStorage(ano, mes);
  let cacheLocal: RegraComissaoUnidade[] = [];
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const salvo = localStorage.getItem(chaveStorage);
      if (salvo) cacheLocal = JSON.parse(salvo);
    }
  } catch (err) {
    console.warn('[comissaoUnidadesService] Erro ao ler localStorage:', err);
  }

  try {
    const supabaseKey = gerarChaveSupabase(ano, mes);
    const url = `${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(supabaseKey)}&select=value&_t=${Date.now()}`;
    const res = await fetch(url, {
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0 && data[0]?.value) {
        const remoto = data[0].value as RegraComissaoUnidade[];
        if (typeof window !== 'undefined' && window.localStorage) {
          localStorage.setItem(chaveStorage, JSON.stringify(remoto));
        }
        return remoto;
      }
    }
  } catch (err) {
    console.warn('[comissaoUnidadesService] Erro ao consultar Supabase, usando cache local:', err);
  }

  return cacheLocal;
}

/**
 * Salva ou atualiza a regra de comissão de uma unidade/divisão específica para o mês
 */
export async function salvarRegraComissaoUnidade(
  ano: number,
  mes: number,
  regra: RegraComissaoUnidade
): Promise<void> {
  const chaveStorage = gerarChaveStorage(ano, mes);
  let lista: RegraComissaoUnidade[] = [];

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const salvo = localStorage.getItem(chaveStorage);
      if (salvo) lista = JSON.parse(salvo);
    }
  } catch (err) {
    console.warn('[comissaoUnidadesService] Erro ao ler lista anterior:', err);
  }

  const idx = lista.findIndex(
    (r) =>
      r.unidadeNome.trim().toLowerCase() === regra.unidadeNome.trim().toLowerCase() &&
      (r.divisaoId || '') === (regra.divisaoId || '')
  );

  if (idx >= 0) {
    lista[idx] = { ...lista[idx], ...regra };
  } else {
    lista.push(regra);
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(chaveStorage, JSON.stringify(lista));
    }
  } catch (err) {
    console.warn('[comissaoUnidadesService] Erro ao gravar cache local:', err);
  }

  // Sincroniza com Supabase KV
  try {
    const supabaseKey = gerarChaveSupabase(ano, mes);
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
        value: lista,
      }),
    });
  } catch (err) {
    console.warn('[comissaoUnidadesService] Erro ao sincronizar regras no Supabase:', err);
  }
}

/**
 * Remove a regra de comissão customizada de uma unidade/divisão no mês
 */
export async function removerRegraComissaoUnidade(
  ano: number,
  mes: number,
  unidadeNome: string,
  divisaoId?: string
): Promise<void> {
  const chaveStorage = gerarChaveStorage(ano, mes);
  let lista: RegraComissaoUnidade[] = [];

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const salvo = localStorage.getItem(chaveStorage);
      if (salvo) lista = JSON.parse(salvo);
    }
  } catch (err) {
    console.warn('[comissaoUnidadesService] Erro ao ler lista para remover:', err);
  }

  lista = lista.filter(
    (r) =>
      !(
        r.unidadeNome.trim().toLowerCase() === unidadeNome.trim().toLowerCase() &&
        (r.divisaoId || '') === (divisaoId || '')
      )
  );

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(chaveStorage, JSON.stringify(lista));
    }
  } catch (err) {
    console.warn('[comissaoUnidadesService] Erro ao gravar localStorage após remoção:', err);
  }

  try {
    const supabaseKey = gerarChaveSupabase(ano, mes);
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
        value: lista,
      }),
    });
  } catch (err) {
    console.warn('[comissaoUnidadesService] Erro ao sincronizar remoção no Supabase:', err);
  }
}

/**
 * Calcula a comissão / bônus de uma unidade ou divisão com base no faturamento realizado e meta
 * Regras:
 * - Se metaBatida === true:
 *     bonusMetaValor = faturamentoRealizado * (bonusMetaPercentual / 100)  [Padrão 1%]
 *     portoSeguroAtivo = false
 * - Se metaBatida === false:
 *     portoSeguroValor = portoSeguroValor [Padrão 2500]
 *     portoSeguroAtivo = true
 *     bonusMetaValor = 0
 * - valorFinal = (portoSeguroAtivo ? portoSeguroValor : bonusMetaValor) + ajudaCusto + bonusFaturamento + ajusteManual
 */
export function calcularComissaoUnidade(
  unidadeNome: string,
  divisaoId: string | undefined,
  divisaoNome: string | undefined,
  metaEstabelecida: number,
  faturamentoRealizado: number,
  metaBatida: boolean,
  regraCustomizada?: Partial<RegraComissaoUnidade>
): ResultadoComissaoUnidade {
  const portoSeguroValor =
    regraCustomizada?.portoSeguroValor != null && !isNaN(regraCustomizada.portoSeguroValor)
      ? regraCustomizada.portoSeguroValor
      : 2500;

  const bonusMetaPercentual =
    regraCustomizada?.bonusMetaPercentual != null && !isNaN(regraCustomizada.bonusMetaPercentual)
      ? regraCustomizada.bonusMetaPercentual
      : 1.0;

  const ajudaCustoValor =
    regraCustomizada?.ajudaCustoValor != null && !isNaN(regraCustomizada.ajudaCustoValor)
      ? regraCustomizada.ajudaCustoValor
      : 0;

  const bonusFaturamentoValor =
    regraCustomizada?.bonusFaturamentoValor != null && !isNaN(regraCustomizada.bonusFaturamentoValor)
      ? regraCustomizada.bonusFaturamentoValor
      : 0;

  const valorAjusteManual =
    regraCustomizada?.valorAjusteManual != null && !isNaN(regraCustomizada.valorAjusteManual)
      ? regraCustomizada.valorAjusteManual
      : 0;

  let bonusMetaValor = 0;
  let portoSeguroAtivo = false;

  if (metaBatida) {
    bonusMetaValor = (faturamentoRealizado * bonusMetaPercentual) / 100;
    portoSeguroAtivo = false;
  } else {
    portoSeguroAtivo = true;
    bonusMetaValor = 0;
  }

  const baseRemuneracao = portoSeguroAtivo ? portoSeguroValor : bonusMetaValor;
  const valorFinal = baseRemuneracao + ajudaCustoValor + bonusFaturamentoValor + valorAjusteManual;

  return {
    unidadeNome,
    divisaoId,
    divisaoNome,
    metaEstabelecida,
    faturamentoRealizado,
    metaBatida,
    portoSeguroAtivo,
    portoSeguroValor,
    bonusMetaPercentual,
    bonusMetaValor,
    ajudaCustoValor,
    bonusFaturamentoValor,
    valorAjusteManual,
    valorFinal,
    observacao: regraCustomizada?.observacao,
  };
}
