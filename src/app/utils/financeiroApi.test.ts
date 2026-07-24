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
});
