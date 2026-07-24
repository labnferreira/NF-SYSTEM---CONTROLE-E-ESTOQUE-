import { describe, expect, it } from 'vitest';
import { sanitizarCamposConteudo } from './sanitizarConteudo';

describe('sanitizarCamposConteudo', () => {
  it('mantém campos de conteúdo no payload JSON', () => {
    const obj = sanitizarCamposConteudo({
      codigo: 'ASO',
      nome: 'ASO',
      qtdPorApresentacao: 100,
      unidadesPorConteudo: 'unidades',
    });

    const json = JSON.stringify(obj);
    expect(json).toContain('qtdPorApresentacao');
    expect(json).toContain('unidadesPorConteudo');
  });
});
