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
}));

vi.mock('../utils/session', () => ({
  getSession: () => ({
    token: 'fake-token',
    role: 'gestor',
    name: 'Gestor Teste',
    matrizSlug: 'laboratorio-teste',
  }),
}));

describe('EstoqueCentral - Troca de Abas Fluida e Estável', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    vi.mocked(unidadesApi.listarUnidades).mockResolvedValue([]);
    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(async (path: string) => {
      if (path === '/produtos') {
        return {
          data: {
            produtos: [],
            permissions: { canManageStock: true },
          },
        };
      }
      if (path.startsWith('/estoque-historico')) {
        return { data: { historico: [] } };
      }
      if (path === '/estoque-configuracoes') {
        return {
          data: {
            configuracao: {
              grupos: [],
              itens: [],
              classificacoes: [],
            },
            permissions: { canManageStock: true },
          },
        };
      }
      return { data: {} };
    });
  });

  it('permite alternar entre as abas sem glitch visual e ativa a aba selecionada diretamente', async () => {
    render(
      <MemoryRouter initialEntries={['/estoque-central']}>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    // Espera carregar a tela e verificar abas
    expect(await screen.findByRole('tab', { name: /^Estoque$/i })).toBeInTheDocument();

    const tabConfiguracoes = screen.getByRole('tab', { name: /Configurações de Estoque/i });
    const tabHistorico = screen.getByRole('tab', { name: /Histórico/i });
    const tabResumo = screen.getByRole('tab', { name: /Resumo e Alertas/i });

    // 1. Clica na aba Configurações de Estoque
    tabConfiguracoes.focus();
    fireEvent.keyDown(tabConfiguracoes, { key: 'Enter', code: 'Enter' });
    fireEvent.click(tabConfiguracoes);
    await waitFor(() => {
      expect(tabConfiguracoes).toHaveAttribute('data-state', 'active');
    });

    // 2. Clica na aba Histórico
    tabHistorico.focus();
    fireEvent.keyDown(tabHistorico, { key: 'Enter', code: 'Enter' });
    fireEvent.click(tabHistorico);
    await waitFor(() => {
      expect(tabHistorico).toHaveAttribute('data-state', 'active');
      expect(tabConfiguracoes).toHaveAttribute('data-state', 'inactive');
    });

    // 3. Clica na aba Resumo e Alertas
    tabResumo.focus();
    fireEvent.keyDown(tabResumo, { key: 'Enter', code: 'Enter' });
    fireEvent.click(tabResumo);
    await waitFor(() => {
      expect(tabResumo).toHaveAttribute('data-state', 'active');
      expect(tabHistorico).toHaveAttribute('data-state', 'inactive');
    });

    // 4. Volta para a aba Estoque
    const tabEstoque = screen.getByRole('tab', { name: /^Estoque$/i });
    tabEstoque.focus();
    fireEvent.keyDown(tabEstoque, { key: 'Enter', code: 'Enter' });
    fireEvent.click(tabEstoque);
    await waitFor(() => {
      expect(tabEstoque).toHaveAttribute('data-state', 'active');
      expect(tabResumo).toHaveAttribute('data-state', 'inactive');
    });

    // 5. Garante que a aba Inspeção de pedidos não existe
    expect(screen.queryByRole('tab', { name: /Inspeção/i })).toBeNull();
  });

  it('não exibe a aba Inspeção de pedidos e redireciona ?aba=inspecao para a aba Estoque', async () => {
    render(
      <MemoryRouter initialEntries={['/estoque-central?aba=inspecao']}>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('tab', { name: /Inspeção/i })).toBeNull();
    expect(screen.queryByText(/Pedidos pendentes de recebimento/i)).toBeNull();

    const tabEstoque = await screen.findByRole('tab', { name: /^Estoque$/i });
    expect(tabEstoque).toHaveAttribute('data-state', 'active');
  });
});
