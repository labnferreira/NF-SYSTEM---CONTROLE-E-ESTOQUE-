import { describe, expect, it } from 'vitest';
import type { EstoqueHistoricoEvento } from './estoqueHistoricoApi';
import {
  construirChaveItemReconciliacao,
  construirMarcadorReconciliacao,
  contarDivergenciasEventoHistorico,
  diagnosticarItensEventoHistorico,
  mapearDivergenciasPorEvento,
} from './estoqueReconciliacao';

describe('estoqueReconciliacao', () => {
  const produtosEstoque = [
    {
      id: '304_0023__08837g0805__30_09_2027',
      codigo: '304.0023',
      nome: 'TP - TEMPO DE PROTOMBINA 10X5,0ML - Lote:08837G0805',
      qtdDisponivel: 0,
      unidade: 'CX',
      lote: '08837G0805',
      validade: '30/09/2027',
    },
    {
      id: '304_0024__08929b0813__31_10_2027',
      codigo: '304.0024',
      nome: 'TTPA - TEMPO DE TROMBOPLASTINA PARCIAL ATIVADA - Lote:08929B0813',
      qtdDisponivel: 1,
      unidade: 'CX',
      lote: '08929B0813',
      validade: '31/10/2027',
    },
  ];

  it('detecta divergência quando entrada registrada no histórico está com saldo menor (ex.: 3 CX -> 0 CX) sem saída posterior', () => {
    const evento: EstoqueHistoricoEvento = {
      id: 'ev-1',
      type: 'estoque_entrada_registrada',
      at: '2026-12-10T12:57:00.000Z',
      itens: [
        { codigo: '304.0023', nome: 'TP - TEMPO DE PROTOMBINA', quantidade: 3, unidade: 'CX', lote: '08837G0805', validade: '30/09/2027' },
        { codigo: '304.0024', nome: 'TTPA - TEMPO DE TROMBOPLASTINA PARCIAL ATIVADA', quantidade: 1, unidade: 'CX', lote: '08929B0813', validade: '31/10/2027' },
      ],
    };

    const diag = diagnosticarItensEventoHistorico(evento, produtosEstoque, [evento]);
    expect(diag).toHaveLength(2);
    expect(diag[0].status).toBe('divergente');
    expect(diag[0].acaoSugerida).toEqual({
      operacao: 'entrada',
      quantidade: 3,
      label: 'Reaplicar (+3)',
    });
    expect(diag[1].status).toBe('ok');
    expect(contarDivergenciasEventoHistorico(evento, produtosEstoque, [evento])).toBe(1);
  });

  it('não gera falso positivo se houve saída posterior que explica o saldo menor', () => {
    const entrada: EstoqueHistoricoEvento = {
      id: 'ev-1',
      type: 'estoque_entrada_registrada',
      at: '2026-12-10T10:00:00.000Z',
      itens: [{ codigo: '304.0023', nome: 'TP - TEMPO DE PROTOMBINA', quantidade: 3, unidade: 'CX', lote: '08837G0805' }],
    };
    const saidaPosterior: EstoqueHistoricoEvento = {
      id: 'ev-2',
      type: 'estoque_movimentacao_registrada',
      movimento: 'saida',
      at: '2026-12-10T11:00:00.000Z',
      itens: [{ codigo: '304.0023', nome: 'TP - TEMPO DE PROTOMBINA', quantidade: 3, unidade: 'CX', lote: '08837G0805', quantidadeAnterior: 3, quantidadeAtual: 0 }],
    };

    const diag = diagnosticarItensEventoHistorico(entrada, produtosEstoque, [entrada, saidaPosterior]);
    expect(diag[0].status).toBe('ok');
  });

  it('detecta divergência quando saída não abateu o saldo (saldo atual igual ao saldo anterior)', () => {
    const estoque = [{ id: 'p-1', codigo: 'LUV-1', nome: 'Luvas M', qtdDisponivel: 15, unidade: 'CX', lote: 'L1' }];
    const saida: EstoqueHistoricoEvento = {
      id: 'ev-saida-1',
      type: 'estoque_movimentacao_registrada',
      movimento: 'saida',
      at: '2026-12-10T12:00:00.000Z',
      itens: [{ id: 'p-1', codigo: 'LUV-1', nome: 'Luvas M', quantidade: 5, unidade: 'CX', lote: 'L1', quantidadeAnterior: 15, quantidadeAtual: 10 }],
    };

    const diag = diagnosticarItensEventoHistorico(saida, estoque, [saida]);
    expect(diag[0].status).toBe('divergente');
    expect(diag[0].acaoSugerida).toEqual({
      operacao: 'saida',
      quantidade: 5,
      label: 'Reaplicar (-5)',
    });
  });

  it('marca item como já reconciliado quando há evento posterior com o marcador de reconciliação', () => {
    const item = { codigo: '304.0023', nome: 'TP - TEMPO DE PROTOMBINA', quantidade: 3, unidade: 'CX', lote: '08837G0805', validade: '30/09/2027' };
    const evento: EstoqueHistoricoEvento = {
      id: 'ev-1',
      type: 'estoque_entrada_registrada',
      at: '2026-12-10T12:57:00.000Z',
      itens: [item],
    };
    const itemKey = construirChaveItemReconciliacao(item, 0);
    const reconciliacao: EstoqueHistoricoEvento = {
      id: 'ev-rec-1',
      type: 'estoque_movimentacao_registrada',
      movimento: 'ajuste',
      at: '2026-12-10T13:10:00.000Z',
      justificativa: `Reconciliação pelo histórico ${construirMarcadorReconciliacao('ev-1', itemKey)}`,
      itens: [item],
    };

    const diag = diagnosticarItensEventoHistorico(evento, produtosEstoque, [evento, reconciliacao]);
    expect(diag[0].status).toBe('reconciliado');
    expect(diag[0].jaReconciliado).toBe(true);
    expect(contarDivergenciasEventoHistorico(evento, produtosEstoque, [evento, reconciliacao])).toBe(0);
    expect(mapearDivergenciasPorEvento([evento, reconciliacao], produtosEstoque).get('ev-1')).toBeUndefined();
  });

  it('mapearDivergenciasPorEvento calcula em lote resultados idênticos para entrada e saída divergentes', () => {
    const entrada: EstoqueHistoricoEvento = {
      id: 'ev-batch-1',
      type: 'estoque_entrada_registrada',
      at: '2026-12-10T12:57:00.000Z',
      itens: [
        { codigo: '304.0023', nome: 'TP - TEMPO DE PROTOMBINA', quantidade: 3, unidade: 'CX', lote: '08837G0805' },
      ],
    };
    const mapa = mapearDivergenciasPorEvento([entrada], produtosEstoque);
    expect(mapa.get('ev-batch-1')).toBe(1);
  });

  it('não marca entrada antiga como divergente quando o item saiu e foi excluído/zerado ou alterado em dias seguintes', () => {
    const entradaAntiga: EstoqueHistoricoEvento = {
      id: 'ev-antiga-1',
      type: 'estoque_entrada_registrada',
      at: '2026-12-20T10:00:00.000Z',
      itens: [
        { id: 'item-antigo-1', codigo: 'ANT-1', nome: 'ANTI A', quantidade: 2, unidade: 'UN', lote: '00' },
        { id: 'item-antigo-2', codigo: 'ANT-2', nome: 'ANTI B', quantidade: 2, unidade: 'UN', lote: '00' },
      ],
    };
    const saidaDiaSeguinte: EstoqueHistoricoEvento = {
      id: 'ev-seg-1',
      type: 'estoque_movimentacao_registrada',
      movimento: 'saida',
      at: '2026-12-22T14:00:00.000Z',
      itens: [
        { codigo: 'ANT-1', nome: 'ANTI A', quantidade: 2, unidade: 'UN', lote: '00', quantidadeAnterior: 2, quantidadeAtual: 0 },
      ],
    };
    const exclusaoDiaSeguinte: EstoqueHistoricoEvento = {
      id: 'ev-excl-1',
      type: 'estoque_produto_excluido',
      at: '2026-12-23T09:00:00.000Z',
      produtoId: 'item-antigo-2',
      itens: [
        { id: 'item-antigo-2', codigo: 'ANT-2', nome: 'ANTI B', quantidade: 0, unidade: 'UN', lote: '00' },
      ],
    };

    const eventos = [entradaAntiga, saidaDiaSeguinte, exclusaoDiaSeguinte];
    // Nenhum dos dois itens existe mais no estoque atual (foram zerados/excluídos nos dias seguintes)
    const estoqueAtualVazio: typeof produtosEstoque = [];

    const diag = diagnosticarItensEventoHistorico(entradaAntiga, estoqueAtualVazio, eventos);
    expect(diag[0].status).toBe('ok');
    expect(diag[1].status).toBe('ok');
    expect(contarDivergenciasEventoHistorico(entradaAntiga, estoqueAtualVazio, eventos)).toBe(0);
    expect(mapearDivergenciasPorEvento(eventos, estoqueAtualVazio).get('ev-antiga-1')).toBeUndefined();
  });

  it('não marca saída antiga como divergente quando houve nova entrada ou inventário nos dias seguintes', () => {
    const estoqueAtual = [
      { id: 'p-1', codigo: 'LUV-1', nome: 'Luvas M', qtdDisponivel: 15, unidade: 'CX', lote: 'L1' },
    ];
    const saidaAntiga: EstoqueHistoricoEvento = {
      id: 'ev-saida-antiga',
      type: 'estoque_movimentacao_registrada',
      movimento: 'saida',
      at: '2026-12-20T12:00:00.000Z',
      itens: [{ id: 'p-1', codigo: 'LUV-1', nome: 'Luvas M', quantidade: 5, unidade: 'CX', lote: 'L1', quantidadeAnterior: 15, quantidadeAtual: 10 }],
    };
    const entradaPosterior: EstoqueHistoricoEvento = {
      id: 'ev-entrada-posterior',
      type: 'estoque_entrada_registrada',
      at: '2026-12-22T08:00:00.000Z',
      itens: [{ id: 'p-1', codigo: 'LUV-1', nome: 'Luvas M', quantidade: 5, unidade: 'CX', lote: 'L1' }],
    };

    const eventos = [saidaAntiga, entradaPosterior];
    expect(diagnosticarItensEventoHistorico(saidaAntiga, estoqueAtual, eventos)[0].status).toBe('ok');
    expect(mapearDivergenciasPorEvento(eventos, estoqueAtual).get('ev-saida-antiga')).toBeUndefined();
  });

  it('nunca marca movimentação confirmada e reafirmada no servidor (verificadoServidor) como divergente mesmo se o saldo mudar depois', () => {
    const estoqueAtualVazio: typeof produtosEstoque = [];
    const estoqueAtualSemBaixa = [
      { id: 'p-1', codigo: 'ANT-2', nome: 'ANTI B', qtdDisponivel: 10, unidade: 'CX', lote: 'L1' },
    ];

    const entradaVerificada: EstoqueHistoricoEvento = {
      id: 'ev-verif-ent',
      type: 'estoque_entrada_registrada',
      verificadoServidor: true,
      at: '2026-12-30T10:00:00.000Z',
      itens: [
        { id: 'p-x', codigo: 'ANT-1', nome: 'ANTI A', quantidade: 2, unidade: 'UN', lote: '00', quantidadeAnterior: 0, quantidadeAtual: 2, verificadoServidor: true },
      ],
    };

    const saidaVerificada: EstoqueHistoricoEvento = {
      id: 'ev-verif-sai',
      type: 'estoque_movimentacao_registrada',
      movimento: 'saida',
      verificadoServidor: true,
      at: '2026-12-30T10:05:00.000Z',
      itens: [
        { id: 'p-1', codigo: 'ANT-2', nome: 'ANTI B', quantidade: 2, unidade: 'CX', lote: 'L1', quantidadeAnterior: 10, quantidadeAtual: 8, verificadoServidor: true },
      ],
    };

    expect(diagnosticarItensEventoHistorico(entradaVerificada, estoqueAtualVazio, [entradaVerificada])[0].status).toBe('ok');
    expect(mapearDivergenciasPorEvento([entradaVerificada], estoqueAtualVazio).get('ev-verif-ent')).toBeUndefined();

    expect(diagnosticarItensEventoHistorico(saidaVerificada, estoqueAtualSemBaixa, [saidaVerificada])[0].status).toBe('ok');
    expect(mapearDivergenciasPorEvento([saidaVerificada], estoqueAtualSemBaixa).get('ev-verif-sai')).toBeUndefined();
  });

  it('reconhece edição de código/lote via idAnterior/codigoAnterior/loteAnterior evitando falsa divergência na entrada anterior', () => {
    const entradaOriginal: EstoqueHistoricoEvento = {
      id: 'ev-ent-edit',
      type: 'estoque_entrada_registrada',
      at: '2026-12-28T10:00:00.000Z',
      itens: [{ id: 'old-id', codigo: 'COD-OLD', nome: 'REAGENTE X', quantidade: 4, unidade: 'CX', lote: 'L-OLD' }],
    };
    const edicaoLotePosterior: EstoqueHistoricoEvento = {
      id: 'ev-edit-lote',
      type: 'estoque_lote_atualizado',
      origem: 'edicao_lote',
      at: '2026-12-29T10:00:00.000Z',
      itens: [{ id: 'new-id', idAnterior: 'old-id', codigo: 'COD-NEW', codigoAnterior: 'COD-OLD', nome: 'REAGENTE X', quantidade: 4, unidade: 'CX', lote: 'L-NEW', loteAnterior: 'L-OLD' }],
    };

    const estoqueRenomeado = [{ id: 'new-id', codigo: 'COD-NEW', nome: 'REAGENTE X', qtdDisponivel: 0, unidade: 'CX', lote: 'L-NEW' }];
    const eventos = [entradaOriginal, edicaoLotePosterior];
    expect(diagnosticarItensEventoHistorico(entradaOriginal, estoqueRenomeado, eventos)[0].status).toBe('ok');
    expect(mapearDivergenciasPorEvento(eventos, estoqueRenomeado).get('ev-ent-edit')).toBeUndefined();
  });
});
