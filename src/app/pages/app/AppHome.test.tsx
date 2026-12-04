import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AppHome from './AppHome';

const getSessionMock = vi.fn();
const setSessionMock = vi.fn();
const buscarContextoMinhaMatrizMock = vi.fn();
const rankNavigationItemsByUsageMock = vi.fn();
const registerNavigationVisitMock = vi.fn();

vi.mock('../../data/labInfo', () => ({
  LAB_INFO: {
    nome: 'Laboratório NF',
    contato: { whatsappUrl: 'https://wa.me/5500000000000' },
  },
}));

vi.mock('../../data/labMenu', () => ({
  LAB_MENU: [
    { key: 'inicio', label: 'Início', path: '/app', iconPath: 'M3 12l2-2' },
    { key: 'financeiro', label: 'Financeiro', path: '/app/financeiro', iconPath: 'M3 12l2-2' },
    { key: 'amostras', label: 'Amostras', path: '/app/amostras', iconPath: 'M3 12l2-2' },
    { key: 'cotacao', label: 'Cotação', path: '/app/cotacao', iconPath: 'M3 12l2-2' },
    { key: 'suporte', label: 'Suporte', path: 'https://suporte.exemplo.com', iconPath: 'M3 12l2-2' },
  ],
}));

vi.mock('../../utils/accessControl', () => ({
  canAccessAppHome: () => true,
  hasModuleAccess: () => true,
}));

vi.mock('../../utils/appNavigationStats', () => ({
  rankNavigationItemsByUsage: (...args: unknown[]) => rankNavigationItemsByUsageMock(...args),
  registerNavigationVisit: (...args: unknown[]) => registerNavigationVisitMock(...args),
}));

vi.mock('../../utils/matrizConfiguracoesApi', () => ({
  buscarContextoMinhaMatriz: (...args: unknown[]) => buscarContextoMinhaMatrizMock(...args),
}));

vi.mock('../../utils/session', () => ({
  getSession: () => getSessionMock(),
  setSession: (...args: unknown[]) => setSessionMock(...args),
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <AppHome />
    </MemoryRouter>,
  );

describe('AppHome', () => {
  beforeEach(() => {
    getSessionMock.mockReset();
    setSessionMock.mockReset();
    buscarContextoMinhaMatrizMock.mockReset();
    rankNavigationItemsByUsageMock.mockReset();
    registerNavigationVisitMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('busca o contexto da matriz e atualiza o responsável exibido', async () => {
    getSessionMock.mockReturnValue({
      role: 'gestor',
      nome: 'Angelica',
      email: 'angelica@lab.com',
      matrizSlug: 'matriz-central',
      matrizNome: '',
      matrizCodigo: '',
    });
    rankNavigationItemsByUsageMock.mockReturnValue([
      { key: 'financeiro', label: 'Financeiro', path: '/app/financeiro', iconPath: 'M3 12l2-2', visits: 7 },
      { key: 'amostras', label: 'Amostras', path: '/app/amostras', iconPath: 'M3 12l2-2', visits: 4 },
      { key: 'cotacao', label: 'Cotação', path: '/app/cotacao', iconPath: 'M3 12l2-2', visits: 3 },
      { key: 'suporte', label: 'Suporte', path: 'https://suporte.exemplo.com', iconPath: 'M3 12l2-2', visits: 1 },
    ]);
    buscarContextoMinhaMatrizMock.mockResolvedValue({
      slug: 'matriz-central',
      codigo: '0001',
      nome: 'Laboratório NF',
      gestorNome: 'Igor',
    });

    renderPage();

    expect(screen.getByText('Páginas que acompanham sua rotina')).toBeInTheDocument();

    await waitFor(() => {
      expect(setSessionMock).toHaveBeenCalledWith(
        expect.objectContaining({
          matrizSlug: 'matriz-central',
          matrizCodigo: '0001',
          matrizNome: 'Laboratório NF',
          matrizGestorNome: 'Igor',
        }),
      );
    });
  });

  it('monta atalhos de unidade e registra visita fora do /app', () => {
    getSessionMock.mockReturnValue({
      role: 'unidade',
      nome: 'Vista Serrana',
      unidadeSlug: 'vista-serrana',
      matrizGestorNome: 'Igor',
    });
    rankNavigationItemsByUsageMock.mockReturnValue([]);

    renderPage();

    expect(screen.getByText('Solicitações')).toBeInTheDocument();
    expect(screen.getByText('Estoque da Unidade')).toBeInTheDocument();
    expect(buscarContextoMinhaMatrizMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Solicitações'));

    expect(registerNavigationVisitMock).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'compras',
        path: '/nova-solicitacao/vista-serrana',
      }),
    );
  });

  it('aplica layout mobile-first com pb-24, cards em gradiente, grid 3 colunas e suporte rápido', () => {
    getSessionMock.mockReturnValue({
      role: 'tecnico',
      nome: 'Rafael',
      email: 'rafael@lab.com',
      matrizGestorNome: 'Igor',
    });
    rankNavigationItemsByUsageMock.mockReturnValue([
      { key: 'financeiro', label: 'Financeiro', path: '/app/financeiro', iconPath: 'M3 12', visits: 10 },
      { key: 'amostras', label: 'Amostras', path: '/app/amostras', iconPath: 'M3 12', visits: 8 },
      { key: 'cotacao', label: 'Cotação', path: '/app/cotacao', iconPath: 'M3 12', visits: 5 },
    ]);

    const { container } = renderPage();

    expect(container.firstChild).toHaveClass('pb-24');
    expect(screen.getByText('Perfil ativo: Técnico')).toBeInTheDocument();
    expect(screen.getByText('Abrir suporte rápido')).toBeInTheDocument();

    const financeiroLink = screen.getByText('Financeiro').closest('a');
    expect(financeiroLink?.querySelector('.from-emerald-500.to-green-600')).toBeInTheDocument();

    const amostrasLink = screen.getByText('Amostras').closest('a');
    expect(amostrasLink?.querySelector('.from-pink-500.to-rose-600')).toBeInTheDocument();

    const suporteGrid = container.querySelector('.grid-cols-3');
    expect(suporteGrid).toBeInTheDocument();
  });
});
