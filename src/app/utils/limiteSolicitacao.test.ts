import { describe, expect, it } from 'vitest';
import { calcularSaldoRestante, criarMapaEstoqueDisponivel, validarLimiteSolicitacao } from './limiteSolicitacao';

describe('validarLimiteSolicitacao (front)', () => {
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

  it('calcula saldo restante após seleção', () => {
    const estoque = criarMapaEstoqueDisponivel([{ codigo: 'ASO', nome: 'ASO', qtdDisponivel: 2 }]);
    const restantes = calcularSaldoRestante(estoque, [{ codigo: 'ASO', produto: 'ASO', quantidade: 1 }]);
    expect(restantes.get('aso')).toBe(1);
  });

  it('zera o saldo quando a seleção consome tudo', () => {
    const estoque = criarMapaEstoqueDisponivel([{ codigo: 'ASO', nome: 'ASO', qtdDisponivel: 2 }]);
    const restantes = calcularSaldoRestante(estoque, [{ codigo: 'ASO', produto: 'ASO', quantidade: 2 }]);
    expect(restantes.get('aso')).toBe(0);
  });

  it('nunca deixa saldo negativo', () => {
    const estoque = criarMapaEstoqueDisponivel([{ codigo: 'ASO', nome: 'ASO', qtdDisponivel: 2 }]);
    const restantes = calcularSaldoRestante(estoque, [{ codigo: 'ASO', produto: 'ASO', quantidade: 999 }]);
    expect(restantes.get('aso')).toBe(0);
  });

  it('mantém saldos independentes para itens diferentes', () => {
    const estoque = criarMapaEstoqueDisponivel([
      { codigo: 'ASO', nome: 'ASO', qtdDisponivel: 2 },
      { codigo: 'LUV', nome: 'Luva', qtdDisponivel: 5 },
    ]);
    const restantes = calcularSaldoRestante(estoque, [{ codigo: 'ASO', produto: 'ASO', quantidade: 1 }]);
    expect(restantes.get('aso')).toBe(1);
    expect(restantes.get('luv')).toBe(5);
  });

  it('recalcula corretamente ao “remover do carrinho” (itens volta ao vazio)', () => {
    const estoque = criarMapaEstoqueDisponivel([{ codigo: 'ASO', nome: 'ASO', qtdDisponivel: 2 }]);
    const restantes1 = calcularSaldoRestante(estoque, [{ codigo: 'ASO', produto: 'ASO', quantidade: 1 }]);
    const restantes2 = calcularSaldoRestante(estoque, []);
    expect(restantes1.get('aso')).toBe(1);
    expect(restantes2.get('aso')).toBe(2);
  });
});
