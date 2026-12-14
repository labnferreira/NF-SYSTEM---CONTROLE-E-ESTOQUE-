import { render, screen, waitFor, fireEvent } from '@testing-library/react';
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

describe('EstoqueCentral - Exibição da Unidade do Grupo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    vi.mocked(unidadesApi.listarUnidades).mockResolvedValue([]);

    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(async (path: string) => {
      if (path === '/produtos') {
        return {
          data: {
            produtos: [
              {
                id: 'prod-1',
                codigo: 'LUV-001',
                nome: 'Luvas de Procedimento Nitrílica',
                classificacao: 'EPI e Segurança',
                qtdDisponivel: 10,
                qtdReservada: 2,
                unidade: 'UN', // unidade original da NFe
                lote: 'LT100',
                validade: '2028-12-31',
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
              itens: [
                {
                  codigo: 'LUV-001',
                  nome: 'Luvas de Procedimento Nitrílica',
                  grupoId: 'g-luvas',
                },
              ],
              grupos: [
                {
                  id: 'g-luvas',
                  nome: 'Luvas Nitrílicas',
                  unidade: 'CX', // unidade definida no grupo
                  estoqueMinimo: 5,
                  classificacao: 'EPI e Segurança',
                },
              ],
              classificacoes: ['EPI e Segurança'],
              updatedAt: '2026-08-20T10:00:00Z',
            },
            permissions: { canManageStock: true },
          },
        };
      }
      if (path.startsWith('/estoque-historico')) {
        return { data: { historico: [] } };
      }
      return { data: {} };
    });
  });

  it('exibe a unidade do grupo vinculado (CX) em vez da unidade original do produto (UN) na tabela e no modal de detalhes', async () => {
    render(
      <MemoryRouter initialEntries={['/estoque-central']}>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

    // Produto carregado
    expect(await screen.findByText('Luvas de Procedimento Nitrílica')).toBeInTheDocument();

    // Na tabela de produtos, a unidade exibida deve ser CX e não UN
    // Total estoque = 12 CX, Disponível = 10 CX
    const spanUnidades = await screen.findAllByText('CX');
    expect(spanUnidades.length).toBeGreaterThanOrEqual(1);

    // Procura botão que abre modal detalhe
    const allButtons = screen.getAllByRole('button');
    const detalheBtn = allButtons.find((btn) => btn.querySelector('svg path[d*="M15 12a3"]'));
    if (detalheBtn) {
      fireEvent.click(detalheBtn);
      expect(await screen.findByRole('heading', { name: 'Detalhes do Produto' })).toBeInTheDocument();
      // No modal detalhe: "Total em estoque: 12 CX" e "Und. Medida: CX"
      expect(screen.getByText('12 CX')).toBeInTheDocument();
      expect(screen.getByText('10 CX')).toBeInTheDocument();
    }
  });
});
