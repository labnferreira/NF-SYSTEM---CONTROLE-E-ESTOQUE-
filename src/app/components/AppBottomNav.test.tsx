import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppBottomNav } from './AppBottomNav';
import type { LabMenuItem } from '../data/labMenu';

const menuMock: LabMenuItem[] = [
  { key: 'inicio', label: 'Início', path: '/app', iconPath: 'M3 12', allow: ['gestor'] },
  { key: 'coleta', label: 'Triagem das Coletas', path: '/app/coleta', iconPath: 'M3 12', allow: ['gestor'] },
  { key: 'agenda', label: 'Agenda', path: '/app/agenda', iconPath: 'M3 12', allow: ['gestor'] },
  { key: 'estoque', label: 'Estoque Central', path: '/app/estoque', iconPath: 'M3 12', allow: ['gestor'] },
  { key: 'financeiro', label: 'Financeiro', path: '/app/financeiro', iconPath: 'M3 12', allow: ['gestor'] },
  { key: 'cotacao', label: 'Cotação', path: '/cotacao', iconPath: 'M3 12', allow: ['gestor'] },
];

describe('AppBottomNav - Mobile Navigation Shell', () => {
  const onSairMock = vi.fn();
  const onNavigateItemMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza os 4 atalhos principais da barra inferior móvel sem o botão Mais', () => {
    render(
      <MemoryRouter initialEntries={['/app']}>
        <AppBottomNav
          menu={menuMock}
          sessionName="Dr. Alberto"
          roleName="Gestor"
          sessionContext="Matriz Central"
          onSair={onSairMock}
          onNavigateItem={onNavigateItemMock}
        />
      </MemoryRouter>
    );

    expect(screen.getByText('Início')).toBeInTheDocument();
    expect(screen.getByText('Coletas')).toBeInTheDocument();
    expect(screen.getByText('Agenda')).toBeInTheDocument();
    expect(screen.getByText('Estoque')).toBeInTheDocument();
    expect(screen.queryByText('Mais')).not.toBeInTheDocument();
  });

  it('destaca o item ativo com base na rota atual', () => {
    render(
      <MemoryRouter initialEntries={['/app/agenda']}>
        <AppBottomNav
          menu={menuMock}
          sessionName="Dr. Alberto"
          roleName="Gestor"
          sessionContext="Matriz Central"
          onSair={onSairMock}
          onNavigateItem={onNavigateItemMock}
        />
      </MemoryRouter>
    );

    const linkAgenda = screen.getByText('Agenda').closest('a');
    expect(linkAgenda).toHaveClass('text-[#2563EB]');
  });
});
