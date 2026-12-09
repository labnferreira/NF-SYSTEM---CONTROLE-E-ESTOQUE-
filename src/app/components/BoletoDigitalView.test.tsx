import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { BoletoDigitalView } from './BoletoDigitalView';
import type { ContaPagarItem } from '../types/contasPagar';

vi.mock('./PdfCanvasViewer', () => ({
  PdfCanvasViewer: ({ url, onDocumentLoaded }: { url: string; onDocumentLoaded?: (doc: any) => void }) => {
    React.useEffect(() => {
      const mockPdf = (globalThis as any).__MOCK_PDF_DOC_BOLETO__;
      if (mockPdf && onDocumentLoaded) {
        onDocumentLoaded(mockPdf);
      }
    }, [url]);
    return <div data-testid="pdf-canvas-mock">{url}</div>;
  },
}));

const contaMock: ContaPagarItem = {
  id: 'cp-1',
  matrizId: 'matriz-padrao',
  unidadeId: 'u-matriz',
  unidadeNome: 'Matriz',
  tipoConta: 'Energia Elétrica',
  mesCompetencia: '12',
  anoCompetencia: '2026',
  dataVencimento: '2026-12-09',
  dataEmissao: '2026-12-01',
  valor: 450.5,
  status: 'PENDENTE',
  arquivoConta: {
    nome: 'boleto_energia.pdf',
    url: 'https://supabase.example.com/storage/v1/object/public/boletos/boleto_energia.pdf',
  },
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
};

