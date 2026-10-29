import { describe, expect, it } from 'vitest';
import type { CotacaoFinalPdfItem, CotacaoPdfBibliotecaItem } from '../types/cotacao';
import { listarCotacoesFinaisPorGrupo, listarCotacoesHistorico } from './cotacaoGruposHistorico';

const preVisualizacoes: CotacaoPdfBibliotecaItem[] = [
  {
    id: 'preview-1',
    nome: 'Subgrupo cirurgico',
    subgrupo: {
      id: 'subgrupo-1',
      nome: 'Subgrupo cirurgico',
      grupos: [
        {
          id: 'grupo-1',
          nome: 'Luvas',
          descricao: 'Grupo de luvas',
          estoqueMinimo: 10,
          totalAtual: 2,
          unidade: 'UN',
          itensRelacionados: 3,
          status: 'baixo',
        },
        {
          id: 'grupo-2',
          nome: 'Mascaras',
          descricao: 'Grupo de mascaras',
          estoqueMinimo: 20,
          totalAtual: 5,
          unidade: 'UN',
          itensRelacionados: 4,
          status: 'baixo',
        },
      ],
    },
    config: {
      titulo: 'Cotacao',
      numeroCotacao: '001',
      rodapeEsquerdo: 'MATRIZ',
      rodapeDireito: '001',
      observacoes: '',
      nomeArquivoPrefixo: 'cotacao',
      mostrarDataGeracao: false,
      mostrarDescricao: true,
      mostrarEstoqueAtual: false,
      mostrarEstoqueMinimo: false,
      mostrarItensVinculados: false,
      mostrarObservacoes: false,
    },
    status: 'retorno_recebido',
    createdAt: '2026-07-08T12:00:00.000Z',
    updatedAt: '2026-07-08T12:30:00.000Z',
    cotacaoFinalVinculada: null,
  },
];

const cotacoesFinais: CotacaoFinalPdfItem[] = [
  {
    id: 'final-1',
    nome: 'Cotacao final - fornecedor A',
    fornecedorId: 'for-1',
    fornecedorNome: 'Fornecedor A',
    cotacaoPdfId: 'preview-1',
    cotacaoPdfNome: 'Subgrupo cirurgico',
    origemPdfSlotId: null,
    origemPdfSlotNome: null,
    itensCotados: [],
    itensSelecionados: [
      {
        id: 'item-1',
        nomeProduto: 'Luva',
        grupo: 'Luvas',
        fabricante: 'Marca A',
        quantidade: '10',
        unidade: 'CX',
        unidadeConteudo: '50',
        valorUnitario: '12,00',
        desconto: '0',
        valorTotal: '120,00',
        selecionado: true,
      },
    ],
    observacoes: '',
    status: 'finalizada',
    valorTotalSelecionado: '120,00',
    pdfNomeArquivo: 'original.pdf',
    pdfDataUrl: 'data:application/pdf;base64,original',
    pdfTamanhoBytes: 1000,
    pdfCompiladoNomeArquivo: 'final.pdf',
    pdfCompiladoDataUrl: 'data:application/pdf;base64,final',
    pdfCompiladoTamanhoBytes: 2000,
    createdAt: '2026-07-08T15:00:00.000Z',
    updatedAt: '2026-07-08T15:00:00.000Z',
  },
];

