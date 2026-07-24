import { describe, expect, it } from 'vitest';
import { criarMapaEstoqueDisponivel, validarLimiteSolicitacao } from './limite_solicitacao';

describe('validarLimiteSolicitacao (back)', () => {
  it('permite quando solicitar exatamente igual ao estoque', () => {
    const estoque = criarMapaEstoqueDisponivel([{ codigo: 'ASO', nome: 'ASO', qtdDisponivel: 2 }]);
    const res = validarLimiteSolicitacao([{ codigo: 'ASO', produto: 'ASO', quantidade: 2 }], estoque);
    expect(res.ok).toBe(true);
  });

  it('permite quando solicitar menor que o estoque', () => {
    const estoque = criarMapaEstoqueDisponivel([{ codigo: 'ASO', nome: 'ASO', qtdDisponivel: 2 }]);
    const res = validarLimiteSolicitacao([{ codigo: 'ASO', produto: 'ASO', quantidade: 1 }], estoque);
    expect(res.ok).toBe(true);
  });

  it('bloqueia quando solicitar maior que o estoque', () => {
    const estoque = criarMapaEstoqueDisponivel([{ codigo: 'ASO', nome: 'ASO', qtdDisponivel: 2 }]);
    const res = validarLimiteSolicitacao([{ codigo: 'ASO', produto: 'ASO', quantidade: 3 }], estoque);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toContain('excede o disponível');
  });
});

