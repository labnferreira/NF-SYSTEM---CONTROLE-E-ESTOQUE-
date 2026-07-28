import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardAdminEntry from './DashboardAdminEntry';

const getSessionMock = vi.fn();

vi.mock('../utils/session', () => ({
  getSession: () => getSessionMock(),
}));

vi.mock('./DashboardAdmin', () => ({
  default: () => <div>Dashboard Admin Mock</div>,
}));

vi.mock('./CadastroLaboratorio', () => ({
  default: () => <div>Cadastro Laboratório Mock</div>,
}));

const renderEntry = (initialEntry: string) =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/" element={<div>Login Público</div>} />
        <Route path="/app" element={<div>Home App</div>} />
        <Route path="/dashboard-admin" element={<DashboardAdminEntry />} />
      </Routes>
    </MemoryRouter>,
  );

describe('DashboardAdminEntry', () => {
  beforeEach(() => {
    getSessionMock.mockReset();
  });

  it('abre o cadastro do laboratório quando há convite de criação', () => {
    getSessionMock.mockReturnValue(null);

    renderEntry('/dashboard-admin?tab=criar&convite=abc123');

    expect(screen.getByText('Cadastro Laboratório Mock')).toBeInTheDocument();
  });

  it('redireciona para a tela inicial quando não há sessão', () => {
    getSessionMock.mockReturnValue(null);

    renderEntry('/dashboard-admin');

    expect(screen.getByText('Login Público')).toBeInTheDocument();
  });

  it('redireciona para /app quando a sessão não é admin', () => {
    getSessionMock.mockReturnValue({
      role: 'gestor',
      email: 'gestor@lab.com',
    });

    renderEntry('/dashboard-admin');

    expect(screen.getByText('Home App')).toBeInTheDocument();
  });

  it('renderiza o dashboard administrativo quando a sessão é admin', () => {
    getSessionMock.mockReturnValue({
      role: 'admin',
      email: 'admin@lab.com',
    });

    renderEntry('/dashboard-admin');

    expect(screen.getByText('Dashboard Admin Mock')).toBeInTheDocument();
  });
});
