import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./requestAuth', () => ({
  buildAuthHeaders: () => ({
    'x-user-role': 'gestor',
    'x-matriz-slug': 'matriz-central',
  }),
}));

import {
  atualizarMinhaSenha,
  buscarContextoMinhaMatriz,
  buscarMinhaMatrizConfiguracao,
  salvarMinhaMatrizConfiguracao,
} from './matrizConfiguracoesApi';

const fetchMock = vi.fn();

describe('matrizConfiguracoesApi', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });

  it('busca a configuração da matriz autenticada', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          matriz: {
            id: '1',
            slug: 'matriz-central',
            codigo: '0001',
            nome: 'Laboratório NF',
            cidade: 'Cuiabá',
            cnpj: '123',
            gestorNome: 'Rafael',
            gestorEmail: 'rafael@lab.com',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const result = await buscarMinhaMatrizConfiguracao();

    expect(result.nome).toBe('Laboratório NF');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://sqeeplhawcucvtyjrdew.supabase.co/functions/v1/make-server-6f68749b/matriz/me',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: expect.stringContaining('Bearer '),
          'x-user-role': 'gestor',
          'x-matriz-slug': 'matriz-central',
        }),
      }),
    );
  });

  it('busca o contexto resumido da matriz', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          matriz: {
            slug: 'matriz-central',
            codigo: '0001',
            nome: 'Laboratório NF',
            gestorNome: 'Rafael',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await expect(buscarContextoMinhaMatriz()).resolves.toEqual({
      slug: 'matriz-central',
      codigo: '0001',
      nome: 'Laboratório NF',
      gestorNome: 'Rafael',
    });
  });

  it('salva a configuração da matriz com payload json', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          matriz: {
            id: '1',
            slug: 'matriz-central',
            codigo: '0001',
            nome: 'Laboratório NF Atualizado',
            cidade: 'Cuiabá',
            cnpj: '123',
            gestorNome: 'Rafael',
            gestorEmail: 'rafael@lab.com',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await salvarMinhaMatrizConfiguracao({
      nome: 'Laboratório NF Atualizado',
      cidade: 'Cuiabá',
      cnpj: '123',
      gestorNome: 'Rafael',
      organizationalLevels: ['Gestão'],
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://sqeeplhawcucvtyjrdew.supabase.co/functions/v1/make-server-6f68749b/matriz/me',
      expect.objectContaining({
        method: 'PUT',
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({
          nome: 'Laboratório NF Atualizado',
          cidade: 'Cuiabá',
          cnpj: '123',
          gestorNome: 'Rafael',
          organizationalLevels: ['Gestão'],
        }),
      }),
    );
  });

  it('retorna o resultado da atualização de senha', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(
      atualizarMinhaSenha({
        senhaAtual: 'Atual@123',
        novaSenha: 'Nova@123',
      }),
    ).resolves.toEqual({ ok: true });
  });

  it('propaga erro json vindo da api', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Acesso não autorizado' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(buscarMinhaMatrizConfiguracao()).rejects.toThrow('Acesso não autorizado');
  });

  it('propaga erro textual quando a resposta não é json', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('Falha textual', {
        status: 500,
        headers: { 'Content-Type': 'text/plain' },
      }),
    );

    await expect(buscarContextoMinhaMatriz()).rejects.toThrow('Falha textual');
  });
});
