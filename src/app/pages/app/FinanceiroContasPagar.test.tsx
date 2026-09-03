import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FinanceiroContasPagar from './FinanceiroContasPagar';
import { salvarContasPagar } from '../../utils/contasPagarOneDriveApi';
import * as supabaseService from '../../services/contasPagarSupabaseService';

const hoje = new Date();
const mesCompetencia = String(hoje.getMonth() + 1).padStart(2, '0');
const anoCompetencia = String(hoje.getFullYear());

const contaMock = {
  id: 'cp-teste-inicial',
  matrizId: 'matriz-padrao',
  unidadeId: 'u-patos',
  unidadeNome: 'UNIDADE PATOS',
  tipoConta: 'Energia Elétrica',
  mesCompetencia,
  anoCompetencia,
  dataVencimento: hoje.toISOString().split('T')[0],
  dataEmissao: hoje.toISOString().split('T')[0],
  valor: 450,
  status: 'PENDENTE' as const,
  arquivoConta: {
    nome: 'fatura_luz.pdf',
    url: '#',
    tamanhoBytes: 120000,
  },
  createdAt: hoje.toISOString(),
  updatedAt: hoje.toISOString(),
};

describe('FinanceiroContasPagar', () => {
  beforeEach(() => {
    localStorage.clear();
    salvarContasPagar([{ ...contaMock }]);
    vi.spyOn(supabaseService, 'carregarContasPagarDoSupabase').mockResolvedValue([{ ...contaMock }]);
    vi.spyOn(supabaseService, 'salvarContaPagarNoSupabase').mockImplementation(async (c: any) => c);
    vi.spyOn(supabaseService, 'excluirContaPagarDoSupabase').mockImplementation(async () => {
      salvarContasPagar([]);
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renderiza o cabeçalho, KPIs, status da Nuvem Supabase e coluna Arquivos renomeada', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Contas a Pagar & Arquivos Digitais/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Nuvem Supabase Ativa/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Backup dos Arquivos/i })).toBeInTheDocument();

    // Coluna renomeada para "Arquivos"
    expect(screen.getByRole('columnheader', { name: /^Arquivos$/i })).toBeInTheDocument();

    // Abas
    expect(screen.getByRole('button', { name: /Depósito para Pagamento/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Arquivos Digitais Pagos/i })).toBeInTheDocument();

    // Botão de Nova Conta
    expect(screen.getByRole('button', { name: /Nova Conta a Pagar/i })).toBeInTheDocument();
  });

  it('permite abrir o modal de Nuvem Supabase & Backups Garantidos', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    const btnNuvem = await screen.findByRole('button', { name: /Nuvem Supabase Ativa/i });
    fireEvent.click(btnNuvem);

    expect(await screen.findByText(/Nuvem Supabase & Backups Garantidos/i)).toBeInTheDocument();
    expect(screen.getByText(/Baixar Cópia de Segurança Completa/i)).toBeInTheDocument();
    expect(screen.getByText(/Sincronizar Agora com o Banco em Nuvem/i)).toBeInTheDocument();
  });

  it('permite cadastrar uma nova conta a pagar que entra em Depósito para pagamento', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    const btnNovaConta = await screen.findByRole('button', { name: /Nova Conta a Pagar/i });
    fireEvent.click(btnNovaConta);

    expect(screen.getByText(/Lance o boleto\/fatura/i)).toBeInTheDocument();

    // Preenche valor
    const inputValor = screen.getByPlaceholderText('0,00');
    fireEvent.change(inputValor, { target: { value: '350.00' } });

    // Submete
    const btnSalvar = screen.getByRole('button', { name: /Cadastrar e Salvar na Nuvem/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(screen.getByText(/salva na nuvem Supabase com segurança/i)).toBeInTheDocument();
    });
  });

  it('permite alternar entre as abas Depósito para Pagamento e Arquivos Digitais', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    const abaArquivosDigitais = await screen.findByRole('button', { name: /Arquivos Digitais Pagos/i });
    fireEvent.click(abaArquivosDigitais);

    // Na aba de Arquivos Digitais deve mostrar coluna Valor Pago ou informações de quitação
    expect(screen.getByText(/Data Pagamento/i)).toBeInTheDocument();
    expect(screen.getByText(/Valor Pago/i)).toBeInTheDocument();
  });

  it('permite abrir o modal pelo botão de + e cadastrar um novo tipo de conta personalizado', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    // Clica no botão + do Tipo de Conta
    const btnNovoTipo = screen.getByRole('button', { name: /Cadastrar novo Tipo de Conta/i });
    fireEvent.click(btnNovoTipo);

    expect(await screen.findByText(/Novo Tipo de Conta/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Ex.: Segurança Patrimonial/i)).toBeInTheDocument();

    // Digita novo tipo
    const inputNome = screen.getByPlaceholderText(/Ex.: Segurança Patrimonial/i);
    fireEvent.change(inputNome, { target: { value: 'Assessoria Contábil Especial' } });

    // Submete
    const btnCadastrar = screen.getByRole('button', { name: /Salvar Tipo de Conta/i });
    fireEvent.click(btnCadastrar);

    await waitFor(() => {
      expect(screen.getByText(/Novo tipo de conta "Assessoria Contábil Especial" cadastrado com sucesso!/i)).toBeInTheDocument();
    });

    // Deve sumir após 1,5 segundos
    await waitFor(
      () => {
        expect(
          screen.queryByText(/Novo tipo de conta "Assessoria Contábil Especial" cadastrado com sucesso!/i)
        ).not.toBeInTheDocument();
      },
      { timeout: 2500 }
    );
  });

  it('permite deletar um tipo de conta no modal de Novo Tipo de Conta', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    // Abre o modal de Novo Tipo de Conta
    const btnNovoTipo = screen.getByRole('button', { name: /Cadastrar novo Tipo de Conta/i });
    fireEvent.click(btnNovoTipo);

    expect(await screen.findByText(/Novo Tipo de Conta/i)).toBeInTheDocument();

    // Localiza o botão de excluir do tipo "Água"
    const btnExcluir = screen.getByTitle(/Excluir tipo "Água"/i);
    expect(btnExcluir).toBeInTheDocument();
    fireEvent.click(btnExcluir);

    await waitFor(() => {
      expect(screen.getByText(/Tipo de conta "Água" removido com sucesso!/i)).toBeInTheDocument();
    });
  });

  it('exibe contas da competência atual e mostra orientação ao limpar todos os filtros', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    // Inicialmente inicia com mês e ano atuais ativos, então as contas são exibidas
    expect(await screen.findByText(/Filtro ativo: exibindo/i)).toBeInTheDocument();

    // Clica em Limpar Filtros para deixar nenhum filtro selecionado
    const btnLimpar = screen.getByRole('button', { name: /Limpar Filtros/i });
    fireEvent.click(btnLimpar);

    // Agora deve exigir a seleção de filtros
    expect(await screen.findByText(/Selecione algum dos filtros para exibir as contas a pagar/i)).toBeInTheDocument();

    // Ativa filtro pela busca rápida
    const inputBusca = screen.getByPlaceholderText(/Buscar por unidade, tipo.../i);
    fireEvent.change(inputBusca, { target: { value: 'Energia' } });

    // A mensagem de orientação deve sumir e exibir os registros
    await waitFor(() => {
      expect(screen.queryByText(/Selecione algum dos filtros para exibir as contas a pagar/i)).not.toBeInTheDocument();
    });
  });

  it('permite abrir o modal de edição de uma conta existente e salvar as alterações', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    // Ativa filtro para listar contas
    const inputBusca = screen.getByPlaceholderText(/Buscar por unidade, tipo.../i);
    fireEvent.change(inputBusca, { target: { value: 'Patos' } });

    // Localiza o botão de editar de uma conta existente
    const btnEditar = (await screen.findAllByTitle(/Editar Dados da Conta/i))[0];
    expect(btnEditar).toBeInTheDocument();
    fireEvent.click(btnEditar);

    expect(await screen.findByText(/Editar Conta a Pagar/i)).toBeInTheDocument();

    // Altera o valor da conta
    const inputsNumero = screen.getAllByRole('spinbutton');
    const inputValor = inputsNumero[inputsNumero.length - 1];
    fireEvent.change(inputValor, { target: { value: '990.50' } });

    // Clica em Salvar Alterações
    const btnSalvar = screen.getByRole('button', { name: /Salvar Alterações/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(screen.getByText(/atualizada com sucesso na nuvem/i)).toBeInTheDocument();
    });
  });

  it('exibe a mensagem de remoção ao excluir uma conta e a mensagem some após 1,5 segundos', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    // Ativa filtro para listar contas
    const inputBusca = screen.getByPlaceholderText(/Buscar por unidade, tipo.../i);
    fireEvent.change(inputBusca, { target: { value: 'Patos' } });

    const btnExcluir = (await screen.findAllByTitle(/Remover Conta/i))[0];
    expect(btnExcluir).toBeInTheDocument();
    fireEvent.click(btnExcluir);

    expect(await screen.findByText(/Lançamento removido com sucesso da nuvem e do dispositivo/i)).toBeInTheDocument();

    await waitFor(
      () => {
        expect(screen.queryByText(/Lançamento removido com sucesso da nuvem e do dispositivo/i)).not.toBeInTheDocument();
      },
      { timeout: 3500 }
    );
  });

  it('exibe a mensagem de backup gerado com sucesso e a mensagem some após 1,5 segundos', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    const btnBackup = screen.getByRole('button', { name: /Backup dos Arquivos/i });
    fireEvent.click(btnBackup);

    expect(await screen.findByText(/Backup gerado com sucesso!/i)).toBeInTheDocument();

    await waitFor(
      () => {
        expect(screen.queryByText(/Backup gerado com sucesso!/i)).not.toBeInTheDocument();
      },
      { timeout: 3500 }
    );
  });

  it('permite abrir o modal de seleção de filtros pelo botão e abrir o modal de carregamento ao aplicar filtros', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    // Clica no botão Selecionar Filtros
    const btnSelecionarFiltros = screen.getByRole('button', { name: /Selecionar Filtros/i });
    fireEvent.click(btnSelecionarFiltros);

    // Verifica que o modal de seleção abriu
    expect(await screen.findByText(/Filtrar Contas a Pagar & Arquivos/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Aplicar Filtros e Carregar/i })).toBeInTheDocument();

    // Clica em Aplicar Filtros e Carregar
    const btnAplicarModal = screen.getByRole('button', { name: /Aplicar Filtros e Carregar/i });
    fireEvent.click(btnAplicarModal);

    // O modal de carregamento deve abrir exibindo o título
    expect(await screen.findByText(/Carregando Contas a Pagar/i)).toBeInTheDocument();
  });

  it('organiza as contas da menor data de vencimento para a maior data', async () => {
    const c1 = {
      ...contaMock,
      id: 'cp-1',
      dataVencimento: `${anoCompetencia}-${mesCompetencia}-25`,
      valor: 200,
    };
    const c2 = {
      ...contaMock,
      id: 'cp-2',
      dataVencimento: `${anoCompetencia}-${mesCompetencia}-05`,
      valor: 100,
    };
    const c3 = {
      ...contaMock,
      id: 'cp-3',
      dataVencimento: `${anoCompetencia}-${mesCompetencia}-12`,
      valor: 150,
    };
    vi.spyOn(supabaseService, 'carregarContasPagarDoSupabase').mockResolvedValue([c1, c2, c3]);

    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    // As datas exibidas devem estar em ordem cronológica crescente: 05, 12, 25
    const datas = await screen.findAllByText(new RegExp(`\\d{2}\\/${mesCompetencia}\\/${anoCompetencia}`));
    expect(datas.length).toBe(3);
    expect(datas[0].textContent).toContain(`05/${mesCompetencia}/${anoCompetencia}`);
    expect(datas[1].textContent).toContain(`12/${mesCompetencia}/${anoCompetencia}`);
    expect(datas[2].textContent).toContain(`25/${mesCompetencia}/${anoCompetencia}`);
  });
});
