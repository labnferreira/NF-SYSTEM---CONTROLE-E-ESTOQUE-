// =============================================================================
//  Classificador Orquestrador em Cascata Completo (Fase 1, 2 e 3)
//  Camada 0: Memória Determinística
//  Camada 1: Regras e Atributos Discriminantes
//  Camada 2: Embeddings e Busca Vetorial (pgvector)
//  Camada 3: LLM Reranker com Gemini 2.5 Flash
// =============================================================================

import { KvStore } from '../kv_store.tsx';
import { GrupoCandidato, rankearGruposPorRegras } from './regras.ts';
import { consultarMemoriaGrupo } from './memoria.ts';
import { buscarCandidatosVetoriais } from './vetorial.ts';
import { executarLlmReranker } from './reranker_llm.ts';
import { fundirECalibrarScores } from './fusao.ts';
import {
  extrairAtributosDiscriminantes,
  removerAcentosELimpar,
} from './normalizador.ts';
import { getGeminiApiKey } from '../gemini_client.ts';

export type FaixaConfianca = 'auto' | 'sugestao' | 'revisao';
export type CamadaDecisora = 'memoria' | 'lexical' | 'vetorial' | 'llm';

export type ItemEntradaXml = {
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

export type SugestaoClassificacao = {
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

/**
 * Cria sugestão de novo grupo a partir de uma descrição não catalogada
 */
const gerarSugestaoNovoGrupo = (descricao: string) => {
  const limpa = removerAcentosELimpar(descricao)
    .replace(/[0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const palavras = limpa
    .split(' ')
    .filter((p) => p.length > 2 && !['com', 'para', 'sem', 'kit', 'ref'].includes(p));

  const nomeCapitalizado = descricao
    .split(/\s+/)
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');

  return {
    nome: nomeCapitalizado || 'Novo Grupo',
    palavrasChave: Array.from(new Set(palavras)).slice(0, 5),
  };
};

/**
 * Classifica um item da NF-e através da cascata completa de decisão
 */
export const classificarItem = async (
  tenantId: string,
  item: ItemEntradaXml,
  gruposDisponiveis: GrupoCandidato[],
  kvFallback?: KvStore
): Promise<SugestaoClassificacao> => {
  const descricao = item.xProd || '';
  const atributos = extrairAtributosDiscriminantes(descricao);

  // ── 1. Camada 0: Consulta à Memória Determinística ────────────────────────
  const memoriaMatch = await consultarMemoriaGrupo(
    tenantId,
    {
      cnpjEmitente: item.cnpjEmitente,
      cProd: item.cProd,
      cEAN: item.cEAN,
      descricao,
    },
    kvFallback
  );

  if (memoriaMatch) {
    const grupoEncontrado = gruposDisponiveis.find((g) => g.id === memoriaMatch.grupoId);
    if (grupoEncontrado) {
      const isAuto = memoriaMatch.confianca >= 0.90;
      return {
        idx: item.idx,
        grupoId: grupoEncontrado.id,
        nomeGrupo: grupoEncontrado.nome,
        confianca: memoriaMatch.confianca,
        faixa: isAuto ? 'auto' : 'sugestao',
        camada: 'memoria',
        top3: [{ grupoId: grupoEncontrado.id, nome: grupoEncontrado.nome, confianca: memoriaMatch.confianca }],
        justificativa: isAuto
          ? 'Vínculo histórico confirmado para este produto/fornecedor.'
          : 'Vínculo histórico prévio (em validação por histórico recente de alteração).',
      };
    }
  }

  // ── 2. Camada 1: Regras, Atributos Discriminantes e Lexical ───────────────
  const rankingRegras = rankearGruposPorRegras(descricao, gruposDisponiveis, item.NCM);

  const top1 = rankingRegras[0];
  const top2 = rankingRegras[1];
  const grupoTop1 = top1 ? gruposDisponiveis.find((g) => g.id === top1.grupoId) : null;

  const top3Formatado: CandidatoTop[] = rankingRegras.slice(0, 3).map((r) => {
    const g = gruposDisponiveis.find((grp) => grp.id === r.grupoId);
    return {
      grupoId: r.grupoId,
      nome: g?.nome || r.grupoId,
      confianca: r.confianca,
    };
  });

  // Se a Camada 1 der resultado de alta confiança imediato sem conflito, retorna rápido
  if (top1 && grupoTop1 && top1.score >= 0.72) {
    const margem = top2 ? top1.score - top2.score : top1.score;
    if (margem >= 0.15) {
      const motivosStr = top1.motivos.length > 0 ? top1.motivos.join('; ') : 'Atributos compatíveis';
      return {
        idx: item.idx,
        grupoId: grupoTop1.id,
        nomeGrupo: grupoTop1.nome,
        confianca: Math.min(0.98, Math.max(0.90, top1.confianca)),
        faixa: 'auto',
        camada: 'lexical',
        top3: top3Formatado,
        justificativa: `${motivosStr}.`,
      };
    }
  }

  // ── 3. Camada 2 & 3: Embeddings Vetoriais + LLM Reranker ──────────────────
  let candidatosVetoriais: any[] = [];
  let respostaLlm: any = null;

  const temChaveGemini = Boolean(getGeminiApiKey());

  if (temChaveGemini) {
    // Busca candidatos com alta similaridade semântica
    candidatosVetoriais = await buscarCandidatosVetoriais(
      tenantId,
      descricao,
      gruposDisponiveis,
      4
    );

    // Se houver ambiguidade ou múltiplos candidatos viáveis, aciona o LLM Reranker
    const candidatosParaLlm = gruposDisponiveis.filter((g) => {
      const emRegras = rankingRegras.slice(0, 4).some((r) => r.grupoId === g.id && r.score >= 0.25);
      const emVetores = candidatosVetoriais.some((v) => v.grupoId === g.id);
      return emRegras || emVetores;
    });

    if (candidatosParaLlm.length > 0) {
      respostaLlm = await executarLlmReranker({
        descricaoProduto: descricao,
        ncm: item.NCM,
        atributos,
        candidatos: candidatosParaLlm,
      });
    }
  }

  // ── 4. Fusão e Calibração Final ───────────────────────────────────────────
  const decisao = fundirECalibrarScores({
    rankingRegras,
    candidatosVetoriais,
    respostaLlm,
    gruposDisponiveis,
  });

  if (decisao.grupoId) {
    const grupoFinal = gruposDisponiveis.find((g) => g.id === decisao.grupoId);
    return {
      idx: item.idx,
      grupoId: decisao.grupoId,
      nomeGrupo: grupoFinal?.nome || decisao.grupoId,
      confianca: decisao.confianca,
      faixa: decisao.faixa,
      camada: decisao.camada,
      top3: top3Formatado,
      justificativa: decisao.justificativa,
    };
  }

  // ── 5. Faixa Revisão (Nenhum grupo correspondente) ────────────────────────
  return {
    idx: item.idx,
    grupoId: undefined,
    nomeGrupo: undefined,
    confianca: 0.30,
    faixa: 'revisao',
    camada: decisao.camada || 'lexical',
    top3: top3Formatado,
    justificativa: decisao.justificativa || 'Nenhum grupo pré-existente possui correspondência suficiente. Selecione manualmente ou crie um novo grupo.',
    novoGrupoSugerido: gerarSugestaoNovoGrupo(descricao),
  };
};

/**
 * Classifica múltiplos itens da NF-e em lote
 */
export const classificarItensEmLote = async (
  tenantId: string,
  itens: ItemEntradaXml[],
  gruposDisponiveis: GrupoCandidato[],
  kvFallback?: KvStore
): Promise<SugestaoClassificacao[]> => {
  const promessas = itens.map((item) =>
    classificarItem(tenantId, item, gruposDisponiveis, kvFallback)
  );
  return Promise.all(promessas);
};
