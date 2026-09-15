import { describe, it, expect } from 'vitest';
import { normalizarItensHistorico } from './estoqueHistoricoApi';

describe('estoqueHistoricoApi - normalizarItensHistorico', () => {
  it('retorna array vazio para undefined, null ou string vazia', () => {
    expect(normalizarItensHistorico(undefined)).toEqual([]);
    expect(normalizarItensHistorico(null)).toEqual([]);
    expect(normalizarItensHistorico('')).toEqual([]);
    expect(normalizarItensHistorico('   ')).toEqual([]);
  });

  it('converte string avulsa em item com nome', () => {
    const res = normalizarItensHistorico('Seringa 10ml');
    expect(res).toEqual([{ nome: 'Seringa 10ml' }]);
  });

  it('faz parse com sucesso de string JSON com array de itens', () => {
    const json = JSON.stringify([
      { nome: 'Álcool 70%', codigo: 'ALC70', quantidade: 5 },
      { nome: 'Luva Látex', lote: 'L123' },
    ]);
    const res = normalizarItensHistorico(json);
    expect(res.length).toBe(2);
    expect(res[0].nome).toBe('Álcool 70%');
    expect(res[0].codigo).toBe('ALC70');
    expect(res[0].quantidade).toBe(5);
    expect(res[1].nome).toBe('Luva Látex');
    expect(res[1].lote).toBe('L123');
  });

  it('suporta objetos com índices numéricos ou dicionário', () => {
    const obj = {
      0: { nome: 'Agulha Descartável', codigo: 'AGU01' },
      1: { nome: 'Tubo EDTA', codigo: 'EDTA02' },
    };
    const res = normalizarItensHistorico(obj);
    expect(res.length).toBe(2);
    expect(res[0].nome).toBe('Agulha Descartável');
    expect(res[1].nome).toBe('Tubo EDTA');
  });

  it('suporta array contendo elementos mistos e valores nulos sem lançar exceção', () => {
    const arr = [
      null,
      undefined,
      { nome: 'Reagente Glicose', codigo: 'GLIC', quantidade: 10 },
      'Item Descrito em Texto',
      12345,
    ];
    const res = normalizarItensHistorico(arr);
    expect(res.length).toBe(3);
    expect(res[0].nome).toBe('Reagente Glicose');
    expect(res[1].nome).toBe('Item Descrito em Texto');
    expect(res[2].nome).toBe('12345');
  });

  it('garante que a busca com .map nunca quebre, mesmo com payload malformado', () => {
    const eventos = [
      { itens: undefined },
      { itens: null },
      { itens: 'Não sou um array' },
      { itens: '{ "0": { "nome": "Tubo" } }' },
      { itens: [{ nome: 'Reagente' }] },
      { itens: 123 },
    ];

    const termo = 'tubo';
    const resultados = eventos.filter((ev) => {
      const itensValidos = normalizarItensHistorico(ev.itens);
      const itensConcat = itensValidos
        .map((i) => `${i.nome || ''} ${i.codigo || ''}`)
        .join(' ')
        .toLowerCase();
      return itensConcat.includes(termo);
    });

    expect(resultados.length).toBe(1);
    expect(resultados[0].itens).toBe('{ "0": { "nome": "Tubo" } }');
  });
});
