import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
  buscarUnidadePorSlug: vi.fn(),
}));

vi.mock('../utils/session', () => ({
  getSession: () => ({
    token: 'fake-token',
    role: 'unidade',
    name: 'Unidade Jatobá',
    email: 'jatoba@lab.com',
    unidadeSlug: 'jatoba',
  }),
}));

describe('EstoqueUnidade - Botão Adicionar Produto', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    vi.mocked(unidadesApi.listarUnidades).mockResolvedValue([
      { id: 'u1', slug: 'jatoba', nome: 'Jatobá', cidade: 'Patos' },
    ]);

    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(async (path: string) => {
      if (path === '/estoque-unidade/jatoba') {
        return {
          data: {
            produtos: [
              {
                id: 'prod-u1',
                codigo: 'TUB-001',
                nome: 'Tubo de Coleta EDTA Unidade',
                categoria: 'Coleta e Laboratório',
                classificacao: 'Tubos',
                qtdDisponivel: 15,
                qtdReservada: 0,
                unidade: 'UN',
                lote: 'LOTE999',
                validade: '2027-12-31',
              },
            ],
            permissions: { canManageStock: true },
          },
        };
      }
      if (path === '/estoque-configuracoes') {
        return {
          data: {
            configuracao: {
              itens: [],
              grupos: [{ id: 'g1', nome: 'Tubos', classificacao: 'Coleta' }],
              classificacoes: ['Tubos', 'Agulhas'],
            },
            permissions: { canManageStock: true },
          },
        };
      }
      if (path.startsWith('/estoque-unidade/jatoba/historico')) {
        return { data: { eventos: [] } };
      }
      return { data: {} };
    });
  });

  it('exibe o botão Adicionar Produto na tela de estoque da unidade e abre o modal ao clicar', async () => {
    render(
      <MemoryRouter initialEntries={['/estoque-unidade/jatoba']}>
        <EstoqueCentral unidadeSlug="jatoba" unidadeNome="Jatobá" />
      </MemoryRouter>,
    );

    // Espera carregar o título da unidade e os dados
    expect(await screen.findByText('Estoque da Unidade')).toBeInTheDocument();
    expect(await screen.findByText('Tubo de Coleta EDTA Unidade')).toBeInTheDocument();

    // Verifica que o botão "Adicionar Produto" está presente na interface da unidade
    const botoesAdicionar = screen.getAllByRole('button', { name: /Adicionar Produto/i });
    expect(botoesAdicionar.length).toBeGreaterThan(0);

    // Clica no botão "Adicionar Produto" do header
    fireEvent.click(botoesAdicionar[0]);

    // O modal de entrada de produto deve abrir
    await waitFor(() => {
      expect(screen.getByText(/Adicionar Entrada/i)).toBeInTheDocument();
    });
  });
});