describe('listarCotacoesFinaisPorGrupo', () => {
  it('carrega a lista organizada usando apenas os itens selecionados do grupo correspondente', () => {
    const grupos = listarCotacoesFinaisPorGrupo(preVisualizacoes, cotacoesFinais);

    expect(grupos).toHaveLength(1);
    expect(grupos[0]?.grupoNome).toBe('Luvas');
    expect(grupos[0]?.cotacoes).toHaveLength(1);
    expect(grupos[0]?.cotacoes[0]?.nome).toBe('Cotacao final - fornecedor A');
    expect(grupos[0]?.cotacoes[0]?.valorTotal).toBe('120,00');
    expect(grupos[0]?.cotacoes[0]?.itensSelecionados).toBe(1);
    expect(grupos[0]?.cotacoes[0]?.itens[0]).toMatchObject({
      nomeProduto: 'Luva',
      valorUnitario: '12,00',
      valorPorUnidade: '0,24',
      valorTotal: '120,00',
    });
  });

  it('mantem no historico itens selecionados sem grupo vinculado', () => {
    const grupos = listarCotacoesFinaisPorGrupo(preVisualizacoes, [
      {
        ...cotacoesFinais[0],
        id: 'final-sem-grupo',
        itensSelecionados: [
          {
            id: 'item-sem-grupo',
            nomeProduto: 'Produto sem grupo',
            grupo: '',
            fabricante: 'Marca B',
            quantidade: '2',
            unidade: 'UN',
            unidadeConteudo: '',
            valorUnitario: '15,00',
            desconto: '0',
            valorTotal: '30,00',
            selecionado: true,
          },
        ],
        valorTotalSelecionado: '30,00',
      },
    ]);

    expect(grupos).toHaveLength(1);
    expect(grupos[0]?.grupoNome).toBe('Sem grupo vinculado');
    expect(grupos[0]?.cotacoes[0]?.valorTotal).toBe('30,00');
    expect(grupos[0]?.cotacoes[0]?.itens[0]).toMatchObject({
      nomeProduto: 'Produto sem grupo',
      valorUnitario: '15,00',
      valorTotal: '30,00',
    });
  });

  it('inclui cotacoes da biblioteca marcadas como pedido_realizado no historico de grupos', () => {
    const previewPedidoRealizado: CotacaoPdfBibliotecaItem = {
      ...preVisualizacoes[0],
      id: 'preview-realizada-1',
      nome: 'Cotacao Pedido Feito',
      status: 'pedido_realizado',
      pedidoRealizadoEm: '2026-07-09T10:00:00.000Z',
      pedidoRealizadoPor: 'Gestor Matriz',
    };

    const grupos = listarCotacoesFinaisPorGrupo([previewPedidoRealizado], []);

    expect(grupos).toHaveLength(2);
    expect(grupos[0]?.grupoNome).toBe('Luvas');
    expect(grupos[0]?.cotacoes).toHaveLength(1);
    expect(grupos[0]?.cotacoes[0]?.nome).toBe('Cotacao Pedido Feito');
    expect(grupos[0]?.cotacoes[0]?.status).toBe('pedido_realizado');
    expect(grupos[0]?.cotacoes[0]?.fornecedorNome).toBe('Gestor Matriz');
    expect(grupos[1]?.grupoNome).toBe('Mascaras');
  });
});

describe('listarCotacoesHistorico', () => {
  it('retorna cotações integrais com seus itens no histórico, sem desmembrar em grupos', () => {
    const previewPedidoRealizado: CotacaoPdfBibliotecaItem = {
      ...preVisualizacoes[0],
      id: 'preview-realizada-1',
      nome: 'Cotação Cirúrgica 001',
      status: 'pedido_realizado',
      pedidoRealizadoEm: '2026-07-09T10:00:00.000Z',
      pedidoRealizadoPor: 'Gestor Matriz',
      subgrupo: {
        id: 'sub-1',
        nome: 'Subgrupo cirurgico',
        grupos: [
          {
            id: 'item-1',
            nome: 'Luva Cirúrgica',
            descricao: 'Luvas estéreis',
            estoqueMinimo: 10,
            totalAtual: 5,
            quantidadeSolicitada: 50,
            unidade: 'CX',
            itensRelacionados: 1,
            status: 'normal',
          },
          {
            id: 'item-2',
            nome: 'Máscara N95',
            descricao: 'Máscara PFF2',
            estoqueMinimo: 20,
            totalAtual: 10,
            quantidadeSolicitada: 100,
            unidade: 'UN',
            itensRelacionados: 1,
            status: 'normal',
          },
        ],
      },
    };

    const historico = listarCotacoesHistorico([previewPedidoRealizado], []);

    // Deve retornar 1 cotação única, contendo os 2 itens internamente
    expect(historico).toHaveLength(1);
    expect(historico[0]?.nome).toBe('Cotação Cirúrgica 001');
    expect(historico[0]?.numeroCotacao).toBe('001');
    expect(historico[0]?.status).toBe('pedido_realizado');
    expect(historico[0]?.responsavelNome).toBe('Gestor Matriz');
    expect(historico[0]?.totalItens).toBe(2);
    expect(historico[0]?.itens).toHaveLength(2);
    expect(historico[0]?.itens[0]?.nomeProduto).toBe('Luva Cirúrgica');
    expect(historico[0]?.itens[0]?.quantidade).toBe('50');
    expect(historico[0]?.itens[1]?.nomeProduto).toBe('Máscara N95');
    expect(historico[0]?.itens[1]?.quantidade).toBe('100');
  });

  it('inclui cotações finalizadas com valores calculados e itens detalhados', () => {
    const historico = listarCotacoesHistorico(preVisualizacoes, cotacoesFinais);

    expect(historico).toHaveLength(1);
    expect(historico[0]?.nome).toBe('Cotacao final - fornecedor A');
    expect(historico[0]?.fornecedorNome).toBe('Fornecedor A');
    expect(historico[0]?.valorTotal).toBe('120,00');
    expect(historico[0]?.status).toBe('finalizada');
    expect(historico[0]?.totalItens).toBe(1);
    expect(historico[0]?.itens[0]).toMatchObject({
      nomeProduto: 'Luva',
      quantidade: '10',
      unidade: 'CX',
      valorUnitario: '12,00',
      valorPorUnidade: '0,24',
      valorTotal: '120,00',
    });
  });
});