describe('BoletoDigitalView - Compartilhar para app do banco', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
    delete (globalThis as any).__MOCK_PDF_DOC_BOLETO__;
    vi.restoreAllMocks();
  });

  it('renderiza o botão Compartilhar ao lado de Copiar R$ e envia o arquivo via Web Share API preservando nome e MIME type', async () => {
    let resolverFetch!: (resp: any) => void;
    const fetchPromise = new Promise((resolve) => {
      resolverFetch = resolve;
    });
    global.fetch = vi.fn().mockReturnValue(fetchPromise) as any;

    const canShareMock = vi.fn().mockReturnValue(true);
    const shareMock = vi.fn().mockResolvedValue(undefined);

    Object.defineProperty(navigator, 'canShare', {
      value: canShareMock,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(navigator, 'share', {
      value: shareMock,
      configurable: true,
      writable: true,
    });

    render(
      <BoletoDigitalView
        conta={contaMock}
        nomeArquivo="boleto_energia.pdf"
        urlOriginal={contaMock.arquivoConta.url}
      />
    );

    const btnCopiar = screen.getByRole('button', { name: /Copiar R\$\s*450,50/i });
    const btnCompartilhar = screen.getByRole('button', { name: /Compartilhar/i });
    expect(btnCopiar).toBeInTheDocument();
    expect(btnCompartilhar).toBeInTheDocument();

    // Estão lado a lado no mesmo container grid de 2 colunas
    expect(btnCopiar.parentElement).toBe(btnCompartilhar.parentElement);
    expect(btnCopiar.parentElement?.className).toContain('grid-cols-2');

    // Clica para compartilhar -> entra no estado "Abrindo..."
    fireEvent.click(btnCompartilhar);
    expect(await screen.findByText('Abrindo...')).toBeInTheDocument();
    expect(btnCompartilhar).toBeDisabled();

    // Resolve o download do PDF
    const fakeBlob = new Blob(['%PDF-1.4 boleto'], { type: 'application/pdf' });
    resolverFetch({
      ok: true,
      blob: async () => fakeBlob,
    });

    await waitFor(() => {
      expect(canShareMock).toHaveBeenCalledTimes(1);
      expect(shareMock).toHaveBeenCalledTimes(1);
    });

    const payloadCompartilhado = shareMock.mock.calls[0][0];
    expect(payloadCompartilhado.title).toBe('Boleto - Energia Elétrica');
    expect(payloadCompartilhado.files).toHaveLength(1);
    const arquivoEnviado: File = payloadCompartilhado.files[0];
    expect(arquivoEnviado).toBeInstanceOf(File);
    expect(arquivoEnviado.name).toBe('boleto_energia.pdf');
    expect(arquivoEnviado.type).toBe('application/pdf');

    // Volta ao estado normal após concluir
    await waitFor(() => {
      expect(screen.getByText('Compartilhar')).toBeInTheDocument();
      expect(btnCompartilhar).toBeEnabled();
    });
  });

  it('infere corretamente o MIME type de imagem quando o blob vem genérico e trata cancelamento (AbortError) sem erro', async () => {
    const fakeBlob = new Blob(['fake-img-bytes'], { type: 'application/octet-stream' });
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => fakeBlob,
    }) as any;

    const canShareMock = vi.fn().mockReturnValue(true);
    const abortErr = Object.assign(new Error('User cancelled'), { name: 'AbortError' });
    const shareMock = vi.fn().mockRejectedValue(abortErr);

    Object.defineProperty(navigator, 'canShare', { value: canShareMock, configurable: true, writable: true });
    Object.defineProperty(navigator, 'share', { value: shareMock, configurable: true, writable: true });

    render(
      <BoletoDigitalView
        conta={contaMock}
        nomeArquivo="boleto_foto.png"
        urlOriginal="https://supabase.example.com/boleto_foto.png"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Compartilhar/i }));

    await waitFor(() => {
      expect(shareMock).toHaveBeenCalledTimes(1);
    });

    const arquivoEnviado: File = shareMock.mock.calls[0][0].files[0];
    expect(arquivoEnviado.type).toBe('image/png');
    expect(arquivoEnviado.name).toBe('boleto_foto.png');

    // Não deve exibir mensagem de erro ao cancelar
    expect(screen.queryByText(/Não foi possível compartilhar/i)).not.toBeInTheDocument();
  });

  it('usa fallback de download com aviso quando o navegador não suporta Web Share de arquivos', async () => {
    const fakeBlob = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => fakeBlob,
    }) as any;

    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true, writable: true });
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true, writable: true });

    const createObjectURLMock = vi.fn().mockReturnValue('blob:mock-url');
    const revokeObjectURLMock = vi.fn();
    URL.createObjectURL = createObjectURLMock;
    URL.revokeObjectURL = revokeObjectURLMock;

    render(
      <BoletoDigitalView
        conta={contaMock}
        nomeArquivo="boleto_energia.pdf"
        urlOriginal={contaMock.arquivoConta.url}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Compartilhar/i }));

    expect(
      await screen.findByText(/Compartilhamento direto indisponível neste navegador/i)
    ).toBeInTheDocument();
    expect(createObjectURLMock).toHaveBeenCalled();
  });

  it('extrai automaticamente o código do boleto do PDF, exibe Copiar Código e copia os 47 dígitos limpos', async () => {
    const linhaLimpa = '23793381286000000003000000004008184340000004990';
    // Monta linha válida via cálculo do utilitário para o mock do PDF
    const { calcularModulo10 } = await import('../utils/boletoLinhaDigitavel');
    const c1 = '237933812';
    const c2 = '6000000003';
    const c3 = '0000000400';
    const codigoValido = `${c1}${calcularModulo10(c1)}${c2}${calcularModulo10(c2)}${c3}${calcularModulo10(c3)}184340000004990`;

    (globalThis as any).__MOCK_PDF_DOC_BOLETO__ = {
      numPages: 1,
      getPage: async () => ({
        getTextContent: async () => ({
          items: [{ str: `Linha digitável: ${codigoValido}`, transform: [1, 0, 0, 1, 10, 700] }],
        }),
      }),
    };

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
      writable: true,
    });

    const onSalvarLinhaMock = vi.fn();

    render(
      <BoletoDigitalView
        conta={contaMock}
        nomeArquivo="boleto_energia.pdf"
        urlOriginal={contaMock.arquivoConta.url}
        onSalvarLinhaDigitavel={onSalvarLinhaMock}
      />
    );

    const btnCopiarCodigo = await screen.findByRole('button', { name: /Copiar Código/i });
    expect(btnCopiarCodigo).toBeInTheDocument();

    // Deve persistir automaticamente a linha extraída na conta
    await waitFor(() => {
      expect(onSalvarLinhaMock).toHaveBeenCalledWith('cp-1', codigoValido, true);
    });

    // Ao clicar em Copiar Código, copia os dígitos limpos prontos para o banco
    fireEvent.click(btnCopiarCodigo);
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(codigoValido);
      expect(screen.getByText('✓ Código copiado!')).toBeInTheDocument();
    });
    expect(linhaLimpa.length).toBe(47);
  });
});
