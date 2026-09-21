import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import FinanceiroDespesasDashboardView from '../../components/FinanceiroDespesasDashboardView';
import type { FinanceiroDespesa } from '../../utils/financeiroApi';

// Mock do ResizeObserver para o Recharts rodar no ambiente de testes jsdom
global.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

describe('FinanceiroDespesasDashboardView', () => {
  const mockDespesas: FinanceiroDespesa[] = [
    {
      id: 1,
      tipo: 'ALUGUEL',
      unidade: 'Matriz',
      valor: 2000,
      data_transacao: '2024-01-10',
      descricao: 'Aluguel do prédio sede',
      custo: 'Fixo',
      forma_pagamento: 'Boleto',
    },
    {
      id: 2,
      tipo: 'TELEFONES E CRÉDITOS',
      unidade: 'Matriz',
      valor: 350,
      data_transacao: '2024-01-15',
      descricao: 'Plano telefônico corporativo',
      custo: 'Fixo',
      forma_pagamento: 'PIX',
    },
    {
      id: 3,
      tipo: 'SISTEMAS E SOFTWARE',
      unidade: 'Condado',
      valor: 1500,
      data_transacao: '2024-02-05',
      descricao: 'Licença do sistema laboratorial',
      custo: 'Variável',
      forma_pagamento: 'Boleto',
    },
    {
      id: 4,
      tipo: 'CONTADOR',
      unidade: 'Cacimba de Areia',
      valor: 800,
      data_transacao: '2024-03-20',
      descricao: 'Honorários contábeis mensais',
      custo: 'Fixo',
      forma_pagamento: 'Transferência',
    },
  ];

  it('renderiza os KPIs principais com cálculo correto de valores acumulados', () => {
    render(
      <MemoryRouter>
        <FinanceiroDespesasDashboardView
          despesas={mockDespesas}
          unidadesOptions={['Matriz', 'Condado', 'Cacimba de Areia']}
        />
      </MemoryRouter>,
    );

    // Título do dashboard
    expect(screen.getByText('Dashboard Analítico de Despesas')).toBeInTheDocument();

    // Soma total: 2000 + 350 + 1500 + 800 = 4650
    // O texto formatado deve conter R$ 4.650,00
    const totalFormatado = '4.650,00';
    expect(screen.getAllByText(new RegExp(totalFormatado, 'i')).length).toBeGreaterThan(0);

    // Contagem de lançamentos
    expect(screen.getByText(/4 lançamento\(s\) registrado\(s\)/i)).toBeInTheDocument();

    // Card: Gastos da Matriz (2000 + 350 = 2.350,00)
    expect(screen.getByText('Gastos da Matriz')).toBeInTheDocument();
    expect(screen.getAllByText(/2\.350,00/i).length).toBeGreaterThan(0);

    // Top Categoria: Aluguel (2000)
    expect(screen.getAllByText('ALUGUEL').length).toBeGreaterThan(0);

    // Maior Lançamento: 2000
    expect(screen.getAllByText(/2\.000,00/i).length).toBeGreaterThan(0);

    // Novo Card: Top 5 Tipos com Maiores Gastos
    expect(screen.getByText('Top 5 Tipos com Maiores Gastos')).toBeInTheDocument();
    expect(screen.getByText('1º')).toBeInTheDocument();
  });

  it('permite filtrar por unidade específica e recalcular os indicadores', () => {
    render(
      <MemoryRouter>
        <FinanceiroDespesasDashboardView
          despesas={mockDespesas}
          unidadesOptions={['Matriz', 'Condado', 'Cacimba de Areia']}
        />
      </MemoryRouter>,
    );

    // Seleciona Condado no filtro de unidade
    const selectUnidade = screen.getByLabelText(/Unidade/i) || screen.getAllByRole('combobox')[0];
    fireEvent.change(selectUnidade, { target: { value: 'Condado' } });

    // Para Condado, temos apenas a despesa de 1500 (Licença do sistema)
    expect(screen.getAllByText(/1 lançamento\(s\) registrado\(s\)/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/1\.500,00/i).length).toBeGreaterThan(0);
  });

  it('permite aplicar atalhos de período rápidos', () => {
    render(
      <MemoryRouter>
        <FinanceiroDespesasDashboardView
          despesas={mockDespesas}
          unidadesOptions={['Matriz', 'Condado', 'Cacimba de Areia']}
        />
      </MemoryRouter>,
    );

    const btn1Semestre = screen.getByRole('button', { name: '1º Semestre' });
    fireEvent.click(btn1Semestre);

    // Deve estar com destaque de botão ativo
    expect(btn1Semestre.className).toContain('bg-[#2952F3]');
  });
});
