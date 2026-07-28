import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardMatriz from './DashboardMatriz';

const navigateMock = vi.fn();
const setSessionMock = vi.fn();
const buildAuthHeadersMock = vi.fn();
const fetchMock = vi.fn();

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

vi.mock('../utils/session', () => ({
  setSession: (...args: unknown[]) => setSessionMock(...args),
}));

vi.mock('../utils/requestAuth', () => ({
  buildAuthHeaders: (...args: unknown[]) => buildAuthHeadersMock(...args),
}));

vi.mock('../../../utils/supabase/info', () => ({
  projectId: 'demo-project',
  publicAnonKey: 'anon-demo-key',
}));

describe('DashboardMatriz', () => {
  beforeEach(() => {
    vi.useRealTimers();
    navigateMock.mockReset();
    setSessionMock.mockReset();
    buildAuthHeadersMock.mockReset();
    fetchMock.mockReset();
    buildAuthHeadersMock.mockReturnValue({ 'x-user-role': 'gestor' });
    vi.stubGlobal('fetch', fetchMock);
  });

  it('carrega produtos e renderiza indicadores consolidados', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          produtos: [
            { id: '1', qtdDisponivel: 0, validade: '2026-12-30', nfeDetails: { valorUnitario: 10 } },
            { id: '2', qtdDisponivel: 5, validade: '2026-08-10', nfeDetails: { valorUnitario: 3.5 } },
            { id: '3', qtdDisponivel: 2, validade: '2026-09-10', qtdPorApresentacao: 10, unidadesPorConteudo: 2, nfeDetails: { valorUnitario: 7 } },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(<DashboardMatriz />);

    expect(await screen.findByText('3')).toBeInTheDocument();
    expect(screen.getByText('20')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText((content) => content.includes('31,50'))).toBeInTheDocument();

    expect(fetchMock).toHaveBeenCalledWith(
      'https://demo-project.supabase.co/functions/v1/make-server-6f68749b/produtos',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer anon-demo-key',
          'x-user-role': 'gestor',
        }),
      }),
    );
  });

  it('limpa a sessão ao sair e navega para a tela inicial', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ produtos: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(<DashboardMatriz />);

    await screen.findByText('Solicitações Recentes');
    fireEvent.click(screen.getByText('Sair'));

    expect(setSessionMock).toHaveBeenCalledWith(null);
    expect(navigateMock).toHaveBeenCalledWith('/');
  });
});
