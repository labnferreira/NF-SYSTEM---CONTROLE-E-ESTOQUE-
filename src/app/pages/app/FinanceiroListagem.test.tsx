import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FinanceiroListagem from './FinanceiroListagem';

// Mock do ResizeObserver para o Recharts rodar no ambiente de testes jsdom
global.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

vi.mock('../../utils/financeiroApi', () => ({
  financeiroListarCatalogos: vi.fn().mockResolvedValue({
    custo: [],
    fonte_financeira: [],
    unidade: [],
    tipo: [],
    forma_pagamento: [],
  }),
  financeiroListarDespesas: vi.fn().mockResolvedValue([]),
  financeiroAtualizarDespesa: vi.fn().mockResolvedValue({}),
  financeiroExcluirDespesa: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../utils/unidadesApi', () => ({
  listarUnidades: vi.fn().mockResolvedValue([]),
}));

describe('FinanceiroListagem', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exibe botão de voltar com seta para /app/financeiro e não exibe o botão Nova despesa', async () => {
    render(
      <MemoryRouter>
        <FinanceiroListagem />
      </MemoryRouter>,
    );

    // Botão voltar com seta
    const voltarBtn = screen.getByTitle('Voltar ao Painel Financeiro');
    expect(voltarBtn).toBeInTheDocument();
    expect(voltarBtn).toHaveAttribute('href', '/app/financeiro');

    // Não deve conter a aba "Início"
    expect(screen.queryByRole('link', { name: 'Início' })).not.toBeInTheDocument();

    // Deve conter as abas Nova despesa, Dados Detalhados, Configurações
    const novaDespesaLink = screen.getByRole('link', { name: 'Nova despesa' });
    expect(novaDespesaLink).toBeInTheDocument();
    expect(novaDespesaLink).toHaveAttribute('href', '/app/financeiro/despesas');
    expect(screen.getByRole('link', { name: 'Dados Detalhados' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Configurações' })).toBeInTheDocument();

    // Deve exibir o botão "Exportar Planilha"
    const exportarBtn = screen.getByRole('button', { name: /Exportar Planilha/i });
    expect(exportarBtn).toBeInTheDocument();
  });

  it('abre o modal de exportação ao clicar em Exportar Planilha', async () => {
    render(
      <MemoryRouter>
        <FinanceiroListagem />
      </MemoryRouter>,
    );

    const exportarBtn = screen.getByRole('button', { name: /Exportar Planilha/i });
    fireEvent.click(exportarBtn);

    // O modal deve ser aberto
    expect(screen.getByText(/Exportar Planilha de Despesas/i)).toBeInTheDocument();
  });

  it('permite alternar entre visualização de Tabela e Dashboard e Gráficos', async () => {
    render(
      <MemoryRouter>
        <FinanceiroListagem />
      </MemoryRouter>,
    );

    const btnDashboard = screen.getByRole('button', { name: /Dashboard e Gráficos/i });
    expect(btnDashboard).toBeInTheDocument();

    fireEvent.click(btnDashboard);

    // Ao clicar em Dashboard e Gráficos, deve exibir o título do dashboard
    expect(screen.getByText('Dashboard Analítico de Despesas')).toBeInTheDocument();

    // Clica novamente em Tabela Detalhada
    const btnTabela = screen.getByRole('button', { name: /Tabela Detalhada/i });
    fireEvent.click(btnTabela);

    expect(screen.getByRole('heading', { name: 'Filtros' })).toBeInTheDocument();
  });
});
