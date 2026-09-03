import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import RequireRole from './RequireRole';
import { setSession } from '../utils/session';

describe('RequireRole', () => {
  it('redireciona para login quando não há sessão', () => {
    setSession(null);

    render(
      <MemoryRouter initialEntries={['/app']}>
        <Routes>
          <Route path="/" element={<div>Tela de login</div>} />
          <Route
            path="/app"
            element={
              <RequireRole allow={['gestor']}>
                <div>Área protegida</div>
              </RequireRole>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Tela de login')).toBeInTheDocument();
  });

  it('renderiza o conteúdo quando a role permitida está autenticada', () => {
    setSession({
      role: 'gestor',
      nome: 'Rafael',
      email: 'rafael@lab.com',
      matrizSlug: 'matriz-central',
      matrizCodigo: '0001',
    });

    render(
      <MemoryRouter initialEntries={['/app']}>
        <Routes>
          <Route
            path="/app"
            element={
              <RequireRole allow={['gestor']}>
                <div>Área protegida</div>
              </RequireRole>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Área protegida')).toBeInTheDocument();
  });

  it('redireciona para /app quando o usuário não possui a role exigida', () => {
    setSession({
      role: 'recepcao',
      nome: 'Recepção',
      email: 'recepcao@lab.com',
    });

    render(
      <MemoryRouter initialEntries={['/app']}>
        <Routes>
          <Route path="/app" element={<div>Home App</div>} />
          <Route path="/financeiro" element={<div>Financeiro</div>} />
          <Route
            path="/financeiro"
            element={
              <RequireRole allow={['gestor']} moduleKey="financeiro">
                <div>Área protegida</div>
              </RequireRole>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Home App')).toBeInTheDocument();
  });

  it('bloqueia unidade quando o slug da rota não corresponde ao da sessão', () => {
    setSession({
      role: 'unidade',
      nome: 'Vista Serrana',
      email: 'unidade@lab.com',
      unidadeSlug: 'vista-serrana',
    });

    render(
      <MemoryRouter initialEntries={['/estoque-unidade/outra-unidade']}>
        <Routes>
          <Route path="/app" element={<div>Home App</div>} />
          <Route
            path="/estoque-unidade/:slug"
            element={
              <RequireRole allow={['unidade', 'gestor']} enforceUnidadeSlug>
                <div>Estoque da unidade</div>
              </RequireRole>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Home App')).toBeInTheDocument();
  });

  it('bloqueia e exibe aviso de unidade desativada quando a unidade está inativa', () => {
    setSession({
      role: 'unidade',
      nome: 'Unidade Inativa',
      email: 'unidade@lab.com',
      unidadeSlug: 'unidade-desativada',
    });

    // Marca no localStorage como inativa
    localStorage.setItem('labstock.unidades_status_desativadas', JSON.stringify(['unidade-desativada']));

    render(
      <MemoryRouter initialEntries={['/dashboard-unidade/unidade-desativada']}>
        <Routes>
          <Route path="/" element={<div>Tela de login</div>} />
          <Route
            path="/dashboard-unidade/:slug"
            element={
              <RequireRole allow={['unidade', 'gestor']} enforceUnidadeSlug>
                <div>Dashboard da unidade</div>
              </RequireRole>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Unidade Desativada')).toBeInTheDocument();
    expect(
      screen.getByText(/O acesso aos módulos operacionais desta unidade foi temporariamente suspenso/i),
    ).toBeInTheDocument();

    // Limpa localStorage
    localStorage.removeItem('labstock.unidades_status_desativadas');
  });
});
