import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import FinanceiroHome from './FinanceiroHome';

describe('FinanceiroHome', () => {
  it('renderiza os 4 botões operacionais do financeiro sem a barra de abas e vincula despesas e receita', () => {
    render(
      <MemoryRouter>
        <FinanceiroHome />
      </MemoryRouter>,
    );

    // Barra de abas não deve estar presente na home do financeiro
    expect(screen.queryByLabelText('Navegação do financeiro')).not.toBeInTheDocument();

    // Botões principais presentes
    expect(screen.getByText('CONTAS')).toBeInTheDocument();
    expect(screen.getByText('DESPESAS')).toBeInTheDocument();
    expect(screen.getByText('RECEITA')).toBeInTheDocument();
    expect(screen.getByText('FATURAMENTO')).toBeInTheDocument();

    // Links operacionais
    const despesasLink = screen.getByRole('link', { name: /DESPESAS/i });
    expect(despesasLink).toHaveAttribute('href', '/app/financeiro/despesas');

    const receitaLink = screen.getByRole('link', { name: /RECEITA/i });
    expect(receitaLink).toHaveAttribute('href', '/app/financeiro/receita');
  });

  it('abre o Hub de Contas ao clicar em CONTAS, exibindo os dois botões no padrão do Hub de Faturamento', async () => {
    render(
      <MemoryRouter>
        <FinanceiroHome />
      </MemoryRouter>,
    );

    const btnContas = screen.getByRole('button', { name: /CONTAS/i });
    fireEvent.click(btnContas);

    // Deve exibir o título do Hub de Contas
    expect(await screen.findByText('Hub de Contas')).toBeInTheDocument();
    expect(
      screen.getByText(/Selecione a operação para gerenciar contas a pagar, arquivos digitais ou previsão de contas a receber/i)
    ).toBeInTheDocument();
    expect(screen.getByText('Módulo de Contas')).toBeInTheDocument();

    // 1. Botão Contas a Pagar
    const linkContasPagar = screen.getByRole('link', { name: /Contas a Pagar/i });
    expect(linkContasPagar).toBeInTheDocument();
    expect(linkContasPagar).toHaveAttribute('href', '/app/financeiro/contas-a-pagar');
    expect(screen.getByText('Boletos, arquivos digitais, depósitos e comprovantes')).toBeInTheDocument();

    // 2. Botão Contas a Receber (Recebíveis)
    const linkContasReceber = screen.getByRole('link', { name: /Contas a Receber/i });
    expect(linkContasReceber).toBeInTheDocument();
    expect(linkContasReceber).toHaveAttribute('href', '/app/financeiro/contas-a-receber');
    expect(screen.getByText('Recebíveis')).toBeInTheDocument();
    expect(screen.getByText('Previsão de recebíveis, faturas e entradas financeiras')).toBeInTheDocument();

    // Botão de retorno ao Painel Financeiro
    const btnVoltar = screen.getByRole('button', { name: /Voltar ao Painel Financeiro/i });
    fireEvent.click(btnVoltar);
    expect(screen.getByText('Painel Financeiro')).toBeInTheDocument();
  });

  it('carrega diretamente o Hub de Contas quando acessado com ?visao=contas', () => {
    render(
      <MemoryRouter initialEntries={['/app/financeiro?visao=contas']}>
        <FinanceiroHome />
      </MemoryRouter>,
    );

    expect(screen.getByText('Hub de Contas')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Contas a Pagar/i })).toHaveAttribute(
      'href',
      '/app/financeiro/contas-a-pagar'
    );
    expect(screen.getByRole('link', { name: /Contas a Receber/i })).toHaveAttribute(
      'href',
      '/app/financeiro/contas-a-receber'
    );
  });
});
