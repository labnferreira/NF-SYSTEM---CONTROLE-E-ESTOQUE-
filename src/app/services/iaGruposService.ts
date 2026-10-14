// =============================================================================
//  Serviço de Sugestão e Feedback de Grupos com IA (Frontend)
// =============================================================================

import { fetchSupabaseJson } from '../utils/supabaseResilience';
import type { EstoqueGrupo } from '../utils/estoqueConfiguracoesApi';
import { classificarItensLocalmente } from '../utils/classificadorLocal';

export type FaixaConfianca = 'auto' | 'sugestao' | 'revisao';
export type CamadaDecisora = 'memoria' | 'lexical' | 'vetorial' | 'llm';

export type ItemParaSugerir = {
  idx: number;
  cProd?: string;
  cEAN?: string;
  xProd: string;
  NCM?: string;
  uCom?: string;
  cnpjEmitente?: string;
};

export type CandidatoTop = {
  grupoId: string;
  nome: string;
  confianca: number;
};

export type SugestaoGrupoItem = {
  idx: number;
  grupoId?: string;
  nomeGrupo?: string;
  confianca: number;
  faixa: FaixaConfianca;
  camada: CamadaDecisora;
  top3: CandidatoTop[];
  justificativa: string;
  novoGrupoSugerido?: {
    nome: string;
    palavrasChave: string[];
  };
};

export type RespostaSugestaoGrupos = {
  sucesso: boolean;
  tenantId?: string;
  total?: number;
  itens: SugestaoGrupoItem[];
};

export type FeedbackGrupoItem = {
  cProd?: string;
  cEAN?: string;
  cnpjEmitente?: string;
  xProd: string;
  grupoIdEscolhido: string;
  grupoIdSugerido?: string;
  grupoNomeSugerido?: string;
  grupoNomeEscolhido?: string;
  confianca?: number;
  camada?: CamadaDecisora;
  faixa?: FaixaConfianca;
};

export type AuditoriaItem = {
  id: string;
  dataHora: string;
  descricao: string;
  grupoSugeridoNome?: string;
  grupoFinalNome?: string;
  confianca: number;
  camada: CamadaDecisora;
  faixa: FaixaConfianca;
  status: 'confirmado' | 'trocado' | 'novo_grupo';
  chaveNfe?: string;
};

export type MetricasIaGrupos = {
  sucesso: boolean;
  tenantId: string;
  totalMemorizados: number;
  totalClassificacoes: number;
  taxaAceitacao: number;
  coberturaAutomatica: number;
  acuraciaEstimada: number;
  distribuicaoCamadas: {
    memoria: number;
    lexical: number;
    vetorial: number;
    llm: number;
  };
  ultimasAuditorias: AuditoriaItem[];
  sugestoesNovosGrupos: Array<{
    nomeSugerido: string;
    ocorrencias: number;
    exemploDescricao: string;
  }>;
};

/**
 * Solicita sugestões automáticas de grupos para os itens importados do XML
 */
export const sugerirGruposParaItens = async (
  itens: ItemParaSugerir[],
  gruposFallback?: EstoqueGrupo[]
): Promise<RespostaSugestaoGrupos> => {
  if (!itens || itens.length === 0) {
    return { sucesso: true, itens: [] };
  }

  try {
    const { data } = await fetchSupabaseJson<RespostaSugestaoGrupos>(
      '/estoque/grupos/sugerir',
      {
        method: 'POST',
        body: JSON.stringify({
          itens,
          gruposFallback: gruposFallback || [],
        }),
      },
      { retries: 1, retryDelayMs: 400, includeJsonContentType: true }
    );

    if (data?.sucesso && Array.isArray(data.itens) && data.itens.length > 0) {
      return {
        sucesso: true,
        tenantId: data.tenantId,
        total: data.total,
        itens: data.itens,
      };
    }
  } catch (error) {
    console.warn('[iaGruposService] Backend de IA indisponível, acionando classificador local de contingência:', error);
  }

  // Fallback local imediato e resiliente
  const itensLocais = classificarItensLocalmente(itens, gruposFallback || []);
  return {
    sucesso: true,
    total: itensLocais.length,
    itens: itensLocais,
  };
};

/**
 * Envia o feedback de confirmações/escolhas finais do usuário para aprendizado contínuo
 */
export const enviarFeedbackGrupos = async (
  feedbacks: FeedbackGrupoItem[]
): Promise<boolean> => {
  if (!feedbacks || feedbacks.length === 0) return true;

  try {
    const { data } = await fetchSupabaseJson<{ sucesso: boolean }>(
      '/estoque/grupos/feedback',
      {
        method: 'POST',
        body: JSON.stringify({ feedbacks }),
      },
      { retries: 1, includeJsonContentType: true }
    );

    return Boolean(data?.sucesso);
  } catch (error) {
    console.warn('[iaGruposService] Falha ao enviar feedback:', error);
    return false;
  }
};

/**
 * Verifica se já existe um grupo similar antes de cadastrar um novo (anti-duplicidade)
 */
export const checarDuplicidadeGrupo = async (
  nomeNovo: string,
  gruposFallback?: EstoqueGrupo[]
): Promise<{ temSimilar: boolean; similaridade: number; grupoSimilar?: { id: string; nome: string } }> => {
  if (!nomeNovo.trim()) {
    return { temSimilar: false, similaridade: 0 };
  }

  try {
    const { data } = await fetchSupabaseJson<{
      temSimilar: boolean;
      similaridade: number;
      grupoSimilar?: { id: string; nome: string };
    }>(
      '/estoque/grupos/checar-duplicidade',
      {
        method: 'POST',
        body: JSON.stringify({
          nome: nomeNovo,
          gruposFallback: gruposFallback || [],
        }),
      },
      { retries: 1, includeJsonContentType: true }
    );

    return {
      temSimilar: Boolean(data?.temSimilar),
      similaridade: data?.similaridade || 0,
      grupoSimilar: data?.grupoSimilar,
    };
  } catch {
    return { temSimilar: false, similaridade: 0 };
  }
};

/**
 * Obtém os indicadores de qualidade, acurácia e histórico de auditoria da IA de grupos
 */
export const obterMetricasIaGrupos = async (): Promise<MetricasIaGrupos | null> => {
  try {
    const { data } = await fetchSupabaseJson<MetricasIaGrupos>(
      '/estoque/grupos/metricas',
      { method: 'GET' },
      { retries: 2 }
    );

    if (!data || !data.sucesso) return null;
    return data;
  } catch (error) {
    console.warn('[iaGruposService] Falha ao carregar métricas da IA:', error);
    return null;
  }
};

