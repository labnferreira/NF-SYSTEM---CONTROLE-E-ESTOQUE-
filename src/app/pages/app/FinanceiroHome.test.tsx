import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import FinanceiroHome from './FinanceiroHome';

describe('FinanceiroHome', () => {
  it('renderiza os 4 botões operacionais do financeiro sem a barra de abas e vincula despesas para /app/financeiro/despesas', () => {
    render(
      <MemoryRouter>
        <FinanceiroHome />
      </MemoryRouter>,
    );

    // Barra de abas não deve estar presente na home do financeiro
    expect(screen.queryByLabelText('Navegação do financeiro')).not.toBeInTheDocument();

    // Botões principais presentes
    expect(screen.getByText('Arquivos Digitais')).toBeInTheDocument();
    expect(screen.getByText('DESPESAS')).toBeInTheDocument();
    expect(screen.getByText('RECEITA')).toBeInTheDocument();
    expect(screen.getByText('FATURAMENTO')).toBeInTheDocument();

    // Links operacionais
    const arquivosDigitaisLink = screen.getByRole('link', { name: /Arquivos Digitais/i });
    expect(arquivosDigitaisLink).toHaveAttribute('href', '/app/financeiro/contas-a-pagar');

    const despesasLink = screen.getByRole('link', { name: /DESPESAS/i });
    expect(despesasLink).toHaveAttribute('href', '/app/financeiro/despesas');

    const receitaLink = screen.getByRole('link', { name: /RECEITA/i });
    expect(receitaLink).toHaveAttribute('href', '/app/financeiro/receita');
  });
});
