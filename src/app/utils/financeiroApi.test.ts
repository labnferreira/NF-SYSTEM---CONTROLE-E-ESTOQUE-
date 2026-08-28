import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  financeiroCriarRegraImportacao,
  financeiroExcluirRegraImportacao,
  financeiroListarCatalogos,
  financeiroListarRegrasImportacao,
  financeiroSalvarCatalogos,
} from './financeiroApi';
import { setSession } from './session';

const createJsonResponse = (body: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(body), {
    status: init?.status ?? 200,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  });

const createTextResponse = (body: string, init?: ResponseInit) =>
  new Response(body, {
    status: init?.status ?? 200,
    headers: init?.headers,
  });

describe('financeiroApi fallback local', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    setSession({
      role: 'gestor',
      nome: 'Gestor Teste',
      email: 'gestor@lab.com',
      matrizSlug: 'matriz-teste',
      matrizCodigo: '1234',
    });
  });

  it('mantém exclusões de catálogo quando o PUT remoto retorna 404', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(createTextResponse('404 Not Found', { status: 404 }))
      .mockResolvedValueOnce(createTextResponse('404 Not Found', { status: 404 }))
      .mockResolvedValueOnce(
        createJsonResponse({
          custo: ['Categoria antiga'],
          fonte_financeira: [],
          unidade: ['Unidade remota'],
          tipo: [],
          forma_pagamento: [],
        }),
      );

    await expect(
      financeiroSalvarCatalogos({
        custo: ['Categoria antiga', 'Categoria mantida'],
        fonte_financeira: [],
        unidade: [],
        tipo: [],
        forma_pagamento: [],
      }),
    ).resolves.toEqual({
      custo: ['Categoria antiga', 'Categoria mantida'],
      fonte_financeira: [],
      unidade: [],
      tipo: [],
      forma_pagamento: [],
    });

    await expect(
      financeiroSalvarCatalogos({
        custo: ['Categoria mantida'],
        fonte_financeira: [],
        unidade: [],
        tipo: [],
        forma_pagamento: [],
      }),
    ).resolves.toEqual({
      custo: ['Categoria mantida'],
      fonte_financeira: [],
      unidade: [],
      tipo: [],
      forma_pagamento: [],
    });

    await expect(financeiroListarCatalogos()).resolves.toEqual({
      custo: ['Categoria mantida'],
      fonte_financeira: [],
      unidade: ['Unidade remota'],
      tipo: [],
      forma_pagamento: [],
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('mantém exclusões de regras quando o backend remoto só suporta leitura parcial', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(createTextResponse('404 Not Found', { status: 404 }))
      .mockResolvedValueOnce(createTextResponse('404 Not Found', { status: 404 }))
      .mockResolvedValueOnce(
        createJsonResponse([
          {
            id: 'regra-remota-antiga',
            palavra_chave: 'Uber',
            custo: 'Transporte',
            created_at: '2026-07-15T19:00:00.000Z',
            updated_at: '2026-07-15T19:00:00.000Z',
          },
        ]),
      );

    const regra = await financeiroCriarRegraImportacao({
      palavra_chave: 'Uber',
      custo: 'Transporte',
      fonte_financeira: null,
      unidade: null,
      tipo: null,
      forma_pagamento: null,
    });

    await expect(financeiroExcluirRegraImportacao(regra.id)).resolves.toEqual({ deleted: 1 });
    await expect(financeiroListarRegrasImportacao()).resolves.toEqual([]);

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('extrai dados financeiros de texto com heurística local (data, valor, forma de pagamento, vencimento)', async () => {
    const { inferirDadosFinanceirosDeTexto } = await import('./financeiroApi');
    const texto = `
      Comprovante de Pagamento PIX
      Data da transação: 15/08/2026
      Valor: R$ 450,80
      Vencimento: 20/08/2026
      Fornecedor: Kalunga Papelaria LTDA
    `;
    const resultado = inferirDadosFinanceirosDeTexto(texto, 'comprovante-kalunga.pdf');
    expect(resultado.data_transacao).toBe('2026-08-15');
    expect(resultado.valor).toBe(450.8);
    expect(resultado.forma_pagamento).toBe('PIX');
    expect(resultado.vencimento).toBe('2026-08-20');
    expect(resultado.competencia).toBe('2026-08');
  });

  it('processa ingestão de arquivo de texto TXT sem erro', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const { financeiroIngestArquivo } = await import('./financeiroApi');
    const file = new File(
      ['Pagamento de boleto Energia Eletrica 10/08/2026 R$ 1.250,00'],
      'fatura_energia.txt',
      { type: 'text/plain' },
    );
    const resultado = await financeiroIngestArquivo(file);
    expect(resultado.data_transacao).toBe('2026-08-10');
    expect(resultado.valor).toBe(1250);
    expect(resultado.forma_pagamento).toBe('Boleto');
  });
});
