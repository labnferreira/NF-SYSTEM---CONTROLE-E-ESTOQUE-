import { describe, expect, it, vi } from 'vitest';
import { getDocument } from 'pdfjs-dist';

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: {},
  getDocument: vi.fn(),
}));

vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({
  default: 'mock-pdf-worker',
}));

import { combinarResultadosCotacaoFinal, extrairItensCotacaoDoPdf } from './cotacaoFinalPdfParser';

describe('combinarResultadosCotacaoFinal', () => {
  it('mantem itens complementares nao casados e enriquece os itens duplicados', () => {
    const itensIa = [
      {
        id: 'ia-1',
        nomeProduto: 'Seringa descartavel 10ml',
        fabricante: '',
        quantidade: '12',
        unidade: 'UN',
        valorUnitario: '5,50',
        desconto: '',
        valorTotal: '',
        selecionado: true,
      },
    ];

    const itensLocais = [
      {
        id: 'local-1',
        nomeProduto: 'Seringa descartavel 10ml',
        fabricante: 'Fornecedor A',
        quantidade: '12',
        unidade: 'UN',
        valorUnitario: '5,50',
        desconto: '0,00 %',
        valorTotal: '66,00',
        selecionado: true,
      },
      {
        id: 'local-2',
        nomeProduto: 'Agulha hipodermica 25x7',
        fabricante: 'Fornecedor B',
        quantidade: '20',
        unidade: 'CX',
        valorUnitario: '12,40',
        desconto: '',
        valorTotal: '248,00',
        selecionado: true,
      },
    ];

    const resultado = combinarResultadosCotacaoFinal(itensIa, itensLocais);

    expect(resultado).toHaveLength(2);
    expect(resultado[0]).toMatchObject({
      nomeProduto: 'Seringa descartavel 10ml',
      fabricante: 'Fornecedor A',
      quantidade: '12',
      unidade: 'UN',
      valorUnitario: '5,50',
      desconto: '0,00 %',
      valorTotal: '66,00',
    });
    expect(resultado[1]).toMatchObject({
      nomeProduto: 'Agulha hipodermica 25x7',
      fabricante: 'Fornecedor B',
      quantidade: '20',
      unidade: 'CX',
      valorUnitario: '12,40',
      valorTotal: '248,00',
    });
  });

  it('nao adiciona itens extras da IA quando a leitura local ja encontrou as linhas reais do PDF', () => {
    const itensLocais = [
      {
        id: 'local-1',
        nomeProduto: 'Seringa descartavel 10ml',
        fabricante: '',
        grupo: '',
        quantidade: '12',
        unidade: 'UN',
        valorUnitario: '5,50',
        desconto: '',
        valorTotal: '66,00',
        selecionado: true,
      },
    ];

    const itensIa = [
      {
        id: 'ia-1',
        nomeProduto: 'Seringa descartavel 10ml',
        fabricante: 'Fornecedor A',
        grupo: '',
        quantidade: '12',
        unidade: 'UN',
        valorUnitario: '5,50',
        desconto: '0,00 %',
        valorTotal: '66,00',
        selecionado: true,
      },
      {
        id: 'ia-2',
        nomeProduto: 'Linha inventada pela IA',
        fabricante: '',
        grupo: '',
        quantidade: '99',
        unidade: 'UN',
        valorUnitario: '1,00',
        desconto: '',
        valorTotal: '99,00',
        selecionado: true,
      },
    ];

    const resultado = combinarResultadosCotacaoFinal(itensLocais, itensIa, {
      preservarComplementaresNaoCasados: false,
    });

    expect(resultado).toHaveLength(1);
    expect(resultado[0]).toMatchObject({
      nomeProduto: 'Seringa descartavel 10ml',
      fabricante: 'Fornecedor A',
      quantidade: '12',
      unidade: 'UN',
      valorUnitario: '5,50',
      desconto: '0,00 %',
      valorTotal: '66,00',
    });
  });

  it('remove um dos itens quando houver duplicacao com descricao equivalente', () => {
    const itens = [
      {
        id: 'item-1',
        nomeProduto: 'HCV RAPID TEST - C/20 CASSETES',
        fabricante: '',
        grupo: '',
        quantidade: '2,00',
        unidade: 'KIT',
        valorUnitario: '47,2500',
        desconto: '',
        valorTotal: '94,50',
        selecionado: true,
      },
      {
        id: 'item-2',
        nomeProduto: 'HCV RAPID TEST C/20 CASSETES',
        fabricante: 'BIOCON',
        grupo: '',
        quantidade: '2,00',
        unidade: 'KIT',
        valorUnitario: '47,2500',
        desconto: '',
        valorTotal: '94,50',
        selecionado: true,
      },
    ];

    const resultado = combinarResultadosCotacaoFinal(itens, []);

    expect(resultado).toHaveLength(1);
    expect(resultado[0]).toMatchObject({
      nomeProduto: 'HCV RAPID TEST C/20 CASSETES',
      fabricante: 'BIOCON',
      quantidade: '2,00',
      unidade: 'KIT',
      valorUnitario: '47,2500',
      valorTotal: '94,50',
    });
  });
});

