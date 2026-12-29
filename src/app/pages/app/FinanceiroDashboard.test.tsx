import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FinanceiroDashboard from './FinanceiroDashboard';
import * as dashboardApi from '../../utils/financeiroDashboardApi';
import { criarConfigPadraoDashboard } from '../../utils/financeiroIndicadoresEngine';
import type { DashboardDadosBrutos } from '../../types/financeiroDashboard';

global.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

describe('FinanceiroDashboard', () => {
  beforeEach(() => {
    const hoje = new Date().toISOString().slice(0, 10);
    const comp = `${hoje.slice(0, 7)}-01`;
    const config = criarConfigPadraoDashboard();
    config.parametros = {
      saldoCaixaBancos: 40000,
      ativoCirculanteOutros: 0,
      passivoCirculanteOutros: 0,
      investimentoTotal: 150000,
      patrimonioLiquido: 100000,
      aliquotaImpostoPadraoPct: 0,
      depreciacaoAmortizacaoMensal: 0,
    };
    const mockDados: DashboardDadosBrutos = {
      despesas: [
        { id: 1, tipo: 'Aluguel', custo: 'Fixo', descricao: 'Aluguel Matriz', unidade: 'Matriz', valor: 15000, competencia: comp, data_pagamento: hoje },
        { id: 2, tipo: 'Insumos', custo: 'Variável', descricao: 'Reagentes', unidade: 'Matriz', valor: 25000, competencia: comp, data_pagamento: hoje },
      ],
      catalogos: {
        custo: [],
        fonte_financeira: [],
        unidade: ['Matriz'],
        tipo: ['Aluguel', 'Insumos'],
        forma_pagamento: [],
      },
      caixas: [
        {
          id: 'cx-1',
          unidadeNome: 'Matriz',
          dataCaixa: hoje,
          dataRecebimento: hoje,
          valorDinheiro: 10000,
          valorPix: 30000,
          valorDebito: 10000,
          valorCredito: 20000,
          valorOutros: 0,
          valorTotal: 70000,
          status: 'conferido',
          responsavel: 'Ana',
        },
      ],
      faturamentosPrefeituras: [],
      faturamentosPlanos: [],
      faturamentosOngs: [],
      contasPagar: [],
      despesasPrevistas: [],
      produtosEstoque: [{ id: 'p1', nome: 'Kit', qtdDisponivel: 50, valorUnitario: 100 }],
      estoqueHistorico: [],
      unidadesDisponiveis: ['Matriz'],
      config,
    };

    vi.spyOn(dashboardApi, 'carregarDadosBrutosDashboardFinanceiro').mockResolvedValue(mockDados);
    vi.spyOn(dashboardApi, 'salvarConfigDashboardFinanceiro').mockImplementation(async (cfg) => cfg);
    vi.spyOn(dashboardApi, 'salvarFormulaPersonalizadaDashboard').mockImplementation(async (cfg, formula) => ({
      ...cfg,
      formulasPersonalizadas: [formula, ...(cfg.formulasPersonalizadas || [])],
    }));
    vi.spyOn(dashboardApi, 'excluirFormulaPersonalizadaDashboard').mockImplementation(async (cfg, id) => ({
      ...cfg,
      formulasPersonalizadas: (cfg.formulasPersonalizadas || []).filter((f) => f.id !== id),
    }));
  });

  it('renderiza os KPIs executivos, DRE gerencial, matriz dos 15 indicadores + TPV e abre o modal de configuração', async () => {
    render(
      <MemoryRouter>
        <FinanceiroDashboard />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Dashboard Financeiro')).toBeInTheDocument();
    expect(screen.getByText('Faturamento Bruto')).toBeInTheDocument();
    expect(screen.getByText('DRE Gerencial do Período')).toBeInTheDocument();
    expect(screen.getByText('Matriz Completa dos 15 Indicadores Financeiros + TPV')).toBeInTheDocument();
    expect(screen.getByText('1. Faturamento (Receita Bruta)')).toBeInTheDocument();
    expect(screen.getByText('15. Cobertura de Juros')).toBeInTheDocument();
    expect(screen.getByText('TPV (Pagamentos Eletrônicos)')).toBeInTheDocument();

    // Abre modal único de parâmetros e metas
    fireEvent.click(screen.getByRole('button', { name: /Configurar Parâmetros & Metas/i }));
    expect(
      await screen.findByText('Parâmetros Patrimoniais e Metas'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Quantidade de Pacientes Atendidos por Ano/i),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/Pacientes em/i)).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Ano (ex: 2026)'), { target: { value: '2026' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ Adicionar ano/i }));
    expect(screen.getByLabelText('Pacientes em 2026')).toBeInTheDocument();

    // Alterna para aba Metas & Mercado
    fireEvent.click(screen.getByRole('button', { name: /2\. Metas & Mercado/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Defina a meta interna e a referência de mercado para cada indicador/i),
      ).toBeInTheDocument();
    });

    // Alterna para aba Classificação DRE (Tipo/Custo)
    fireEvent.click(screen.getByRole('button', { name: /3\. Classificação DRE/i }));
    await waitFor(() => {
      expect(screen.getByText(/Mapeamento por Tipo de Despesa/i)).toBeInTheDocument();
    });
  }, 15000);

  it('exibe painel de unidades e fontes financeiras sem bloco de conciliação', async () => {
    render(
      <MemoryRouter>
        <FinanceiroDashboard />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Resultado & Metas por Unidade (Matriz × Filiais)')).toBeInTheDocument();
    expect(screen.getByText('Movimento por Fonte Financeira / Banco')).toBeInTheDocument();
    expect(
      screen.queryByText('Conciliação & Pendências nos Demais Módulos Financeiros'),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText('Fonte Financeira').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Data das Despesas')).toBeInTheDocument();
  });

  it('só aplica os filtros selecionados em Contexto da Análise ao clicar no botão Filtrar', async () => {
    render(
      <MemoryRouter>
        <FinanceiroDashboard />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Faturamento Bruto')).toBeInTheDocument();

    // Seleciona um canal sem resultados ao invés de TODOS; antes de clicar em Filtrar não muda
    const selectCanal = screen.getByLabelText('Canal de Receita');
    fireEvent.change(selectCanal, { target: { value: 'PREFEITURAS' } });

    expect(screen.getByText(/Filtros alterados — clique em Filtrar para aplicar/i)).toBeInTheDocument();
    expect(screen.getByText(/1 lançamento\(s\) • Ticket médio/i)).toBeInTheDocument();

    // Ao clicar em Filtrar, exibe o modal de carregamento e aplica o rascunho no painel
    fireEvent.click(screen.getByRole('button', { name: /^Filtrar$/i }));
    expect(screen.getByText('Carregando dados...')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/0 lançamento\(s\) • Ticket médio/i)).toBeInTheDocument();
      expect(screen.queryByText('Carregando dados...')).not.toBeInTheDocument();
    });
  });

  it('permite criar uma fórmula personalizada no construtor visual e exibi-la no próprio dashboard', async () => {
    render(
      <MemoryRouter>
        <FinanceiroDashboard />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Indicadores & Gráficos Personalizados')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Nova Fórmula/i }));
    expect(await screen.findByText('Nova Fórmula Personalizada')).toBeInTheDocument();

    const dialog = screen.getByRole('dialog');
    const btnReceitaLiquidaMensal = within(dialog).getByRole('button', { name: /Receita Líquida Mensal/i });
    expect(btnReceitaLiquidaMensal).toBeInTheDocument();
    fireEvent.focus(btnReceitaLiquidaMensal);
    const tooltips = await screen.findAllByText(
      /Receita líquida dividida pelos meses com movimentação de receita no período/i,
    );
    expect(tooltips.length).toBeGreaterThanOrEqual(1);

    fireEvent.change(screen.getByLabelText(/Nome do Indicador/i), {
      target: { value: 'Peso dos Insumos (%)' },
    });
    fireEvent.change(screen.getByLabelText(/Formato/i), {
      target: { value: 'percentual' },
    });
    fireEvent.change(screen.getByLabelText(/Expressão da Fórmula/i), {
      target: { value: '(Despesa["Insumos"] / faturamento) * 100' },
    });

    // Prévia ao vivo dentro do modal: 25.000 / 70.000 * 100 = 35,7%
    expect(await within(dialog).findByText('35,7%')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Criar Fórmula no Dashboard/i }));

    await waitFor(() => {
      expect(screen.queryByText('Nova Fórmula Personalizada')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Peso dos Insumos (%)')).toBeInTheDocument();
    expect(screen.getAllByText('35,7%').length).toBeGreaterThanOrEqual(2);
  }, 15000);
});
