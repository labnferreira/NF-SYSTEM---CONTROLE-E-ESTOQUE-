import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import HistoricoSolicitacoesUnidade from './HistoricoSolicitacoesUnidade';

vi.mock('../components/UnidadeOperacionalShell', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}));

vi.mock('../utils/unidadesApi', () => ({
  buscarUnidadePorSlug: vi.fn().mockResolvedValue({ nome: 'Jatobá' }),
}));

vi.mock('../utils/requestAuth', () => ({
  buildAuthHeaders: () => ({ 'x-test-auth': '1' }),
}));

describe('HistoricoSolicitacoesUnidade', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('permite expandir uma solicitação registrada para visualizar os itens e quantidades solicitadas', async () => {
    global.fetch = vi.fn(async (url: string) => {
      if (url.includes('/solicitacoes-unidade/jatoba')) {
        return {
          ok: true,
          json: async () => ({
            solicitacoes: [
              {
                id: 'sol-abc12345',
                criadaEm: '2026-12-24T10:00:00.000Z',
                status: 'Pendente',
                itens: [
                  {
                    id: 'it-1',
                    produto: 'Açúcar',
                    quantidade: 4,
                    estoqueUnidade: 1,
                  },
                  {
                    id: 'it-2',
                    produto: 'Papel A4',
                    quantidade: 2,
                    estoqueUnidade: 0,
                  },
                ],
              },
            ],
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({ eventos: [] }),
      } as Response;
    }) as unknown as typeof fetch;

    render(
      <MemoryRouter initialEntries={['/historico-solicitacoes/jatoba']}>
        <Routes>
          <Route path="/historico-solicitacoes/:slug" element={<HistoricoSolicitacoesUnidade />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('Solicitações registradas')).toBeInTheDocument();
    expect(screen.getByText('2 item(ns)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Ver itens/i }));

    expect(screen.getByText('Açúcar')).toBeInTheDocument();
    expect(screen.getByText('Solicitado: 4')).toBeInTheDocument();
    expect(screen.getByText('Estoque inf.: 1')).toBeInTheDocument();
    expect(screen.getByText('Papel A4')).toBeInTheDocument();
    expect(screen.getByText('Solicitado: 2')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Ocultar itens/i }));
    expect(screen.queryByText('Açúcar')).not.toBeInTheDocument();
  });
});
