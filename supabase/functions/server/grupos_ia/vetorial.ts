// =============================================================================
//  Camada 2: Busca Semântica Vetorial e Embeddings (grupos_ia)
// =============================================================================

import { createClient } from 'jsr:@supabase/supabase-js@2.49.8';
import { geminiGetEmbedding } from '../gemini_client.ts';
import { GrupoCandidato } from './regras.ts';
import { normalizarTextoProduto } from './normalizador.ts';

export type CandidatoVetorial = {
  grupoId: string;
  similaridade: number; // 0.0 a 1.0
  origem: 'pgvector' | 'perfil_local';
};

const getSupabaseClient = () => {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) return null;
  return createClient(url, serviceRoleKey);
};

/**
 * Calcula a similaridade de cosseno entre dois vetores numéricos
 */
export const calcularSimilaridadeCosseno = (a: number[], b: number[]): number => {
  if (!a || !b || a.length === 0 || a.length !== b.length) return 0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  const sim = dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  return Math.max(0, Math.min(1, sim));
};

// Cache em memória para perfis de grupos já vetorizados
const cacheEmbeddingsGrupos = new Map<string, { embedding: number[]; timestamp: number }>();

/**
 * Gera ou recupera do cache o embedding do perfil de um grupo de estoque
 */
export const obterEmbeddingGrupo = async (grupo: GrupoCandidato): Promise<number[] | null> => {
  const textoPerfil = [
    grupo.nome,
    grupo.descricao,
    grupo.classificacao,
    Array.isArray(grupo.palavrasChave) ? grupo.palavrasChave.join(' ') : grupo.palavrasChave,
  ]
    .filter(Boolean)
    .join(' ');

  const chaveCache = `grupo:${grupo.id}:${textoPerfil}`;
  const emCache = cacheEmbeddingsGrupos.get(chaveCache);
  if (emCache && Date.now() - emCache.timestamp < 1000 * 60 * 60) {
    return emCache.embedding;
  }

  try {
    const embedding = await geminiGetEmbedding(textoPerfil);
    cacheEmbeddingsGrupos.set(chaveCache, { embedding, timestamp: Date.now() });
    return embedding;
  } catch (err) {
    console.warn(`[grupos_ia/vetorial] Não foi possível gerar embedding para grupo ${grupo.id}: ${err}`);
    return null;
  }
};

/**
 * Executa a busca vetorial para encontrar os grupos semanticamente mais próximos
 */
export const buscarCandidatosVetoriais = async (
  tenantId: string,
  descricaoProduto: string,
  grupos: GrupoCandidato[],
  limite = 5
): Promise<CandidatoVetorial[]> => {
  const textoLimpo = normalizarTextoProduto(descricaoProduto);
  if (!textoLimpo) return [];

  let embeddingBusca: number[];
  try {
    embeddingBusca = await geminiGetEmbedding(textoLimpo);
  } catch (err) {
    // Se a IA ou chave não estiver disponível, a Camada 2 falha de forma graciosa sem quebrar a cascata
    console.warn(`[grupos_ia/vetorial] Geração de embedding de busca falhou: ${err}`);
    return [];
  }

  const supabase = getSupabaseClient();

  // 1. Tenta buscar no pgvector via RPC criado na migração
  if (supabase) {
    try {
      const { data, error } = await supabase.rpc('buscar_grupos_por_similaridade', {
        p_tenant_id: tenantId,
        p_embedding: embeddingBusca,
        p_limite: limite,
        p_min_similaridade: 0.55,
      });

      if (!error && Array.isArray(data) && data.length > 0) {
        return data.map((row: any) => ({
          grupoId: row.grupo_id,
          similaridade: Math.round(Number(row.similaridade) * 100) / 100,
          origem: 'pgvector',
        }));
      }
    } catch (pgErr) {
      console.warn(`[grupos_ia/vetorial] RPC pgvector falhou, usando cálculo local: ${pgErr}`);
    }
  }

  // 2. Fallback: Cálculo de similaridade local comparando com os perfis dos grupos
  const promessas = grupos.map(async (grupo) => {
    const embGrupo = await obterEmbeddingGrupo(grupo);
    if (!embGrupo) return null;
    const sim = calcularSimilaridadeCosseno(embeddingBusca, embGrupo);
    return {
      grupoId: grupo.id,
      similaridade: Math.round(sim * 100) / 100,
      origem: 'perfil_local' as const,
    };
  });

  const resultados = (await Promise.all(promessas))
    .filter((r): r is CandidatoVetorial => Boolean(r && r.similaridade >= 0.50))
    .sort((a, b) => b.similaridade - a.similaridade)
    .slice(0, limite);

  return resultados;
};
