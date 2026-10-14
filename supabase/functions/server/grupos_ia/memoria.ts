// =============================================================================
//  Camada 0: Memória de Vínculos Confirmados (grupos_ia)
// =============================================================================

import { createClient } from 'jsr:@supabase/supabase-js@2.49.8';
import { KvStore } from '../kv_store.tsx';
import { removerAcentosELimpar } from './normalizador.ts';

export type ChaveTipoMemoria = 'cnpj_cprod' | 'ean' | 'desc_hash';

export type RegistroMemoria = {
  id?: string;
  tenantId: string;
  chaveTipo: ChaveTipoMemoria;
  chaveValor: string;
  grupoId: string;
  confirmacoes: number;
  contestacoes: number;
  ultimaDescricao?: string;
};

const getSupabaseClient = () => {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) return null;
  return createClient(url, serviceRoleKey);
};

const gerarHashDescricao = (descricao: string): string => {
  const limpa = removerAcentosELimpar(descricao).replace(/\s+/g, ' ');
  let hash = 0;
  for (let i = 0; i < limpa.length; i += 1) {
    const char = limpa.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return `h_${Math.abs(hash).toString(16)}`;
};

/**
 * Monta as chaves de busca para um item de entrada
 */
export const montarChavesMemoria = (item: {
  cnpjEmitente?: string;
  cProd?: string;
  cEAN?: string;
  descricao: string;
}): { tipo: ChaveTipoMemoria; valor: string }[] => {
  const chaves: { tipo: ChaveTipoMemoria; valor: string }[] = [];

  const cnpj = String(item.cnpjEmitente || '').replace(/\D/g, '');
  const cProd = String(item.cProd || '').trim();
  if (cnpj && cProd) {
    chaves.push({ tipo: 'cnpj_cprod', valor: `${cnpj}:${cProd}` });
  }

  const ean = String(item.cEAN || '').trim();
  if (ean && ean !== 'SEM GTIN' && ean.length >= 8) {
    chaves.push({ tipo: 'ean', valor: ean });
  }

  if (item.descricao) {
    chaves.push({ tipo: 'desc_hash', valor: gerarHashDescricao(item.descricao) });
  }

  return chaves;
};

/**
 * Consulta na memória se existe um grupo já confirmado para este item
 */
export const consultarMemoriaGrupo = async (
  tenantId: string,
  item: {
    cnpjEmitente?: string;
    cProd?: string;
    cEAN?: string;
    descricao: string;
  },
  kvFallback?: KvStore
): Promise<{ grupoId: string; confianca: number; chaveUsada: string } | null> => {
  const chaves = montarChavesMemoria(item);
  if (chaves.length === 0) return null;

  const supabase = getSupabaseClient();

  for (const { tipo, valor } of chaves) {
    // 1. Consulta prioritária no Postgres
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('grupo_vinculo_memoria')
          .select('grupo_id, confirmacoes, contestacoes')
          .eq('tenant_id', tenantId)
          .eq('chave_tipo', tipo)
          .eq('chave_valor', valor)
          .maybeSingle();

        if (!error && data?.grupo_id) {
          const contestacoes = Number(data.contestacoes || 0);
          const confirmacoes = Number(data.confirmacoes || 0);

          // Regra da Decisão 13: se houver histórico de contestação recente,
          // exige pelo menos 2 confirmações iguais consecutivas para ser automático
          if (contestacoes > 0 && confirmacoes < 2) {
            return {
              grupoId: data.grupo_id,
              confianca: 0.75, // Faixa 'sugestao'
              chaveUsada: `${tipo}:${valor}`,
            };
          }

          return {
            grupoId: data.grupo_id,
            confianca: 0.99, // Alta confiança determinística
            chaveUsada: `${tipo}:${valor}`,
          };
        }
      } catch (err) {
        console.warn(`[grupos_ia/memoria] Falha ao consultar tabela relacional, usando fallback: ${err}`);
      }
    }

    // 2. Fallback no KV Store caso a tabela Postgres ainda não esteja disponível
    if (kvFallback) {
      try {
        const cacheKey = `ia_memoria:${tenantId}:${tipo}:${valor}`;
        const cached = await kvFallback.get(cacheKey);
        if (cached?.grupoId) {
          return {
            grupoId: cached.grupoId,
            confianca: 0.99,
            chaveUsada: `${tipo}:${valor}`,
          };
        }
      } catch (kvErr) {
        console.warn(`[grupos_ia/memoria] Falha no fallback KV: ${kvErr}`);
      }
    }
  }

  return null;
};

/**
 * Grava ou atualiza a confirmação/contestação de vínculo na memória
 */
export const registrarFeedbackMemoria = async (
  tenantId: string,
  item: {
    cnpjEmitente?: string;
    cProd?: string;
    cEAN?: string;
    descricao: string;
    grupoIdEscolhido: string;
    grupoIdSugeridoAnteriormente?: string;
  },
  kvFallback?: KvStore
): Promise<void> => {
  const chaves = montarChavesMemoria(item);
  if (chaves.length === 0 || !item.grupoIdEscolhido) return;

  const foiTrocado =
    Boolean(item.grupoIdSugeridoAnteriormente) &&
    item.grupoIdSugeridoAnteriormente !== item.grupoIdEscolhido;

  const supabase = getSupabaseClient();

  for (const { tipo, valor } of chaves) {
    if (supabase) {
      try {
        const { data } = await supabase
          .from('grupo_vinculo_memoria')
          .select('id, grupo_id, confirmacoes, contestacoes')
          .eq('tenant_id', tenantId)
          .eq('chave_tipo', tipo)
          .eq('chave_valor', valor)
          .maybeSingle();

        if (data?.id) {
          const mesmoGrupo = data.grupo_id === item.grupoIdEscolhido;
          const updates = mesmoGrupo
            ? {
                confirmacoes: Number(data.confirmacoes || 0) + 1,
                ultima_descricao: item.descricao,
                atualizado_em: new Date().toISOString(),
              }
            : {
                grupo_id: item.grupoIdEscolhido,
                contestacoes: Number(data.contestacoes || 0) + 1,
                confirmacoes: 1, // Reseta confirmações consecutivas
                ultima_descricao: item.descricao,
                atualizado_em: new Date().toISOString(),
              };

          await supabase
            .from('grupo_vinculo_memoria')
            .update(updates)
            .eq('id', data.id);
        } else {
          await supabase.from('grupo_vinculo_memoria').insert({
            tenant_id: tenantId,
            chave_tipo: tipo,
            chave_valor: valor,
            grupo_id: item.grupoIdEscolhido,
            confirmacoes: 1,
            contestacoes: foiTrocado ? 1 : 0,
            ultima_descricao: item.descricao,
          });
        }
      } catch (err) {
        console.warn(`[grupos_ia/memoria] Falha ao gravar no Postgres: ${err}`);
      }
    }

    if (kvFallback) {
      try {
        const cacheKey = `ia_memoria:${tenantId}:${tipo}:${valor}`;
        await kvFallback.set(cacheKey, {
          grupoId: item.grupoIdEscolhido,
          atualizadoEm: new Date().toISOString(),
        });
      } catch (kvErr) {
        console.warn(`[grupos_ia/memoria] Falha ao gravar no KV: ${kvErr}`);
      }
    }
  }
};
