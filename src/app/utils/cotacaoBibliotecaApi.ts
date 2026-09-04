import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import type { CotacaoPdfBibliotecaItem } from '../types/cotacao';
import { getSession } from './session';
import { fetchSupabaseJson } from './supabaseResilience';

export const SUPABASE_KV_URL = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;

export const obterEscoposMatrizCotacao = (): string[] => {
  const session = getSession();
  const matrizSlug = String(session?.matrizSlug || '').trim();
  const matrizCodigo = String(session?.matrizCodigo || '').trim();

  return Array.from(
    new Set(
      [
        matrizSlug,
        matrizCodigo,
        'demo-matriz',
        'matriz-padrao',
        'default',
      ].filter(Boolean) as string[],
    ),
  );
};

export const obterChaveKvCotacaoBiblioteca = (): string => {
  const session = getSession();
  const escopo = String(session?.matrizSlug || session?.matrizCodigo || 'demo-matriz').trim() || 'demo-matriz';
  return `cotacaoBiblioteca:${escopo}`;
};

export const mesclarCotacaoBibliotecaItens = (
  locais: CotacaoPdfBibliotecaItem[],
  remotos: CotacaoPdfBibliotecaItem[],
): CotacaoPdfBibliotecaItem[] => {
  const mapa = new Map<string, CotacaoPdfBibliotecaItem>();

  for (const item of locais) {
    if (item?.id) {
      mapa.set(item.id, item);
    }
  }

  for (const item of remotos) {
    if (!item?.id) continue;
    const existente = mapa.get(item.id);
    if (!existente) {
      mapa.set(item.id, item);
    } else {
      const dataRemoto = new Date(item.updatedAt || item.createdAt || 0).getTime();
      const dataLocal = new Date(existente.updatedAt || existente.createdAt || 0).getTime();
      // Remoto prevalece se for mais recente ou se tiver cotação final vinculada
      if (dataRemoto >= dataLocal || (item.cotacaoFinalVinculada && !existente.cotacaoFinalVinculada)) {
        mapa.set(item.id, item);
      }
    }
  }

  return Array.from(mapa.values()).sort((a, b) => {
    const tA = new Date(a.createdAt || 0).getTime();
    const tB = new Date(b.createdAt || 0).getTime();
    return tB - tA;
  });
};

/**
 * Carrega a lista de cotações da biblioteca salvas em nuvem (Supabase)
 */
export const carregarCotacaoBibliotecaRemota = async (): Promise<CotacaoPdfBibliotecaItem[]> => {
  // 1. Tenta carregar via API do servidor (/cotacao/biblioteca)
  try {
    const { data } = await fetchSupabaseJson<{ items?: CotacaoPdfBibliotecaItem[] }>(
      '/cotacao/biblioteca',
      undefined,
      { retries: 1, retryDelayMs: 300 },
    );
    if (Array.isArray(data?.items)) {
      return data.items;
    }
  } catch {
    // Continua para fallback no PostgREST direto
  }

  // 2. Fallback resiliente via PostgREST direto na tabela kv_store_6f68749b
  const escopos = obterEscoposMatrizCotacao();
  for (const escopo of escopos) {
    const chave = `cotacaoBiblioteca:${escopo}`;
    try {
      const url = `${SUPABASE_KV_URL}?key=eq.${encodeURIComponent(chave)}&select=value`;
      const res = await fetch(url, {
        headers: {
          apikey: publicAnonKey,
          Authorization: `Bearer ${publicAnonKey}`,
        },
      });

      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0 && Array.isArray(data[0]?.value)) {
          return data[0].value as CotacaoPdfBibliotecaItem[];
        }
      }
    } catch {
      // Tenta próximo escopo
    }
  }

  return [];
};

/**
 * Salva a lista de cotações em nuvem para que outros usuários da matriz possam visualizar
 */
export const salvarCotacaoBibliotecaRemota = async (items: CotacaoPdfBibliotecaItem[]): Promise<boolean> => {
  const chave = obterChaveKvCotacaoBiblioteca();

  let sucesso = false;

  // 1. Salva via PostgREST direto no Supabase kv_store_6f68749b (garante persistência imediata)
  try {
    const res = await fetch(SUPABASE_KV_URL, {
      method: 'POST',
      headers: {
        apikey: publicAnonKey,
        Authorization: `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        key: chave,
        value: items,
      }),
    });
    if (res.ok) {
      sucesso = true;
    }
  } catch (err) {
    console.warn('Erro ao salvar cotação biblioteca via PostgREST:', err);
  }

  // 2. Notifica servidor Hono / Edge Function se disponível
  try {
    await fetchSupabaseJson('/cotacao/biblioteca', {
      method: 'PUT',
      body: JSON.stringify({ items }),
    }, { retries: 1, retryDelayMs: 300 });
    sucesso = true;
  } catch {
    // Silencia se endpoint de função ainda não estiver disponível
  }

  return sucesso;
};
