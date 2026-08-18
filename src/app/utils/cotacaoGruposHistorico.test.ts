import { describe, expect, it } from 'vitest';
import type { CotacaoFinalPdfItem, CotacaoPdfBibliotecaItem } from '../types/cotacao';
import { listarCotacoesFinaisPorGrupo } from './cotacaoGruposHistorico';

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
});
