import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import FinanceiroTabsNav from './FinanceiroTabsNav';

describe('FinanceiroTabsNav', () => {
  it('não deve exibir o botão Início e deve conter Dashboard, Nova despesa, Listagem e Configurações', () => {
    render(
      <MemoryRouter>
        <FinanceiroTabsNav value="despesas" />
      </MemoryRouter>,
    );

    // Não deve conter a aba "Início"
    expect(screen.queryByRole('link', { name: 'Início' })).not.toBeInTheDocument();

    // Deve conter as abas operacionais
    const dashboardTab = screen.getByRole('link', { name: 'Dashboard' });
    const novaDespesaTab = screen.getByRole('link', { name: 'Nova despesa' });
    const listagemTab = screen.getByRole('link', { name: 'Listagem' });
    const configuracoesTab = screen.getByRole('link', { name: 'Configurações' });

    expect(dashboardTab).toHaveAttribute('href', '/app/financeiro/despesas/dashboard');
    expect(novaDespesaTab).toHaveAttribute('href', '/app/financeiro/despesas');
    expect(listagemTab).toHaveAttribute('href', '/app/financeiro/listagem');
    expect(configuracoesTab).toHaveAttribute('href', '/app/financeiro/configuracoes');

    // Nova despesa deve estar ativa quando value="despesas"
    expect(novaDespesaTab.className).toContain('bg-[#2952F3]');
    expect(dashboardTab.className).not.toContain('bg-[#2952F3]');
    expect(listagemTab.className).not.toContain('bg-[#2952F3]');

    // Configurações deve estar alinhada ao final (ml-auto)
    expect(configuracoesTab.className).toContain('ml-auto');
  });

  it('ativa a aba Dashboard quando value="dashboard"', () => {
    render(
      <MemoryRouter>
        <FinanceiroTabsNav value="dashboard" />
      </MemoryRouter>,
    );

    const dashboardTab = screen.getByRole('link', { name: 'Dashboard' });
    expect(dashboardTab.className).toContain('bg-[#2952F3]');
  });
});
