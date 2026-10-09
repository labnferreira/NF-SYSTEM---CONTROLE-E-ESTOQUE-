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

    // Botões principais presentes (incluindo ARQUIVOS DIGITAIS no lugar de CONTAS)
    expect(screen.getByText('ARQUIVOS DIGITAIS')).toBeInTheDocument();
    expect(screen.getByText('DESPESAS')).toBeInTheDocument();
    expect(screen.getByText('RECEITA')).toBeInTheDocument();
    expect(screen.getByText('FATURAMENTO')).toBeInTheDocument();

    // Links operacionais
    const despesasLink = screen.getByRole('link', { name: /DESPESAS/i });
    expect(despesasLink).toHaveAttribute('href', '/app/financeiro/despesas');

    const receitaLink = screen.getByRole('link', { name: /RECEITA/i });
    expect(receitaLink).toHaveAttribute('href', '/app/financeiro/receita');
  });

  it('abre o Hub de Arquivos Digitais ao clicar em ARQUIVOS DIGITAIS, exibindo os dois botões no padrão do Hub de Faturamento', async () => {
    render(
      <MemoryRouter>
        <FinanceiroHome />
      </MemoryRouter>,
    );

    const btnArquivosDigitais = screen.getByRole('button', { name: /ARQUIVOS DIGITAIS/i });
    fireEvent.click(btnArquivosDigitais);

    // Deve exibir o título do Hub de Arquivos Digitais
    expect(await screen.findByText('Hub de Arquivos Digitais')).toBeInTheDocument();
    expect(
      screen.getByText(/Selecione a operação para gerenciar contas a pagar, arquivos digitais ou despesas previstas/i)
    ).toBeInTheDocument();
    expect(screen.getByText('Módulo de Arquivos Digitais')).toBeInTheDocument();

    // 1. Botão Contas a Pagar
    const linkContasPagar = screen.getByRole('link', { name: /Contas a Pagar/i });
    expect(linkContasPagar).toBeInTheDocument();
    expect(linkContasPagar).toHaveAttribute('href', '/app/financeiro/contas-a-pagar');
    expect(screen.getByText('Boletos, arquivos digitais, depósitos e comprovantes')).toBeInTheDocument();

    // 2. Botão Despesas Previstas
    const linkDespesasPrevistas = screen.getByRole('link', { name: /Despesas Previstas/i });
    expect(linkDespesasPrevistas).toBeInTheDocument();
    expect(linkDespesasPrevistas).toHaveAttribute('href', '/app/financeiro/contas-a-receber');
    expect(screen.getByText('Previsão')).toBeInTheDocument();
    expect(screen.getByText('Previsão de despesas, faturas e saídas programadas')).toBeInTheDocument();

    // Botão de retorno ao Painel Financeiro
    const btnVoltar = screen.getByRole('button', { name: /Voltar ao Painel Financeiro/i });
    fireEvent.click(btnVoltar);
    expect(screen.getByText('Painel Financeiro')).toBeInTheDocument();
  });

  it('carrega diretamente o Hub de Arquivos Digitais quando acessado com ?visao=contas', () => {
    render(
      <MemoryRouter initialEntries={['/app/financeiro?visao=contas']}>
        <FinanceiroHome />
      </MemoryRouter>,
    );

    expect(screen.getByText('Hub de Arquivos Digitais')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Contas a Pagar/i })).toHaveAttribute(
      'href',
      '/app/financeiro/contas-a-pagar'
    );
    expect(screen.getByRole('link', { name: /Despesas Previstas/i })).toHaveAttribute(
      'href',
      '/app/financeiro/contas-a-receber'
    );
  });
});
