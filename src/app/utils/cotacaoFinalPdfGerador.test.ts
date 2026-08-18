import { describe, expect, it } from 'vitest';
import { gerarPdfCotacaoFinalSelecionada } from './cotacaoFinalPdfGerador';

const itemSelecionado = {
  id: 'item-1',
  nomeProduto: 'Seringa descartavel 10ml',
  grupo: 'Geral',
  fabricante: 'Fornecedor A',
  quantidade: '12',
  unidade: 'UN',
  valorUnitario: '5,50',
  desconto: '0',
  valorTotal: '66,00',
  selecionado: true,
};

describe('gerarPdfCotacaoFinalSelecionada', () => {
  it('gera um PDF valido com os itens informados', async () => {
    const result = await gerarPdfCotacaoFinalSelecionada({
      titulo: 'Cotacao Final Fornecedor A',
      fornecedorNome: 'Fornecedor A',
      preVisualizacaoNome: 'Subgrupo A',
      itens: [itemSelecionado],
      download: false,
    });

    expect(result.fileName).toBe('cotacao-final-fornecedor-a.pdf');
    expect(result.pdfDataUrl.startsWith('data:application/pdf;')).toBe(true);
    expect(result.pdfTamanhoBytes).toBeGreaterThan(0);
  });

  it('valida que ao menos um item foi selecionado', async () => {
    await expect(
      gerarPdfCotacaoFinalSelecionada({
        titulo: 'Cotacao final',
        fornecedorNome: 'Fornecedor A',
        preVisualizacaoNome: 'Subgrupo A',
        itens: [],
        download: false,
      }),
    ).rejects.toThrow(/ao menos um item/i);
  });
});
