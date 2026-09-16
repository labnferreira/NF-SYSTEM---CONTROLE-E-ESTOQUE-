import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import EstoqueCentral from './EstoqueCentral';
import * as supabaseResilience from '../utils/supabaseResilience';
import * as unidadesApi from '../utils/unidadesApi';

vi.mock('../utils/supabaseResilience', () => ({
  fetchSupabaseJson: vi.fn(),
  isTransientSupabaseError: vi.fn(() => false),
  pingSupabaseHealth: vi.fn(() => Promise.resolve(true)),
}));

vi.mock('../utils/unidadesApi', () => ({
  listarUnidades: vi.fn(),
}));

vi.mock('../utils/session', () => ({
  getSession: () => ({
    token: 'fake-token',
    role: 'gestor',
    name: 'Gestor Teste',
    email: 'gestor@lab.com',
    matrizSlug: 'matriz-teste',
  }),
}));

describe('EstoqueCentral - Edição de Classificação e Propagação Global', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    vi.mocked(unidadesApi.listarUnidades).mockResolvedValue([]);

    // Pre-popula estoque de unidade no localStorage para testar propagação
    localStorage.setItem(
      'estoque-unidade-unidade-1-produtos',
      JSON.stringify([
        {
          id: 'prod-u1',
          codigo: 'TUB-001',
          nome: 'Tubo de Coleta EDTA',
          classificacao: 'Tubos',
          qtdDisponivel: 15,
        },
      ]),
    );

    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === '/produtos') {
        return {
          data: {
            produtos: [
              {
                id: 'prod-1',
                codigo: 'TUB-001',
                nome: 'Tubo de Coleta EDTA',
                categoria: 'Coleta e Laboratório',
                classificacao: 'Tubos',
                qtdDisponivel: 50,
                qtdReservada: 0,
                unidade: 'UN',
                lote: 'LOTE123',
                validade: '2027-12-31',
              },
            ],
            permissions: { canManageStock: true },
          },
        };
      }
      if (path === '/estoque-configuracoes') {
        if (init?.method === 'PUT') {
          const body = JSON.parse(String(init.body || '{}'));
          return {
            data: {
              configuracao: {
                itens: body.itens || [],
                grupos: body.grupos || [],
                classificacoes: body.classificacoes || [],
                updatedAt: new Date().toISOString(),
              },
              permissions: { canManageStock: true },
            },
          };
        }
        return {
          data: {
            configuracao: {
              itens: [],
              grupos: [],
              classificacoes: ['Tubos', 'Reagentes'],
              updatedAt: '2026-08-20T10:00:00Z',
            },
            permissions: { canManageStock: true },
          },
        };
      }
      if (path.startsWith('/estoque-historico')) {
        return { data: { historico: [] } };
      }
      if (path === '/produtos/lote') {
        return { data: { ok: true } };
      }
      return { data: {} };
    });
  });

  it('ao editar uma classificação na aba de configurações, propaga a alteração para os produtos cadastrados e storage', async () => {
    render(
      <MemoryRouter initialEntries={['/estoque-central?aba=configuracoes']}>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    // Localiza o heading da classificação "Tubos"
    const headingTubos = await screen.findByRole('heading', { name: 'Tubos' });
    expect(headingTubos).toBeInTheDocument();

    const cardTubos = headingTubos.closest('.rounded-2xl') as HTMLElement;
    expect(cardTubos).toBeInTheDocument();

    // Clica no botão Editar
    const btnEditar = within(cardTubos).getByRole('button', { name: 'Editar' });
    fireEvent.click(btnEditar);

    // Modal de edição abre
    expect(await screen.findByRole('heading', { name: 'Editar classificação' })).toBeInTheDocument();

    // Modifica o input para "Tubos & Vacutainer"
    const inputClassif = screen.getByDisplayValue('Tubos');
    fireEvent.change(inputClassif, { target: { value: 'Tubos & Vacutainer' } });

    // Salva a alteração
    const btnSalvar = screen.getByRole('button', { name: 'Salvar alterações' });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      // Verifica se a API /produtos/lote foi chamada persistindo o produto com a nova classificação
      const chamadasLote = vi.mocked(supabaseResilience.fetchSupabaseJson).mock.calls.filter(
        ([callPath]) => callPath === '/produtos/lote',
      );
      expect(chamadasLote.length).toBeGreaterThan(0);

      const ultimoBody = JSON.parse(String(chamadasLote[0][1]?.body || '{}'));
      expect(ultimoBody.produtos).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'prod-1',
            classificacao: 'Tubos & Vacutainer',
          }),
        ]),
      );
    });

    // Verifica se o localStorage das unidades também foi atualizado
    const unidadeStorageRaw = localStorage.getItem('estoque-unidade-unidade-1-produtos');
    expect(unidadeStorageRaw).toContain('Tubos & Vacutainer');
    expect(unidadeStorageRaw).not.toContain('"Tubos"');
  });
});
