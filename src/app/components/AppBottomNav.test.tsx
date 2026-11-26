import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi, beforeEach } from 'vitest';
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

  it('renderiza os 5 atalhos principais da barra inferior móvel', () => {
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
    expect(screen.getByText('Mais')).toBeInTheDocument();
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
    expect(linkAgenda).toHaveClass('text-[#2952F3]');
  });

  it('abre o Drawer "Mais" com todos os módulos e botão de Sair ao clicar no menu', async () => {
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

    const botaoMais = screen.getByRole('button', { name: /abrir menu de módulos/i });
    fireEvent.click(botaoMais);

    await waitFor(() => {
      expect(screen.getByText('NFSystem Menu')).toBeInTheDocument();
      expect(screen.getByText('Encerrar Sessão')).toBeInTheDocument();
      expect(screen.getByText('Financeiro')).toBeInTheDocument();
      expect(screen.getByText('Cotação')).toBeInTheDocument();
    });

    // Clica em Encerrar Sessão
    const botaoSair = screen.getByRole('button', { name: /encerrar sessão/i });
    fireEvent.click(botaoSair);
    expect(onSairMock).toHaveBeenCalledTimes(1);
  });
});
