import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import FinanceiroHome from './FinanceiroHome';

describe('FinanceiroHome', () => {
  it('renderiza o cabeçalho compacto e os 4 cards da lista vertical com subtítulos e rotas corretas', () => {
    render(
      <MemoryRouter>
        <FinanceiroHome />
      </MemoryRouter>,
    );

    // Barra de abas não deve estar presente na home do financeiro
    expect(screen.queryByLabelText('Navegação do financeiro')).not.toBeInTheDocument();

    // Cabeçalho compacto
    expect(screen.getByText('Gestão Financeira')).toBeInTheDocument();
    expect(screen.getByText('Painel Financeiro')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Selecione o fluxo operacional para gerenciar despesas, arquivos digitais, receitas e faturamento do laboratório.',
      ),
    ).toBeInTheDocument();

    // 4 módulos principais com subtítulos
    expect(screen.getByText('Arquivos Digitais')).toBeInTheDocument();
    expect(screen.getByText('Boletos, notas fiscais e comprovantes')).toBeInTheDocument();

    expect(screen.getByText('Despesas')).toBeInTheDocument();
    expect(screen.getByText('Contas a pagar e saídas operacionais')).toBeInTheDocument();

    expect(screen.getByText('Receita')).toBeInTheDocument();
    expect(screen.getByText('Entradas, recebimentos e caixa')).toBeInTheDocument();

    expect(screen.getByText('Faturamento')).toBeInTheDocument();
    expect(screen.getByText('Convênios, guias e fechamento mensal')).toBeInTheDocument();

    // Links operacionais preservados
    const despesasLink = screen.getByRole('link', { name: /Despesas/i });
    expect(despesasLink).toHaveAttribute('href', '/app/financeiro/despesas');

    const receitaLink = screen.getByRole('link', { name: /Receita/i });
    expect(receitaLink).toHaveAttribute('href', '/app/financeiro/receita');

    // Botão Dashboard Financeiro com descrição logo abaixo dos 4 campos
    const linkDashboardFinanceiro = screen.getByRole('link', { name: /Dashboard Financeiro/i });
    expect(linkDashboardFinanceiro).toBeInTheDocument();
    expect(linkDashboardFinanceiro).toHaveAttribute('href', '/app/financeiro/dashboard');
    expect(
      screen.getByText(/Visão executiva consolidada do laboratório/i),
    ).toBeInTheDocument();
  });

  it('abre o Hub de Arquivos Digitais ao clicar em Arquivos Digitais e permite voltar ao painel', async () => {
    render(
      <MemoryRouter>
        <FinanceiroHome />
      </MemoryRouter>,
    );

    const btnArquivosDigitais = screen.getByRole('button', { name: /Arquivos Digitais/i });
    fireEvent.click(btnArquivosDigitais);

    // Deve exibir o título do Hub de Arquivos Digitais
    expect(await screen.findByText('Hub de Arquivos Digitais')).toBeInTheDocument();
    expect(
      screen.getByText(
        /Selecione a operação para gerenciar contas a pagar, arquivos digitais ou despesas previstas/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Módulo de Arquivos Digitais')).toBeInTheDocument();

    // 1. Contas a Pagar
    const linkContasPagar = screen.getByRole('link', { name: /Contas a Pagar/i });
    expect(linkContasPagar).toBeInTheDocument();
    expect(linkContasPagar).toHaveAttribute('href', '/app/financeiro/contas-a-pagar');
    expect(
      screen.getByText('Boletos, arquivos digitais, depósitos e comprovantes'),
    ).toBeInTheDocument();

    // 2. Despesas Previstas
    const linkDespesasPrevistas = screen.getByRole('link', { name: /Despesas Previstas/i });
    expect(linkDespesasPrevistas).toBeInTheDocument();
    expect(linkDespesasPrevistas).toHaveAttribute('href', '/app/financeiro/contas-a-receber');
    expect(screen.getByText('Previsão')).toBeInTheDocument();
    expect(
      screen.getByText('Previsão de despesas, faturas e saídas programadas'),
    ).toBeInTheDocument();

    // Botão de retorno ao Painel Financeiro
    const btnVoltar = screen.getByRole('button', { name: /Voltar ao Painel Financeiro/i });
    fireEvent.click(btnVoltar);
    expect(screen.getByText('Painel Financeiro')).toBeInTheDocument();
  });

  it('abre o Hub de Faturamento ao clicar em Faturamento e preserva os 4 canais', async () => {
    render(
      <MemoryRouter>
        <FinanceiroHome />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Faturamento/i }));

    expect(await screen.findByText('Hub de Faturamento')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Faturamento das Prefeituras/i })).toHaveAttribute(
      'href',
      '/app/financeiro/faturamento-prefeituras',
    );
    expect(screen.getByRole('link', { name: /Faturamento das Unidades/i })).toHaveAttribute(
      'href',
      '/app/financeiro/faturamento/unidades',
    );
    expect(screen.getByRole('link', { name: /Faturamento dos Planos de Saúde/i })).toHaveAttribute(
      'href',
      '/app/financeiro/faturamento-planos-saude',
    );
    expect(screen.getByRole('link', { name: /ONGs e Hospitais Parceiros/i })).toHaveAttribute(
      'href',
      '/app/financeiro/faturamento-ongs-hospitais',
    );

    // Garante que nenhum título é truncado com reticências (...) no mobile
    expect(screen.getByText('Faturamento das Prefeituras').className).not.toContain('truncate');
    expect(screen.getByText('Faturamento das Unidades').className).not.toContain('truncate');
    expect(screen.getByText('Faturamento dos Planos de Saúde').className).not.toContain('truncate');
    expect(screen.getByText('ONGs e Hospitais Parceiros').className).not.toContain('truncate');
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
      '/app/financeiro/contas-a-pagar',
    );
    expect(screen.getByRole('link', { name: /Despesas Previstas/i })).toHaveAttribute(
      'href',
      '/app/financeiro/contas-a-receber',
    );
  });
});
