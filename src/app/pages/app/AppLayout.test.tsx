import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AppLayout from './AppLayout';
import { limparAlarmesTocados } from '../../services/agendaAlertasService';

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
const carregarAgendamentosMock = vi.fn().mockResolvedValue([]);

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

vi.mock('../../services/agendaColetaService', async () => {
  const actual = await vi.importActual('../../services/agendaColetaService');
  return {
    ...actual,
    carregarAgendamentos: () => carregarAgendamentosMock(),
    listarAgendamentosLocal: () => [],
  };
});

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
    limparAlarmesTocados();
    carregarAgendamentosMock.mockResolvedValue([]);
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

  afterEach(() => {
    cleanup();
    limparAlarmesTocados();
    vi.useRealTimers();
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

  it('monitora e exibe o modal global de alarme de 30 minutos em outras telas apenas para o coletador selecionado', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 11, 4, 9, 0, 0)); // 09:00 -> 30 min antes de 09:30
    localStorage.clear();

    const agendamentoAngelica = {
      id: 'ag_global_01',
      protocolo: 'CD-20261204-001',
      data: '2026-12-04',
      horario: '09:30',
      horarioFim: '10:00',
      tipoColeta: 'domiciliar',
      paciente: { nome: 'Rafael Soares', celular: '(83) 99999-0001' },
      endereco: {
        logradouro: 'Rua Peregrino Filho',
        numero: '215',
        bairro: 'Centro',
        cidade: 'Patos',
        pontoReferencia: 'nferreira',
      },
      exames: [{ nome: 'Hemograma' }],
      jejumObrigatorio: false,
      valorTaxaDeslocamento: 15,
      valorTotalExames: 30,
      valorTotal: 45,
      coletadorResponsavel: {
        id: 'angelica@lab.com',
        nome: 'Angelica',
        email: 'angelica@lab.com',
        celular: '(83) 98888-0001',
      },
      status: 'agendado',
      criadoPor: 'Recepção',
      criadoEm: '2026-12-04T08:00:00Z',
      atualizadoEm: '2026-12-04T08:00:00Z',
    };

    carregarAgendamentosMock.mockResolvedValue([agendamentoAngelica]);

    getSessionMock.mockReturnValue({
      role: 'tecnico',
      nome: 'Angelica',
      email: 'angelica@lab.com',
      organizationalLevel: 'Técnico de Lab / Aux. Laboratório',
    });

    // Usuário navegando em outra tela (/app/cotacao) fora de /app/agenda
    render(
      <MemoryRouter initialEntries={['/app/cotacao']}>
        <AppLayout />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Alarme: Coleta em 30 Minutos!/i)).toBeInTheDocument();
      expect(screen.getByText('Rafael Soares')).toBeInTheDocument();
    });
  });
});
