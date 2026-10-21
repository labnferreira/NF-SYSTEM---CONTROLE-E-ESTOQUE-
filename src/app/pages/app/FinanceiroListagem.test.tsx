import { fireEvent, render, screen, within } from '@testing-library/react';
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

    // Título principal deve ser Despesas
    expect(screen.getByRole('heading', { level: 1, name: 'Despesas' })).toBeInTheDocument();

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

  it('não exibe a listagem sem filtros e exibe o placeholder orientando filtrar', async () => {
    render(
      <MemoryRouter>
        <FinanceiroListagem />
      </MemoryRouter>,
    );

    // Deve exibir o card de aviso para aplicar filtros
    expect(screen.getByText('Aplique os filtros acima para exibir a listagem')).toBeInTheDocument();
    expect(screen.getByText(/Nenhum filtro aplicado. Selecione os filtros acima/i)).toBeInTheDocument();

    // A tabela com os cabeçalhos não deve estar presente
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('exibe a listagem após preencher o filtro e clicar em Atualizar', async () => {
    render(
      <MemoryRouter>
        <FinanceiroListagem />
      </MemoryRouter>,
    );

    // Preenche um filtro (ex: descrição)
    const inputDescricao = screen.getByPlaceholderText(/Buscar por descrição/i);
    fireEvent.change(inputDescricao, { target: { value: 'Material' } });

    // Antes de clicar em Atualizar, os filtros ainda não foram aplicados
    expect(screen.getByText('Aplique os filtros acima para exibir a listagem')).toBeInTheDocument();
    expect(screen.getByText(/Filtros alterados • Clique em Atualizar para aplicar/i)).toBeInTheDocument();

    // Clica em Atualizar
    const btnAtualizar = screen.getByRole('button', { name: /Atualizar/i });
    fireEvent.click(btnAtualizar);

    // Agora sim a tabela deve aparecer
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.queryByText('Aplique os filtros acima para exibir a listagem')).not.toBeInTheDocument();
    expect(screen.getByText(/Limpar Filtros/i)).toBeInTheDocument();
  });

  it('tab=dashboard funciona normalmente sem filtros', async () => {
    render(
      <MemoryRouter initialEntries={['/app/financeiro/listagem?tab=dashboard']}>
        <FinanceiroListagem />
      </MemoryRouter>,
    );

    // Deve carregar o dashboard sem exigir filtros
    expect(screen.getByText('Dashboard Analítico de Despesas')).toBeInTheDocument();
    expect(screen.queryByText('Aplique os filtros acima para exibir a listagem')).not.toBeInTheDocument();
  });

  it('unifica registros iguais (mesma data, mesma descrição exatamente igual e mesmo valor) em um só na tabela detalhada', async () => {
    const { financeiroListarDespesas, financeiroExcluirDespesa } = await import('../../utils/financeiroApi');
    vi.mocked(financeiroListarDespesas).mockResolvedValue([
      {
        id: 101,
        data_transacao: '2026-10-02',
        descricao: 'Papel A4 Sulfite',
        valor: 150.00,
        unidade: 'Matriz',
        tipo: 'Administrativo',
      },
      {
        id: 102,
        data_transacao: '2026-10-02',
        descricao: 'Papel A4 Sulfite',
        valor: 150.00,
        unidade: 'Matriz',
        tipo: 'Administrativo',
      },
      {
        id: 103,
        data_transacao: '2026-10-02',
        descricao: 'Cartucho Toner',
        valor: 200.00,
        unidade: 'Matriz',
        tipo: 'TI',
      },
    ]);

    // Simula janela de confirmação de exclusão
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(
      <MemoryRouter>
        <FinanceiroListagem />
      </MemoryRouter>,
    );

    // Aplica filtro por data de início e clica em Atualizar para carregar os itens na tabela detalhada
    const inputsDate = document.querySelectorAll('input[type="date"]');
    fireEvent.change(inputsDate[0], { target: { value: '2026-10-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Atualizar/i }));

    // A tabela detalhada deve exibir apenas 2 linhas de dados (os dois itens iguais viraram um só)
    expect(await screen.findByRole('table')).toBeInTheDocument();

    // Deve exibir Papel A4 Sulfite apenas UMA vez como linha
    const elementosDescricao = screen.getAllByText('Papel A4 Sulfite');
    expect(elementosDescricao).toHaveLength(1);

    // Deve exibir o badge indicando 2x unificados
    expect(screen.getByText('2x unificados')).toBeInTheDocument();

    // No resumo superior deve indicar registros exibidos e duplicata unificada
    expect(screen.getByText(/registro\(s\) exibido\(s\)/i)).toBeInTheDocument();
    expect(screen.getByText(/1 duplicata\(s\) idêntica\(s\) unificada\(s\)/i)).toBeInTheDocument();

    // O total deve somar cada item unificado uma única vez (150 + 200 = 350)
    expect(screen.getByText(/R\$\s*350,00/i)).toBeInTheDocument();

    // Ao clicar em Excluir no item unificado, deve excluir ambos os IDs (101 e 102)
    const linhaPapel = screen.getByText('Papel A4 Sulfite').closest('tr');
    expect(linhaPapel).not.toBeNull();
    const btnExcluirPapel = within(linhaPapel!).getByRole('button', { name: /Excluir/i });
    fireEvent.click(btnExcluirPapel);

    expect(window.confirm).toHaveBeenCalledWith(
      expect.stringContaining('2 lançamentos idênticos unificados serão excluídos')
    );
    expect(financeiroExcluirDespesa).toHaveBeenCalledWith(101);
    expect(financeiroExcluirDespesa).toHaveBeenCalledWith(102);
  });

  it('garante que os valores no dashboard e na tabela detalhada sejam rigorosamente iguais com despesas repetidas', async () => {
    const { financeiroListarDespesas } = await import('../../utils/financeiroApi');
    vi.mocked(financeiroListarDespesas).mockResolvedValue([
      {
        id: 201,
        data_transacao: '2026-10-05',
        descricao: 'Internet Fibra Óptica',
        valor: 400.0,
        unidade: 'Matriz',
        tipo: 'TI',
      },
      {
        id: 202,
        data_transacao: '2026-10-05',
        descricao: 'Internet Fibra Óptica',
        valor: 400.0,
        unidade: 'Matriz',
        tipo: 'TI',
      },
      {
        id: 203,
        data_transacao: '2026-10-05',
        descricao: 'Água Mineral',
        valor: 100.0,
        unidade: 'Matriz',
        tipo: 'Alimentação',
      },
    ]);

    render(
      <MemoryRouter>
        <FinanceiroListagem />
      </MemoryRouter>,
    );

    // Aplica filtro por data e clica em Atualizar para exibir a tabela
    const inputsDate = document.querySelectorAll('input[type="date"]');
    fireEvent.change(inputsDate[0], { target: { value: '2026-10-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Atualizar/i }));

    // Na tabela detalhada: total deve ser 400 + 100 = 500 (e não 400+400+100=900)
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.getByText(/R\$\s*500,00/i)).toBeInTheDocument();

    // Alterna para o Dashboard
    const btnDashboard = screen.getByRole('button', { name: /Dashboard e Gráficos/i });
    fireEvent.click(btnDashboard);

    // No dashboard, com os filtros sincronizados, o total no período também deve ser exatamente 500,00 e contar 2 contas
    expect(screen.getByText('Dashboard Analítico de Despesas')).toBeInTheDocument();
    expect(screen.getAllByText(/500,00/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/900,00/i)).not.toBeInTheDocument();
    expect(screen.getByText(/2 lançamento\(s\) registrado\(s\)/i)).toBeInTheDocument();
  });

  it('permite filtrar despesas pela Forma de Pagamento', async () => {
    const { financeiroListarCatalogos, financeiroListarDespesas } = await import('../../utils/financeiroApi');
    vi.mocked(financeiroListarCatalogos).mockResolvedValue({
      custo: [],
      fonte_financeira: [],
      unidade: [],
      tipo: [],
      forma_pagamento: ['Boleto', 'Cartão de Crédito', 'PIX'],
    });

    vi.mocked(financeiroListarDespesas).mockResolvedValue([
      {
        id: 301,
        data_transacao: '2026-10-10',
        descricao: 'Aluguel Imóvel',
        valor: 3500.0,
        unidade: 'Matriz',
        tipo: 'Infraestrutura',
        forma_pagamento: 'Boleto',
      },
      {
        id: 302,
        data_transacao: '2026-10-10',
        descricao: 'Combustível Transporte',
        valor: 250.0,
        unidade: 'Matriz',
        tipo: 'Transporte',
        forma_pagamento: 'PIX',
      },
      {
        id: 303,
        data_transacao: '2026-10-10',
        descricao: 'Serviço de Nuvem',
        valor: 600.0,
        unidade: 'Matriz',
        tipo: 'TI',
        forma_pagamento: 'Cartão de Crédito',
      },
    ]);

    render(
      <MemoryRouter>
        <FinanceiroListagem />
      </MemoryRouter>,
    );

    // Encontra o select de Forma de Pagamento
    const selectFP = await screen.findByRole('combobox', { name: /Forma de Pagamento/i });
    expect(selectFP).toBeInTheDocument();

    // Seleciona 'PIX'
    fireEvent.change(selectFP, { target: { value: 'PIX' } });

    // Clica em Atualizar
    fireEvent.click(screen.getByRole('button', { name: /Atualizar/i }));

    // A tabela deve exibir apenas a despesa com PIX
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.getByText('Combustível Transporte')).toBeInTheDocument();
    expect(screen.queryByText('Aluguel Imóvel')).not.toBeInTheDocument();
    expect(screen.queryByText('Serviço de Nuvem')).not.toBeInTheDocument();
    expect(screen.getByText(/💳 PIX/i)).toBeInTheDocument();

    // Agora altera para 'Boleto'
    fireEvent.change(selectFP, { target: { value: 'Boleto' } });
    fireEvent.click(screen.getByRole('button', { name: /Atualizar/i }));

    // A tabela deve exibir apenas o Aluguel Imóvel (Boleto)
    expect(await screen.findByText('Aluguel Imóvel')).toBeInTheDocument();
    expect(screen.queryByText('Combustível Transporte')).not.toBeInTheDocument();
    expect(screen.queryByText('Serviço de Nuvem')).not.toBeInTheDocument();
    expect(screen.getByText(/💳 Boleto/i)).toBeInTheDocument();
  });
});
