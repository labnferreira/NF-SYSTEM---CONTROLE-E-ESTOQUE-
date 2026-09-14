import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { getSession } from '../utils/session';

export interface FaturamentoUnidadeMesItem {
  id: string;
  ano: number;
  mes: number; // 1 a 12
  unidadeNome: string;
  valorTotal: number;
  valorDinheiro: number;
  valorPix: number;
  valorDebito: number;
  valorCredito: number;
  valorOutros?: number;
  importadoEm?: string;
  importadoPor?: string;
  nomeArquivoOrigem?: string;
  faturamentoMesAnt?: number;
  faturamentoAnoAnt?: number;
  faturamentoMes2?: number;
  faturamentoMes3?: number;
  pctAumentoMeta?: number;
  metaPlanilha?: number;
}

export interface FaturamentoMensalEnvelope {
  ano: number;
  mes: number;
  itens: FaturamentoUnidadeMesItem[];
  importadoEm?: string;
  importadoPor?: string;
  nomeArquivoOrigem?: string;
}

const SUPABASE_REST_URL = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;

/**
 * Retorna se o mês/ano selecionado está sob o novo modelo de corte (a partir de Agosto/2026)
 */
export const isMesSobNovoModelo = (ano: number, mes: number): boolean => {
  if (ano > 2026) return true;
  if (ano === 2026 && mes >= 8) return true;
  return false;
};

const obterStorageKey = (ano: number, mes: number): string => {
  const mesStr = String(mes).padStart(2, '0');
  return `financeiro_faturamento_unidades_${ano}_${mesStr}`;
};

const obterSupabaseKey = (ano: number, mes: number): string => {
  const session = getSession();
  const matrizSlug = String(session?.matrizSlug || session?.matrizCodigo || 'laboratorio-teste').trim();
  const mesStr = String(mes).padStart(2, '0');
  return `tenant:${matrizSlug}:financeiro:faturamento_mensal_unidades:${ano}-${mesStr}`;
};

/**
 * Carrega os dados de faturamento do mês do Supabase com fallback para o localStorage
 */
export const obterFaturamentoUnidadesMes = async (
  ano: number,
  mes: number
): Promise<FaturamentoMensalEnvelope | null> => {
  const storageKey = obterStorageKey(ano, mes);
  const cacheLocalStr = typeof window !== 'undefined' ? localStorage.getItem(storageKey) : null;
  const cacheLocal: FaturamentoMensalEnvelope | null = cacheLocalStr ? JSON.parse(cacheLocalStr) : null;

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
      if (Array.isArray(data) && data.length > 0 && data[0]?.value) {
        const remoto = data[0].value as FaturamentoMensalEnvelope;
        if (typeof window !== 'undefined') {
          localStorage.setItem(storageKey, JSON.stringify(remoto));
        }
        return remoto;
      }
    }
  } catch (err) {
    console.warn('[FaturamentoUnidades] Falha ao consultar Supabase, usando cache local:', err);
  }

  return cacheLocal;
};

/**
 * Salva os dados de faturamento mensal das unidades no Supabase e no localStorage
 */
export const salvarFaturamentoUnidadesMes = async (
  ano: number,
  mes: number,
  itens: FaturamentoUnidadeMesItem[],
  nomeArquivo?: string
): Promise<FaturamentoMensalEnvelope> => {
  const session = getSession();
  const importadoPor = String(session?.nome || session?.email || 'Gestor').trim();
  const importadoEm = new Date().toISOString();

  const envelope: FaturamentoMensalEnvelope = {
    ano,
    mes,
    itens,
    importadoEm,
    importadoPor,
    nomeArquivoOrigem: nomeArquivo || 'Importação Manual / Planilha',
  };

  // Salva no localStorage imediatamente
  const storageKey = obterStorageKey(ano, mes);
  if (typeof window !== 'undefined') {
    localStorage.setItem(storageKey, JSON.stringify(envelope));
  }

  // Grava no Supabase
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
        value: envelope,
      }),
    });
  } catch (err) {
    console.warn('[FaturamentoUnidades] Erro ao sincronizar com o Supabase:', err);
  }

  return envelope;
};

/**
 * Remove os dados de faturamento do mês (caso o usuário deseje resetar a importação)
 */
export const removerFaturamentoUnidadesMes = async (ano: number, mes: number): Promise<void> => {
  const storageKey = obterStorageKey(ano, mes);
  if (typeof window !== 'undefined') {
    localStorage.removeItem(storageKey);
  }

  try {
    const supabaseKey = obterSupabaseKey(ano, mes);
    const url = `${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(supabaseKey)}`;
    await fetch(url, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
      },
    });
  } catch (err) {
    console.warn('[FaturamentoUnidades] Erro ao deletar no Supabase:', err);
  }
};
