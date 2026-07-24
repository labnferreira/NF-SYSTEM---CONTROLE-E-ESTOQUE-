import { describe, expect, it } from 'vitest';
import {
  calcularTotalMlBruto,
  calcularTotalConsolidadoItens,
  calcularTotalItemConsolidado,
  calcularTotalPorApresentacao,
  normalizarQtdPorApresentacao,
  normalizarUnidadeConteudo,
} from './conteudo';

describe('calcularTotalPorApresentacao', () => {
  it('calcula quantidade × qtdPorApresentacao', () => {
    expect(calcularTotalPorApresentacao(2, 100)).toBe(200);
  });

  it('retorna 0 se faltarem valores', () => {
    expect(calcularTotalPorApresentacao(0, 10)).toBe(0);
    expect(calcularTotalPorApresentacao(5, 0)).toBe(0);
    expect(calcularTotalPorApresentacao(5, undefined)).toBe(0);
  });
});

describe('normalizarQtdPorApresentacao', () => {
  it('retorna o valor numérico quando válido', () => {
    expect(normalizarQtdPorApresentacao(24)).toBe(24);
    expect(normalizarQtdPorApresentacao('12')).toBe(12);
    expect(normalizarQtdPorApresentacao('10,5')).toBe(10.5);
  });

  it('retorna 0 para valores nulos, inválidos ou negativos', () => {
    expect(normalizarQtdPorApresentacao(undefined)).toBe(0);
    expect(normalizarQtdPorApresentacao(null)).toBe(0);
    expect(normalizarQtdPorApresentacao('abc')).toBe(0);
    expect(normalizarQtdPorApresentacao(-3)).toBe(0);
    expect(normalizarQtdPorApresentacao(0)).toBe(0);
  });
});

describe('calcularTotalItemConsolidado', () => {
  it('UN: calcula o total individual a partir de quantidade e qtdPorApresentacao', () => {
    expect(calcularTotalItemConsolidado(3, 10, 'UN')).toBe(30);
    expect(calcularTotalItemConsolidado(2, '5,5', 'UN')).toBe(11);
  });

  it('ML: também calcula quantidade × qtdPorApresentacao', () => {
    expect(calcularTotalItemConsolidado(3, 10, 'ML')).toBe(30);
    expect(calcularTotalItemConsolidado(2, 500, 'ML')).toBe(1000);
  });

  it('retorna 0 quando o item nao tem dados validos', () => {
    expect(calcularTotalItemConsolidado(0, 10, 'UN')).toBe(0);
    expect(calcularTotalItemConsolidado(2, 0, 'UN')).toBe(0);
    expect(calcularTotalItemConsolidado(2, 'abc', 'UN')).toBe(0);
    expect(calcularTotalItemConsolidado(2, 0, 'ML')).toBe(0);
  });
});

describe('normalizarUnidadeConteudo', () => {
  it('normaliza UN e ML', () => {
    expect(normalizarUnidadeConteudo('unidade')).toBe('UN');
    expect(normalizarUnidadeConteudo('UN')).toBe('UN');
    expect(normalizarUnidadeConteudo('ml')).toBe('ML');
  });
});

describe('calcularTotalConsolidadoItens', () => {
  it('soma os totais individuais de todos os itens', () => {
    expect(
      calcularTotalConsolidadoItens([
        { quantidade: 2, qtdPorApresentacao: 10, unidadesPorConteudo: 'UN' },
        { quantidade: 1, qtdPorApresentacao: 5, unidadesPorConteudo: 'ML' },
        { quantidade: 3, qtdPorApresentacao: '2', unidadesPorConteudo: 'UN' },
      ])
    ).toBe(31);
  });
});

describe('calcularTotalMlBruto', () => {
  it('soma dois itens de 500ml e mostra 1000ml', () => {
    expect(
      calcularTotalMlBruto([
        { qtdPorApresentacao: 500, unidadesPorConteudo: 'ML' },
        { qtdPorApresentacao: 500, unidadesPorConteudo: 'ML' },
      ])
    ).toBe(1000);
  });

  it('1L + 500ml: soma só o que é ML', () => {
    expect(
      calcularTotalMlBruto([
        { qtdPorApresentacao: 1, unidadesPorConteudo: 'UN' },
        { qtdPorApresentacao: 500, unidadesPorConteudo: 'ML' },
      ])
    ).toBe(500);
  });

  it('estoque vazio de itens ML: retorna 0', () => {
    expect(calcularTotalMlBruto([])).toBe(0);
  });
});
