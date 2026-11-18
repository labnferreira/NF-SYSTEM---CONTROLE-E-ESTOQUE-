import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import FinanceiroContasReceber from './FinanceiroContasReceber';
import * as service from '../../services/contasReceberService';
import * as unidadesApi from '../../utils/unidadesApi';

const { itensTeste } = vi.hoisted(() => {
  const hoje = new Date();
  const hojeStr = hoje.toISOString().slice(0, 10);

  // Pendente: data no mês corrente (ainda não passou)
  const dataPendente = new Date(hoje.getFullYear(), hoje.getMonth(), Math.min(28, hoje.getDate() + 5));
  const dataPendenteStr = dataPendente.toISOString().slice(0, 10);

  // Atrasado: data no mês corrente (já passou)
  const dataAtrasado = new Date(hoje.getFullYear(), hoje.getMonth(), Math.max(1, hoje.getDate() - 2));
  const dataAtrasadoStr = dataAtrasado.toISOString().slice(0, 10);

  return {
    itensTeste: [
      {
        id: 'cr-1',
        matrizId: 'matriz-padrao',
        unidadeId: 'uni-matriz',
        unidadeNome: 'Matriz Central Lab',
        descricao: 'Unimed Regional Saúde',
        origem: 'Convênio',
        dataEmissao: hojeStr,
        status: 'CADASTRADO', // 🟢 Verde
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'cr-2',
        matrizId: 'matriz-padrao',
        unidadeId: 'uni-matriz',
        unidadeNome: 'Matriz Central Lab',
        descricao: 'Bradesco Saúde Seguros',
        origem: 'Convênio',
        dataEmissao: dataPendenteStr,
        status: 'PENDENTE', // 🟡 Amarelo
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'cr-3',
        matrizId: 'matriz-padrao',
        unidadeId: 'uni-filial-1',
        unidadeNome: 'Unidade Centro',
        descricao: 'Prefeitura Municipal - Fundo de Saúde',
        origem: 'Prefeitura / SUS',
        dataEmissao: dataAtrasadoStr,
        status: 'ATRASADO', // 🔴 Vermelho
        createdAt: '',
        updatedAt: '',
      },
    ],
  };
});

vi.mock('../../utils/unidadesApi', () => ({
  listarUnidades: vi.fn(),
}));

vi.mock('../../utils/unidadesOficiais', () => ({
  deduplicarUnidades: vi.fn((list) => list),
  UNIDADES_OFICIAIS: ['Matriz', 'Unidade Centro', 'Brejinho', 'Teixeira'],
}));

vi.mock('../../services/contasPagarSupabaseService', () => ({
  carregarContasPagarDoSupabase: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../utils/contasPagarOneDriveApi', () => ({
  listarContasPagar: vi.fn().mockReturnValue([]),
}));

vi.mock('../../services/contasReceberService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/contasReceberService')>();
  return {
    ...actual,
    carregarContasReceber: vi.fn().mockResolvedValue(itensTeste),
  };
});

