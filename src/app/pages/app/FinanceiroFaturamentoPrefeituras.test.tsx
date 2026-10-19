import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FinanceiroFaturamentoPrefeituras from './FinanceiroFaturamentoPrefeituras';

describe('FinanceiroFaturamentoPrefeituras', () => {
  beforeEach(() => {
    vi.spyOn(global, 'fetch').mockImplementation(() =>
      Promise.resolve({
        ok: false,
        status: 404,
        json: async () => [],
      } as any)
    );
    localStorage.clear();
    const itensIniciais = [
      {
        id: 'pref-1',
        prefeitura: 'PM Nova Olinda',
        periodoInicial: '2026-08-01',
        periodoFinal: '2026-08-31',
        numeroNotaFiscal: '1055',
        dataEmissao: '2026-09-05',
        valorFaturamento: 12500,
        acrescimosOuParcelas: 0,
        valorTotal: 12500,
        valorPago: 12500,
        valorPendente: 0,
        vencimento: '2026-09-20',
        dataPagamento: '2026-09-18',
        status: 'PAGO',
        formaPagamento: 'TRANSFERÊNCIA',
        fonteFinanceira: 'SICREDI',
      },
      {
        id: 'pref-2',
        prefeitura: 'PM Sabuji',
        periodoInicial: '2026-08-01',
        periodoFinal: '2026-08-31',
        numeroNotaFiscal: '1056',
        dataEmissao: '2026-09-05',
        valorFaturamento: 8400,
        acrescimosOuParcelas: 0,
        valorTotal: 8400,
        valorPago: 0,
        valorPendente: 8400,
        vencimento: '2026-09-25',
        dataPagamento: '',
        status: 'PENDENTE',
        formaPagamento: 'TRANSFERÊNCIA',
        fonteFinanceira: 'SICREDI',
      },
    ];
    localStorage.setItem('labstock_faturamento_prefeituras_items', JSON.stringify(itensIniciais));
    localStorage.setItem('labstock_faturamento_prefeituras_lista', JSON.stringify(['PM Nova Olinda', 'PM Sabuji']));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it(
    'renderiza o cabeçalho, os 4 cards de KPIs (Valores Pagos, Pendentes, a Vencer, Débitos Vencidos) e solicita seleção de filtro para a tabela',
    async () => {
      render(
        <MemoryRouter>
          <FinanceiroFaturamentoPrefeituras />
        </MemoryRouter>
      );

      expect(await screen.findByText(/Faturamento das Prefeituras/i)).toBeInTheDocument();
      // Os 4 KPIs do topo estão sempre presentes
      expect(screen.getByText(/Valores Pagos/i)).toBeInTheDocument();
      expect(screen.getByText(/Valores Pendentes/i)).toBeInTheDocument();
      expect(screen.getByText(/Valores a Vencer/i)).toBeInTheDocument();
      expect(screen.getByText(/Débitos Vencidos/i)).toBeInTheDocument();

      // Inicialmente solicita a seleção de um filtro para listar
      expect(screen.getByText(/Selecione uma prefeitura ou filtro para visualizar a listagem/i)).toBeInTheDocument();

      // Verifica a presença de botões principais
      expect(screen.getByRole('button', { name: /Gerenciar Prefeituras/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Novo Lançamento/i })).toBeInTheDocument();
    },
    15000
  );

  it('exibe a tabela automaticamente ao selecionar um filtro ou buscar prefeitura', async () => {
    render(
      <MemoryRouter>
        <FinanceiroFaturamentoPrefeituras />
      </MemoryRouter>
    );

    const inputBusca = await screen.findByPlaceholderText(/Buscar por prefeitura, nº da nota fiscal/i);
    fireEvent.change(inputBusca, { target: { value: 'Nova Olinda' } });

    // A tabela e os itens compatíveis aparecem automaticamente
    expect(await screen.findAllByText(/PM Nova Olinda/i)).toBeDefined();
    expect(screen.getByText(/TOTAL DO FILTRO/i)).toBeInTheDocument();
  }, 15000);

  it('ao mudar o status para PAGO na tabela, abre o modal de Editar Faturamento mostrando o que precisa ser colocado', async () => {
    render(
      <MemoryRouter>
        <FinanceiroFaturamentoPrefeituras />
      </MemoryRouter>
    );

    const inputBusca = await screen.findByPlaceholderText(/Buscar por prefeitura, nº da nota fiscal/i);
    fireEvent.change(inputBusca, { target: { value: 'Sabuji' } });

    expect(await screen.findAllByText(/PM Sabuji/i)).toBeDefined();

    // Localiza o select de status do item (que está PENDENTE)
    const selectsStatus = screen.getAllByRole('combobox', { name: /Alterar status da NF/i });
    expect(selectsStatus.length).toBeGreaterThan(0);
    expect(selectsStatus[0].value).not.toBe('PAGO');

    // Altera o status do item para PAGO na tabela
    fireEvent.change(selectsStatus[0], { target: { value: 'PAGO' } });

    // Em vez de erro, deve abrir o modal de Editar Faturamento de Prefeitura
    expect(await screen.findByText(/Editar Faturamento de Prefeitura/i)).toBeInTheDocument();

    // Deve exibir o aviso destacando o que precisa ser preenchido
    expect(
      screen.getByText(/Informações obrigatórias para confirmação do pagamento \(PAGO\):/i)
    ).toBeInTheDocument();

    // E os campos obrigatórios devem estar com indicador de obrigatório
    expect(screen.getByLabelText(/Valores Pagos/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Data de Pagamento/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Forma de Pagamento/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Fonte Financeira/i)).toBeInTheDocument();

    // Ao clicar em Salvar Alterações com todos os dados preenchidos, salva com sucesso
    const btnSalvar = screen.getByRole('button', { name: /Salvar Alterações/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(screen.getByText(/atualizado com sucesso/i)).toBeInTheDocument();
    });
  }, 15000);

  it('no modal Editar Faturamento exige obrigatoriamente todas as informações de pagamento para marcar como PAGO', async () => {
    render(
      <MemoryRouter>
        <FinanceiroFaturamentoPrefeituras />
      </MemoryRouter>
    );

    const inputBusca = await screen.findByPlaceholderText(/Buscar por prefeitura, nº da nota fiscal/i);
    fireEvent.change(inputBusca, { target: { value: 'Sabuji' } });

    expect(await screen.findAllByText(/PM Sabuji/i)).toBeDefined();

    // Clica no botão de editar lançamento
    const botoesEditar = screen.getAllByTitle(/Editar lançamento/i);
    fireEvent.click(botoesEditar[0]);

    // O modal deve estar aberto
    expect(await screen.findByText(/Editar Faturamento de Prefeitura/i)).toBeInTheDocument();

    // Seleciona status PAGO
    const selectStatus = screen.getByLabelText(/Status de Pagamento \*/i);
    fireEvent.change(selectStatus, { target: { value: 'PAGO' } });

    // Apaga a data de pagamento
    const inputDataPgto = screen.getByLabelText(/Data de Pagamento/i);
    fireEvent.change(inputDataPgto, { target: { value: '' } });

    // Tenta salvar alterações
    const btnSalvar = screen.getByRole('button', { name: /Salvar Alterações/i });
    fireEvent.click(btnSalvar);

    // Deve exibir o erro de obrigatoriedade
    await waitFor(() => {
      expect(screen.getByText(/é obrigatório informar a Data de Pagamento/i)).toBeInTheDocument();
    });
  }, 15000);

  it('permite vincular ou não uma prefeitura a uma unidade no modal Gerenciar Prefeituras', async () => {
    render(
      <MemoryRouter>
        <FinanceiroFaturamentoPrefeituras />
      </MemoryRouter>
    );

    // Clica no botão de Gerenciar Prefeituras
    const btnGerenciar = await screen.findByRole('button', { name: /Gerenciar Prefeituras/i });
    fireEvent.click(btnGerenciar);

    // Modal deve abrir
    expect(await screen.findByRole('heading', { name: /Gerenciar Prefeituras/i })).toBeInTheDocument();

    // Encontra o seletor de unidade da prefeitura Cacimba ou Sabuji
    const selectsUnidade = screen.getAllByRole('combobox', { name: /Vincular unidade à prefeitura/i });
    expect(selectsUnidade.length).toBeGreaterThan(0);

    // Altera o vínculo para "Cacimba de Areia"
    fireEvent.change(selectsUnidade[0], { target: { value: 'Cacimba de Areia' } });

    await waitFor(() => {
      expect(
        screen.getByText(/vinculada à unidade "Cacimba de Areia"/i)
      ).toBeInTheDocument();
    });

    // Fecha o modal
    const btnFechar = screen.getByRole('button', { name: /Fechar/i });
    fireEvent.click(btnFechar);
  }, 15000);

  it('permite cadastrar um Novo Faturamento de Prefeitura com Descrição da Nota e exibe na listagem', async () => {
    render(
      <MemoryRouter>
        <FinanceiroFaturamentoPrefeituras />
      </MemoryRouter>
    );

    // Clica no botão de Novo Lançamento
    const btnNovo = await screen.findByRole('button', { name: /Novo Lançamento/i });
    fireEvent.click(btnNovo);

    // Modal deve abrir com título "Novo Faturamento de Prefeitura"
    expect(await screen.findByRole('heading', { name: /Novo Faturamento de Prefeitura/i })).toBeInTheDocument();

    // Verifica presença do campo Descrição da Nota
    const inputDescricao = screen.getByLabelText(/Descrição da Nota/i);
    expect(inputDescricao).toBeInTheDocument();

    // Preenche os campos do novo faturamento
    const inputNF = screen.getByLabelText(/Nº Nota Fiscal/i);
    fireEvent.change(inputNF, { target: { value: '9988' } });

    fireEvent.change(inputDescricao, {
      target: { value: 'Exames laboratoriais e admissionais ref. 09/2026' },
    });

    const inputValor = screen.getByLabelText(/Valor do Faturamento/i);
    fireEvent.change(inputValor, { target: { value: '15000' } });

    // Salva o novo lançamento
    const btnCadastrar = screen.getByRole('button', { name: /Cadastrar Faturamento/i });
    fireEvent.click(btnCadastrar);

    await waitFor(() => {
      expect(screen.getByText(/Novo faturamento de prefeitura cadastrado com sucesso/i)).toBeInTheDocument();
    });

    // Realiza busca pela descrição da nota para exibir na listagem
    const inputBusca = screen.getByPlaceholderText(/Buscar por prefeitura, nº da nota fiscal/i);
    fireEvent.change(inputBusca, { target: { value: 'admissionais' } });

    // Confirma que a NF e a descrição aparecem na tabela
    expect(await screen.findByText('9988')).toBeInTheDocument();
    expect(screen.getByText('Exames laboratoriais e admissionais ref. 09/2026')).toBeInTheDocument();
  }, 15000);

  it('exibe os novos rótulos nos seletores de filtro da barra de prefeituras', async () => {
    render(
      <MemoryRouter>
        <FinanceiroFaturamentoPrefeituras />
      </MemoryRouter>
    );

    expect(screen.getByText(/Selecione dentre as Prefeituras/i)).toBeInTheDocument();
    expect(screen.getByText(/Selecione o Status/i)).toBeInTheDocument();
    expect(screen.getByText(/Selecione o Ano/i)).toBeInTheDocument();
    expect(screen.getByText(/Selecione a Fonte/i)).toBeInTheDocument();
  });
});


