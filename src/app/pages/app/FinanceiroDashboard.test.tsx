import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
  });

  it('exibe painel de unidades, fontes financeiras e alertas de auditoria transversal', async () => {
    render(
      <MemoryRouter>
        <FinanceiroDashboard />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Resultado & Metas por Unidade (Matriz × Filiais)')).toBeInTheDocument();
    expect(screen.getByText('Movimento por Fonte Financeira / Banco')).toBeInTheDocument();
    expect(screen.getAllByText('Fonte Financeira').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Data das Despesas')).toBeInTheDocument();
  });
});
