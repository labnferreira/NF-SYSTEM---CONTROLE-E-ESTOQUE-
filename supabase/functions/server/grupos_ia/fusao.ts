// =============================================================================
//  Fusão de Scores e Calibração de Confiança (grupos_ia)
// =============================================================================

import { FaixaConfianca, CamadaDecisora } from './classificador.ts';
import { ResultadoScoreGrupo, GrupoCandidato } from './regras.ts';
import { CandidatoVetorial } from './vetorial.ts';
import { RespostaReranker } from './reranker_llm.ts';

export type DecisaoFusao = {
  grupoId?: string;
  confianca: number;
  faixa: FaixaConfianca;
  camada: CamadaDecisora;
  justificativa: string;
};

/**
 * Pondera as diferentes camadas de inferência e calibra a decisão final
 */
export const fundirECalibrarScores = ({
  rankingRegras,
  candidatosVetoriais,
  respostaLlm,
  gruposDisponiveis,
}: {
  rankingRegras: ResultadoScoreGrupo[];
  candidatosVetoriais: CandidatoVetorial[];
  respostaLlm: RespostaReranker | null;
  gruposDisponiveis: GrupoCandidato[];
}): DecisaoFusao => {
  // 1. Caso o LLM tenha sido executado e respondeu "NENHUM"
  if (respostaLlm && respostaLlm.grupoIdEscolhido === 'NENHUM') {
    return {
      grupoId: undefined,
      confianca: 0.25,
      faixa: 'revisao',
      camada: 'llm',
      justificativa: respostaLlm.justificativa || 'Nenhum grupo do catálogo possui correspondência para este produto.',
    };
  }

  // 2. Caso o LLM tenha escolhido um grupo específico
  if (respostaLlm && respostaLlm.grupoIdEscolhido && respostaLlm.grupoIdEscolhido !== 'NENHUM') {
    const grupoEscolhido = gruposDisponiveis.find((g) => g.id === respostaLlm.grupoIdEscolhido);
    if (grupoEscolhido) {
      const isAlta = respostaLlm.confianca >= 0.88;
      return {
        grupoId: grupoEscolhido.id,
        confianca: respostaLlm.confianca,
        faixa: isAlta ? 'auto' : 'sugestao',
        camada: 'llm',
        justificativa: `IA: ${respostaLlm.justificativa}`,
      };
    }
  }

  // 3. Fusão entre regras/atributos e busca vetorial
  const mapaScores = new Map<string, { regras: number; vetorial: number; motivos: string[] }>();

  for (const r of rankingRegras) {
    mapaScores.set(r.grupoId, { regras: r.score, vetorial: 0, motivos: r.motivos });
  }

  for (const v of candidatosVetoriais) {
    const entry = mapaScores.get(v.grupoId) || { regras: 0, vetorial: 0, motivos: [] };
    entry.vetorial = v.similaridade;
    mapaScores.set(v.grupoId, entry);
  }

  // Peso: 55% regras/atributos + 45% similaridade vetorial
  const consolidados: { grupoId: string; scoreFinal: number; motivos: string[] }[] = [];

  for (const [grupoId, dados] of mapaScores.entries()) {
    const scoreFinal = dados.regras * 0.55 + dados.vetorial * 0.45;
    consolidados.push({ grupoId, scoreFinal, motivos: dados.motivos });
  }

  consolidados.sort((a, b) => b.scoreFinal - a.scoreFinal);

  const top1 = consolidados[0];
  const top2 = consolidados[1];

  if (top1 && top1.scoreFinal >= 0.45) {
    const margem = top2 ? top1.scoreFinal - top2.scoreFinal : top1.scoreFinal;
    const conf = Math.round(top1.scoreFinal * 100) / 100;
    const isAuto = top1.scoreFinal >= 0.72 && margem >= 0.12;

    const motivosTexto = top1.motivos.length > 0 ? top1.motivos.join('; ') : 'Similaridade semântica';

    return {
      grupoId: top1.grupoId,
      confianca: isAuto ? Math.min(0.97, Math.max(0.90, conf)) : conf,
      faixa: isAuto ? 'auto' : 'sugestao',
      camada: candidatosVetoriais.length > 0 ? 'vetorial' : 'lexical',
      justificativa: `${motivosTexto}.`,
    };
  }

  // 4. Incerteza / Baixa Confiança (Revisão)
  return {
    grupoId: undefined,
    confianca: 0.30,
    faixa: 'revisao',
    camada: 'lexical',
    justificativa: 'Sem confiança estatística suficiente para vínculo automático.',
  };
};
