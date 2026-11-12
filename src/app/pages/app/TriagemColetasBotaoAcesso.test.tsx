import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LAB_MENU } from '../../data/labMenu';
import { hasModuleAccess } from '../../utils/accessControl';
import AmostrasShell from '../../components/AmostrasShell';
import UnidadeOperacionalShell from '../../components/UnidadeOperacionalShell';
import type { Session } from '../../utils/session';

const getSessionMock = vi.fn();

vi.mock('../../utils/session', () => ({
  getSession: () => getSessionMock(),
  setSession: vi.fn(),
}));

describe('Botão e Acesso à Triagem das Coletas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('possui o item "Triagem das coletas" no LAB_MENU apontando para /app/coleta', () => {
    const itemColeta = LAB_MENU.find((item) => item.key === 'coleta');
    expect(itemColeta).toBeDefined();
    expect(itemColeta?.label).toBe('Triagem das coletas');
    expect(itemColeta?.path).toBe('/app/coleta');
    expect(itemColeta?.allow).toContain('gestor');
    expect(itemColeta?.allow).toContain('unidade');
  });

  it('permite acesso à coleta quando o usuário tem permissão de amostras ou perfil operacional', () => {
    const sessionComAmostras: Session = {
      role: 'unidade',
      nome: 'Operador Unidade',
      email: 'unidade@lab.local',
      permissions: {
        rights: {
          amostras: { read: true, write: false, delete: false },
        },
      },
    };

    expect(hasModuleAccess(sessionComAmostras, 'coleta', 'read')).toBe(true);

    const sessionGestor: Session = {
      role: 'gestor',
      nome: 'Gestor Matriz',
      email: 'gestor@lab.local',
      permissions: {},
    };

    expect(hasModuleAccess(sessionGestor, 'coleta', 'read')).toBe(true);
  });

  it('não renderiza o atalho nem o link de triagem das coletas dentro de AmostrasShell a pedido do usuário', () => {
    getSessionMock.mockReturnValue({
      role: 'gestor',
      nome: 'Gestor',
      email: 'gestor@lab.local',
    });

    render(
      <MemoryRouter initialEntries={['/app/amostras']}>
        <AmostrasShell
          title="Dashboard de Amostras"
          user={{ id: '1', username: 'gestor', full_name: 'Gestor Matriz', role: 'admin' }}
        >
          <div>Conteúdo Amostras</div>
        </AmostrasShell>
      </MemoryRouter>,
    );

    const linksTriagem = screen.queryAllByRole('link', { name: /triagem das coletas/i });
    expect(linksTriagem.length).toBe(0);
  });

  it('renderiza o atalho para Triagem das Coletas dentro do UnidadeOperacionalShell', () => {
    getSessionMock.mockReturnValue({
      role: 'unidade',
      nome: 'Operador Unidade',
      email: 'unidade@lab.local',
      unidadeSlug: 'patos-de-minas',
      permissions: {
        rights: {
          amostras: { read: true, write: false, delete: false },
          coleta: { read: true, write: true, delete: false },
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/dashboard-unidade/patos-de-minas']}>
        <UnidadeOperacionalShell
          slug="patos-de-minas"
          active="dashboard"
          title="Dashboard Unidade"
          subtitle="Visão geral"
          unidadeNome="Unidade Patos"
        >
          <div>Conteúdo Unidade</div>
        </UnidadeOperacionalShell>
      </MemoryRouter>,
    );

    const btnTriagem = screen.getByRole('button', { name: /triagem das coletas/i });
    expect(btnTriagem).toBeDefined();
    expect(btnTriagem.textContent).toContain('Triagem das Coletas');
  });

  it('renderiza botão para Confirmação de Recebimento de Caixas no cabeçalho de Triagem de Coleta e abre modal diretamente', async () => {
    const { default: Coleta } = await import('./Coleta');
    render(
      <MemoryRouter initialEntries={['/app/coleta']}>
        <Coleta />
      </MemoryRouter>
    );

    const botaoCaixas = screen.getByRole('button', { name: /Confirmação de Recebimento de Caixas/i });
    expect(botaoCaixas).toBeInTheDocument();

    // Ao clicar, o modal abre diretamente na tela de Triagem de Coleta
    fireEvent.click(botaoCaixas);
    expect(
      screen.getByText('Conferência física das caixas térmicas enviadas pelas filiais à Matriz')
    ).toBeInTheDocument();
  });
});
