import { describe, expect, it } from 'vitest';
import { validarConteudoManual } from './validarConteudoManual';

describe('validarConteudoManual', () => {
  it('retorna vazio quando está ok', () => {
    expect(validarConteudoManual({
      nome: 'Produto',
      quantidadeTotal: 1,
      qtdPorApresentacao: 10,
      unidadesPorConteudo: 'UN',
    })).toEqual({});
  });

  it('retorna erros para campos inválidos', () => {
    const r = validarConteudoManual({
      nome: '',
      quantidadeTotal: 0,
      qtdPorApresentacao: 0,
      unidadesPorConteudo: '',
    });
    expect(r.nome).toBeTruthy();
    expect(r.quantidadeTotal).toBeTruthy();
    expect(r.qtdPorApresentacao).toBeTruthy();
    expect(r.unidadesPorConteudo).toBeTruthy();
  });
});