describe('FinanceiroContasReceber - Tabela de Conferência e Acompanhamento', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
    (unidadesApi.listarUnidades as any).mockResolvedValue([
      { id: 'uni-matriz', nome: 'Matriz Central Lab', slug: 'matriz' },
      { id: 'uni-filial-1', nome: 'Unidade Centro', slug: 'centro' },
      { id: 'uni-filial-2', nome: 'Unidade Sul Regional', slug: 'sul' },
    ]);
    (service.carregarContasReceber as any).mockResolvedValue([...itensTeste]);
  });

  it('renderiza os 4 cards de KPIs de conferência: Total de Contas, Cadastrado, Pendente e Atrasado', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasReceber />
      </MemoryRouter>
    );

    // Título e cabeçalho sem o badge e sem o filtro de Origem
    expect(await screen.findByText('Despesas Previstas')).toBeInTheDocument();
    expect(screen.queryByText('Conferência & Acompanhamento')).not.toBeInTheDocument();
    expect(screen.queryByText('Origem:')).not.toBeInTheDocument();

    // 4 Cards de Métricas
    expect(screen.getByText('Total Previsto')).toBeInTheDocument();
    expect(screen.getAllByText(/Cadastrado \(Em Contas a Pagar\)/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Pendente \(Data Não Passou\)/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Atrasada \(Data Já Passou\)/i).length).toBeGreaterThan(0);
  });

  it('exibe as colunas e badges corretos sem campos desnecessários (valor previsto, forma, vencimento)', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasReceber />
      </MemoryRouter>
    );

    // Aguarda carregar dados
    expect(await screen.findByText('Unimed Regional Saúde')).toBeInTheDocument();

    // Colunas da tabela
    expect(screen.getByRole('columnheader', { name: /Status/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Data da Emissão/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Descrição/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Unidade/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Ações/i })).toBeInTheDocument();

    // Campos removidos não devem existir nas colunas
    expect(screen.queryByRole('columnheader', { name: /Valor Previsto/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /Forma Prevista/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /Vencimento Previsto/i })).not.toBeInTheDocument();

    // 3 Dependências visíveis na tabela
    expect(screen.getAllByText('Cadastrado').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Pendente').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Atrasada').length).toBeGreaterThan(0);
  });

  it('inclui todas as unidades cadastradas em /app/configuracoes/unidades no seletor e filtro', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasReceber />
      </MemoryRouter>
    );

    expect(await screen.findByText('Despesas Previstas')).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: /^Todas as Unidades$/i })
    ).toBeInTheDocument();

    // Unidades vindas de listarUnidades aparecem no seletor
    expect(screen.getByRole('option', { name: /Unidade Centro/i })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Unidade Sul Regional/i })).toBeInTheDocument();
  });

  it('permite filtrar por status clicando nas pills de status', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasReceber />
      </MemoryRouter>
    );

    expect(await screen.findByText('Unimed Regional Saúde')).toBeInTheDocument();

    // Filtra por ATRASADO via testId
    const pillAtrasado = screen.getByTestId('filtro-status-atrasado');
    fireEvent.click(pillAtrasado);

    // Deve exibir a conta atrasada e não exibir as outras
    expect(screen.getByText('Prefeitura Municipal - Fundo de Saúde')).toBeInTheDocument();
    expect(screen.queryByText('Unimed Regional Saúde')).not.toBeInTheDocument();
  });

  it('ajusta Nova Despesa Prevista: Unidade com lista de unidades e remoção das caixas de texto solicitadas', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasReceber />
      </MemoryRouter>
    );

    expect(await screen.findByText('Despesas Previstas')).toBeInTheDocument();

    const btnNova = screen.getByRole('button', { name: /Nova Despesa Prevista/i });
    fireEvent.click(btnNova);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Nova Despesa Prevista/i })).toBeInTheDocument();
    });

    // 1. Unidade é campo com autocompletar das unidades de /app/configuracoes/unidades
    const inputUnidade = screen.getByPlaceholderText(/Digite ou selecione a unidade cadastrada/i);
    expect(inputUnidade).toBeInTheDocument();
    expect(inputUnidade.getAttribute('list')).toBe('lista-unidades-cadastradas');

    // Datalist contém as unidades cadastradas
    const datalist = document.getElementById('lista-unidades-cadastradas');
    expect(datalist).toBeInTheDocument();
    expect(datalist?.querySelector('option[value="Unidade Centro"]')).not.toBeNull();
    expect(datalist?.querySelector('option[value="Unidade Sul Regional"]')).not.toBeNull();

    // 2. Campo Descrição (em vez de Cliente/Devedor)
    expect(screen.getByText('Descrição *')).toBeInTheDocument();
    expect(screen.queryByText('Cliente / Devedor / Convênio *')).not.toBeInTheDocument();

    // 3. Origem do Recebível é campo digitável (input)
    const inputOrigem = screen.getByPlaceholderText(/Ex: Convênio, Particular, Prefeitura, SUS/i);
    expect(inputOrigem).toBeInTheDocument();
    expect(inputOrigem.tagName.toLowerCase()).toBe('input');

    // 4. Garante que os textos e caixas solicitadas foram RIGOROSAMENTE removidos:
    expect(screen.queryByText(/Linha Digitável \/ Autocompletar/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Linha digitável vinculada às unidades/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Linha Digitável \(Código de Barras \/ Boleto\)/i)).not.toBeInTheDocument();

    // 5. Removidos: Valor Previsto, Forma Prevista, Vencimento Previsto, Documento, Competência
    expect(screen.queryByText(/Valor Previsto/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Forma Prevista/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Vencimento Previsto/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Nº Documento \/ NF/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Mês de Competência/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Ano de Competência/i)).not.toBeInTheDocument();

    // 6. Garante que Status Inicial, Anexo e o texto explicativo foram RIGOROSAMENTE retirados do modal:
    expect(screen.queryByText(/Status Inicial \(3 Dependências\)/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Anexo do Documento \(Opcional\)/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/se a data de emissão ainda não passou/i)).not.toBeInTheDocument();

    // 7. Data da Emissão permanece como campo obrigatório para determinar o status:
    const inputDataEmissao = screen.getByLabelText(/Data da Emissão */i);
    expect(inputDataEmissao).toBeInTheDocument();

    // 8. Modal possui o quadrado de seleção para marcar se já está cadastrada:
    const modalCheckbox = screen.getByTestId('modal-checkbox-cadastrado');
    expect(modalCheckbox).toBeInTheDocument();
  });

  it('permite alternar se a conta está cadastrada via quadrado de seleção (checkbox) na tabela', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasReceber />
      </MemoryRouter>
    );

    expect(await screen.findByText('Unimed Regional Saúde')).toBeInTheDocument();

    // Conta 1 (Unimed) é CADASTRADO -> checkbox deve estar marcado
    const chkUnimed = screen.getByTestId('checkbox-status-cr-1') as HTMLInputElement;
    expect(chkUnimed.checked).toBe(true);

    // Conta 2 (Bradesco) é PENDENTE -> checkbox deve estar desmarcado
    const chkBradesco = screen.getByTestId('checkbox-status-cr-2') as HTMLInputElement;
    expect(chkBradesco.checked).toBe(false);

    // Ao clicar no checkbox da conta Bradesco, alterna para cadastrada
    fireEvent.click(chkBradesco);

    await waitFor(() => {
      expect((screen.getByTestId('checkbox-status-cr-2') as HTMLInputElement).checked).toBe(true);
    });
  });

  it('define o mês e ano corrente do calendário como valor padrão dos filtros ao abrir a página', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasReceber />
      </MemoryRouter>
    );

    const selectMes = (await screen.findByTestId('filtro-mes')) as HTMLSelectElement;
    const selectAno = screen.getByTestId('filtro-ano') as HTMLSelectElement;

    const dataAtual = new Date();
    const mesAtualEsperado = String(dataAtual.getMonth() + 1).padStart(2, '0');
    const anoAtualEsperado = String(dataAtual.getFullYear());

    // O mês de filtragem padrão sempre é o mês que estivermos (ex: se hoje for 08/10 -> mês 10 e ano 2026)
    expect(selectMes.value).toBe(mesAtualEsperado);
    expect(selectAno.value).toBe(anoAtualEsperado);
  });

  it('permite filtrar por Mês e Ano aplicando a regra: conta cadastrada no mês adicionado aparece nele e cópias vão para os meses seguintes', async () => {
    const contaCadastradaNoMes1: any = {
      id: 'cr-cadastrada-mes-1',
      matrizId: 'matriz-padrao',
      unidadeId: 'uni-matriz',
      unidadeNome: 'Matriz Central Lab',
      descricao: 'Energisa Matriz (Cadastrada no Mês 1)',
      origem: 'Energia',
      dataEmissao: '2026-01-15',
      status: 'PENDENTE',
      createdAt: '2026-01-15T10:00:00Z',
      updatedAt: '2026-01-15T10:00:00Z',
    };

    // Gera a conta no próprio mês (mês 01) e cópias para frente (meses 02, 03, 04, 05)
    const ocorrenciasGeradas = service.gerarContasRecorrentesSubsequentes(contaCadastradaNoMes1, 4);

    (service.carregarContasReceber as any).mockResolvedValue(ocorrenciasGeradas);

    render(
      <MemoryRouter>
        <FinanceiroContasReceber />
      </MemoryRouter>
    );

    const selectMes = (await screen.findByTestId('filtro-mes')) as HTMLSelectElement;
    const selectAno = screen.getByTestId('filtro-ano') as HTMLSelectElement;
    const dataAtual = new Date();
    const mesAtualEsperado = String(dataAtual.getMonth() + 1).padStart(2, '0');
    const anoAtualEsperado = String(dataAtual.getFullYear());

    // Padrão inicial é o mês corrente do calendário
    expect(selectMes.value).toBe(mesAtualEsperado);
    expect(selectAno.value).toBe(anoAtualEsperado);

    // 1. Ao filtrar por Mês 01 (Janeiro), a conta adicionada DEVE aparecer!
    fireEvent.change(selectMes, { target: { value: '01' } });
    expect(await screen.findByText('Energisa Matriz (Cadastrada no Mês 1)')).toBeInTheDocument();

    // 2. Ao filtrar por Mês 02 (Fevereiro), a cópia subsequente DEVE aparecer!
    fireEvent.change(selectMes, { target: { value: '02' } });
    expect(screen.getByText('Energisa Matriz (Cadastrada no Mês 1)')).toBeInTheDocument();

    // 3. Ao filtrar por Mês 03 (Março), a cópia subsequente DEVE aparecer!
    fireEvent.change(selectMes, { target: { value: '03' } });
    expect(screen.getByText('Energisa Matriz (Cadastrada no Mês 1)')).toBeInTheDocument();

    // 4. Ao filtrar por um mês não gerado (ex: Mês 12), NÃO deve aparecer
    fireEvent.change(selectMes, { target: { value: '12' } });
    expect(screen.queryByText('Energisa Matriz (Cadastrada no Mês 1)')).not.toBeInTheDocument();

    // 5. Ao selecionar 'todos', todas as 5 instâncias aparecem
    fireEvent.change(selectMes, { target: { value: 'todos' } });
    expect(screen.getAllByText('Energisa Matriz (Cadastrada no Mês 1)').length).toBe(5);

    // 6. Ao clicar em Limpar Filtros, o seletor de mês volta ao padrão do calendário atual
    const btnLimpar = screen.getByRole('button', { name: /Limpar Filtros/i });
    fireEvent.click(btnLimpar);
    expect(selectMes.value).toBe(mesAtualEsperado);
    expect(selectAno.value).toBe(anoAtualEsperado);
  });

  it('ordena a tabela com atrasados para cima, seguidos pelos pendentes em ordem de data, e os registrados no final da tabela', async () => {
    render(
      <MemoryRouter>
        <FinanceiroContasReceber />
      </MemoryRouter>
    );

    expect(await screen.findByText('Prefeitura Municipal - Fundo de Saúde')).toBeInTheDocument();

    const rows = screen.getAllByRole('row');
    // rows[0] é o thead (cabeçalho)
    // rows[1] é 1º Atrasada (Prefeitura Municipal)
    // rows[2] é 2º Pendente (Bradesco Saúde)
    // rows[3] é 3º Registrada / Cadastrada no final da tabela (Unimed Regional)
    expect(rows[1]).toHaveTextContent('Prefeitura Municipal - Fundo de Saúde');
    expect(rows[2]).toHaveTextContent('Bradesco Saúde Seguros');
    expect(rows[3]).toHaveTextContent('Unimed Regional Saúde');
  });
});

