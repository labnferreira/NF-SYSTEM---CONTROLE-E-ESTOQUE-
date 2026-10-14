import { describe, it, expect, vi, beforeEach } from 'vitest';
import { extrairItensComIA, extrairFabricanteEQtdUnitComIA } from './PdfAiExtractor';
import * as supabaseResilience from '../../utils/supabaseResilience';

vi.mock('../../utils/supabaseResilience', () => ({
  fetchSupabaseJson: vi.fn(),
}));

describe('PdfAiExtractor via Backend Seguro', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('deve retornar falha se texto bruto estiver vazio em extrairItensComIA', async () => {
    const res = await extrairItensComIA('');
    expect(res.sucesso).toBe(false);
    expect(res.itens).toHaveLength(0);
    expect(res.mensagem).toContain('Texto bruto não fornecido');
  });

  it('deve chamar /ai/pdf-extract com tipo itens e retornar lista parseada', async () => {
    const mockProdutos = [
      {
        codigo: '101',
        nomeProduto: 'AGULHA HIPODERMICA 23G',
        fabricante: 'MEDIX',
        quantidade: '10',
        unidade: 'CX',
        valorUnitario: '15,00',
        valorTotal: '150,00',
      },
    ];

    vi.mocked(supabaseResilience.fetchSupabaseJson).mockResolvedValueOnce({
      data: {
        sucesso: true,
        itens: mockProdutos,
        mensagem: 'Itens extraídos com sucesso',
      },
    } as any);

    const res = await extrairItensComIA('Texto qualquer de PDF de cotação');

    expect(supabaseResilience.fetchSupabaseJson).toHaveBeenCalledWith(
      '/ai/pdf-extract',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          tipo: 'itens',
          textoBruto: 'Texto qualquer de PDF de cotação',
        }),
      }),
      expect.objectContaining({ retries: 2, includeJsonContentType: true })
    );

    expect(res.sucesso).toBe(true);
    expect(res.itens).toEqual(mockProdutos);
    expect(res.mensagem).toBe('Itens extraídos com sucesso');
  });

  it('deve tratar exceção de rede do backend em extrairItensComIA', async () => {
    vi.mocked(supabaseResilience.fetchSupabaseJson).mockRejectedValueOnce(
      new Error('Falha de conexão com Edge Function')
    );

    const res = await extrairItensComIA('Texto de PDF');
    expect(res.sucesso).toBe(false);
    expect(res.itens).toHaveLength(0);
    expect(res.mensagem).toContain('Falha de conexão com Edge Function');
  });

  it('deve retornar sucesso com lista vazia se nenhum produto for passado para apoio', async () => {
    const res = await extrairFabricanteEQtdUnitComIA([], 'Texto de PDF');
    expect(res.sucesso).toBe(true);
    expect(res.itens).toHaveLength(0);
    expect(supabaseResilience.fetchSupabaseJson).not.toHaveBeenCalled();
  });

  it('deve chamar /ai/pdf-extract com tipo apoio e dados de produtos', async () => {
    const mockApoio = [
      {
        nomeProdutoOriginal: 'DIPIRONA 500MG',
        fabricante: 'MEDLEY',
        unidadeConteudo: 'CX C/100',
      },
    ];

    vi.mocked(supabaseResilience.fetchSupabaseJson).mockResolvedValueOnce({
      data: {
        sucesso: true,
        itens: mockApoio,
        mensagem: 'Apoio gerado com sucesso',
      },
    } as any);

    const res = await extrairFabricanteEQtdUnitComIA(
      [{ nomeProduto: 'DIPIRONA 500MG', codigo: '55' }],
      'Texto de PDF'
    );

    expect(supabaseResilience.fetchSupabaseJson).toHaveBeenCalledWith(
      '/ai/pdf-extract',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          tipo: 'apoio',
          textoBruto: 'Texto de PDF',
          produtos: [{ nomeProduto: 'DIPIRONA 500MG', codigo: '55' }],
        }),
      }),
      expect.anything()
    );

    expect(res.sucesso).toBe(true);
    expect(res.itens).toEqual(mockApoio);
  });
});
