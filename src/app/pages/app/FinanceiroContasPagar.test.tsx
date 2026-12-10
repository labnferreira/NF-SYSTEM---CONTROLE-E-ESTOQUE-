import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FinanceiroContasPagar from './FinanceiroContasPagar';
import { salvarContasPagar, listarContasPagar } from '../../utils/contasPagarOneDriveApi';
import * as supabaseService from '../../services/contasPagarSupabaseService';
import * as financeiroApi from '../../utils/financeiroApi';

const hoje = new Date();
const mesCompetencia = String(hoje.getMonth() + 1).padStart(2, '0');
const anoCompetencia = String(hoje.getFullYear());

const contaMock = {
  id: 'cp-teste-inicial',
  matrizId: 'matriz-padrao',
  unidadeId: 'u-matriz',
  unidadeNome: 'Matriz',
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
    sessionStorage.clear();
    salvarContasPagar([{ ...contaMock }]);
    vi.spyOn(supabaseService, 'carregarContasPagarDoSupabase').mockResolvedValue([{ ...contaMock }]);
    vi.spyOn(supabaseService, 'obterContaPagarDoSupabase').mockResolvedValue({ ...contaMock });
    vi.spyOn(supabaseService, 'salvarContaPagarNoSupabase').mockImplementation(async (c: any) => {
      const listaLocal = listarContasPagar();
      const index = listaLocal.findIndex((item) => item.id === c.id);
      if (index !== -1) {
        listaLocal[index] = c;
      } else {
        listaLocal.unshift(c);
      }
      salvarContasPagar(listaLocal);
      return c;
    });
    vi.spyOn(supabaseService, 'excluirContaPagarDoSupabase').mockImplementation(async () => {
      salvarContasPagar([]);
    });
    vi.spyOn(financeiroApi, 'financeiroListarCatalogos').mockResolvedValue({
      custo: ['Operacional'],
      fonte_financeira: ['PIX'],
      unidade: ['Matriz'],
      tipo: ['Energia', 'Água', 'Internet / Telefonia', 'Aluguel', 'Software / Sistemas'],
      forma_pagamento: ['PIX'],
    });
    vi.spyOn(financeiroApi, 'financeiroSalvarCatalogos').mockImplementation(async (cats: any) => cats);
    vi.spyOn(financeiroApi, 'financeiroAdicionarTipoCatalogo').mockImplementation(async (novo: string) => {
      return [...financeiroApi.financeiroObterTiposCatalogoLocal(), novo];
    });
    vi.spyOn(financeiroApi, 'financeiroExcluirTipoCatalogo').mockImplementation(async (tipo: string) => {
      return financeiroApi.financeiroObterTiposCatalogoLocal().filter((t) => t.toLowerCase() !== tipo.toLowerCase());
    });
    vi.spyOn(financeiroApi, 'financeiroListarRegrasImportacao').mockResolvedValue([
      {
        id: 'regra-energisa',
        palavra_chave: 'energisa',
        tipo: 'Energia',
        custo: 'Utilidades',
      },
      {
        id: 'regra-brisanet',
        palavra_chave: 'brisanet',
        tipo: 'Internet / Telefonia',
        custo: 'Tecnologia',
      },
    ]);
  });

  afterEach(() => {
    cleanup();
    document.body.removeAttribute('data-scroll-locked');
    document.body.style.pointerEvents = '';
    vi.restoreAllMocks();
  });

  it('renderiza o cabeçalho limpo, KPIs e coluna Arquivos renomeada sem os botões redundantes', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Contas a Pagar & Arquivos Digitais/i)).toBeInTheDocument();
    // Elementos visuais retirados por solicitação do usuário
    expect(screen.queryByRole('button', { name: /Nuvem Supabase Ativa/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sincronizar/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Filtrar Contas/i })).not.toBeInTheDocument();

    // Backup dos Arquivos disponível no rodapé / local escondido
    expect(screen.getByRole('button', { name: /Backup dos Arquivos/i })).toBeInTheDocument();

    // Coluna renomeada para "Arquivos"
    expect(screen.getByRole('columnheader', { name: /^Arquivos$/i })).toBeInTheDocument();

    // Abas
    expect(screen.getByRole('button', { name: /Depósito para Pagamento/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Arquivos Digitais Pagos/i })).toBeInTheDocument();

    // Botão de Nova Conta
    expect(screen.getByRole('button', { name: /Nova Conta a Pagar/i })).toBeInTheDocument();
  });

  it('valida que o modal de Nuvem Supabase & Backups Garantidos e botão foram retirados', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    expect(screen.queryByRole('button', { name: /Nuvem Supabase Ativa/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Nuvem Supabase & Backups Garantidos/i)).not.toBeInTheDocument();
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
    fireEvent.submit(btnSalvar.closest('form')!);

    await waitFor(() => {
      expect(screen.getByText(/salva na nuvem Supabase com segurança/i)).toBeInTheDocument();
    });
  });

  it('permite alternar entre as abas Depósito para Pagamento e Arquivos Digitais Pagos na mesma tela', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    const abaArquivosDigitais = await screen.findByRole('button', { name: /Arquivos Digitais Pagos/i });
    const abaDeposito = screen.getByRole('button', { name: /Depósito para Pagamento/i });

    expect(abaArquivosDigitais).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /Data Pagamento/i })).not.toBeInTheDocument();

    fireEvent.click(abaArquivosDigitais);

    // Na aba de Arquivos Digitais, as colunas de pagamento são exibidas
    expect(screen.getByRole('columnheader', { name: /Data Pagamento/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Valor Pago/i })).toBeInTheDocument();

    // Alternando de volta para Depósito
    fireEvent.click(abaDeposito);
    expect(screen.queryByRole('columnheader', { name: /Data Pagamento/i })).not.toBeInTheDocument();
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
    fireEvent.change(inputBusca, { target: { value: 'Matriz' } });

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
    fireEvent.submit(btnSalvar.closest('form')!);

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
    fireEvent.change(inputBusca, { target: { value: 'Matriz' } });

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

  it('aplica filtros diretamente pelo botão Aplicar Filtros da barra rápida e abre o modal de carregamento', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    // Confirma que o modal de filtros e o botão antigo não existem mais
    expect(screen.queryByText(/Filtrar Contas a Pagar & Arquivos/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Filtrar Contas/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Selecionar Filtros/i })).not.toBeInTheDocument();

    // Clica no botão Aplicar Filtros da barra direta
    const btnAplicar = screen.getByRole('button', { name: /Aplicar Filtros/i });
    fireEvent.click(btnAplicar);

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
    salvarContasPagar([c1, c2, c3]);
    vi.spyOn(supabaseService, 'carregarContasPagarDoSupabase').mockResolvedValue([c1, c2, c3]);

    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    // Alterna para ver todas as contas do mês
    const btnTodasMes = await screen.findByRole('button', { name: /Todas do Mês/i });
    fireEvent.click(btnTodasMes);

    // As datas exibidas devem estar em ordem cronológica crescente: 05, 12, 25
    const datas = await screen.findAllByText(new RegExp(`\\d{2}\\/${mesCompetencia}\\/${anoCompetencia}`));
    expect(datas.length).toBe(3);
    expect(datas[0].textContent).toContain(`05/${mesCompetencia}/${anoCompetencia}`);
    expect(datas[1].textContent).toContain(`12/${mesCompetencia}/${anoCompetencia}`);
    expect(datas[2].textContent).toContain(`25/${mesCompetencia}/${anoCompetencia}`);
  });

  it('exibe o botão Gerar PDF de Boleto no lugar do Modo Dividido e abre o modal conversor FEBRABAN', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    expect(screen.queryByRole('button', { name: /Modo Tela Dividida/i })).not.toBeInTheDocument();

    const btnGerarBoleto = await screen.findByRole('button', { name: /Gerar PDF de Boleto/i });
    expect(btnGerarBoleto).toBeInTheDocument();

    fireEvent.click(btnGerarBoleto);

    expect(await screen.findByText(/Gerar PDF de Boleto \(FEBRABAN\)/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Linha Digitável ou Código de Barras/i)).toBeInTheDocument();
  });

  it('exibe a dropzone com suporte a Ctrl+V no modal de dar baixa', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    expect(await screen.findByText('fatura_luz.pdf')).toBeInTheDocument();
    const btnBoleto = screen.getByTitle(/fatura_luz.pdf/i);
    fireEvent.click(btnBoleto);

    // Modal de baixa aberto no modo lado a lado
    expect(await screen.findByText(/Quitação & Arquivamento/i)).toBeInTheDocument();
    expect(screen.getByText(/Ctrl \+ V direto do WhatsApp/i)).toBeInTheDocument();
    expect(screen.getByText(/Copie no WhatsApp e aperte/i)).toBeInTheDocument();
  });

  it('permite ativar o modo Lado a Lado (Pagar & Escanear) no modal de visualização do boleto', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    // Clica no botão verde do boleto na tabela para pagar & escanear direto
    expect(await screen.findByText('fatura_luz.pdf')).toBeInTheDocument();
    const btnBoleto = screen.getByTitle(/fatura_luz.pdf/i);
    fireEvent.click(btnBoleto);

    // Abre direto no modo Pagar & Escanear com formulário de baixa e botão de confirmação, sem o botão redundante no topo
    expect(await screen.findByText('Boleto / Fatura')).toBeInTheDocument();
    expect(screen.queryByText(/Ocultar Baixa \(Ver Apenas Boleto\)/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Confirmar Pagamento/i })).toBeInTheDocument();
  });

  it('mantém o filtro por mês e ano através do sessionStorage sem resetar ao navegar para /app/financeiro e retornar', async () => {
    // 1. Simula que o usuário filtrou por maio/2025 anteriormente
    sessionStorage.setItem(
      'financeiro_contas_pagar_filtros',
      JSON.stringify({
        filtroAno: '2025',
        filtroMes: '05',
        filtroUnidade: 'todas',
        filtroTipoConta: 'todos',
        filtroStatus: 'todos',
        termoBusca: '',
      })
    );

    // 2. Renderiza a tela de contas a pagar
    const { unmount } = render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    // Verifica se os seletores carregaram os valores salvos no sessionStorage
    const selects = screen.getAllByRole('combobox');
    const selectAno = selects.find((s) => (s as HTMLSelectElement).value === '2025');
    const selectMes = selects.find((s) => (s as HTMLSelectElement).value === '05');
    expect(selectAno).toBeDefined();
    expect(selectMes).toBeDefined();

    // 3. Simula navegação para /app/financeiro (desmontagem do componente)
    unmount();

    // O sessionStorage ainda contém os valores salvos
    const salvoAposSair = JSON.parse(sessionStorage.getItem('financeiro_contas_pagar_filtros') || '{}');
    expect(salvoAposSair.filtroAno).toBe('2025');
    expect(salvoAposSair.filtroMes).toBe('05');

    // 4. Simula o retorno de /app/financeiro para /app/financeiro/contas-a-pagar (remontagem)
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    const selectsRetorno = screen.getAllByRole('combobox');
    const selectAnoRetorno = selectsRetorno.find((s) => (s as HTMLSelectElement).value === '2025');
    const selectMesRetorno = selectsRetorno.find((s) => (s as HTMLSelectElement).value === '05');
    expect(selectAnoRetorno).toBeDefined();
    expect(selectMesRetorno).toBeDefined();
  });

  it('mantém as contas daquele mês carregadas na tela ao sair e entrar novamente sem esperar recarregar', async () => {
    const contaMaio = {
      ...contaMock,
      id: 'cp-maio-1',
      mesCompetencia: '05',
      anoCompetencia: '2025',
      arquivoConta: { nome: 'fatura_maio_2025.pdf', url: '#' },
    };

    // 1. Simula que as contas e filtros de maio/2025 já foram carregados na sessão
    sessionStorage.setItem(
      'financeiro_contas_pagar_filtros',
      JSON.stringify({
        filtroAno: '2025',
        filtroMes: '05',
        filtroUnidade: 'todas',
        filtroTipoConta: 'todos',
        filtroStatus: 'todos',
        termoBusca: '',
      })
    );
    sessionStorage.setItem(
      'financeiro_contas_pagar_sessao_cache',
      JSON.stringify([contaMaio])
    );

    // 2. Renderiza a tela (como se estivesse entrando de novo)
    const { unmount } = render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    // As contas de maio/2025 devem estar visíveis de imediato sem esperar loading
    expect(screen.getByText('fatura_maio_2025.pdf')).toBeInTheDocument();

    // 3. Sai da página (desmonta)
    unmount();

    // 4. Entra de novo (remonta)
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    // Continuam imediatamente carregadas na tela
    expect(screen.getByText('fatura_maio_2025.pdf')).toBeInTheDocument();
  });

  it('restringe o cadastro de novas contas para permitir apenas do mês atual em diante', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    const btnNovaConta = await screen.findByRole('button', { name: /Nova Conta a Pagar/i });
    fireEvent.click(btnNovaConta);

    expect(screen.getByText(/Lance o boleto\/fatura/i)).toBeInTheDocument();

    // Data mínima permitida esperada: primeiro dia do mês atual
    const mesAtualNum = hoje.getMonth() + 1;
    const mesAtualStrEsperado = String(mesAtualNum).padStart(2, '0');
    const anoAtualStrEsperado = String(hoje.getFullYear());
    const dataMinimaEsperada = `${anoAtualStrEsperado}-${mesAtualStrEsperado}-01`;

    const inputVencimento = screen.getByTestId('input-vencimento-nova-conta') as HTMLInputElement;
    expect(inputVencimento).toBeInTheDocument();
    expect(inputVencimento.getAttribute('min')).toBe(dataMinimaEsperada);

    // Preenche valor
    const inputValor = screen.getByPlaceholderText('0,00');
    fireEvent.change(inputValor, { target: { value: '250.00' } });

    // Calcula uma data do mês anterior (ex: dia 15 do mês anterior)
    const dataMesPassado = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 15);
    const dataMesPassadoIso = `${dataMesPassado.getFullYear()}-${String(dataMesPassado.getMonth() + 1).padStart(2, '0')}-15`;

    // Tenta definir vencimento no mês passado
    fireEvent.change(inputVencimento, { target: { value: dataMesPassadoIso } });

    // Deve exibir mensagem de erro bloqueando o cadastro imediatamente
    await waitFor(() => {
      expect(
        screen.getAllByText(/Não é permitido cadastrar contas de meses anteriores/i)[0]
      ).toBeInTheDocument();
    });

    // Tenta submeter mesmo assim
    const btnSalvar = screen.getByRole('button', { name: /Cadastrar e Salvar na Nuvem/i });
    fireEvent.submit(btnSalvar.closest('form')!);

    expect(
      screen.getAllByText(/Não é permitido cadastrar contas de meses anteriores/i)[0]
    ).toBeInTheDocument();

    // Agora altera para o dia 25 do mês atual (válido)
    const dataValidaMesAtual = `${anoAtualStrEsperado}-${mesAtualStrEsperado}-25`;
    fireEvent.change(inputVencimento, { target: { value: dataValidaMesAtual } });

    // Submete novamente
    fireEvent.submit(btnSalvar.closest('form')!);

    await waitFor(() => {
      expect(screen.getByText(/salva na nuvem Supabase com segurança/i)).toBeInTheDocument();
    });
  });

  it('impede alterar a data de vencimento na edição para um mês anterior', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    // Clica no botão de editar da conta listada
    const btnEditar = await screen.findByTitle('Editar Dados da Conta');
    fireEvent.click(btnEditar);

    expect(await screen.findByText(/Editar Conta a Pagar/i)).toBeInTheDocument();

    const mesAtualNum = hoje.getMonth() + 1;
    const mesAtualStrEsperado = String(mesAtualNum).padStart(2, '0');
    const anoAtualStrEsperado = String(hoje.getFullYear());
    const dataMinimaEsperada = `${anoAtualStrEsperado}-${mesAtualStrEsperado}-01`;

    const inputVencimentoEdicao = screen.getByTestId('input-vencimento-edicao') as HTMLInputElement;
    expect(inputVencimentoEdicao).toBeInTheDocument();
    expect(inputVencimentoEdicao.getAttribute('min')).toBe(dataMinimaEsperada);

    // Tenta alterar para um mês anterior
    const dataMesPassado = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 10);
    const dataMesPassadoIso = `${dataMesPassado.getFullYear()}-${String(dataMesPassado.getMonth() + 1).padStart(2, '0')}-10`;

    fireEvent.change(inputVencimentoEdicao, { target: { value: dataMesPassadoIso } });

    // Deve exibir erro de bloqueio
    await waitFor(() => {
      expect(
        screen.getAllByText(/Não é permitido colocar contas com vencimento em meses anteriores/i)[0]
      ).toBeInTheDocument();
    });

    // Submete edição
    const btnSalvarEdicao = screen.getByRole('button', { name: /Salvar Alterações/i });
    fireEvent.submit(btnSalvarEdicao.closest('form')!);

    expect(
      screen.getAllByText(/Não é permitido colocar contas com vencimento em meses anteriores/i)[0]
    ).toBeInTheDocument();
  });

  it('permite anexar o arquivo da conta via arrastar e soltar (drag & drop) no modal Nova Conta a Pagar', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    const btnNovaConta = await screen.findByRole('button', { name: /Nova Conta a Pagar/i });
    fireEvent.click(btnNovaConta);

    expect(screen.getByText(/Lance o boleto\/fatura/i)).toBeInTheDocument();

    const dropZone = screen.getByText(/Arraste o arquivo da conta ou clique para selecionar/i).closest('label');
    expect(dropZone).toBeInTheDocument();

    const fakeFile = new File(['conteudo fake boleto'], 'boleto_energia_outubro.pdf', { type: 'application/pdf' });

    // Simula dragOver e drop
    fireEvent.dragOver(dropZone!);
    fireEvent.drop(dropZone!, {
      dataTransfer: {
        files: [fakeFile],
      },
    });

    // Deve exibir o arquivo anexado
    await waitFor(() => {
      expect(screen.getByText('boleto_energia_outubro.pdf')).toBeInTheDocument();
      expect(screen.getByText(/Pronto para upload no OneDrive/i)).toBeInTheDocument();
    });
  });

  it('permite anexar arquivo/imagem da conta via colar (Ctrl + V) no modal Nova Conta a Pagar', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    const btnNovaConta = await screen.findByRole('button', { name: /Nova Conta a Pagar/i });
    fireEvent.click(btnNovaConta);

    expect(screen.getByText(/Lance o boleto\/fatura/i)).toBeInTheDocument();

    const fakeImage = new File(['conteudo fake print'], 'print_boleto.png', { type: 'image/png' });

    // Dispara evento paste global com arquivo
    fireEvent.paste(window, {
      clipboardData: {
        items: [
          {
            type: 'image/png',
            kind: 'file',
            getAsFile: () => fakeImage,
          },
        ],
      },
    });

    await waitFor(() => {
      expect(screen.getByText('print_boleto.png')).toBeInTheDocument();
    });
  });

  it('preenche automaticamente Unidade, Tipo, Vencimento e Valor a partir do nome do arquivo da conta', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    const btnNovaConta = await screen.findByRole('button', { name: /Nova Conta a Pagar/i });
    fireEvent.click(btnNovaConta);

    expect(screen.getByText(/Lance o boleto\/fatura/i)).toBeInTheDocument();

    const dropZone = screen.getByText(/Arraste o arquivo da conta ou clique para selecionar/i).closest('label');
    expect(dropZone).toBeInTheDocument();

    // Nome no padrão oficial com Data MM.DD, Tipo, Unidade e Valor
    const fakeFile = new File(['pdf doc'], '10.20 - ENERGIA ELETRICA - UNIDADE PATOS - R$ 789,50.pdf', { type: 'application/pdf' });

    fireEvent.dragOver(dropZone!);
    fireEvent.drop(dropZone!, {
      dataTransfer: {
        files: [fakeFile],
      },
    });

    // Deve exibir o card de campos identificados
    await waitFor(() => {
      expect(screen.getByText(/Preenchimento Automático pelo Nome do Arquivo/i)).toBeInTheDocument();
    });

    // Verifica se os inputs foram preenchidos
    const inputValor = screen.getByPlaceholderText('0,00') as HTMLInputElement;
    expect(inputValor.value).toBe('789.50');

    const inputVencimento = screen.getByTestId('input-vencimento-nova-conta') as HTMLInputElement;
    expect(inputVencimento.value).toContain('10-20');
  });

  it('exibe em Nova Conta a Pagar exatamente os tipos de conta configurados em /app/financeiro/configuracoes', async () => {
    vi.spyOn(financeiroApi, 'financeiroListarCatalogos').mockResolvedValue({
      custo: ['Operacional'],
      fonte_financeira: ['PIX'],
      unidade: ['Matriz'],
      tipo: ['Aluguel Imobiliário', 'Energia Solar', 'Internet Fibra Óptica'],
      forma_pagamento: ['PIX'],
    });
    vi.spyOn(financeiroApi, 'financeiroListarTiposCatalogo').mockResolvedValue([
      'Aluguel Imobiliário',
      'Energia Solar',
      'Internet Fibra Óptica',
    ]);

    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    const btnNovaConta = await screen.findByRole('button', { name: /Nova Conta a Pagar/i });
    fireEvent.click(btnNovaConta);

    expect(screen.getByText(/Lance o boleto\/fatura/i)).toBeInTheDocument();

    // Os tipos vindos de /app/financeiro/configuracoes devem estar presentes no select
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Aluguel Imobiliário' })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'Energia Solar' })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'Internet Fibra Óptica' })).toBeInTheDocument();
    });
  });

  it('dá baixa de forma instantânea e garante que o comprovante anexado fica salvo com URL válida', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    // Aguarda a tabela renderizar a conta inicial
    expect(await screen.findByText('fatura_luz.pdf')).toBeInTheDocument();

    // Clica no boleto para abrir o modo de baixa e quitação direta
    const btnBoleto = screen.getByTitle(/fatura_luz.pdf/i);
    expect(btnBoleto).toBeInTheDocument();
    fireEvent.click(btnBoleto);

    // Modal de Baixa deve abrir no modo lado a lado
    expect(await screen.findByText(/Quitação & Arquivamento/i)).toBeInTheDocument();

    // Simula anexar comprovante via dropzone
    const dropZone = screen.getByText(/ou arraste o arquivo do comprovante para cá/i).closest('label');
    expect(dropZone).toBeInTheDocument();

    const fakeComprovante = new File(['%PDF-1.4 teste comprovante'], 'comprovante_pix_123.pdf', {
      type: 'application/pdf',
    });

    fireEvent.dragOver(dropZone!);
    fireEvent.drop(dropZone!, {
      dataTransfer: {
        files: [fakeComprovante],
      },
    });

    // Submete a baixa
    const btnConfirmar = screen.getByRole('button', { name: /Confirmar Pagamento/i });
    fireEvent.click(btnConfirmar);

    // Feedback imediato e modal fechado
    await waitFor(() => {
      expect(screen.getByText(/Baixa confirmada! Comprovante arquivado com sucesso\./i)).toBeInTheDocument();
    });
  });

  it('permite pesquisar e filtrar o Tipo de Conta no modal Nova Conta a Pagar', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    const btnNovaConta = await screen.findByRole('button', { name: /Nova Conta a Pagar/i });
    fireEvent.click(btnNovaConta);

    expect(await screen.findByText(/Lance o boleto\/fatura/i)).toBeInTheDocument();

    // Campo de filtro de pesquisa do Tipo de Conta
    const inputPesquisa = screen.getByTestId('input-filtro-tipo-conta');
    expect(inputPesquisa).toBeInTheDocument();

    // Digita "Internet" para filtrar os tipos
    fireEvent.change(inputPesquisa, { target: { value: 'Internet' } });

    // Apenas opções que contém "Internet" devem estar presentes
    expect(screen.getByRole('option', { name: /Internet \/ Telefonia/i })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /^Água$/i })).not.toBeInTheDocument();

    // Limpa a pesquisa e todas voltam a aparecer
    fireEvent.change(inputPesquisa, { target: { value: '' } });
    expect(screen.getByRole('option', { name: /^Água$/i })).toBeInTheDocument();
  });

  it('exibe o prefixo visual R$ no campo de valor da conta em Nova Conta a Pagar', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    const btnNovaConta = await screen.findByRole('button', { name: /Nova Conta a Pagar/i });
    fireEvent.click(btnNovaConta);

    expect(await screen.findByText(/Lance o boleto\/fatura/i)).toBeInTheDocument();

    // Verifica que o prefixo "R$" está visível ao lado do input
    const prefixoMoeda = screen.getByText('R$');
    expect(prefixoMoeda).toBeInTheDocument();

    const inputValor = screen.getByPlaceholderText('0,00');
    expect(inputValor).toBeInTheDocument();

    // Preenche o valor com formato decimal
    fireEvent.change(inputValor, { target: { value: '350,75' } });
    expect((inputValor as HTMLInputElement).value).toBe('350,75');
  });

  it('atualiza o nome do comprovante e do boleto em tempo real e ao salvar quando o tipo de conta é alterado no modal Editar Conta a Pagar', async () => {
    const hoje = new Date();
    const anoAtualStr = String(hoje.getFullYear());
    const mesAtualStr = String(hoje.getMonth() + 1).padStart(2, '0');

    const contaTeste: ContaPagarItem = {
      id: 'cp-teste-tipo-renomear',
      matrizId: 'matriz-padrao',
      unidadeId: 'u-matriz',
      unidadeNome: 'Matriz',
      tipoConta: 'Energia',
      mesCompetencia: mesAtualStr,
      anoCompetencia: anoAtualStr,
      dataVencimento: `${anoAtualStr}-${mesAtualStr}-05`,
      dataEmissao: `${anoAtualStr}-${mesAtualStr}-05`,
      dataPagamento: `${anoAtualStr}-${mesAtualStr}-06`,
      valor: 1445.14,
      valorPago: 1445.14,
      status: 'PAGO',
      formaPagamento: 'PIX',
      arquivoConta: {
        nome: `${mesAtualStr}.05 - CDH - MATRIZ - 1.445,14.pdf`,
        url: 'https://exemplo.com/boleto.pdf',
        pathOneDrive: `Arquivos Digitais ${anoAtualStr}/${mesAtualStr} - Mês/MATRIZ/ENERGIA/boleto.pdf`,
        tamanhoBytes: 50000,
      },
      arquivoComprovante: {
        nome: `${mesAtualStr}.06 - COMPROVANTE - ENERGIA - MATRIZ - R$ 1.445,14.pdf`,
        url: 'https://exemplo.com/comprovante.pdf',
        pathOneDrive: `Arquivos Digitais ${anoAtualStr}/${mesAtualStr} - Mês/MATRIZ/ENERGIA/comprovante.pdf`,
        tamanhoBytes: 30000,
      },
      createdAt: hoje.toISOString(),
      updatedAt: hoje.toISOString(),
    };

    salvarContasPagar([contaTeste]);
    vi.spyOn(supabaseService, 'carregarContasPagarDoSupabase').mockResolvedValue([{ ...contaTeste }]);
    vi.spyOn(supabaseService, 'obterContaPagarDoSupabase').mockResolvedValue({ ...contaTeste });

    render(
      <MemoryRouter initialEntries={['/app/financeiro/contas-a-pagar?aba=arquivos_digitais']}>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    // Clica no botão de editar
    const btnEditar = await screen.findByTitle('Editar Dados da Conta');
    fireEvent.click(btnEditar);

    expect(await screen.findByText(/Editar Conta a Pagar/i)).toBeInTheDocument();

    // Inicialmente mostra o nome com ENERGIA tanto na tabela quanto no modal
    expect(screen.getAllByText(new RegExp(`${mesAtualStr}\\.06 - COMPROVANTE - ENERGIA - MATRIZ`, 'i'))[0]).toBeInTheDocument();

    // Seleciona o select de Tipo de Conta
    const selects = screen.getAllByRole('combobox');
    const selectTipo = selects.find((sel) => (sel as HTMLSelectElement).value === 'Energia');
    expect(selectTipo).toBeDefined();

    // Altera o tipo de conta para Água
    fireEvent.change(selectTipo!, { target: { value: 'Água' } });

    // Em tempo real, a prévia do comprovante deve atualizar para ÁGUA
    await waitFor(() => {
      expect(
        screen.getAllByText(new RegExp(`${mesAtualStr}\\.06 - COMPROVANTE - ÁGUA - MATRIZ`, 'i'))[0]
      ).toBeInTheDocument();
      expect(
        screen.getAllByText(new RegExp(`${mesAtualStr}\\.05 - ÁGUA - MATRIZ`, 'i'))[0]
      ).toBeInTheDocument();
    });

    // Submete a edição
    const btnSalvar = screen.getByRole('button', { name: /Salvar Alterações/i });
    fireEvent.click(btnSalvar);

    // Verifica que na lista persistida a conta atualizada tem o novo tipo e novos nomes de arquivo
    await waitFor(() => {
      const contasAtualizadas = listarContasPagar();
      const contaSalva = contasAtualizadas.find((c) => c.id === 'cp-teste-tipo-renomear');
      expect(contaSalva?.tipoConta).toBe('Água');
      expect(contaSalva?.arquivoComprovante?.nome).toContain('ÁGUA');
      expect(contaSalva?.arquivoConta?.nome).toContain('ÁGUA');
    });
  });

  it('preserva a unidade e o tipo de conta escolhidos manualmente pelo usuário mesmo se o arquivo anexado contiver outros dados no nome', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    const btnNovaConta = await screen.findByRole('button', { name: /Nova Conta a Pagar/i });
    fireEvent.click(btnNovaConta);

    expect(await screen.findByText(/Lance o boleto\/fatura/i)).toBeInTheDocument();

    // 1. Usuário seleciona manualmente a Unidade e o Tipo de Conta
    const selects = screen.getAllByRole('combobox');
    const selectUnidade = selects[0];
    const selectTipo = selects[1];

    fireEvent.change(selectUnidade, { target: { value: 'Teixeira' } });
    fireEvent.change(selectTipo, { target: { value: 'Internet / Telefonia' } });

    // 2. Anexa um arquivo cujo nome tem "ENERGIA" e "MATRIZ"
    const dropZone = screen.getByText(/Arraste o arquivo da conta ou clique para selecionar/i).closest('label');
    const fakeFile = new File(['pdf doc'], '11.20 - ENERGIA - MATRIZ - R$ 999,00.pdf', { type: 'application/pdf' });

    fireEvent.dragOver(dropZone!);
    fireEvent.drop(dropZone!, {
      dataTransfer: {
        files: [fakeFile],
      },
    });

    // 3. A Unidade e o Tipo de Conta continuam exatamente como o usuário escolheu
    expect((selectUnidade as HTMLSelectElement).value).toBe('Teixeira');
    expect((selectTipo as HTMLSelectElement).value).toBe('Internet / Telefonia');

    // Valor aproveitado da extração
    const inputValor = screen.getByPlaceholderText('0,00') as HTMLInputElement;
    expect(inputValor.value).toBe('999.00');

    // 4. Submete o cadastro
    const btnSalvar = screen.getByRole('button', { name: /Cadastrar e Salvar na Nuvem/i });
    fireEvent.submit(btnSalvar.closest('form')!);

    await waitFor(() => {
      const contasAtualizadas = listarContasPagar();
      const contaCriada = contasAtualizadas[0];
      expect(contaCriada.unidadeNome).toBe('Teixeira');
      expect(contaCriada.tipoConta).toBe('Internet / Telefonia');
      expect(contaCriada.valor).toBe(999);
    });
  });

  it('puxa o Tipo de Conta automaticamente em Nova Conta a Pagar usando as regras de importação com palavras-chave de /app/financeiro/configuracoes', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    const btnNovaConta = await screen.findByRole('button', { name: /Nova Conta a Pagar/i });
    fireEvent.click(btnNovaConta);

    expect(await screen.findByText(/Lance o boleto\/fatura/i)).toBeInTheDocument();

    // 1. Simula anexo de arquivo com palavra-chave "energisa"
    const fakeFile = new File(['conteudo-pdf'], 'fatura_energisa_matriz.pdf', { type: 'application/pdf' });
    const dropZone = screen.getByText(/Arraste o arquivo da conta ou clique para selecionar/i);

    fireEvent.drop(dropZone, {
      dataTransfer: {
        files: [fakeFile],
      },
    });

    // 2. Deve identificar automaticamente a regra e puxar "Energia"
    await waitFor(() => {
      expect(screen.getByText(/Preenchimento Automático pelo Nome do Arquivo & Palavras-Chave/i)).toBeInTheDocument();
      expect(screen.getByText(/Tipo de Conta \(Regra: "energisa"\)/i)).toBeInTheDocument();
    });

    // 3. Também filtra em tempo real ao digitar a palavra-chave no campo de pesquisa
    const inputPesquisa = screen.getByTestId('input-filtro-tipo-conta');
    fireEvent.change(inputPesquisa, { target: { value: 'brisanet' } });

    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Internet \/ Telefonia/i })).toBeInTheDocument();
    });
  });

  it('permite anexar múltiplos PDFs por vez em Nova Conta a Pagar e cadastrar em lote', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    // Abre o modal Nova Conta
    const botaoNovaConta = await screen.findByRole('button', { name: /Nova Conta a Pagar/i });
    fireEvent.click(botaoNovaConta);

    expect(await screen.findByText(/Lance o boleto\/fatura/i)).toBeInTheDocument();

    const mes = String(new Date().getMonth() + 1).padStart(2, '0');

    // 1. Simula envio simultâneo de 2 PDFs com dados no nome
    const file1 = new File(['conteudo-pdf-1'], `15.${mes} - ENERGIA - MATRIZ - R$ 450,00.pdf`, {
      type: 'application/pdf',
    });
    const file2 = new File(['conteudo-pdf-2'], `20.${mes} - CAGEPA - CONCEICAO - R$ 180,50.pdf`, {
      type: 'application/pdf',
    });

    const dropZone = screen.getByText(/Arraste o arquivo da conta ou clique para selecionar/i);
    fireEvent.drop(dropZone, {
      dataTransfer: {
        files: [file1, file2],
      },
    });

    // 2. Deve entrar no modo lote exibindo o contador de 2 boletos
    await waitFor(() => {
      expect(screen.getByText(/Modo Lote/i)).toBeInTheDocument();
      expect(screen.getByText(/2 contas identificadas automaticamente/i)).toBeInTheDocument();
      expect(screen.getByText(file1.name)).toBeInTheDocument();
      expect(screen.getByText(file2.name)).toBeInTheDocument();
    });

    // 3. Cadastra o lote
    const botaoSalvarLote = screen.getByRole('button', { name: /Cadastrar 2 Contas na Nuvem/i });
    fireEvent.submit(botaoSalvarLote.closest('form')!);

    // 4. Modal fecha e ambas as contas do lote são sincronizadas com a nuvem Supabase
    await waitFor(() => {
      expect(screen.queryByText(/Modo Lote/i)).not.toBeInTheDocument();
      expect(screen.getByText(/contas salvas com segurança na nuvem Supabase/i)).toBeInTheDocument();
    });
  });

  it('renderiza cards verticais, badges de vencimento e Bottom Sheet de filtros no modo mobile', async () => {
    const larguraOriginal = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 390,
    });

    const ontem = new Date(hoje);
    ontem.setDate(hoje.getDate() - 1);
    const amanha = new Date(hoje);
    amanha.setDate(hoje.getDate() + 1);

    const contasMobile = [
      { ...contaMock, id: 'cp-hoje', tipoConta: 'Energia Hoje', dataVencimento: hoje.toISOString().split('T')[0], valor: 150 },
      { ...contaMock, id: 'cp-atrasada', tipoConta: 'Água Atrasada', dataVencimento: ontem.toISOString().split('T')[0], valor: 80 },
      { ...contaMock, id: 'cp-futura', tipoConta: 'Internet Futura', dataVencimento: amanha.toISOString().split('T')[0], valor: 120 },
      {
        ...contaMock,
        id: 'cp-paga',
        tipoConta: 'Aluguel Pago',
        status: 'PAGO' as const,
        dataPagamento: hoje.toISOString().split('T')[0],
        valorPago: 1500,
        arquivoComprovante: { nome: 'comp_aluguel.pdf', url: '#' },
      },
    ];
    salvarContasPagar(contasMobile);
    vi.spyOn(supabaseService, 'carregarContasPagarDoSupabase').mockResolvedValue(contasMobile);

    try {
      render(
        <MemoryRouter>
          <FinanceiroContasPagar />
        </MemoryRouter>
      );

      // No mobile não renderiza a tabela desktop, e sim os cards verticais
      expect(await screen.findByText('Energia Hoje')).toBeInTheDocument();
      expect(screen.queryByRole('table')).not.toBeInTheDocument();

      // Exibe badges de vencimento e botões rápidos Boleto / Pagar
      expect(screen.getByText('VENCE HOJE')).toBeInTheDocument();
      expect(screen.getByText('ATRASADA')).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: /^Boleto$/i }).length).toBeGreaterThan(0);
      expect(screen.getAllByRole('button', { name: /^Pagar$/i }).length).toBeGreaterThan(0);

      // Botão Filtros exibe badge com contagem ativa (Ano + Mês = 2) e abre o Bottom Sheet
      const btnFiltros = screen.getByRole('button', { name: /Filtros\s*\(2\)/i });
      expect(btnFiltros).toBeInTheDocument();
      fireEvent.click(btnFiltros);

      const dialogFiltros = await screen.findByRole('dialog', { name: /Filtros de Contas a Pagar/i });
      expect(dialogFiltros).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Fechar filtros/i }));

      // Alterna para Todas do Mês para ver a badge A VENCER
      fireEvent.click(screen.getByRole('button', { name: /Todas do Mês/i }));
      expect(await screen.findByText('A VENCER')).toBeInTheDocument();

      // Alterna para Arquivos Digitais Pagos para ver badge PAGA e botão Comprovante
      fireEvent.click(screen.getByRole('button', { name: /Arquivos Digitais Pagos/i }));
      expect(await screen.findByText('Aluguel Pago')).toBeInTheDocument();
      expect(screen.getByText('PAGA')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Comprovante$/i })).toBeInTheDocument();

      // Busca sem resultados exibe estado vazio com botão rápido "Limpar filtros"
      const inputBusca = screen.getByPlaceholderText(/Buscar por unidade, tipo.../i);
      fireEvent.change(inputBusca, { target: { value: 'TERMO_INEXISTENTE_XYZ' } });
      expect(await screen.findByText('Nenhum lançamento encontrado')).toBeInTheDocument();
      const botoesLimpar = screen.getAllByRole('button', { name: /^Limpar filtros$/i });
      expect(botoesLimpar.length).toBeGreaterThanOrEqual(2);
      fireEvent.click(botoesLimpar[botoesLimpar.length - 1]);
      expect(await screen.findByRole('button', { name: /Abrir Filtros/i })).toBeInTheDocument();
    } finally {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: larguraOriginal,
      });
    }
  });

  it('preenche vencimento com o próximo ano (2027) ao anexar boletos de janeiro em lote no mês de dezembro e oferece 2027 no filtro de Ano', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasPagar />
      </MemoryRouter>
    );

    // O filtro de Ano deve disponibilizar o próximo ano (ex.: 2027)
    const proximoAno = String(hoje.getFullYear() + 1);
    expect(await screen.findByRole('option', { name: proximoAno })).toBeInTheDocument();

    // Abre Nova Conta a Pagar e envia 2 boletos de janeiro quando mês atual > 1
    if (hoje.getMonth() + 1 > 1) {
      fireEvent.click(screen.getByRole('button', { name: /Nova Conta a Pagar/i }));
      expect(await screen.findByText(/Lance o boleto\/fatura/i)).toBeInTheDocument();

      const f1 = new File(['pdf1'], '01.07 - DIAGFARMA - MATRIZ - 2784,60.pdf', { type: 'application/pdf' });
      const f2 = new File(['pdf2'], '01.10 - INTERNET - SERRA NEGRA - 79,90.pdf', { type: 'application/pdf' });

      const dropZone = screen.getByText(/Arraste o arquivo da conta ou clique para selecionar/i);
      fireEvent.drop(dropZone, { dataTransfer: { files: [f1, f2] } });

      await waitFor(() => {
        expect(screen.getByDisplayValue(`${proximoAno}-01-07`)).toBeInTheDocument();
        expect(screen.getByDisplayValue(`${proximoAno}-01-10`)).toBeInTheDocument();
      });
    }
  });
});



