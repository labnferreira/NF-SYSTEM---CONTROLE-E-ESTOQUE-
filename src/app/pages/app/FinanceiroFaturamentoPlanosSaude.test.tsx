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

  it('exibe o badge da unidade vinculada na listagem e verifica os novos rótulos dos seletores de filtro sem o seletor de unidade', async () => {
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

    // Seletor de unidade foi retirado da barra de filtros conforme solicitado
    expect(screen.queryByRole('combobox', { name: /Filtrar por Unidade/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Todas as Unidades/i)).not.toBeInTheDocument();

    // Verifica a presença dos novos rótulos nos seletores de filtro
    expect(screen.getByText(/Selecione dentre os Planos/i)).toBeInTheDocument();
    expect(screen.getByText(/Selecione o Status/i)).toBeInTheDocument();
    expect(screen.getByText(/Selecione o Ano/i)).toBeInTheDocument();
    expect(screen.getByText(/Selecione a Fonte/i)).toBeInTheDocument();
  }, 15000);

  it('exibe Descrição da Nota e Observações juntos logo abaixo de Unidade Vinculada no modal e salva com sucesso', async () => {
    render(
      <MemoryRouter>
        <FinanceiroFaturamentoPlanosSaude />
      </MemoryRouter>
    );

    // Abre o modal de Novo Lançamento
    const btnNovo = await screen.findByRole('button', { name: /Novo Lançamento/i });
    fireEvent.click(btnNovo);

    expect(await screen.findByText(/Novo Faturamento de Plano de Saúde/i)).toBeInTheDocument();

    // Verifica que o campo Unidade Vinculada está presente
    const selectUnidade = screen.getByLabelText(/Unidade Vinculada/i);
    expect(selectUnidade).toBeInTheDocument();

    // Verifica que ambos os campos estão presentes e visíveis simultaneamente juntos
    const inputDescricao = screen.getByPlaceholderText(/Descreva aqui os serviços laboratoriais cobertos/i);
    const inputObs = screen.getByPlaceholderText(/Anotações internas, glosas a auditar/i);
    expect(inputDescricao).toBeInTheDocument();
    expect(inputObs).toBeInTheDocument();

    // Preenche a Descrição da Nota
    fireEvent.change(inputDescricao, {
      target: { value: 'Exames laboratoriais ambulatoriais e biópsias especializadas ref. 09/2026' },
    });

    // Preenche as Observações Complementares
    fireEvent.change(inputObs, { target: { value: 'Nota autorizada pelo auditor médico da operadora.' } });

    // Preenche dados financeiros e fiscais no mesmo formulário
    const inputValor = screen.getByLabelText(/Valor do Faturamento \(R\$\) \*/i);
    fireEvent.change(inputValor, { target: { value: '14200' } });

    const inputNF = screen.getByLabelText(/Nº Nota Fiscal \/ Lote/i);
    fireEvent.change(inputNF, { target: { value: 'LOTE-TISS-777' } });

    // Preenche Data de Envio do Lote
    const inputDataEnvio = screen.getByLabelText(/Data de Envio do Lote/i);
    expect(inputDataEnvio).toBeInTheDocument();
    fireEvent.change(inputDataEnvio, { target: { value: '2026-09-02' } });

    // Salva o lançamento
    const btnCadastrar = screen.getByRole('button', { name: /Cadastrar Faturamento/i });
    const form = btnCadastrar.closest('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(screen.getByText(/cadastrado com sucesso/i)).toBeInTheDocument();
    });

    // Busca pela descrição da nota recém cadastrada
    const inputBusca = await screen.findByPlaceholderText(/Buscar por plano de saúde/i);
    fireEvent.change(inputBusca, { target: { value: 'biópsias especializadas' } });

    // Confirma que a NF, a descrição e a data de envio do lote aparecem na tabela
    expect(await screen.findByText('LOTE-TISS-777')).toBeInTheDocument();
    expect(screen.getByText('Exames laboratoriais ambulatoriais e biópsias especializadas ref. 09/2026')).toBeInTheDocument();
    expect(screen.getByText(/Envio: 02\/09\/2026/i)).toBeInTheDocument();
  }, 15000);

  it('permite vincular uma unidade já na criação dentro de Gerenciar Planos de Saúde', async () => {
    render(
      <MemoryRouter>
        <FinanceiroFaturamentoPlanosSaude />
      </MemoryRouter>,
    );

    const btnGerenciar = await screen.findByRole('button', { name: /Gerenciar Planos de Saúde/i });
    fireEvent.click(btnGerenciar);

    const inputNovoPlano = await screen.findByPlaceholderText(/Nome do novo plano/i);
    fireEvent.change(inputNovoPlano, { target: { value: 'Plano Regional Sul' } });

    const selectVincularCriacao = screen.getByLabelText('Vincular à Unidade');
    fireEvent.change(selectVincularCriacao, { target: { value: 'Unidade Sul' } });

    fireEvent.click(screen.getByRole('button', { name: /^Adicionar$/i }));

    expect(
      await screen.findByText(/Plano de saúde "Plano Regional Sul" cadastrado e vinculado à unidade "Unidade Sul"/i)
    ).toBeInTheDocument();

    const selectItemVinculado = screen.getByLabelText('Unidade vinculada a Plano Regional Sul') as HTMLSelectElement;
    expect(selectItemVinculado.value).toBe('Unidade Sul');
  });
});
