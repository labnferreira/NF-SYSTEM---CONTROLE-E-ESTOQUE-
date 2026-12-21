import { describe, expect, it } from 'vitest';
import { EstoqueHistoricoEvento } from './estoqueHistoricoApi';
import {
  calcularResumoItemHistorico,
  calcularResumoMensalUnidadesEMatriz,
  extrairNomesItensHistorico,
} from './estoqueHistoricoResumoItem';

const eventosMock: EstoqueHistoricoEvento[] = [
  {
    id: '1',
    type: 'estoque_entrada_registrada',
    movimento: 'entrada',
    at: '2026-12-10T10:00:00.000Z',
    fornecedor: 'Fornecedor Alpha',
    actor: { name: 'Maria Silva' },
    itens: [{ nome: 'Luva Nitrílica M', quantidade: 100, lote: 'L10' }],
  },
  {
    id: '2',
    type: 'estoque_entrada_registrada',
    movimento: 'entrada',
    at: '2026-12-15T14:30:00.000Z',
    fornecedor: 'Fornecedor Beta',
    actor: { name: 'João Souza' },
    itens: [{ nome: 'Luva Nitrílica M', quantidade: 50, lote: 'L15' }],
  },
  {
    id: '3',
    type: 'movimentacao',
    movimento: 'saida',
    scope: 'matriz',
    unidadeSlug: 'asa-sul',
    at: '2026-12-16T09:00:00.000Z',
    actor: { name: 'Ana Costa' },
    itens: [{ nome: 'Luva Nitrílica M', quantidade: 20, lote: 'L10' }],
  },
  {
    id: '4',
    type: 'movimentacao',
    movimento: 'saida',
    scope: 'matriz',
    unidadeSlug: 'asa-sul',
    at: '2026-12-18T11:00:00.000Z',
    actor: { name: 'Carlos Lima' },
    itens: [{ nome: 'Luva Nitrílica M', quantidade: 15, lote: 'L15' }],
  },
  {
    id: '5',
    type: 'movimentacao',
    movimento: 'saida',
    scope: 'matriz',
    unidadeSlug: 'taguatinga',
    at: '2026-12-17T16:00:00.000Z',
    actor: { name: 'Ana Costa' },
    itens: [{ nome: 'Luva Nitrílica M', quantidade: 30 }],
  },
  {
    id: '6',
    type: 'estoque_entrada_registrada',
    movimento: 'entrada',
    at: '2026-12-12T08:00:00.000Z',
    itens: [{ nome: 'Álcool 70%', quantidade: 40 }],
  },
];

describe('estoqueHistoricoResumoItem', () => {
  it('extrai nomes únicos de itens ordenados em pt-BR', () => {
    const nomes = extrairNomesItensHistorico(eventosMock);
    expect(nomes).toEqual(['Álcool 70%', 'Luva Nitrílica M']);
  });

  it('calcula entradas, saídas e agrupamento por unidade corretamente', () => {
    const resumo = calcularResumoItemHistorico(eventosMock, 'Luva Nitrílica M');

    expect(resumo.totalEntradas).toBe(150);
    expect(resumo.quantidadeRegistrosEntrada).toBe(2);
    expect(resumo.ultimaEntrada).toBe('2026-12-15T14:30:00.000Z');
    expect(resumo.entradas).toHaveLength(2);

    expect(resumo.totalSaidas).toBe(65);
    expect(resumo.quantidadeRegistrosSaida).toBe(3);
    expect(resumo.ultimaSaida).toBe('2026-12-18T11:00:00.000Z');

    expect(resumo.saidasPorUnidade).toHaveLength(2);
    expect(resumo.saidasPorUnidade[0].unidadeNome).toBe('Asa Sul');
    expect(resumo.saidasPorUnidade[0].totalQuantidade).toBe(35);
    expect(resumo.saidasPorUnidade[0].numeroEnvios).toBe(2);
    expect(resumo.saidasPorUnidade[0].ultimaSaida).toBe('2026-12-18T11:00:00.000Z');
    expect(resumo.saidasPorUnidade[0].movimentacoes).toHaveLength(2);

    expect(resumo.saidasPorUnidade[1].unidadeNome).toBe('Taguatinga');
    expect(resumo.saidasPorUnidade[1].totalQuantidade).toBe(30);
    expect(resumo.saidasPorUnidade[1].numeroEnvios).toBe(1);
  });

  it('retorna resumo vazio quando termo é vazio', () => {
    const resumo = calcularResumoItemHistorico(eventosMock, '   ');
    expect(resumo.totalEntradas).toBe(0);
    expect(resumo.totalSaidas).toBe(0);
    expect(resumo.saidasPorUnidade).toHaveLength(0);
  });

  it('calcula resumo mensal por unidades e gastos na matriz', () => {
    const eventosComMatriz: EstoqueHistoricoEvento[] = [
      ...eventosMock,
      {
        id: '7',
        type: 'movimentacao',
        movimento: 'saida',
        scope: 'matriz',
        at: '2026-12-19T10:00:00.000Z',
        justificativa: 'Motivo: Consumo interno | Baixa: 1 produto(s) (12 unidades)',
        itens: [{ nome: 'Álcool 70%', quantidade: 12 }],
      },
      {
        id: '8',
        type: 'movimentacao',
        movimento: 'saida',
        scope: 'matriz',
        at: '2026-12-20T10:00:00.000Z',
        justificativa: 'Motivo: Envio para unidade | Baixa: 1 produto(s) (10 unidades) | Destino: Taguatinga',
        itens: [{ nome: 'Álcool 70%', quantidade: 10 }],
      },
    ];

    const resumo = calcularResumoMensalUnidadesEMatriz(eventosComMatriz);
    expect(resumo.totalGastoMatriz).toBe(12);
    expect(resumo.registrosMatriz).toBe(1);
    expect(resumo.itensGastosMatriz).toEqual([{ nome: 'Álcool 70%', quantidade: 12, registros: 1 }]);

    expect(resumo.totalEnviadoUnidades).toBe(75);
    expect(resumo.unidades).toHaveLength(2);
    expect(resumo.unidades[0].unidadeNome).toBe('Taguatinga');
    expect(resumo.unidades[0].totalQuantidade).toBe(40);
  });
});
