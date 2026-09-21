import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import FinanceiroTabsNav from './FinanceiroTabsNav';

describe('FinanceiroTabsNav', () => {
  it('não deve exibir o botão Início nem Dashboard separado e deve conter Nova despesa, Dados Detalhados e Configurações', () => {
    render(
      <MemoryRouter>
        <FinanceiroTabsNav value="despesas" />
      </MemoryRouter>,
    );

    // Não deve conter a aba "Início" nem "Dashboard" separado nem o antigo "Listagem"
    expect(screen.queryByRole('link', { name: 'Início' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Listagem' })).not.toBeInTheDocument();

    // Deve conter as abas operacionais
    const novaDespesaTab = screen.getByRole('link', { name: 'Nova despesa' });
    const dadosDetalhadosTab = screen.getByRole('link', { name: 'Dados Detalhados' });
    const configuracoesTab = screen.getByRole('link', { name: 'Configurações' });

    expect(novaDespesaTab).toHaveAttribute('href', '/app/financeiro/despesas');
    expect(dadosDetalhadosTab).toHaveAttribute('href', '/app/financeiro/listagem');
    expect(configuracoesTab).toHaveAttribute('href', '/app/financeiro/configuracoes');

    // Nova despesa deve estar ativa quando value="despesas"
    expect(novaDespesaTab.className).toContain('bg-[#2952F3]');
    expect(dadosDetalhadosTab.className).not.toContain('bg-[#2952F3]');

    // Configurações deve estar alinhada ao final (ml-auto)
    expect(configuracoesTab.className).toContain('ml-auto');
  });

  it('ativa a aba Dados Detalhados quando value="listagem" ou value="dashboard"', () => {
    const { unmount } = render(
      <MemoryRouter>
        <FinanceiroTabsNav value="listagem" />
      </MemoryRouter>,
    );

    const dadosDetalhadosTab = screen.getByRole('link', { name: 'Dados Detalhados' });
    expect(dadosDetalhadosTab.className).toContain('bg-[#2952F3]');

    unmount();

    render(
      <MemoryRouter>
        <FinanceiroTabsNav value="dashboard" />
      </MemoryRouter>,
    );

    const dadosDetalhadosTabDash = screen.getByRole('link', { name: 'Dados Detalhados' });
    expect(dadosDetalhadosTabDash.className).toContain('bg-[#2952F3]');
  });
});
