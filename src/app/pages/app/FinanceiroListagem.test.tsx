import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FinanceiroListagem from './FinanceiroListagem';

// Mock do ResizeObserver para o Recharts rodar no ambiente de testes jsdom
global.ResizeObserver = class ResizeObserver {
  observe() { }
  unobserve() { }
  disconnect() { }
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
  financeiroListarRegrasImportacao: vi.fn().mockResolvedValue([]),
  financeiroObterRegrasImportacaoLocal: vi.fn().mockReturnValue([]),
  financeiroCriarRegraImportacao: vi.fn().mockResolvedValue({ id: 'regra-nova' }),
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

  it('permite editar em lote todas as despesas filtradas de uma vez só (ex: corrigir Tipo e Custo)', async () => {
    const {
      financeiroListarCatalogos,
      financeiroListarDespesas,
      financeiroAtualizarDespesa,
    } = await import('../../utils/financeiroApi');

    vi.mocked(financeiroListarCatalogos).mockResolvedValue({
      custo: ['Fixo', 'Variável'],
      fonte_financeira: ['Conta Principal'],
      unidade: ['Matriz'],
      tipo: ['Laboratório de Apoio', 'Fornecedor'],
      forma_pagamento: ['PIX', 'Boleto'],
    });

    vi.mocked(financeiroListarDespesas).mockResolvedValue([
      {
        id: 401,
        data_transacao: '2026-06-15',
        descricao: 'CDH Reagentes',
        valor: 1229.96,
        unidade: 'Matriz',
        tipo: 'Laboratório de Apoio',
        custo: 'Fixo',
        forma_pagamento: 'PIX',
      },
      {
        id: 402,
        data_transacao: '2026-06-09',
        descricao: 'CDH Reagentes 1 de 3',
        valor: 581.05,
        unidade: 'Matriz',
        tipo: 'Laboratório de Apoio',
        custo: 'Fixo',
        forma_pagamento: 'PIX',
      },
      {
        id: 403,
        data_transacao: '2026-06-09',
        descricao: 'CDH Reagentes 1 de 3',
        valor: 581.05,
        unidade: 'Matriz',
        tipo: 'Laboratório de Apoio',
        custo: 'Fixo',
        forma_pagamento: 'PIX',
      },
    ]);

    render(
      <MemoryRouter>
        <FinanceiroListagem />
      </MemoryRouter>,
    );

    const inputDescricao = screen.getByPlaceholderText(/Buscar por descrição/i);
    fireEvent.change(inputDescricao, { target: { value: 'cdh' } });
    fireEvent.click(screen.getByRole('button', { name: /Atualizar/i }));

    // 402 e 403 são unificados em 1 linha exibida -> 2 registros exibidos
    expect(await screen.findByRole('table')).toBeInTheDocument();
    const btnEditarLote = screen.getByRole('button', { name: /Editar filtradas \(2\)/i });
    fireEvent.click(btnEditarLote);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Editar despesas em lote')).toBeInTheDocument();

    // Seleciona novo Tipo e novo Custo
    fireEvent.change(within(dialog).getByLabelText('Tipo'), {
      target: { value: 'Fornecedor' },
    });
    fireEvent.change(within(dialog).getByLabelText('Categoria (Custo)'), {
      target: { value: 'Variável' },
    });

    fireEvent.click(within(dialog).getByRole('button', { name: /Aplicar em 2 despesa\(s\)/i }));

    expect(
      await screen.findByText(/2 despesa\(s\) atualizada\(s\) em 3 lançamentos com sucesso!/i),
    ).toBeInTheDocument();

    // Deve ter atualizado os 3 IDs reais (401, 402 e 403) apenas com os campos alterados
    expect(financeiroAtualizarDespesa).toHaveBeenCalledTimes(3);
    expect(financeiroAtualizarDespesa).toHaveBeenCalledWith(401, {
      tipo: 'Fornecedor',
      custo: 'Variável',
    });
    expect(financeiroAtualizarDespesa).toHaveBeenCalledWith(402, {
      tipo: 'Fornecedor',
      custo: 'Variável',
    });
    expect(financeiroAtualizarDespesa).toHaveBeenCalledWith(403, {
      tipo: 'Fornecedor',
      custo: 'Variável',
    });
  });

  it('permite selecionar despesas específicas na tabela e substituir trecho da descrição em lote', async () => {
    const {
      financeiroListarCatalogos,
      financeiroListarDespesas,
      financeiroAtualizarDespesa,
    } = await import('../../utils/financeiroApi');

    vi.mocked(financeiroListarCatalogos).mockResolvedValue({
      custo: ['Fixo', 'Variável'],
      fonte_financeira: [],
      unidade: ['Matriz'],
      tipo: ['Laboratório de Apoio', 'Fornecedor'],
      forma_pagamento: ['PIX'],
    });

    vi.mocked(financeiroListarDespesas).mockResolvedValue([
      {
        id: 501,
        data_transacao: '2026-06-10',
        descricao: 'CDH Reagentes 1 de 3',
        valor: 500,
        unidade: 'Matriz',
        tipo: 'Laboratório de Apoio',
      },
      {
        id: 502,
        data_transacao: '2026-06-08',
        descricao: 'CDH Reagentes 2 de 3',
        valor: 700,
        unidade: 'Matriz',
        tipo: 'Laboratório de Apoio',
      },
      {
        id: 503,
        data_transacao: '2026-06-05',
        descricao: 'Outro Lab Apoio',
        valor: 300,
        unidade: 'Matriz',
        tipo: 'Laboratório de Apoio',
      },
    ]);

    render(
      <MemoryRouter>
        <FinanceiroListagem />
      </MemoryRouter>,
    );

    const inputsDate = document.querySelectorAll('input[type="date"]');
    fireEvent.change(inputsDate[0], { target: { value: '2026-06-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Atualizar/i }));

    expect(await screen.findByRole('table')).toBeInTheDocument();

    // Marca apenas as duas despesas do CDH
    fireEvent.click(screen.getByLabelText('Selecionar despesa CDH Reagentes 1 de 3'));
    fireEvent.click(screen.getByLabelText('Selecionar despesa CDH Reagentes 2 de 3'));

    const btnEditarSelecionadas = screen.getByRole('button', { name: /Editar selecionadas \(2\)/i });
    fireEvent.click(btnEditarSelecionadas);

    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Tipo'), {
      target: { value: 'Fornecedor' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Substituir trecho' }));
    fireEvent.change(within(dialog).getByLabelText('Texto a localizar'), {
      target: { value: 'CDH Reagentes' },
    });
    fireEvent.change(within(dialog).getByLabelText('Substituir por'), {
      target: { value: 'CDH Fornecedor' },
    });

    fireEvent.click(within(dialog).getByRole('button', { name: /Aplicar em 2 despesa\(s\)/i }));

    expect(await screen.findByText(/2 despesa\(s\) atualizada\(s\) com sucesso!/i)).toBeInTheDocument();
    expect(financeiroAtualizarDespesa).toHaveBeenCalledTimes(2);
    expect(financeiroAtualizarDespesa).toHaveBeenCalledWith(501, {
      tipo: 'Fornecedor',
      descricao: 'CDH Fornecedor 1 de 3',
    });
    expect(financeiroAtualizarDespesa).toHaveBeenCalledWith(502, {
      tipo: 'Fornecedor',
      descricao: 'CDH Fornecedor 2 de 3',
    });
    expect(financeiroAtualizarDespesa).not.toHaveBeenCalledWith(503, expect.anything());
  });

  it('permite filtrar no campo Custo por despesas não informadas, inferidas pela categoria, inferidas como Fixo ou sem classificação', async () => {
    const { financeiroListarDespesas, financeiroListarCatalogos } = await import('../../utils/financeiroApi');
    vi.mocked(financeiroListarCatalogos).mockResolvedValue({
      custo: ['Fixo', 'Variável'],
      fonte_financeira: [],
      unidade: ['Matriz'],
      tipo: ['Folha de pagamento', 'Reagentes', 'Outros'],
      forma_pagamento: ['PIX'],
    });
    vi.mocked(financeiroListarDespesas).mockResolvedValue([
      {
        id: 601,
        data_transacao: '2026-06-10',
        descricao: 'Aluguel Unidade Central',
        custo: 'Fixo',
        tipo: 'Aluguel',
        unidade: 'Matriz',
        valor: 2000,
      },
      {
        id: 602,
        data_transacao: '2026-06-11',
        descricao: 'Folha Complementar Sem Custo',
        custo: '',
        tipo: 'Folha de pagamento',
        unidade: 'Matriz',
        valor: 1500,
      },
      {
        id: 603,
        data_transacao: '2026-06-12',
        descricao: 'Compra Reagente Sem Custo',
        custo: '',
        tipo: 'Reagentes',
        unidade: 'Matriz',
        valor: 800,
      },
      {
        id: 604,
        data_transacao: '2026-06-13',
        descricao: 'Despesa Avulsa Sem Categoria',
        custo: '',
        tipo: 'Diversos',
        unidade: 'Matriz',
        valor: 400,
      },
    ]);

    render(
      <MemoryRouter>
        <FinanceiroListagem />
      </MemoryRouter>,
    );

    const selectCusto = screen.getByLabelText('Custo');

    // 1. Não informado (Custo em branco): 602, 603, 604 (exclui 601 que já tem Fixo)
    fireEvent.change(selectCusto, { target: { value: '__NAO_INFORMADO__' } });
    fireEvent.click(screen.getByRole('button', { name: /Atualizar/i }));
    expect(await screen.findByText('Folha Complementar Sem Custo')).toBeInTheDocument();
    expect(screen.getByText('Compra Reagente Sem Custo')).toBeInTheDocument();
    expect(screen.getByText('Despesa Avulsa Sem Categoria')).toBeInTheDocument();
    expect(screen.queryByText('Aluguel Unidade Central')).not.toBeInTheDocument();

    // 2. Inferidos pela categoria (sem Custo): 602 (Fixo) e 603 (Variável)
    fireEvent.change(selectCusto, { target: { value: '__INFERIDOS__' } });
    fireEvent.click(screen.getByRole('button', { name: /Atualizar/i }));
    expect(await screen.findByText('Folha Complementar Sem Custo')).toBeInTheDocument();
    expect(screen.getByText('Compra Reagente Sem Custo')).toBeInTheDocument();
    expect(screen.queryByText('Despesa Avulsa Sem Categoria')).not.toBeInTheDocument();

    // 3. Inferidos como Fixo: apenas 602
    fireEvent.change(selectCusto, { target: { value: '__INFERIDO_FIXO__' } });
    fireEvent.click(screen.getByRole('button', { name: /Atualizar/i }));
    expect(await screen.findByText('Folha Complementar Sem Custo')).toBeInTheDocument();
    expect(screen.getByText(/Custo não informado • Inferido: Fixo/i)).toBeInTheDocument();
    expect(screen.queryByText('Compra Reagente Sem Custo')).not.toBeInTheDocument();

    // 4. Sem classificação: apenas 604
    fireEvent.change(selectCusto, { target: { value: '__SEM_CLASSIFICACAO__' } });
    fireEvent.click(screen.getByRole('button', { name: /Atualizar/i }));
    expect(await screen.findByText('Despesa Avulsa Sem Categoria')).toBeInTheDocument();
    expect(screen.queryByText('Folha Complementar Sem Custo')).not.toBeInTheDocument();
  });

  it('permite repassar regras de importação uma a uma nas despesas selecionadas dentro de Editar despesas em lote', async () => {
    const {
      financeiroListarDespesas,
      financeiroListarCatalogos,
      financeiroListarRegrasImportacao,
      financeiroAtualizarDespesa,
    } = await import('../../utils/financeiroApi');

    vi.mocked(financeiroListarCatalogos).mockResolvedValue({
      custo: ['Fixo', 'Variável'],
      fonte_financeira: ['SICREDI'],
      unidade: ['Matriz'],
      tipo: ['Energia', 'Aluguel', 'Insumos'],
      forma_pagamento: ['PIX', 'Boleto'],
    });
    vi.mocked(financeiroListarRegrasImportacao).mockResolvedValue([
      {
        id: 'regra-energisa',
        palavra_chave: 'energisa',
        custo: 'Fixo',
        tipo: 'Energia',
        fonte_financeira: 'SICREDI',
        forma_pagamento: 'Boleto',
        unidade: 'Matriz',
      },
      {
        id: 'regra-reagente',
        palavra_chave: 'reagente',
        custo: 'Variável',
        tipo: 'Insumos',
        unidade: 'Matriz',
      },
    ]);
    vi.mocked(financeiroListarDespesas).mockResolvedValue([
      {
        id: 701,
        data_transacao: '2026-07-10',
        descricao: 'Fatura Energisa Matriz',
        custo: '',
        tipo: '',
        unidade: 'Matriz',
        valor: 1200,
      },
      {
        id: 702,
        data_transacao: '2026-07-11',
        descricao: 'Despesa sem regra correspondente',
        custo: '',
        tipo: '',
        unidade: 'Matriz',
        valor: 300,
      },
      {
        id: 703,
        data_transacao: '2026-07-12',
        descricao: 'Compra Reagente Bioquimica',
        custo: '',
        tipo: '',
        unidade: 'Matriz',
        valor: 950,
      },
    ]);

    render(
      <MemoryRouter>
        <FinanceiroListagem />
      </MemoryRouter>,
    );

    const inputsDate = document.querySelectorAll('input[type="date"]');
    fireEvent.change(inputsDate[0], { target: { value: '2026-07-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Atualizar/i }));
    expect(await screen.findByRole('table')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Editar filtradas \(3\)/i }));
    const dialog = await screen.findByRole('dialog');

    fireEvent.click(within(dialog).getByRole('button', { name: /Repassar regras de importação \(uma a uma\)/i }));

    // Ordenação padrão da tabela é data decrescente: 703 (12/07), 702 (11/07), 701 (10/07)
    // Item 1 (703): regra reagente encontrada automaticamente -> aplica e vai para próxima
    expect(await within(dialog).findByText('Despesa 1 de 3')).toBeInTheDocument();
    expect(within(dialog).getByText('Compra Reagente Bioquimica')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Aplicar regra e ir para próxima/i }));

    await waitFor(() => {
      expect(financeiroAtualizarDespesa).toHaveBeenCalledWith(703, {
        custo: 'Variável',
        tipo: 'Insumos',
      });
    });

    // Item 2 (702): sem regra -> pula para a próxima
    expect(await within(dialog).findByText('Despesa 2 de 3')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Pular despesa/i }));

    // Item 3 (701): regra energisa -> aplica
    expect(await within(dialog).findByText('Despesa 3 de 3')).toBeInTheDocument();
    expect(within(dialog).getByText('Fatura Energisa Matriz')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Aplicar regra nesta despesa/i }));

    await waitFor(() => {
      expect(financeiroAtualizarDespesa).toHaveBeenCalledWith(701, {
        custo: 'Fixo',
        tipo: 'Energia',
        fonte_financeira: 'SICREDI',
        forma_pagamento: 'Boleto',
      });
    });
    expect(financeiroAtualizarDespesa).not.toHaveBeenCalledWith(702, expect.anything());
  });

  it('permite classificar e criar uma nova regra de importação na hora quando a despesa não possui regra correspondente', async () => {
    const {
      financeiroListarDespesas,
      financeiroListarCatalogos,
      financeiroListarRegrasImportacao,
      financeiroCriarRegraImportacao,
      financeiroAtualizarDespesa,
    } = await import('../../utils/financeiroApi');

    vi.mocked(financeiroListarCatalogos).mockResolvedValue({
      custo: ['Fixo', 'Variável'],
      fonte_financeira: ['Sicredi'],
      unidade: ['Matriz'],
      tipo: ['Despesas Jurídicas', 'Outros'],
      forma_pagamento: ['Pix'],
    });
    vi.mocked(financeiroListarRegrasImportacao).mockResolvedValue([]);
    vi.mocked(financeiroCriarRegraImportacao).mockResolvedValue({
      id: 'regra-custas',
      palavra_chave: 'CUSTAS DO PROCESSO',
      custo: 'Fixo',
      tipo: 'Despesas Jurídicas',
    });
    vi.mocked(financeiroListarDespesas).mockResolvedValue([
      {
        id: 801,
        data_transacao: '2026-08-02',
        descricao: 'CUSTAS DO PROCESSO CF 2',
        custo: '',
        tipo: '',
        unidade: 'Matriz',
        valor: 500,
      },
      {
        id: 802,
        data_transacao: '2026-08-01',
        descricao: 'CUSTAS DO PROCESSO CF 1',
        custo: '',
        tipo: '',
        unidade: 'Matriz',
        valor: 800,
      },
    ]);

    render(
      <MemoryRouter>
        <FinanceiroListagem />
      </MemoryRouter>,
    );

    const inputsDate = document.querySelectorAll('input[type="date"]');
    fireEvent.change(inputsDate[0], { target: { value: '2026-08-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Atualizar/i }));
    expect(await screen.findByRole('table')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Editar filtradas \(2\)/i }));
    const dialog = await screen.findByRole('dialog');

    fireEvent.click(within(dialog).getByRole('button', { name: /Repassar regras de importação \(uma a uma\)/i }));
    expect(await within(dialog).findByText('Despesa 1 de 2')).toBeInTheDocument();

    // Sem regra automática: preenche Novo Custo, Novo Tipo, ajusta palavra-chave e cria regra + aplica
    fireEvent.change(within(dialog).getByLabelText('Novo Custo'), { target: { value: 'Fixo' } });
    fireEvent.change(within(dialog).getByLabelText('Novo Tipo'), { target: { value: 'Despesas Jurídicas' } });
    fireEvent.change(within(dialog).getByLabelText('Palavra-chave da nova regra'), {
      target: { value: 'CUSTAS DO PROCESSO' },
    });

    fireEvent.click(within(dialog).getByRole('button', { name: /Criar regra, aplicar e ir para próxima/i }));

    await waitFor(() => {
      expect(financeiroCriarRegraImportacao).toHaveBeenCalledWith({
        palavra_chave: 'CUSTAS DO PROCESSO',
        custo: 'Fixo',
        tipo: 'Despesas Jurídicas',
        unidade: null,
        fonte_financeira: null,
        forma_pagamento: null,
      });
    });

    await waitFor(() => {
      expect(financeiroAtualizarDespesa).toHaveBeenCalledWith(801, {
        custo: 'Fixo',
        tipo: 'Despesas Jurídicas',
      });
    });

    // Como a nova regra foi adicionada em memória, a despesa 2 já reconhece automaticamente
    expect(await within(dialog).findByText('Despesa 2 de 2')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: /Aplicar regra nesta despesa/i }),
    ).toBeEnabled();
  });
});
