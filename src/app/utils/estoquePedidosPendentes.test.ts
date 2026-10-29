import { beforeEach, describe, expect, it } from 'vitest';
import type { CotacaoSubgrupo } from '../types/cotacao';
import {
  cadastrarCotacaoPdfBiblioteca,
  confirmarPedidoRealizadoBiblioteca,
  listarCotacaoPdfBiblioteca,
} from './cotacaoPdfBiblioteca';
import {
  listarPedidosRecebimentoPendentes,
  marcarPedidoRecebimentoFinalizado,
} from './estoquePedidosPendentes';
import { setSession } from './session';

const criarSubgrupo = (): CotacaoSubgrupo => ({
  id: 'sub-teste-1',
  nome: 'Materiais Laboratório',
  grupos: [
    {
      id: 'grp-luva',
      nome: 'Luva Procedimento P',
      descricao: 'Luvas de látex',
      estoqueMinimo: 50,
      totalAtual: 10,
      quantidadeSolicitada: 100,
      unidade: 'CX',
      itensRelacionados: 2,
      status: 'baixo',
    },
    {
      id: 'grp-tubo',
      nome: 'Tubo EDTA 4ml',
      descricao: 'Tubos a vácuo roxo',
      estoqueMinimo: 200,
      totalAtual: 30,
      quantidadeSolicitada: 500,
      unidade: 'UN',
      itensRelacionados: 1,
      status: 'baixo',
    },
  ],
});

describe('estoquePedidosPendentes - Integração com Cotações com Pedido Realizado', () => {
  beforeEach(() => {
    localStorage.clear();
    setSession({
      userId: 'usr-1',
      nome: 'Comprador Matriz',
      email: 'compras@matriz.com',
      matrizCodigo: 'MATRIZ-01',
    } as any);
  });

  it('exibe pedidos marcados como pedido_realizado da biblioteca no select de pedidos vinculados', async () => {
    // 1. Cadastra uma cotação na biblioteca
    const [preview] = await cadastrarCotacaoPdfBiblioteca([criarSubgrupo()], {
      reservarNumeros: async () => ['045'],
    });

    // Inicialmente não tem pedido realizado, não deve listar como pedido pendente
    let pedidos = listarPedidosRecebimentoPendentes();
    expect(pedidos.find((p) => p.id === preview.id)).toBeUndefined();

    // 2. Confirma o pedido como realizado em /cotacao/pdfs
    confirmarPedidoRealizadoBiblioteca(preview.id);

    // 3. Agora deve aparecer em listarPedidosRecebimentoPendentes para o select "Selecione o pedido"
    pedidos = listarPedidosRecebimentoPendentes();
    const pedidoVinculado = pedidos.find((p) => p.id === preview.id || p.cotacaoPdfId === preview.id);

    expect(pedidoVinculado).toBeDefined();
    expect(pedidoVinculado?.status).toBe('pendente');
    expect(pedidoVinculado?.nome).toContain('045');
    expect(pedidoVinculado?.itensEsperados).toHaveLength(2);
    expect(pedidoVinculado?.itensEsperados[0]?.nomeProduto).toBe('Luva Procedimento P');
    expect(pedidoVinculado?.itensEsperados[0]?.quantidade).toBe('100');
    expect(pedidoVinculado?.itensEsperados[1]?.nomeProduto).toBe('Tubo EDTA 4ml');
    expect(pedidoVinculado?.itensEsperados[1]?.quantidade).toBe('500');
  });

  it('ao finalizar o pedido no recebimento da entrada, atualiza o status na biblioteca para pedido_recebido', async () => {
    const [preview] = await cadastrarCotacaoPdfBiblioteca([criarSubgrupo()], {
      reservarNumeros: async () => ['046'],
    });

    confirmarPedidoRealizadoBiblioteca(preview.id);

    // Finaliza o pedido no recebimento do estoque (conferência concluída)
    marcarPedidoRecebimentoFinalizado(preview.id);

    // Status no estoque agora é finalizado
    const pedidos = listarPedidosRecebimentoPendentes();
    const pedidoEstoque = pedidos.find((p) => p.id === preview.id);
    expect(pedidoEstoque?.status).toBe('finalizado');

    // E o status na biblioteca de cotações passou para pedido_recebido
    const cots = listarCotacaoPdfBiblioteca();
    const cotAtualizada = cots.find((c) => c.id === preview.id);
    expect(cotAtualizada?.status).toBe('pedido_recebido');
  });
});
