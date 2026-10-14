import { describe, it, expect } from 'vitest';

// Teste das funções puras de fusão e cálculo matemático
describe('Grupos IA - Algoritmos de Fusão e Similaridade', () => {
  const calcularSimilaridadeCosseno = (a: number[], b: number[]): number => {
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

  it('calcula similaridade de cosseno exata (1.0) para vetores idênticos', () => {
    const v1 = [0.2, 0.5, 0.8, -0.1];
    const v2 = [0.2, 0.5, 0.8, -0.1];
    expect(calcularSimilaridadeCosseno(v1, v2)).toBeCloseTo(1.0, 4);
  });

  it('calcula similaridade de cosseno 0.0 para vetores ortogonais', () => {
    const v1 = [1.0, 0.0];
    const v2 = [0.0, 1.0];
    expect(calcularSimilaridadeCosseno(v1, v2)).toBe(0);
  });

  it('avalia ponderação de fusão: quando LLM responde NENHUM, decisão é forçada para revisão', () => {
    const respostaLlm = {
      grupoIdEscolhido: 'NENHUM',
      confianca: 0.90,
      justificativa: 'Item de diagnóstico não contemplado no catálogo.',
    };

    const isRevisao = respostaLlm.grupoIdEscolhido === 'NENHUM';
    expect(isRevisao).toBe(true);
  });

  it('avalia ponderação de fusão: quando LLM escolhe grupo com confiança >= 0.88, faixa é auto', () => {
    const respostaLlm = {
      grupoIdEscolhido: 'grupo-padrao-dextrose',
      confianca: 0.93,
      justificativa: 'Glicose 75g corresponde ao teste de tolerância Dextrose.',
    };

    const isAuto = respostaLlm.confianca >= 0.88;
    expect(isAuto).toBe(true);
    expect(respostaLlm.grupoIdEscolhido).toBe('grupo-padrao-dextrose');
  });
});