describe('extrairItensCotacaoDoPdf', () => {
  it('interpreta corretamente layouts onde "Descrição dos Produtos" equivale a nome do produto', async () => {
    vi.mocked(getDocument).mockReturnValue({
      promise: Promise.resolve({
        numPages: 1,
        getPage: async () => ({
          getTextContent: async () => ({
            items: [
              { str: 'Item', transform: [0, 0, 0, 0, 5, 100] },
              { str: 'Quantidade', transform: [0, 0, 0, 0, 30, 100] },
              { str: 'Und.', transform: [0, 0, 0, 0, 60, 100] },
              { str: 'Codigo', transform: [0, 0, 0, 0, 82, 100] },
              { str: 'Descrição dos Produtos', transform: [0, 0, 0, 0, 110, 100] },
              { str: 'Preço Unitário', transform: [0, 0, 0, 0, 230, 100] },
              { str: 'Preço Total', transform: [0, 0, 0, 0, 290, 100] },
              { str: '% IPI', transform: [0, 0, 0, 0, 340, 100] },
              { str: '0002', transform: [0, 0, 0, 0, 5, 90] },
              { str: '3,00', transform: [0, 0, 0, 0, 30, 90] },
              { str: 'KIT', transform: [0, 0, 0, 0, 60, 90] },
              { str: 'HCG25-T100', transform: [0, 0, 0, 0, 82, 90] },
              { str: 'hCG RAPID TEST 25 mUI - S&U C/100 - BIOCON', transform: [0, 0, 0, 0, 110, 90] },
              { str: '52,5000', transform: [0, 0, 0, 0, 230, 90] },
              { str: '157,50', transform: [0, 0, 0, 0, 290, 90] },
              { str: '0,00', transform: [0, 0, 0, 0, 340, 90] },
              { str: '0005', transform: [0, 0, 0, 0, 5, 80] },
              { str: '2,00', transform: [0, 0, 0, 0, 30, 80] },
              { str: 'KIT', transform: [0, 0, 0, 0, 60, 80] },
              { str: 'IRGM-D20', transform: [0, 0, 0, 0, 82, 80] },
              { str: 'RUBEOLA IGG/IGM RAPID TEST - C/20 - BIOCON', transform: [0, 0, 0, 0, 110, 80] },
              { str: '136,5000', transform: [0, 0, 0, 0, 230, 80] },
              { str: '273,00', transform: [0, 0, 0, 0, 290, 80] },
              { str: '0,00', transform: [0, 0, 0, 0, 340, 80] },
            ],
          }),
        }),
      }),
    } as never);

    const file = {
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    } as File;
    const itens = await extrairItensCotacaoDoPdf(file);
    expect(itens).toHaveLength(2);
    expect(itens[0]).toMatchObject({
      nomeProduto: 'hCG RAPID TEST 25 mUI - S&U C/100 - BIOCON',
      fabricante: 'BIOCON',
      quantidade: '3,00',
      unidade: 'KIT',
      valorUnitario: '52,5000',
      valorTotal: '157,50',
    });
    expect(itens[1]).toMatchObject({
      nomeProduto: 'RUBEOLA IGG/IGM RAPID TEST - C/20 - BIOCON',
      fabricante: 'BIOCON',
      quantidade: '2,00',
      unidade: 'KIT',
      valorUnitario: '136,5000',
      valorTotal: '273,00',
    });
  });
});
