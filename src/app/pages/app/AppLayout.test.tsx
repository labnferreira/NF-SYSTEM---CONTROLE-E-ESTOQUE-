import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AppLayout from './AppLayout';

// Mock de matchMedia para ambiente JSDOM
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

const getSessionMock = vi.fn();
const setSessionMock = vi.fn();
const carregarRelatorioEstoqueSupervisorMock = vi.fn();

vi.mock('../../data/labInfo', () => ({
  LAB_INFO: {
    nome: 'Laboratório NF',
    contato: { whatsappUrl: 'https://wa.me/5500000000000' },
  },
}));

vi.mock('../../data/labMenu', () => ({
  LAB_MENU: [
    { key: 'inicio', label: 'Início', path: '/app', iconPath: 'M3 12l2-2' },
    { key: 'cotacao', label: 'Cotação', path: '/app/cotacao', iconPath: 'M3 12l2-2' },
  ],
}));

vi.mock('../../utils/accessControl', () => ({
  canAccessAppHome: () => true,
  hasModuleAccess: () => true,
}));

vi.mock('../../utils/appNavigationStats', () => ({
  registerNavigationVisit: vi.fn(),
}));

vi.mock('../../utils/matrizConfiguracoesApi', () => ({
  buscarMinhaMatrizConfiguracao: vi.fn().mockResolvedValue(null),
  buscarContextoMinhaMatriz: vi.fn().mockResolvedValue(null),
  obterLogoMatrizSalvaLocal: () => '',
  salvarLogoMatrizSalvaLocal: vi.fn(),
}));

vi.mock('../../utils/session', () => ({
  getSession: () => getSessionMock(),
  setSession: (...args: unknown[]) => setSessionMock(...args),
}));

vi.mock('../../utils/equipeApi', () => ({
  listarUsuariosEquipe: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../utils/supervisorEstoqueAlerta', async () => {
  const actual = await vi.importActual('../../utils/supervisorEstoqueAlerta');
  return {
    ...actual,
    carregarRelatorioEstoqueSupervisor: () => carregarRelatorioEstoqueSupervisorMock(),
  };
});

describe('AppLayout - Notificação para Supervisor de Vendas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  });

  it('exibe notificação de grupos abaixo do mínimo quando o colaborador logado é Supervisor de Vendas', async () => {
    getSessionMock.mockReturnValue({
      role: 'gestor',
      nome: 'Mariana Silva',
      email: 'mariana@vendas.com',
      organizationalLevel: 'Supervisor de Vendas',
    });

    carregarRelatorioEstoqueSupervisorMock.mockResolvedValueOnce({
      totalGruposAbaixoDoMinimo: 3,
      temGruposParaComprar: true,
      gruposPorClassificacao: [
        {
          classificacao: 'Agulhas e Seringas',
          totalNecessarioCompra: 20,
          grupos: [
            {
              id: 'grp-1',
              nome: 'Agulha 25x7',
              totalAtual: 0,
              estoqueMinimo: 20,
              unidade: 'CX',
              itensRelacionados: 1,
              status: 'zerado',
              categoria: 'Agulhas e Seringas',
              classificacao: 'Agulhas e Seringas',
              categorias: ['Agulhas e Seringas'],
              qtdNecessariaCompra: 20,
            },
          ],
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={['/app']}>
        <AppLayout />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Grupos Abaixo do Mínimo em Cotação')).toBeInTheDocument();
      expect(screen.getByText('Agulha 25x7')).toBeInTheDocument();
      expect(screen.getByText('Agulhas e Seringas')).toBeInTheDocument();
      expect(screen.getByText('Compras (Abaixo do Mínimo)')).toBeInTheDocument();
    });
  });

  it('não exibe o modal nem o botão de compras quando o usuário não é Supervisor de Vendas', async () => {
    getSessionMock.mockReturnValue({
      role: 'tecnico',
      nome: 'João Técnico',
      email: 'joao@lab.com',
      organizationalLevel: 'Técnico de Laboratório',
    });

    render(
      <MemoryRouter initialEntries={['/app']}>
        <AppLayout />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.queryByText('Grupos Abaixo do Mínimo em Cotação')).not.toBeInTheDocument();
      expect(screen.queryByText('Compras (Abaixo do Mínimo)')).not.toBeInTheDocument();
    });
  });
});
