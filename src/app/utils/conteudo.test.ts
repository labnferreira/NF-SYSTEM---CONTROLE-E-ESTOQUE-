import { describe, expect, it } from 'vitest';
import {
  calcularTotalMlBruto,
  calcularTotalConsolidadoItens,
  calcularTotalItemConsolidado,
  calcularTotalPorApresentacao,
  inferirQtdPorApresentacaoXml,
  isApresentacaoUnitariaDireta,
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
  it('para apresentacoes unitarias (UN, FR, AMP, FA, TB, SER, PC/PÇ) nao faz multiplicacao e mantem a quantidade direta', () => {
    expect(calcularTotalItemConsolidado(10, 10, 'UN', 'UN')).toBe(10);
    expect(calcularTotalItemConsolidado(10, 10, 'UN', 'FR')).toBe(10);
    expect(calcularTotalItemConsolidado(50, 50, 'UN', 'AMP')).toBe(50);
    expect(calcularTotalItemConsolidado(20, 20, 'UN', 'FA')).toBe(20);
    expect(calcularTotalItemConsolidado(25, 25, 'UN', 'TB')).toBe(25);
    expect(calcularTotalItemConsolidado(100, 100, 'UN', 'SER')).toBe(100);
    expect(calcularTotalItemConsolidado(5, 5, 'UN', 'PC')).toBe(5);
    expect(calcularTotalItemConsolidado(4, 4, 'UN', 'PÇ')).toBe(4);
  });

  it('para embalagens coletivas (ex: CX, PCT) calcula quantidade × qtdPorApresentacao', () => {
    expect(calcularTotalItemConsolidado(2, 50, 'UN', 'CX')).toBe(100);
    expect(calcularTotalItemConsolidado(3, 10, 'UN', 'PCT')).toBe(30);
    expect(calcularTotalItemConsolidado(2, '5,5', 'UN', 'CX')).toBe(11);
  });

  it('ML: calcula quantidade × qtdPorApresentacao mesmo se for frasco', () => {
    expect(calcularTotalItemConsolidado(3, 10, 'ML', 'FR')).toBe(30);
    expect(calcularTotalItemConsolidado(2, 500, 'ML', 'FR')).toBe(1000);
  });

  it('retorna 0 quando o item nao tem dados validos', () => {
    expect(calcularTotalItemConsolidado(0, 10, 'UN', 'CX')).toBe(0);
    expect(calcularTotalItemConsolidado(2, 0, 'UN', 'CX')).toBe(0);
    expect(calcularTotalItemConsolidado(2, 'abc', 'UN', 'CX')).toBe(0);
    expect(calcularTotalItemConsolidado(2, 0, 'ML', 'FR')).toBe(0);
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

describe('isApresentacaoUnitariaDireta', () => {
  it('reconhece todas as apresentações unitárias especificadas', () => {
    expect(isApresentacaoUnitariaDireta('UN')).toBe(true);
    expect(isApresentacaoUnitariaDireta('unidade')).toBe(true);
    expect(isApresentacaoUnitariaDireta('FR')).toBe(true);
    expect(isApresentacaoUnitariaDireta('frasco')).toBe(true);
    expect(isApresentacaoUnitariaDireta('AMP')).toBe(true);
    expect(isApresentacaoUnitariaDireta('ampola')).toBe(true);
    expect(isApresentacaoUnitariaDireta('FA')).toBe(true);
    expect(isApresentacaoUnitariaDireta('frasco-ampola')).toBe(true);
    expect(isApresentacaoUnitariaDireta('TB')).toBe(true);
    expect(isApresentacaoUnitariaDireta('tubo')).toBe(true);
    expect(isApresentacaoUnitariaDireta('SER')).toBe(true);
    expect(isApresentacaoUnitariaDireta('seringa')).toBe(true);
    expect(isApresentacaoUnitariaDireta('PC')).toBe(true);
    expect(isApresentacaoUnitariaDireta('PÇ')).toBe(true);
    expect(isApresentacaoUnitariaDireta('peça')).toBe(true);
  });

  it('retorna false para embalagens coletivas como CX, PCT, RL', () => {
    expect(isApresentacaoUnitariaDireta('CX')).toBe(false);
    expect(isApresentacaoUnitariaDireta('PCT')).toBe(false);
    expect(isApresentacaoUnitariaDireta('RL')).toBe(false);
  });
});

describe('inferirQtdPorApresentacaoXml', () => {
  it('preenche qtdPorApresentacao com a mesma quantidade e unidadesPorConteudo como UN para itens unitarios', () => {
    expect(inferirQtdPorApresentacaoXml('UN', 10)).toEqual({
      qtdPorApresentacao: 10,
      unidadesPorConteudo: 'UN',
    });
    expect(inferirQtdPorApresentacaoXml('FR', 5)).toEqual({
      qtdPorApresentacao: 5,
      unidadesPorConteudo: 'UN',
    });
    expect(inferirQtdPorApresentacaoXml('AMP', 50)).toEqual({
      qtdPorApresentacao: 50,
      unidadesPorConteudo: 'UN',
    });
    expect(inferirQtdPorApresentacaoXml('FA', 20)).toEqual({
      qtdPorApresentacao: 20,
      unidadesPorConteudo: 'UN',
    });
    expect(inferirQtdPorApresentacaoXml('TB', 12)).toEqual({
      qtdPorApresentacao: 12,
      unidadesPorConteudo: 'UN',
    });
    expect(inferirQtdPorApresentacaoXml('SER', 100)).toEqual({
      qtdPorApresentacao: 100,
      unidadesPorConteudo: 'UN',
    });
    expect(inferirQtdPorApresentacaoXml('PC', 8)).toEqual({
      qtdPorApresentacao: 8,
      unidadesPorConteudo: 'UN',
    });
    expect(inferirQtdPorApresentacaoXml('PÇ', 4)).toEqual({
      qtdPorApresentacao: 4,
      unidadesPorConteudo: 'UN',
    });
  });

  it('retorna objeto vazio para embalagens coletivas', () => {
    expect(inferirQtdPorApresentacaoXml('CX', 2)).toEqual({});
    expect(inferirQtdPorApresentacaoXml('PCT', 5)).toEqual({});
  });
});
