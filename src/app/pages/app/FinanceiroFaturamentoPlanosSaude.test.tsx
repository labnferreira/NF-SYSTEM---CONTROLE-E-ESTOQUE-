import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FinanceiroFaturamentoPlanosSaude from './FinanceiroFaturamentoPlanosSaude';
import FinanceiroHome from './FinanceiroHome';
import * as unidadesApi from '../../utils/unidadesApi';

describe('FinanceiroFaturamentoPlanosSaude', () => {
  beforeEach(() => {
    vi.spyOn(global, 'fetch').mockImplementation(() =>
      Promise.resolve({
        ok: false,
        status: 404,
        json: async () => [],
      } as any)
    );
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz - Centro', slug: 'matriz-centro', cidade: 'São Paulo', estado: 'SP', ativo: true },
      { id: 'u-2', nome: 'Unidade Sul', slug: 'unidade-sul', cidade: 'Curitiba', estado: 'PR', ativo: true },
    ]);
    localStorage.clear();
    const itensIniciais = [
      {
        id: 'plano-1',
        planoSaude: 'UNIMED',
        unidadeId: 'u-1',
        unidadeNome: 'Matriz - Centro',
        periodoInicial: '2026-08-01',
        periodoFinal: '2026-08-31',
        numeroNotaFiscal: 'LOTE-501',
        dataEmissao: '2026-09-05',
        valorFaturamento: 35000,
        acrescimosOuParcelas: 0,
        valorTotal: 35000,
        valorPago: 35000,
        valorPendente: 0,
        vencimento: '2026-09-20',
        dataPagamento: '2026-09-18',
        status: 'PAGO',
        formaPagamento: 'TRANSFERÊNCIA',
        fonteFinanceira: 'SICREDI',
      },
      {
        id: 'plano-2',
        planoSaude: 'BRADESCO SAÚDE',
        unidadeId: 'u-2',
        unidadeNome: 'Unidade Sul',
        periodoInicial: '2026-08-01',
        periodoFinal: '2026-08-31',
        numeroNotaFiscal: 'LOTE-502',
        dataEmissao: '2026-09-05',
        valorFaturamento: 18000,
        acrescimosOuParcelas: 0,
        valorTotal: 18000,
        valorPago: 0,
        valorPendente: 18000,
        vencimento: '2026-09-25',
        dataPagamento: '',
        status: 'PENDENTE',
        formaPagamento: 'TRANSFERÊNCIA',
        fonteFinanceira: 'SICREDI',
      },
    ];
    localStorage.setItem('labstock_faturamento_planos_saude_items', JSON.stringify(itensIniciais));
    localStorage.setItem('labstock_faturamento_planos_saude_lista', JSON.stringify(['UNIMED', 'BRADESCO SAÚDE', 'AMIL']));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('no Hub de Faturamento em /app/financeiro, o card de Plano de Saúde é um link ativo apontando para faturamento-planos-saude', async () => {
    render(
      <MemoryRouter initialEntries={['/app/financeiro?visao=faturamento']}>
        <FinanceiroHome />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Hub de Faturamento/i)).toBeInTheDocument();
    const linkPlanoSaude = screen.getByRole('link', { name: /Faturamento dos Planos de Saúde/i });
    expect(linkPlanoSaude).toBeInTheDocument();
    expect(linkPlanoSaude).toHaveAttribute('href', '/app/financeiro/faturamento-planos-saude');
  });

  it('renderiza o cabeçalho, os 4 cards de KPIs e solicita seleção de filtro para a tabela', async () => {
    render(
      <MemoryRouter>
        <FinanceiroFaturamentoPlanosSaude />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Faturamento dos Planos de Saúde/i)).toBeInTheDocument();
    // 4 KPIs presentes
    expect(screen.getByText(/Valores Pagos/i)).toBeInTheDocument();
    expect(screen.getByText(/Valores Pendentes/i)).toBeInTheDocument();
    expect(screen.getByText(/Valores a Vencer/i)).toBeInTheDocument();
    expect(screen.getByText(/Débitos Vencidos/i)).toBeInTheDocument();

    // Mensagem de estado inicial sem filtro
    expect(screen.getByText(/Selecione um plano de saúde ou filtro para visualizar a listagem/i)).toBeInTheDocument();

    // Botões principais
    expect(screen.getByRole('button', { name: /Gerenciar Planos de Saúde/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Novo Lançamento/i })).toBeInTheDocument();
  }, 15000);

  it('exibe a tabela e totais automaticamente ao pesquisar ou filtrar por plano de saúde', async () => {
    render(
      <MemoryRouter>
        <FinanceiroFaturamentoPlanosSaude />
      </MemoryRouter>
    );

    const inputBusca = await screen.findByPlaceholderText(/Buscar por plano de saúde/i);
    fireEvent.change(inputBusca, { target: { value: 'UNIMED' } });

    // A tabela deve exibir o item e o rodapé de totais
    expect(await screen.findAllByText(/UNIMED/i)).toBeDefined();
    expect(screen.getByText(/TOTAL DO FILTRO/i)).toBeInTheDocument();
    expect(screen.getByText('Status da Meta')).toBeInTheDocument();
  }, 15000);

  it('permite abrir o modal de Novo Lançamento e cadastrar um novo faturamento de plano de saúde vinculado a uma unidade', async () => {
    render(
      <MemoryRouter>
        <FinanceiroFaturamentoPlanosSaude />
      </MemoryRouter>
    );

    const btnNovo = await screen.findByRole('button', { name: /Novo Lançamento/i });
    fireEvent.click(btnNovo);

    expect(await screen.findByText(/Novo Faturamento de Plano de Saúde/i)).toBeInTheDocument();

    // Vincula a Unidade Sul
    const selectUnidade = screen.getByLabelText(/Unidade Vinculada/i);
    expect(selectUnidade).toBeInTheDocument();
    fireEvent.change(selectUnidade, { target: { value: 'Unidade Sul' } });

    // Preenche valor do faturamento
    const inputValor = screen.getByLabelText(/Valor do Faturamento \(R\$\) \*/i);
    fireEvent.change(inputValor, { target: { value: '9500' } });

    // Preenche número da nota/lote
    const inputNF = screen.getByLabelText(/Nº Nota Fiscal \/ Lote/i);
    fireEvent.change(inputNF, { target: { value: 'LOTE-AMIL-99' } });

    // Clica em cadastrar faturamento
    const btnCadastrar = screen.getByRole('button', { name: /Cadastrar Faturamento/i });
    const form = btnCadastrar.closest('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(screen.getByText(/cadastrado com sucesso/i)).toBeInTheDocument();
    });
  }, 15000);

  it('ao mudar o status para PAGO na tabela, abre o modal de Editar Faturamento exigindo todas as informações de pagamento', async () => {
    render(
      <MemoryRouter>
        <FinanceiroFaturamentoPlanosSaude />
      </MemoryRouter>
    );

    const inputBusca = await screen.findByPlaceholderText(/Buscar por plano de saúde/i);
    fireEvent.change(inputBusca, { target: { value: 'BRADESCO' } });

    await waitFor(() => {
      expect(screen.getByRole('cell', { name: /BRADESCO SAÚDE/i })).toBeInTheDocument();
      expect(screen.queryByRole('cell', { name: /UNIMED/i })).not.toBeInTheDocument();
    });

    // Localiza o combobox de status na linha da tabela do BRADESCO (NF LOTE-502)
    const selectStatusBradesco = screen.getByRole('combobox', { name: /Alterar status da NF LOTE-502/i });
    expect(selectStatusBradesco.value).toBe('PENDENTE');

    // Altera para PAGO
    fireEvent.change(selectStatusBradesco, { target: { value: 'PAGO' } });

    // Deve abrir o modal de Editar Faturamento de Plano de Saúde
    expect(await screen.findByText(/Editar Faturamento de Plano de Saúde/i)).toBeInTheDocument();
    expect(screen.getByText(/Informações obrigatórias para confirmação do pagamento \(PAGO\):/i)).toBeInTheDocument();

    const btnSalvar = screen.getByRole('button', { name: /Salvar Alterações/i });
    const form = btnSalvar.closest('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(screen.getByText(/atualizado com sucesso/i)).toBeInTheDocument();
    });
  }, 15000);

  it('permite abrir o modal de Gerenciar Planos de Saúde e adicionar uma nova operadora', async () => {
    render(
      <MemoryRouter>
        <FinanceiroFaturamentoPlanosSaude />
      </MemoryRouter>
    );

    const btnGerenciar = await screen.findByRole('button', { name: /Gerenciar Planos de Saúde/i });
    fireEvent.click(btnGerenciar);

    expect(await screen.findByText(/Cadastre, edite ou exclua as operadoras/i)).toBeInTheDocument();

    const inputNovo = screen.getByPlaceholderText(/Nome do novo plano/i);
    fireEvent.change(inputNovo, { target: { value: 'CASSI SAÚDE' } });

    const form = inputNovo.closest('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(screen.getByText(/adicionado com sucesso/i)).toBeInTheDocument();
      expect(screen.getAllByText(/CASSI SAÚDE/i).length).toBeGreaterThanOrEqual(1);
    });
  }, 15000);

  it('exibe o badge da unidade vinculada na listagem e permite filtrar por unidade', async () => {
    render(
      <MemoryRouter>
        <FinanceiroFaturamentoPlanosSaude />
      </MemoryRouter>
    );

    // Digita UNIMED na busca para abrir a listagem
    const inputBusca = await screen.findByPlaceholderText(/Buscar por plano de saúde/i);
    fireEvent.change(inputBusca, { target: { value: 'UNIMED' } });

    // Deve exibir o faturamento da UNIMED e o badge da unidade vinculada "Matriz - Centro"
    expect(await screen.findByRole('cell', { name: /UNIMED/i })).toBeInTheDocument();
    expect(screen.getByTitle(/Unidade vinculada: Matriz - Centro/i)).toBeInTheDocument();

    // Filtra pela Unidade Sul na barra de filtros
    const selectFiltroUnidade = screen.getByRole('combobox', { name: /Filtrar por Unidade/i });
    fireEvent.change(selectFiltroUnidade, { target: { value: 'Unidade Sul' } });

    // UNIMED não deve mais ser visível pois está vinculada à Matriz - Centro
    await waitFor(() => {
      expect(screen.queryByRole('cell', { name: /UNIMED/i })).not.toBeInTheDocument();
    });
  }, 15000);
});
