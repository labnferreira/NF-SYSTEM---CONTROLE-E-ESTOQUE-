import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FinanceiroReceita, {
  calcularTotalCaixa,
  calcularTotalFaturadoCaixa,
} from './FinanceiroReceita';
import * as amostrasApi from '../../utils/amostrasApi';

import * as financeiroApi from '../../utils/financeiroApi';
import * as faturamentoUnidadesService from '../../services/faturamentoUnidadesService';

describe('FinanceiroReceita', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([]);
    vi.spyOn(amostrasApi, 'amostrasListSendDates').mockResolvedValue([]);
    vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([]);
    vi.spyOn(amostrasApi, 'amostrasCreateBatch').mockResolvedValue([]);
    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({ items: [], excluidos: [] });
    vi.spyOn(financeiroApi, 'financeiroSalvarCaixaDiario').mockImplementation(async (c) => c);
    vi.spyOn(financeiroApi, 'financeiroExcluirCaixaDiario').mockResolvedValue(true);
    vi.spyOn(faturamentoUnidadesService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue([]);
  });

  const renderWithPeriod = () => {
    sessionStorage.setItem('financeiro_receita_aba_ativa', 'caixas_diarios');
    const agora = new Date();
    const primeiroDia = new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString().slice(0, 10);
    const hoje = agora.toISOString().slice(0, 10);
    sessionStorage.setItem('financeiro_receita_data_inicio', primeiroDia);
    sessionStorage.setItem('financeiro_receita_data_fim', hoje);
    sessionStorage.setItem('financeiro_receita_dados_carregados', 'true');
    const rendered = render(
      <MemoryRouter>
        <FinanceiroReceita />
      </MemoryRouter>,
    );
    return rendered;
  };

  it('ao entrar em receita os caixas diários iniciam zerados aguardando o usuário selecionar o intervalo', async () => {
    const spyEvents = vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([]);
    const spyCaixas = vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({ items: [], excluidos: [] });

    render(
      <MemoryRouter>
        <FinanceiroReceita />
      </MemoryRouter>,
    );

    // Ao entrar, campos de data de Caixas Diários iniciam vazios e a tabela solicita seleção de intervalo
    expect(screen.getByLabelText('Data Início')).toHaveValue('');
    expect(screen.getByLabelText('Data Fim')).toHaveValue('');
    expect(screen.getByText(/Selecione um Intervalo de Datas para Carregar/i)).toBeInTheDocument();

    // Não deve ter disparado busca de caixas diários com filtro de datas ainda
    expect(spyCaixas).not.toHaveBeenCalledWith(expect.any(String), expect.any(String));

    // Clica no botão "Carregar Mês Atual" do estado vazio de Caixas Diários
    const btnCarregarMes = screen.getByRole('button', { name: 'Carregar Mês Atual' });
    fireEvent.click(btnCarregarMes);

    const agora = new Date();
    const primeiroDia = new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString().slice(0, 10);
    const hoje = agora.toISOString().slice(0, 10);

    expect(screen.getByLabelText('Data Início')).toHaveValue(primeiroDia);
    expect(screen.getByLabelText('Data Fim')).toHaveValue(hoje);

    await waitFor(() => {
      expect(spyCaixas).toHaveBeenCalledWith(primeiroDia, hoje);
    });
  });

  it('renderiza o painel de caixas diários e permite registrar e conferir um caixa recebido', () => {
    render(
      <MemoryRouter>
        <FinanceiroReceita />
      </MemoryRouter>,
    );

    // Título e navegação
    expect(screen.getByText('Receitas — Caixas Diários')).toBeInTheDocument();
    expect(screen.getByLabelText('Navegação de receitas')).toBeInTheDocument();

    // Abas
    expect(screen.getByRole('button', { name: 'Caixas Diários' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Conferência de Caixas/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Caixas a serem resolvidos/i })).toBeInTheDocument();

    // Indicadores
    expect(screen.getByText('Total Conferido (Recebido)')).toBeInTheDocument();

    // Botão de novo caixa e abertura do modal
    const btnNovo = screen.getByRole('button', { name: /Registrar Caixa Diário/i });
    expect(btnNovo).toBeInTheDocument();
    fireEvent.click(btnNovo);

    // Preenche valores do caixa e responsável
    const respInput = screen.getByPlaceholderText('Digite ou selecione o responsável...');
    fireEvent.change(respInput, { target: { value: 'João da Silva' } });

    const inputs = screen.getAllByPlaceholderText('0,00');
    // Dinheiro
    fireEvent.change(inputs[0], { target: { value: '250,00' } });
    // PIX
    fireEvent.change(inputs[1], { target: { value: '750,00' } });

    // Total deve ser calculado: R$ 1.000,00
    expect(screen.getByText('R$ 1.000,00')).toBeInTheDocument();

    const btnSalvar = screen.getByRole('button', { name: /Salvar Caixa Diário/i });
    fireEvent.click(btnSalvar);

    // Mensagem de sucesso e inserção na tabela
    expect(screen.getByText('Caixa diário registrado com sucesso!')).toBeInTheDocument();
    expect(screen.getAllByText('Matriz').length).toBeGreaterThanOrEqual(1);

    // Alterna para a aba de Caixas Pendentes
    const btnAbaPendentes = screen.getByRole('button', { name: /Conferência de Caixas/i });
    fireEvent.click(btnAbaPendentes);

    expect(screen.getByRole('heading', { name: /Lotes Enviados pelas Unidades/i })).toBeInTheDocument();
    expect(screen.getByText('Lote do dia')).toBeInTheDocument();
    expect(screen.getByText('Dias Referentes das Caixas')).toBeInTheDocument();
  });

  it('ao lançar um caixa pendente, remove-o de caixas pendentes e mantém somente em caixas diários', async () => {
    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u-sb', name: 'São Bento', code: 'SB' },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListSendDates').mockResolvedValue([
      { send_date: '2026-08-26', count: 1 },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([
      {
        id: 'evt-1',
        unit_id: 'u-sb',
        unit_name: 'São Bento',
        send_date: '2026-08-26',
        event_type: 'received',
        box_status: 'sent|received|checked|boxes:1|dates:2026-08-26',
        event_timestamp: '2026-08-26T12:00:00Z',
      },
    ]);

    renderWithPeriod();

    // Alterna para a aba de Caixas Pendentes
    const btnAbaPendentes = screen.getByRole('button', { name: /Conferência de Caixas/i });
    fireEvent.click(btnAbaPendentes);

    // Verifica que São Bento aparece nos caixas pendentes
    expect(await screen.findByText('São Bento')).toBeInTheDocument();
    const btnLancamento = screen.getByRole('button', { name: /Lançar Caixa/i });
    expect(btnLancamento).toBeInTheDocument();

    // Clica em lançar caixa
    fireEvent.click(btnLancamento);

    // Verifica que o select de unidade está privado/bloqueado para a unidade de origem do lote
    const selectUnidade = screen.getByDisplayValue('São Bento');
    expect(selectUnidade).toBeDisabled();

    // Preenche os dados do caixa
    const inputs = screen.getAllByPlaceholderText('0,00');
    fireEvent.change(inputs[0], { target: { value: '500,00' } });

    const btnSalvar = screen.getByRole('button', { name: /Salvar Caixa Diário/i });
    fireEvent.click(btnSalvar);

    // O caixa diário foi registrado
    expect(await screen.findByText('Caixa diário registrado com sucesso!')).toBeInTheDocument();

    // Na aba de caixas diários, São Bento aparece
    const btnAbaDiarios = screen.getByRole('button', { name: 'Caixas Diários' });
    fireEvent.click(btnAbaDiarios);
    expect(screen.getByText('São Bento')).toBeInTheDocument();
    expect(screen.getAllByText(/500,00/).length).toBeGreaterThanOrEqual(1);

    // Ao voltar para a aba de Caixas Pendentes, São Bento sumiu
    fireEvent.click(btnAbaPendentes);
    await waitFor(() => {
      expect(screen.getByText('Nenhum caixa pendente de recebimento')).toBeInTheDocument();
    });
  });

  it('permite ao auxiliar administrativo alterar o status do lote entre pendente, não recebido, recebido e conferido', async () => {
    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u-brejinho', name: 'Brejinho', code: 'BJ' },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListSendDates').mockResolvedValue([
      { send_date: '2026-08-26', count: 1 },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([
      {
        id: 'evt-bj-1',
        unit_id: 'u-brejinho',
        unit_name: 'Brejinho',
        send_date: '2026-08-26',
        event_type: 'sent',
        box_status: 'sent|boxes:2|ref:2026-08-26,2026-08-25',
        event_timestamp: '2026-08-26T10:00:00Z',
      },
    ]);
    const spyBatch = vi.spyOn(amostrasApi, 'amostrasCreateBatch').mockResolvedValue([]);

    renderWithPeriod();

    const btnAbaPendentes = screen.getByRole('button', { name: /Conferência de Caixas/i });
    fireEvent.click(btnAbaPendentes);

    expect(await screen.findByText('Caixa 1 de 2')).toBeInTheDocument();
    expect(screen.getByText('Caixa 2 de 2')).toBeInTheDocument();
    expect(screen.getAllByText('Brejinho').length).toBeGreaterThanOrEqual(2);

    const statusSelectCaixa1 = screen.getByLabelText(/Status do lote Brejinho Caixa 1/i);
    const statusSelectCaixa2 = screen.getByLabelText(/Status do lote Brejinho Caixa 2/i);
    expect(statusSelectCaixa1).toBeInTheDocument();
    expect(statusSelectCaixa2).toBeInTheDocument();
    expect(statusSelectCaixa1).toHaveValue('pendente');
    expect(statusSelectCaixa2).toHaveValue('pendente');

    // Altera Caixa 1 para recebido (Matriz) — Caixa 2 deve continuar pendente
    fireEvent.change(statusSelectCaixa1, { target: { value: 'recebido' } });
    expect(statusSelectCaixa1).toHaveValue('recebido');
    expect(statusSelectCaixa2).toHaveValue('pendente');

    expect(spyBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        unit_id: 'u-brejinho',
        event_type: 'received',
        box_status: expect.stringContaining('sent|received|boxes:2'),
      })
    );

    // Altera Caixa 1 para conferido (Conferência do usuário) — Caixa 2 continua pendente
    fireEvent.change(statusSelectCaixa1, { target: { value: 'conferido' } });
    expect(statusSelectCaixa1).toHaveValue('conferido');
    expect(statusSelectCaixa2).toHaveValue('pendente');

    expect(spyBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        unit_id: 'u-brejinho',
        event_type: 'received',
        box_status: expect.stringContaining('sent|received|checked|boxes:2'),
      })
    );

    // Altera Caixa 2 para não recebido — Caixa 2 permanece visível individualmente em Lotes Enviados pelas Unidades com status nao_recebido
    fireEvent.change(statusSelectCaixa2, { target: { value: 'nao_recebido' } });
    expect(statusSelectCaixa1).toHaveValue('conferido');
    expect(statusSelectCaixa2).toHaveValue('nao_recebido');

    expect(spyBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        unit_id: 'u-brejinho',
        event_type: 'received',
        box_status: expect.stringContaining('sent|not_received|boxes:2'),
      })
    );

    // Clica na aba "Caixas a serem resolvidos" e verifica que Caixa 2 está lá
    const btnAbaResolver = screen.getByRole('button', { name: /Caixas a serem resolvidos/i });
    fireEvent.click(btnAbaResolver);

    expect(await screen.findByText('Caixa 2 de 2')).toBeInTheDocument();
    const selectResolverCaixa2 = screen.getByLabelText(/Status do lote Brejinho Caixa 2/i);
    expect(selectResolverCaixa2).toHaveValue('nao_recebido');
  });

  it('divide um lote recebido com mais de 1 caixa em caixas individuais para conferência e permite lançá-los separadamente', async () => {
    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u-brejinho', name: 'Brejinho', code: 'BR' },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListSendDates').mockResolvedValue([
      { send_date: '2026-08-26', count: 1 },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([
      {
        id: 'evt-bj-1',
        unit_id: 'u-brejinho',
        unit_name: 'Brejinho',
        send_date: '2026-08-26',
        event_type: 'received',
        box_status: 'sent|received|checked|boxes:2|ref:2026-08-24,2026-08-25',
        event_timestamp: '2026-08-26T10:00:00Z',
      },
    ]);

    renderWithPeriod();

    const btnAbaPendentes = screen.getByRole('button', { name: /Conferência de Caixas/i });
    fireEvent.click(btnAbaPendentes);

    // Deve exibir as duas caixas divididas
    expect(await screen.findByText('Caixa 1 de 2')).toBeInTheDocument();
    expect(screen.getByText('Caixa 2 de 2')).toBeInTheDocument();
    expect(screen.getByText('Caixa 1/2')).toBeInTheDocument();
    expect(screen.getByText('Caixa 2/2')).toBeInTheDocument();
    expect(screen.getByText('24/08/2026')).toBeInTheDocument();
    expect(screen.getByText('25/08/2026')).toBeInTheDocument();

    const btnsLancamento = screen.getAllByRole('button', { name: /Lançar Caixa/i });
    expect(btnsLancamento).toHaveLength(2);

    // Lança a primeira caixa (24/08/2026)
    fireEvent.click(btnsLancamento[0]);

    // Assegura que Unidade, Data do Caixa (Referente) e Data de Recebimento estão imutáveis (desabilitadas)
    expect(screen.getByDisplayValue('Brejinho')).toBeDisabled();
    expect(screen.getByDisplayValue('2026-08-24')).toBeDisabled();
    expect(screen.getByLabelText('Data de Recebimento na Matriz')).toBeDisabled();

    const inputs = screen.getAllByPlaceholderText('0,00');
    fireEvent.change(inputs[0], { target: { value: '300,00' } });
    const btnSalvar = screen.getByRole('button', { name: /Salvar Caixa Diário/i });
    fireEvent.click(btnSalvar);

    // Agora deve restar apenas a Caixa 2 de 2 na aba
    expect(await screen.findByText('Caixa diário registrado com sucesso!')).toBeInTheDocument();
    fireEvent.click(btnAbaPendentes);
    expect(screen.queryByText('Caixa 1 de 2')).not.toBeInTheDocument();
    expect(screen.getByText('Caixa 2 de 2')).toBeInTheDocument();
  });

  it('permite lançar somente caixas que forem marcados como conferidos', async () => {
    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u-patos', name: 'Patos', code: 'PT' },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListSendDates').mockResolvedValue([
      { send_date: '2026-08-26', count: 1 },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([
      {
        id: 'evt-pt-1',
        unit_id: 'u-patos',
        unit_name: 'Patos',
        send_date: '2026-08-26',
        event_type: 'sent',
        box_status: 'sent|boxes:1|dates:2026-08-26',
        event_timestamp: '2026-08-26T09:00:00Z',
      },
    ]);
    vi.spyOn(amostrasApi, 'amostrasCreateBatch').mockResolvedValue([]);

    renderWithPeriod();

    const btnAbaPendentes = screen.getByRole('button', { name: /Conferência de Caixas/i });
    fireEvent.click(btnAbaPendentes);

    expect(await screen.findByText('Patos')).toBeInTheDocument();

    // Enquanto está pendente, o botão "Lançar Caixa" fica desabilitado como "Aguardando conferência"
    const btnAguardando = screen.getByRole('button', { name: /^Aguardando conferência$/i });
    expect(btnAguardando).toBeInTheDocument();
    expect(btnAguardando).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Lançar Caixa/i })).not.toBeInTheDocument();

    // Marca como Recebido (Matriz) — ainda deve continuar bloqueado
    const statusSelect = screen.getByLabelText(/Status do lote Patos/i);
    fireEvent.change(statusSelect, { target: { value: 'recebido' } });
    expect(screen.getByRole('button', { name: /^Aguardando conferência$/i })).toBeDisabled();

    // Marca como Conferido — agora o botão "Lançar Caixa" é liberado!
    fireEvent.change(statusSelect, { target: { value: 'conferido' } });
    const btnLancamento = screen.getByRole('button', { name: /Lançar Caixa/i });
    expect(btnLancamento).toBeInTheDocument();
    expect(btnLancamento).not.toBeDisabled();

    // Clica em lançar caixa liberado
    fireEvent.click(btnLancamento);
    expect(screen.getByRole('heading', { name: 'Registrar Caixa Diário' })).toBeInTheDocument();
  });

  it('persiste os dados de caixas diários no banco de dados e não retorna para caixas pendentes ao recarregar a página', async () => {
    const spySalvar = vi.spyOn(financeiroApi, 'financeiroSalvarCaixaDiario').mockResolvedValue({
      id: 'cx-123',
      unidadeNome: 'São Bento',
      dataCaixa: '2026-08-26',
      dataRecebimento: '2026-08-26',
      valorDinheiro: 500,
      valorPix: 0,
      valorDebito: 0,
      valorCredito: 0,
      valorOutros: 0,
      valorTotal: 500,
      status: 'conferido',
      responsavel: 'Operador',
    });

    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u-sb', name: 'São Bento', code: 'SB' },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListSendDates').mockResolvedValue([
      { send_date: '2026-08-26', count: 1 },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([
      {
        id: 'evt-1',
        unit_id: 'u-sb',
        unit_name: 'São Bento',
        send_date: '2026-08-26',
        event_type: 'received',
        box_status: 'sent|received|checked|boxes:1|dates:2026-08-26',
        event_timestamp: '2026-08-26T12:00:00Z',
      },
    ]);

    const { unmount } = renderWithPeriod();

    const btnAbaPendentes = screen.getByRole('button', { name: /Conferência de Caixas/i });
    fireEvent.click(btnAbaPendentes);

    expect(await screen.findByText('São Bento')).toBeInTheDocument();
    const btnLancamento = screen.getByRole('button', { name: /Lançar Caixa/i });
    fireEvent.click(btnLancamento);

    const inputs = screen.getAllByPlaceholderText('0,00');
    fireEvent.change(inputs[0], { target: { value: '500,00' } });
    const btnSalvar = screen.getByRole('button', { name: /Salvar Caixa Diário/i });
    fireEvent.click(btnSalvar);

    expect(spySalvar).toHaveBeenCalledWith(
      expect.objectContaining({
        unidadeNome: 'São Bento',
        dataCaixa: '2026-08-26',
        valorTotal: 500,
      })
    );

    unmount();

    // Simula recarregamento da página onde o banco retorna os caixas salvos
    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [
        {
          id: 'cx-123',
          unidadeNome: 'São Bento',
          dataCaixa: '2026-08-26',
          dataRecebimento: '2026-08-26',
          valorDinheiro: 500,
          valorPix: 0,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          valorTotal: 500,
          status: 'conferido',
          responsavel: 'Operador',
        },
      ],
      excluidos: [],
    });

    renderWithPeriod();

    // O item está em caixas diários
    expect(await screen.findByText('São Bento', {}, { timeout: 6000 })).toBeInTheDocument();

    // E na aba de caixas pendentes, NÃO volta a aparecer
    const btnAbaPendentesReload = screen.getByRole('button', { name: /Conferência de Caixas/i });
    fireEvent.click(btnAbaPendentesReload);

    await waitFor(() => {
      expect(screen.getByText('Nenhum caixa pendente de recebimento')).toBeInTheDocument();
    });
  }, 15000);

  it('ao excluir um caixa diário, exclui permanentemente e não retorna o caixa para pendentes', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const spyExcluir = vi.spyOn(financeiroApi, 'financeiroExcluirCaixaDiario').mockResolvedValue(true);

    const caixaParaExcluir = {
      id: 'cx-999',
      unidadeNome: 'São Bento',
      dataCaixa: '2026-08-26',
      dataRecebimento: '2026-08-26',
      valorDinheiro: 400,
      valorPix: 0,
      valorDebito: 0,
      valorCredito: 0,
      valorOutros: 0,
      valorTotal: 400,
      status: 'conferido' as const,
      responsavel: 'Operador',
    };

    localStorage.setItem(
      financeiroApi.FINANCEIRO_LOCAL_CAIXAS_KEY,
      JSON.stringify([caixaParaExcluir]),
    );

    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [caixaParaExcluir],
      excluidos: [],
    });

    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u-sb', name: 'São Bento', code: 'SB' },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListSendDates').mockResolvedValue([
      { send_date: '2026-08-26', count: 1 },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([
      {
        id: 'evt-1',
        unit_id: 'u-sb',
        unit_name: 'São Bento',
        send_date: '2026-08-26',
        event_type: 'received',
        box_status: 'sent|received|checked|boxes:1|dates:2026-08-26',
        event_timestamp: '2026-08-26T12:00:00Z',
      },
    ]);

    renderWithPeriod();

    expect(await screen.findByText('São Bento', {}, { timeout: 4000 })).toBeInTheDocument();
    const btnExcluir = screen.getByTitle('Excluir registro');
    fireEvent.click(btnExcluir);

    // O modal de confirmação de exclusão abre
    expect(screen.getByText('Excluir Caixa Diário?')).toBeInTheDocument();
    const btnConfirmarExclusao = screen.getByRole('button', { name: /Confirmar Exclusão/i });
    fireEvent.click(btnConfirmarExclusao);

    expect(spyExcluir).toHaveBeenCalledWith('cx-999', 'São Bento', '2026-08-26');

    // Ao ir para caixas pendentes, o caixa excluído NÃO retorna para pendentes
    const btnAbaPendentes = screen.getByRole('button', { name: /Conferência de Caixas/i });
    fireEvent.click(btnAbaPendentes);

    await waitFor(() => {
      expect(screen.getByText('Nenhum caixa pendente de recebimento')).toBeInTheDocument();
    });
  });

  it('exibe lotes distintos enviados no mesmo dia por data e hora sem sobreposição de caixas', async () => {
    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [],
      excluidos: [],
    });

    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u-sb', name: 'São Bento', code: 'SB' },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListSendDates').mockResolvedValue([
      { send_date: '2026-08-27', count: 1 },
      { send_date: '2026-08-26', count: 2 },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([
      // Lote 1 do dia 27 (08:30) - 1 caixa
      {
        id: 'evt-lote-1',
        batch_id: 'lote-sb-27',
        unit_id: 'u-sb',
        unit_name: 'São Bento',
        send_date: '2026-08-27',
        send_time: '08:30',
        event_type: 'sent',
        box_status: 'sent|boxes:1|ref:2026-08-27',
        event_timestamp: '2026-08-27T08:30:00Z',
        barcode: '__BOX__',
      },
      // Lote 2 do dia 26 (14:15) - 2 caixas
      {
        id: 'evt-lote-2',
        batch_id: 'lote-sb-26',
        unit_id: 'u-sb',
        unit_name: 'São Bento',
        send_date: '2026-08-26',
        send_time: '14:15',
        event_type: 'sent',
        box_status: 'sent|boxes:2|ref:2026-08-26,2026-08-25',
        event_timestamp: '2026-08-26T14:15:00Z',
        barcode: '__BOX__',
      },
    ]);

    renderWithPeriod();

    const btnAbaPendentes = screen.getByRole('button', { name: /Conferência de Caixas/i });
    fireEvent.click(btnAbaPendentes);

    // Deve exibir o horário de ambos os lotes
    expect(await screen.findByText('às 08:30')).toBeInTheDocument();
    expect(screen.getAllByText('às 14:15').length).toBe(2);

    // Deve exibir 3 caixas pendentes no total (1 do lote do dia 27 e 2 do lote do dia 26)
    expect(screen.getByText('1 caixa')).toBeInTheDocument();
    expect(screen.getByText('Caixa 1/2')).toBeInTheDocument();
    expect(screen.getByText('Caixa 2/2')).toBeInTheDocument();
  });

  it('gerencia a aba Caixas a serem resolvidos e permite reverter o status para conferido', async () => {
    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u-macau', name: 'Macau', code: 'MC' },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListSendDates').mockResolvedValue([
      { send_date: '2026-08-27', count: 1 },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([
      {
        id: 'evt-mc-1',
        unit_id: 'u-macau',
        unit_name: 'Macau',
        send_date: '2026-08-27',
        event_type: 'sent',
        box_status: 'sent|not_received|boxes:1|ref:2026-08-27',
        event_timestamp: '2026-08-27T08:00:00Z',
        barcode: '__BOX__',
      },
    ]);
    vi.spyOn(amostrasApi, 'amostrasCreateBatch').mockResolvedValue([]);

    renderWithPeriod();

    // O lote já veio como 'not_received', então NÃO deve estar em Caixas Pendentes
    const btnAbaPendentes = screen.getByRole('button', { name: /Conferência de Caixas/i });
    fireEvent.click(btnAbaPendentes);
    expect(await screen.findByText(/Nenhum caixa pendente de recebimento/i)).toBeInTheDocument();

    // Deve estar na aba "Caixas a serem resolvidos"
    const btnAbaResolver = screen.getByRole('button', { name: /Caixas a serem resolvidos/i });
    fireEvent.click(btnAbaResolver);
    expect(await screen.findByText('Macau')).toBeInTheDocument();
    expect(screen.getByText('Requer resolução')).toBeInTheDocument();

    // Altera status de Macau para 'conferido'
    const statusSelect = screen.getByLabelText(/Status do lote Macau/i);
    expect(statusSelect).toHaveValue('nao_recebido');
    fireEvent.change(statusSelect, { target: { value: 'conferido' } });

    // Macau agora sai de Caixas a serem resolvidos e volta para Caixas Pendentes (pronto para lançar)
    expect(screen.getByText(/Nenhum caixa a ser resolvido/i)).toBeInTheDocument();

    fireEvent.click(btnAbaPendentes);
    expect(await screen.findByText('Macau')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Lançar Caixa/i })).toBeInTheDocument();
  });

  it('permite deletar tudo na aba Caixas a serem resolvidos', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u-macau', name: 'Macau', code: 'MC' },
      { id: 'u-natal', name: 'Natal', code: 'NT' },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListSendDates').mockResolvedValue([
      { send_date: '2026-08-27', count: 2 },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([
      {
        id: 'evt-mc-1',
        unit_id: 'u-macau',
        unit_name: 'Macau',
        send_date: '2026-08-27',
        event_type: 'sent',
        box_status: 'sent|not_received|boxes:1|ref:2026-08-27',
        event_timestamp: '2026-08-27T08:00:00Z',
        barcode: '__BOX__',
      },
      {
        id: 'evt-nt-1',
        unit_id: 'u-natal',
        unit_name: 'Natal',
        send_date: '2026-08-27',
        event_type: 'sent',
        box_status: 'sent|not_received|boxes:1|ref:2026-08-27',
        event_timestamp: '2026-08-27T09:00:00Z',
        barcode: '__BOX__',
      },
    ]);

    renderWithPeriod();

    const btnAbaResolver = screen.getByRole('button', { name: /Caixas a serem resolvidos/i });
    fireEvent.click(btnAbaResolver);

    expect(await screen.findByText('Macau')).toBeInTheDocument();
    expect(screen.getByText('Natal')).toBeInTheDocument();

    const btnDeletarTudo = screen.getByRole('button', { name: /Deletar tudo/i });
    expect(btnDeletarTudo).toBeInTheDocument();
    fireEvent.click(btnDeletarTudo);

    expect(
      await screen.findByText(/Todos os 2 caixas a serem resolvidos foram excluídos com sucesso!/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Nenhum caixa a ser resolvido/i)).toBeInTheDocument();
    expect(screen.queryByText('Macau')).not.toBeInTheDocument();
    expect(screen.queryByText('Natal')).not.toBeInTheDocument();
  });

  it('ao receber parcialmente um lote de 2 caixas (1 recebido), isola a caixa não recebida na aba Caixas a serem resolvidos e mantém a recebida em Caixas Pendentes', async () => {
    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u-sje', name: 'São José do Egito', code: 'SJE' },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListSendDates').mockResolvedValue([
      { send_date: '2026-08-27', count: 1 },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([
      // Evento de envio da unidade: 2 caixas às 17:33
      {
        id: 'evt-sje-sent',
        batch_id: 'batch-sje-1',
        unit_id: 'u-sje',
        unit_name: 'São José do Egito',
        send_date: '2026-08-27',
        send_time: '17:33',
        event_type: 'sent',
        box_status: 'sent|boxes:2|ref:2026-08-27,2026-08-26',
        event_timestamp: '2026-08-27T17:33:00Z',
        barcode: '__BOX__',
      },
      // Evento de confirmação da matriz: 1 caixa recebido às 17:34 (novo batch_id)
      {
        id: 'evt-sje-recv',
        batch_id: 'batch-sje-2',
        unit_id: 'u-sje',
        unit_name: 'São José do Egito',
        send_date: '2026-08-27',
        send_time: '17:34',
        event_type: 'received',
        box_status: 'sent|received|boxes:1|ref:2026-08-27,2026-08-26',
        event_timestamp: '2026-08-27T17:34:00Z',
        barcode: '__BOX__',
      },
    ]);

    renderWithPeriod();

    const btnAbaPendentes = screen.getByRole('button', { name: /Conferência de Caixas/i });
    fireEvent.click(btnAbaPendentes);

    // Em Caixas Pendentes: apenas a Caixa 1/2 (recebida) deve aparecer
    expect(await screen.findByText('Caixa 1/2')).toBeInTheDocument();
    expect(screen.queryByText('Caixa 2/2')).not.toBeInTheDocument();
    expect(screen.getByDisplayValue('Recebido (Matriz)')).toBeInTheDocument();

    // Na aba Caixas a serem resolvidos: a Caixa 2/2 (não recebida) deve estar listada
    const btnAbaResolver = screen.getByRole('button', { name: /Caixas a serem resolvidos/i });
    fireEvent.click(btnAbaResolver);

    expect(await screen.findByText('Caixa 2/2')).toBeInTheDocument();
    expect(screen.getByText('Requer resolução')).toBeInTheDocument();

    // Permite que o usuário altere o status do Caixa 2/2 para Conferido na aba Caixas a serem resolvidos
    const selectCaixa2 = screen.getByLabelText(/Status do lote São José do Egito Caixa 2/i);
    expect(selectCaixa2).toHaveValue('nao_recebido');
    fireEvent.change(selectCaixa2, { target: { value: 'conferido' } });

    // Ao mudar para conferido, sai de Caixas a serem resolvidos e vai para Caixas Pendentes
    expect(screen.getByText(/Nenhum caixa a ser resolvido/i)).toBeInTheDocument();

    fireEvent.click(btnAbaPendentes);
    expect(await screen.findByText('Caixa 2/2')).toBeInTheDocument();
  });

  it('permite deletar um caixa individualmente na aba Caixas a serem resolvidos', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u-macau', name: 'Macau', code: 'MC' },
      { id: 'u-natal', name: 'Natal', code: 'NT' },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListSendDates').mockResolvedValue([
      { send_date: '2026-08-27', count: 2 },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([
      {
        id: 'evt-mc-1',
        unit_id: 'u-macau',
        unit_name: 'Macau',
        send_date: '2026-08-27',
        event_type: 'sent',
        box_status: 'sent|not_received|boxes:1|ref:2026-08-27',
        event_timestamp: '2026-08-27T08:00:00Z',
        barcode: '__BOX__',
      },
      {
        id: 'evt-nt-1',
        unit_id: 'u-natal',
        unit_name: 'Natal',
        send_date: '2026-08-27',
        event_type: 'sent',
        box_status: 'sent|not_received|boxes:1|ref:2026-08-27',
        event_timestamp: '2026-08-27T09:00:00Z',
        barcode: '__BOX__',
      },
    ]);

    renderWithPeriod();

    const btnAbaResolver = screen.getByRole('button', { name: /Caixas a serem resolvidos/i });
    fireEvent.click(btnAbaResolver);

    expect(await screen.findByText('Macau')).toBeInTheDocument();
    expect(screen.getByText('Natal')).toBeInTheDocument();

    // Clica no botão de excluir da linha de Macau
    const btnExcluirMacau = screen.getByRole('button', { name: /Excluir caixa Macau/i });
    fireEvent.click(btnExcluirMacau);

    // Macau deve ser removido imediatamente e Natal deve continuar
    expect(await screen.findByText('Caixa da unidade Macau excluído com sucesso.')).toBeInTheDocument();
    expect(screen.queryByText('Macau')).not.toBeInTheDocument();
    expect(screen.getByText('Natal')).toBeInTheDocument();
  });

  it('ao clicar no ícone de olho em Receitas — Caixas Diários, abre o modal de edição e permite salvar as alterações', async () => {
    const caixaSume = {
      id: 'cx-edit-1',
      unidadeNome: 'Sumé',
      dataCaixa: '2026-08-25',
      dataRecebimento: '2026-08-26',
      valorDinheiro: 200,
      valorPix: 150,
      valorDebito: 50,
      valorCredito: 0,
      valorOutros: 0,
      valorTotal: 400,
      status: 'conferido' as const,
      responsavel: 'Carlos Lima',
      observacoes: 'Sem divergências',
    };

    localStorage.setItem(
      financeiroApi.FINANCEIRO_LOCAL_CAIXAS_KEY,
      JSON.stringify([caixaSume])
    );

    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [caixaSume],
      excluidos: [],
    });

    const spySalvar = vi.spyOn(financeiroApi, 'financeiroSalvarCaixaDiario').mockResolvedValue(true);

    renderWithPeriod();

    // O caixa inicial de Sumé é listado na aba Caixas Diários
    expect(await screen.findByText('Sumé', {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getAllByText(/400,00/).length).toBeGreaterThan(0);

    // Clica no botão de olho para editar
    const btnOlho = screen.getByLabelText(/Editar informações do caixa de Sumé/i);
    fireEvent.click(btnOlho);

    // Modal de edição deve abrir com os dados pré-preenchidos
    expect(screen.getByText('Editar Informações do Caixa')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Sumé')).toBeInTheDocument();
    expect(screen.getByDisplayValue('2026-08-25')).toBeInTheDocument();
    expect(screen.getByDisplayValue('200,00')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Carlos Lima')).toBeInTheDocument();

    // Altera o valor em dinheiro para 500,00
    const inputDinheiro = screen.getByDisplayValue('200,00');
    fireEvent.change(inputDinheiro, { target: { value: '500,00' } });

    // Salva as alterações
    const btnSalvar = screen.getByRole('button', { name: /Salvar Alterações/i });
    fireEvent.click(btnSalvar);

    // Deve salvar normalmente mesmo que o responsável Carlos Lima já tenha o caixa cadastrado na data
    expect(await screen.findByText('Informações do caixa de Sumé atualizadas com sucesso!')).toBeInTheDocument();
    expect(
      (await screen.findAllByText((content) => content.includes('700,00'))).length
    ).toBeGreaterThan(0);

    expect(spySalvar).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'cx-edit-1',
        unidadeNome: 'Sumé',
        responsavel: 'Carlos Lima',
        valorDinheiro: 500,
        valorTotal: 700,
      })
    );
  });

  it('permite registrar e calcular valores com Envio de Dinheiro em Espécie e Saídas no detalhamento do caixa', async () => {
    const spySalvar = vi.spyOn(financeiroApi, 'financeiroSalvarCaixaDiario').mockResolvedValue(true);

    render(
      <MemoryRouter>
        <FinanceiroReceita />
      </MemoryRouter>,
    );

    // Clica em Registrar Caixa Diário
    const btnNovo = screen.getByRole('button', { name: /Registrar Caixa Diário/i });
    fireEvent.click(btnNovo);

    // Verifica que os campos Envio de Dinheiro em Espécie e Saída estão presentes
    expect(screen.getByText('Envio de Dinheiro em Espécie')).toBeInTheDocument();
    expect(screen.getByText('Saída')).toBeInTheDocument();

    // Preenche Dinheiro = 300,00, Envio de Dinheiro em Espécie = 200,00, Saída = 50,00 -> Total = 250,00 (300 - 50)
    const inputsValor = screen.getAllByPlaceholderText('0,00');
    // Dinheiro é inputsValor[0], PIX é [1], Debito [2], Credito [3], Envio [4], Saida [5]
    fireEvent.change(inputsValor[0], { target: { value: '300,00' } });
    fireEvent.change(inputsValor[4], { target: { value: '200,00' } });
    fireEvent.change(inputsValor[5], { target: { value: '50,00' } });

    expect(screen.getByText('R$ 250,00')).toBeInTheDocument();

    const btnSalvar = screen.getByRole('button', { name: /Salvar Caixa Diário/i });
    fireEvent.click(btnSalvar);

    expect(await screen.findByText('Caixa diário registrado com sucesso!')).toBeInTheDocument();

    expect(spySalvar).toHaveBeenCalledWith(
      expect.objectContaining({
        valorDinheiro: 300,
        valorEnvioCaixa: 200,
        valorSaida: 50,
        valorTotal: 250,
      })
    );
  });

  it('permite registrar múltiplos caixas diários manuais para a mesma unidade na mesma data quando os responsáveis são diferentes', async () => {
    const spySalvar = vi.spyOn(financeiroApi, 'financeiroSalvarCaixaDiario').mockResolvedValue({
      id: 'cx-manual-2',
      unidadeNome: 'Matriz',
      dataCaixa: '2026-08-25',
      dataRecebimento: '2026-08-25',
      valorDinheiro: 300,
      valorPix: 0,
      valorDebito: 0,
      valorCredito: 0,
      valorEnvioCaixa: 0,
      valorSaida: 0,
      valorOutros: 0,
      valorTotal: 300,
      status: 'conferido',
      responsavel: 'Operador B',
    });

    const caixaExistente = {
      id: 'cx-existente-1',
      unidadeNome: 'Matriz',
      dataCaixa: '2026-08-25',
      dataRecebimento: '2026-08-25',
      valorDinheiro: 400,
      valorPix: 0,
      valorDebito: 0,
      valorCredito: 0,
      valorEnvioCaixa: 0,
      valorSaida: 0,
      valorOutros: 0,
      valorTotal: 400,
      status: 'conferido' as const,
      responsavel: 'Operador A',
    };

    localStorage.setItem(
      financeiroApi.FINANCEIRO_LOCAL_CAIXAS_KEY,
      JSON.stringify([caixaExistente])
    );

    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockImplementation(async () => ({
      items: [caixaExistente],
      excluidos: [],
    }));

    renderWithPeriod();

    // Aguarda carregar o caixa existente
    expect((await screen.findAllByText(/Matriz/i)).length).toBeGreaterThan(0);
    expect((await screen.findAllByText((content) => content.includes('400'))).length).toBeGreaterThan(0);

    // Clica em Registrar Caixa Diário
    const btnNovo = screen.getByRole('button', { name: /Registrar Caixa Diário/i });
    fireEvent.click(btnNovo);

    // Altera a data do caixa para a data já existente ('2026-08-25') da Matriz
    const inputDataCaixa = screen.getByLabelText('Data do Caixa (Referente)');
    fireEvent.change(inputDataCaixa, { target: { value: '2026-08-25' } });

    // Informa um responsável diferente ('Operador B')
    const inputResponsavel = screen.getByPlaceholderText('Digite ou selecione o responsável...');
    fireEvent.change(inputResponsavel, { target: { value: 'Operador B' } });

    // Preenche valor em dinheiro
    const inputsValor = screen.getAllByPlaceholderText('0,00');
    fireEvent.change(inputsValor[0], { target: { value: '300,00' } });

    // Não deve bloquear nem exibir aviso de impedimento
    expect(
      screen.queryByText('Já existe um caixa registrado para esta unidade nesta data.')
    ).not.toBeInTheDocument();

    // O botão de salvar deve estar habilitado e salvar o segundo caixa normalmente
    const btnSalvar = screen.getByRole('button', { name: /Salvar Caixa Diário/i });
    expect(btnSalvar).not.toBeDisabled();
    fireEvent.click(btnSalvar);

    expect(screen.getByText('Caixa diário registrado com sucesso!')).toBeInTheDocument();
    expect(spySalvar).toHaveBeenCalledWith(
      expect.objectContaining({
        unidadeNome: 'Matriz',
        dataCaixa: '2026-08-25',
        responsavel: 'Operador B',
        valorTotal: 300,
      })
    );
  });

  it('impede que o mesmo responsável pelo fechamento cadastre mais de um caixa na mesma data', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => { });
    const spySalvar = vi.spyOn(financeiroApi, 'financeiroSalvarCaixaDiario');

    const hoje = new Date().toISOString().slice(0, 10);
    const caixaExistente = {
      id: 'cx-existente-1',
      unidadeNome: 'Matriz',
      dataCaixa: hoje,
      dataRecebimento: hoje,
      valorDinheiro: 400,
      valorPix: 0,
      valorDebito: 0,
      valorCredito: 0,
      valorEnvioCaixa: 0,
      valorSaida: 0,
      valorOutros: 0,
      valorTotal: 400,
      status: 'conferido' as const,
      responsavel: 'Carlos Lima',
    };

    localStorage.setItem(
      financeiroApi.FINANCEIRO_LOCAL_CAIXAS_KEY,
      JSON.stringify([caixaExistente])
    );

    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockImplementation(async () => ({
      items: [caixaExistente],
      excluidos: [],
    }));

    renderWithPeriod();

    expect((await screen.findAllByText(/Carlos Lima/i)).length).toBeGreaterThan(0);

    // Tenta registrar outro caixa com o mesmo responsável Carlos Lima na mesma data hoje
    const btnNovo = screen.getByRole('button', { name: /Registrar Caixa Diário/i });
    fireEvent.click(btnNovo);

    const inputDataCaixa = screen.getByLabelText('Data do Caixa (Referente)');
    fireEvent.change(inputDataCaixa, { target: { value: hoje } });

    const inputResponsavel = screen.getByPlaceholderText('Digite ou selecione o responsável...');
    fireEvent.change(inputResponsavel, { target: { value: 'Carlos Lima' } });

    const inputsValor = screen.getAllByPlaceholderText('0,00');
    fireEvent.change(inputsValor[0], { target: { value: '200,00' } });

    const btnSalvar = screen.getByRole('button', { name: /Salvar Caixa Diário/i });
    fireEvent.click(btnSalvar);

    // Deve exibir o modal de alerta de duplicidade e não salvar
    const modalDuplicidade = screen.getByTestId('modal-duplicidade-responsavel');
    expect(modalDuplicidade).toBeInTheDocument();
    expect(within(modalDuplicidade).getByText(/Caixa já cadastrado/i)).toBeInTheDocument();
    expect(within(modalDuplicidade).getByText(/Carlos Lima/i)).toBeInTheDocument();
    expect(
      within(modalDuplicidade).getByText('Não é permitido cadastrar mais de um caixa para o mesmo responsável na mesma data.')
    ).toBeInTheDocument();
    expect(spySalvar).not.toHaveBeenCalled();

    // Fecha o modal pelo botão "Entendido"
    const btnEntendido = screen.getByRole('button', { name: /Entendido/i });
    fireEvent.click(btnEntendido);
    expect(screen.queryByTestId('modal-duplicidade-responsavel')).not.toBeInTheDocument();
  });

  it('mantém o total sincronizado entre a tabela e o modal quando há saídas deduzidas', async () => {
    const caixaSJE = {
      id: 'cx-sje-1',
      unidadeNome: 'São José do Egito',
      dataCaixa: '2026-08-24',
      dataRecebimento: '2026-08-27',
      valorDinheiro: 0.14,
      valorPix: 0,
      valorDebito: 0,
      valorCredito: 0,
      valorEnvioCaixa: 0,
      valorSaida: 1.0,
      valorOutros: 0,
      valorTotal: 0.14,
      status: 'conferido' as const,
      responsavel: 'Operador',
    };

    localStorage.setItem(
      financeiroApi.FINANCEIRO_LOCAL_CAIXAS_KEY,
      JSON.stringify([caixaSJE]),
    );

    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [caixaSJE],
      excluidos: [],
    });

    renderWithPeriod();

    // Na tabela, o total deve ser recalculado para R$ 0,00 (0.14 - 1.00 = 0.00 com clamp positivo)
    expect(await screen.findByText('São José do Egito', {}, { timeout: 4000 })).toBeInTheDocument();
    expect(await screen.findByText((content) => content.includes('Saída:') && content.includes('1,00'), {}, { timeout: 4000 })).toBeInTheDocument();

    // Clica no olho para editar
    const btnOlho = screen.getByLabelText(/Editar informações do caixa de São José do Egito/i);
    fireEvent.click(btnOlho);

    // O modal deve exibir Total Geral do Caixa como R$ 0,00 e o botão de salvar deve estar habilitado
    expect(screen.getByText('Total Geral do Caixa:')).toBeInTheDocument();
    const btnSalvar = screen.getByRole('button', { name: /Salvar Alterações/i });
    expect(btnSalvar).not.toBeDisabled();
  });

  it('organiza os Lotes Enviados pelas Unidades em ordem alfabética de unidade', async () => {
    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u-vs', name: 'Vista Serrana', code: 'VS' },
      { id: 'u-br', name: 'Brejinho', code: 'BR' },
      { id: 'u-sb', name: 'São Bento', code: 'SB' },
      { id: 'u-mc', name: 'Macau', code: 'MC' },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListSendDates').mockResolvedValue([
      { send_date: '2026-08-27', count: 4 },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([
      {
        id: 'evt-vs',
        unit_id: 'u-vs',
        unit_name: 'Vista Serrana',
        send_date: '2026-08-27',
        event_type: 'sent',
        box_status: 'sent|boxes:1|ref:2026-08-27',
        event_timestamp: '2026-08-27T08:00:00Z',
        barcode: '__BOX__',
      },
      {
        id: 'evt-br',
        unit_id: 'u-br',
        unit_name: 'Brejinho',
        send_date: '2026-08-27',
        event_type: 'sent',
        box_status: 'sent|boxes:1|ref:2026-08-27',
        event_timestamp: '2026-08-27T09:00:00Z',
        barcode: '__BOX__',
      },
      {
        id: 'evt-sb',
        unit_id: 'u-sb',
        unit_name: 'São Bento',
        send_date: '2026-08-27',
        event_type: 'sent',
        box_status: 'sent|boxes:1|ref:2026-08-27',
        event_timestamp: '2026-08-27T10:00:00Z',
        barcode: '__BOX__',
      },
      {
        id: 'evt-mc',
        unit_id: 'u-mc',
        unit_name: 'Macau',
        send_date: '2026-08-27',
        event_type: 'sent',
        box_status: 'sent|boxes:1|ref:2026-08-27',
        event_timestamp: '2026-08-27T11:00:00Z',
        barcode: '__BOX__',
      },
    ]);

    renderWithPeriod();

    const btnAbaPendentes = screen.getByRole('button', { name: /Conferência de Caixas/i });
    fireEvent.click(btnAbaPendentes);

    expect(await screen.findByText('Brejinho')).toBeInTheDocument();
    expect(screen.getByText('Macau')).toBeInTheDocument();
    expect(screen.getByText('São Bento')).toBeInTheDocument();
    expect(screen.getByText('Vista Serrana')).toBeInTheDocument();

    // Obtém todas as células de unidades da tabela e valida a ordem alfabética estrita
    const rows = screen.getAllByRole('row');
    // rows[0] é o header
    const rowTexts = rows.slice(1).map((r) => r.textContent || '');
    const brejinhoIndex = rowTexts.findIndex((t) => t.includes('Brejinho'));
    const macauIndex = rowTexts.findIndex((t) => t.includes('Macau'));
    const saoBentoIndex = rowTexts.findIndex((t) => t.includes('São Bento'));
    const vistaSerranaIndex = rowTexts.findIndex((t) => t.includes('Vista Serrana'));

    expect(brejinhoIndex).toBeLessThan(macauIndex);
    expect(macauIndex).toBeLessThan(saoBentoIndex);
    expect(saoBentoIndex).toBeLessThan(vistaSerranaIndex);
  });

  it('exibe a tela e sinalização de carregamento enquanto os caixas e lotes estão sendo carregados ao selecionar período', async () => {
    let resolverCaixas: (val: any) => void = () => { };
    const promiseCaixas = new Promise((res) => {
      resolverCaixas = res;
    });

    vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([]);
    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([]);
    vi.spyOn(amostrasApi, 'amostrasListSendDates').mockResolvedValue([]);
    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockImplementation(() => promiseCaixas as any);

    render(
      <MemoryRouter>
        <FinanceiroReceita />
      </MemoryRouter>,
    );

    // Clica em 'Mês Atual' para iniciar o carregamento
    const btnMesAtual = screen.getByRole('button', { name: 'Mês Atual' });
    fireEvent.click(btnMesAtual);

    // Deve exibir o componente de carregamento de caixas diários
    expect(screen.getByText('Carregando caixas diários...')).toBeInTheDocument();
    expect(screen.getByTestId('loading-caixas-lotes')).toBeInTheDocument();
    expect(screen.getByText(/Aguarde um momento enquanto consultamos os registros/i)).toBeInTheDocument();

    // Resolve a busca de caixas
    resolverCaixas({ items: [], excluidos: [] });

    // O loading desaparece após a resolução completa
    await waitFor(() => {
      expect(screen.queryByTestId('loading-caixas-lotes')).not.toBeInTheDocument();
    });
  });

  it('filtra e carrega apenas os dados do intervalo de datas especificado em Data Início e Data Fim', async () => {
    const spyEvents = vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([]);
    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([]);
    vi.spyOn(amostrasApi, 'amostrasListSendDates').mockResolvedValue([]);
    const spyCaixas = vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [
        {
          id: 'cx-antigo',
          unidadeNome: 'Matriz',
          dataCaixa: '2026-01-10',
          dataRecebimento: '2026-01-10',
          valorTotal: 200,
          status: 'conferido',
          responsavel: 'Admin',
        },
        {
          id: 'cx-recente',
          unidadeNome: 'Matriz',
          dataCaixa: '2026-08-20',
          dataRecebimento: '2026-08-20',
          valorTotal: 500,
          status: 'conferido',
          responsavel: 'Admin',
        },
      ],
      excluidos: [],
    });

    render(
      <MemoryRouter>
        <FinanceiroReceita />
      </MemoryRouter>,
    );

    const inputInicio = screen.getByLabelText('Data Início');
    const inputFim = screen.getByLabelText('Data Fim');
    const btnFiltrar = screen.getByRole('button', { name: /Filtrar Intervalo/i });

    expect(inputInicio).toBeInTheDocument();
    expect(inputFim).toBeInTheDocument();

    // Define intervalo para agosto de 2026
    fireEvent.change(inputInicio, { target: { value: '2026-08-01' } });
    fireEvent.change(inputFim, { target: { value: '2026-08-31' } });
    fireEvent.click(btnFiltrar);

    await waitFor(() => {
      expect(spyCaixas).toHaveBeenCalledWith('2026-08-01', '2026-08-31');
    });

    // O caixa de janeiro foi filtrado e não aparece
    expect(screen.queryByText('10/01/2026')).not.toBeInTheDocument();
  });

  it('calcula o Total Faturado como a soma de todas as entradas sem o desconto de saídas', async () => {
    // 1. Testa a função pura calcularTotalFaturadoCaixa
    expect(calcularTotalFaturadoCaixa({ valorDinheiro: 100, valorEnvioCaixa: 50, valorPix: 30, valorSaida: 20 })).toBe(130);
    expect(calcularTotalFaturadoCaixa({ valorDinheiro: 100, valorDebito: 50, valorCredito: 50, valorSaida: 30 })).toBe(200);
    expect(calcularTotalFaturadoCaixa({ valorDinheiro: 200, valorSaida: 50 })).toBe(200);

    // 2. Renderiza caixas diários e verifica exibição do Total Faturado
    const agoraFat = new Date();
    const anoFat = agoraFat.getFullYear();
    const mesFat = String(agoraFat.getMonth() + 1).padStart(2, '0');
    const dataFat = `${anoFat}-${mesFat}-05`;

    const caixas = [
      {
        id: 'cx-fat-1',
        unidadeNome: 'Matriz',
        dataCaixa: dataFat,
        dataRecebimento: dataFat,
        valorDinheiro: 300,
        valorEnvioCaixa: 300,
        valorPix: 200,
        valorDebito: 100,
        valorCredito: 100,
        valorSaida: 150,
        valorOutros: 0,
        valorTotal: 550, // 700 faturado - 150 saída = 550 líquido
        status: 'conferido' as const,
        responsavel: 'Igor',
      },
    ];

    localStorage.setItem(
      financeiroApi.FINANCEIRO_LOCAL_CAIXAS_KEY,
      JSON.stringify(caixas),
    );

    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: caixas,
      excluidos: [],
    });

    renderWithPeriod();

    expect(await screen.findByText('Total Faturado', {}, { timeout: 4000 })).toBeInTheDocument();
    // 700,00 faturado bruto sem o desconto de 150,00 de saídas
    expect((await screen.findAllByText((content) => content.includes('700,00'))).length).toBeGreaterThan(0);
  });

  it('faz a diminuição do caixa apenas pela saída e mantém envio de dinheiro como apenas informativo (ex: 310 dinheiro + 24 pix + 569 débito - 300 saída = 603 total)', async () => {
    // 1. Testa a função pura calcularTotalCaixa
    // Exemplo do usuário: 310 em dinheiro, 24 pix, 569 em débito, envio 10, saída 300 -> Total = 603
    expect(
      calcularTotalCaixa({
        valorDinheiro: 310,
        valorPix: 24,
        valorDebito: 569,
        valorEnvioCaixa: 10,
        valorSaida: 300,
      })
    ).toBe(603);

    expect(calcularTotalCaixa({ valorDinheiro: 100, valorEnvioCaixa: 50 })).toBe(100);
    expect(calcularTotalCaixa({ valorDinheiro: 100, valorEnvioCaixa: 50, valorPix: 30 })).toBe(130);
    expect(calcularTotalCaixa({ valorDinheiro: 100, valorEnvioCaixa: 50, valorSaida: 10 })).toBe(90);

    // 2. Testa na renderização do componente
    const caixaUnidade = {
      id: 'cx-envio-1',
      unidadeNome: 'Monteiro',
      dataCaixa: '2026-08-27',
      dataRecebimento: '2026-08-27',
      valorDinheiro: 310,
      valorEnvioCaixa: 10,
      valorPix: 24,
      valorDebito: 569,
      valorCredito: 0,
      valorOutros: 0,
      valorSaida: 300,
      valorTotal: 603,
      status: 'conferido' as const,
      responsavel: 'Operador',
    };

    localStorage.setItem(
      financeiroApi.FINANCEIRO_LOCAL_CAIXAS_KEY,
      JSON.stringify([caixaUnidade]),
    );

    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [caixaUnidade],
      excluidos: [],
    });

    renderWithPeriod();

    expect(await screen.findByText('Monteiro', {}, { timeout: 4000 })).toBeInTheDocument();
    // O total exibido deve ser R$ 603,00 (310 dinheiro + 24 pix + 569 debito - 300 saida)
    expect((await screen.findAllByText((content) => content.includes('603,00'))).length).toBeGreaterThan(0);
    expect(
      await screen.findByText((content) => content.includes('Envio') && content.includes('10,00'), {}, { timeout: 4000 })
    ).toBeInTheDocument();
  });

  it('renderiza o Dashboard de Receitas exibindo indicadores, meios de pagamento e ranking por unidade', async () => {
    const caixas = [
      {
        id: 'cx-dash-1',
        unidadeNome: 'Sumé',
        dataCaixa: '2026-08-25',
        dataRecebimento: '2026-08-25',
        valorDinheiro: 200,
        valorPix: 300,
        valorDebito: 100,
        valorCredito: 150,
        valorEnvioCaixa: 200,
        valorSaida: 50,
        valorOutros: 0,
        valorTotal: 700,
        status: 'conferido' as const,
        responsavel: 'Operador 1',
      },
      {
        id: 'cx-dash-2',
        unidadeNome: 'Monteiro',
        dataCaixa: '2026-08-26',
        dataRecebimento: '2026-08-26',
        valorDinheiro: 400,
        valorPix: 100,
        valorDebito: 50,
        valorCredito: 50,
        valorEnvioCaixa: 400,
        valorSaida: 0,
        valorOutros: 0,
        valorTotal: 600,
        status: 'conferido' as const,
        responsavel: 'Operador 2',
      },
    ];

    localStorage.setItem(
      financeiroApi.FINANCEIRO_LOCAL_CAIXAS_KEY,
      JSON.stringify(caixas),
    );

    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: caixas,
      excluidos: [],
    });

    renderWithPeriod();

    // Clica na aba Dashboard
    const btnAbaDash = screen.getByRole('button', { name: /Dashboard/i });
    fireEvent.click(btnAbaDash);

    // Clica em Carregar Mês Atual dentro do Dashboard
    const btnCarregarDash = screen.getByRole('button', { name: 'Carregar Mês Atual' });
    fireEvent.click(btnCarregarDash);

    // Verifica que o painel de Dashboard renderizou
    expect(await screen.findByText('Receita Líquida do Período', {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByText('Evolução Diária da Receita')).toBeInTheDocument();
    expect(screen.getByText('Meios de Pagamento')).toBeInTheDocument();
    expect(screen.getByText('Desempenho e Ranking por Unidade')).toBeInTheDocument();

    // Verifica se as unidades estão no ranking
    expect(await screen.findByText('Sumé', {}, { timeout: 4000 })).toBeInTheDocument();
    expect(await screen.findByText('Monteiro', {}, { timeout: 4000 })).toBeInTheDocument();
  });

  it('exibe modal de carregamento para Intervalo de Datas no Dashboard enquanto busca os dados', async () => {
    let resolverDash: (val: any) => void = () => { };
    const promiseDash = new Promise((res) => {
      resolverDash = res;
    });

    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockImplementation(() => promiseDash as any);

    render(
      <MemoryRouter>
        <FinanceiroReceita />
      </MemoryRouter>,
    );

    // Clica na aba Dashboard
    const btnAbaDash = screen.getByRole('button', { name: /Dashboard/i });
    fireEvent.click(btnAbaDash);

    // Clica no botão de carregar no dashboard
    const btnCarregarDash = screen.getByRole('button', { name: 'Carregar Mês Atual' });
    fireEvent.click(btnCarregarDash);

    // O modal de carregamento do Dashboard deve estar visível
    expect(screen.getByTestId('loading-dashboard-intervalo')).toBeInTheDocument();
    expect(screen.getByText('Carregando Indicadores do Dashboard...')).toBeInTheDocument();

    // Resolve a busca
    resolverDash({
      items: [
        {
          id: 'cx-dash-modal',
          unidadeNome: 'Sumé',
          dataCaixa: '2026-08-20',
          dataRecebimento: '2026-08-20',
          valorDinheiro: 500,
          valorPix: 0,
          valorDebito: 0,
          valorCredito: 0,
          valorEnvioCaixa: 500,
          valorSaida: 0,
          valorOutros: 0,
          valorTotal: 500,
          status: 'conferido',
          responsavel: 'Admin',
        },
      ],
      excluidos: [],
    });

    // O modal desaparece e os dados aparecem
    await waitFor(() => {
      expect(screen.queryByTestId('loading-dashboard-intervalo')).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Receita Líquida do Período', {}, { timeout: 4000 })).toBeInTheDocument();
  });

  it('mantém os filtros salvos no sessionStorage para só resetarem ao fechar a aba', async () => {
    sessionStorage.setItem('financeiro_receita_data_inicio', '2026-08-01');
    sessionStorage.setItem('financeiro_receita_data_fim', '2026-08-31');
    sessionStorage.setItem('financeiro_receita_dados_carregados', 'true');
    sessionStorage.setItem('financeiro_receita_unidade_filtro', 'Monteiro');

    const spyCaixas = vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [],
      excluidos: [],
    });

    render(
      <MemoryRouter>
        <FinanceiroReceita />
      </MemoryRouter>,
    );

    // Inputs devem vir preenchidos do sessionStorage
    expect(screen.getByLabelText('Data Início')).toHaveValue('2026-08-01');
    expect(screen.getByLabelText('Data Fim')).toHaveValue('2026-08-31');
    await waitFor(() => {
      expect(spyCaixas).toHaveBeenCalledWith('2026-08-01', '2026-08-31');
    });
  });

  it('exclui e ignora caixas com unidades não cadastradas ou responsáveis não vinculados à unidade', async () => {
    // Mock de unidades cadastradas no sistema
    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u1', name: 'Matriz' },
      { id: 'u2', name: 'Monteiro' },
    ]);

    const hoje = new Date().toISOString().slice(0, 10);
    const caixasMisturados = [
      {
        id: 'cx-valido-1',
        unidadeNome: 'Matriz',
        dataCaixa: hoje,
        dataRecebimento: hoje,
        valorDinheiro: 100,
        valorPix: 0,
        valorDebito: 0,
        valorCredito: 0,
        valorEnvioCaixa: 0,
        valorSaida: 0,
        valorOutros: 0,
        valorTotal: 100,
        status: 'conferido' as const,
        responsavel: 'Admin',
      },
      {
        id: 'cx-invalido-unidade',
        unidadeNome: 'Unidade Fantasma Inexistente',
        dataCaixa: hoje,
        dataRecebimento: hoje,
        valorDinheiro: 500,
        valorPix: 0,
        valorDebito: 0,
        valorCredito: 0,
        valorEnvioCaixa: 0,
        valorSaida: 0,
        valorOutros: 0,
        valorTotal: 500,
        status: 'conferido' as const,
        responsavel: 'Desconhecido',
      },
    ];

    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: caixasMisturados,
      excluidos: [],
    });

    renderWithPeriod();

    // Deve exibir o caixa válido da Matriz
    expect(await screen.findByText('Matriz')).toBeInTheDocument();

    // Não deve exibir o caixa da unidade fantasma/inexistente
    expect(screen.queryByText('Unidade Fantasma Inexistente')).not.toBeInTheDocument();
  });

  it('permite alternar para a aba Caixas Devidos, exibir o contador de pendências e abrir modal com preenchimento para lançar caixa', async () => {
    const agora = new Date();
    const anoAtual = agora.getFullYear();
    const mesAtual = agora.getMonth() + 1;
    const mesStr = String(mesAtual).padStart(2, '0');
    // Dia 05 está com prazo vencido em relação ao dia atual, gerando 1 caixa em atraso
    const dataMock = `${anoAtual}-${mesStr}-05`;
    const dataPtBr = `05/${mesStr}/${anoAtual}`;

    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u1', name: 'Monteiro' },
    ]);
    vi.spyOn(faturamentoUnidadesService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue([
      {
        unidadeId: 'u1',
        unidadeNome: 'Monteiro',
        data: dataMock,
        valorTotal: 750,
      },
    ]);
    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [],
      excluidos: [],
    });

    render(
      <MemoryRouter>
        <FinanceiroReceita />
      </MemoryRouter>,
    );

    // O botão da aba Conferência de Caixas deve exibir o badge com "1"
    const btnAbaConferencia = await screen.findByRole('button', { name: /Conferência de Caixas/i });
    expect(btnAbaConferencia).toBeInTheDocument();
    await waitFor(() => {
      expect(within(btnAbaConferencia).getByText('1')).toBeInTheDocument();
    });

    // Abre Conferência de Caixas e alterna para a subvisão Caixas Não Enviados (Faturamento)
    fireEvent.click(btnAbaConferencia);
    const btnSubNaoEnviados = await screen.findByRole('button', { name: /Caixas Não Enviados \(Faturamento\)/i });
    fireEvent.click(btnSubNaoEnviados);

    // A tela de controle de caixas não enviados deve renderizar
    expect(await screen.findByText('Controle de Caixas Não Enviados pelas Unidades')).toBeInTheDocument();
    expect(screen.getByText('Caixas Não Enviados (Atraso)')).toBeInTheDocument();
    expect(screen.getByText('Unidades com Pendência')).toBeInTheDocument();

    // Monteiro deve aparecer com 1 caixa devendo
    expect(screen.getByText('Monteiro')).toBeInTheDocument();

    // Clica no botão "Ver Detalhes" de Monteiro para abrir os detalhes
    const btnVerificar = screen.getByRole('button', { name: /Ver Detalhes/i });
    fireEvent.click(btnVerificar);

    // Modal de detalhes deve abrir listando o faturamento do dia
    expect(await screen.findByText('Histórico diário de conciliação de faturamento e envios de caixa')).toBeInTheDocument();
    expect(screen.getByText(dataPtBr)).toBeInTheDocument();

    // Clica no botão "Lançar este Caixa"
    const btnLancar = screen.getByRole('button', { name: /Lançar este Caixa/i });
    fireEvent.click(btnLancar);

    // Deve alternar para a aba Caixas Diários e abrir o modal de lançamento já preenchido
    expect(await screen.findByRole('button', { name: /Salvar Caixa Diário/i })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Monteiro')).toBeInTheDocument();
    expect(screen.getByDisplayValue(dataMock)).toBeInTheDocument();
  });

  it('exibe na aba Caixas Não Enviados todas as unidades com faturamento em /app/financeiro/faturamento/unidades, diferenciando as que faltam mandar das que não faltam mandar caixas', async () => {
    const agora = new Date();
    const anoAtual = agora.getFullYear();
    const mesAtual = agora.getMonth() + 1;
    const mesStr = String(mesAtual).padStart(2, '0');

    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u1', name: 'Petrolina' },
      { id: 'u2', name: 'Arcoverde' },
    ]);
    vi.spyOn(faturamentoUnidadesService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);
    vi.spyOn(faturamentoUnidadesService, 'obterFaturamentoUnidadesMes').mockResolvedValue({
      ano: anoAtual,
      mes: mesAtual,
      itens: [
        {
          id: 'f1',
          ano: anoAtual,
          mes: mesAtual,
          unidadeNome: 'Petrolina',
          valorTotal: 30000,
          valorDinheiro: 5000,
          valorPix: 15000,
          valorDebito: 5000,
          valorCredito: 5000,
        },
        {
          id: 'f2',
          ano: anoAtual,
          mes: mesAtual,
          unidadeNome: 'Arcoverde',
          valorTotal: 20000,
          valorDinheiro: 2000,
          valorPix: 10000,
          valorDebito: 4000,
          valorCredito: 4000,
        },
      ],
    });
    // Apenas Arcoverde enviou caixa à matriz; Petrolina não enviou nenhum
    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [
        {
          id: 'cx-arc-1',
          unidadeNome: 'Arcoverde',
          dataCaixa: `${anoAtual}-${mesStr}-05`,
          dataRecebimento: `${anoAtual}-${mesStr}-06`,
          valorTotal: 20000,
          valorDinheiro: 2000,
          valorPix: 10000,
          valorDebito: 4000,
          valorCredito: 4000,
          status: 'conferido',
          responsavel: 'Tesouraria',
        },
      ],
      excluidos: [],
    });

    render(
      <MemoryRouter>
        <FinanceiroReceita />
      </MemoryRouter>,
    );

    const btnAbaConferencia = await screen.findByRole('button', { name: /Conferência de Caixas/i });
    fireEvent.click(btnAbaConferencia);
    const btnSubNaoEnviados = await screen.findByRole('button', { name: /Caixas Não Enviados \(Faturamento\)/i });
    fireEvent.click(btnSubNaoEnviados);

    // Ambas as unidades com faturamento devem estar presentes na tabela
    expect(await screen.findByText('Petrolina')).toBeInTheDocument();
    expect(screen.getByText('Arcoverde')).toBeInTheDocument();

    // Petrolina falta mandar caixa e Arcoverde não falta mandar
    expect(screen.getAllByText(/Falta mandar/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Não falta mandar/i).length).toBeGreaterThan(0);

    // Filtro rápido "Faltam Mandar"
    const btnFaltamMandar = screen.getByRole('button', { name: /^Faltam Mandar/i });
    fireEvent.click(btnFaltamMandar);
    expect(screen.getByText('Petrolina')).toBeInTheDocument();
    expect(screen.queryByText('Arcoverde')).not.toBeInTheDocument();

    // Filtro rápido "Não Faltam Mandar"
    const btnNaoFaltamMandar = screen.getByRole('button', { name: /^Não Faltam Mandar/i });
    fireEvent.click(btnNaoFaltamMandar);
    expect(screen.getByText('Arcoverde')).toBeInTheDocument();
    expect(screen.queryByText('Petrolina')).not.toBeInTheDocument();

    // Filtro rápido "Todas"
    const btnTodas = screen.getByRole('button', { name: /^Todas \(/i });
    fireEvent.click(btnTodas);
    expect(screen.getByText('Petrolina')).toBeInTheDocument();
    expect(screen.getByText('Arcoverde')).toBeInTheDocument();
  });

  it('remove de Lotes Enviados pelas Unidades o caixa que já foi cadastrado em Caixas Diários sem modificar o lote e não confunde Brejinho com PM Brejinho', async () => {
    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u-bj', name: 'Brejinho', code: 'BJ' },
      { id: 'u-pmbj', name: 'PM Brejinho', code: 'PMBJ' },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListSendDates').mockResolvedValue([
      { send_date: '2026-11-11', count: 2 },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([
      {
        id: 'evt-bj-1',
        unit_id: 'u-bj',
        unit_name: 'Brejinho',
        send_date: '2026-11-11',
        event_type: 'sent',
        box_status: 'sent|boxes:1|ref:2026-11-10',
        event_timestamp: '2026-11-11T10:00:00Z',
      },
      {
        id: 'evt-pmbj-1',
        unit_id: 'u-pmbj',
        unit_name: 'PM Brejinho',
        send_date: '2026-11-11',
        event_type: 'sent',
        box_status: 'sent|boxes:1|ref:2026-11-10',
        event_timestamp: '2026-11-11T10:05:00Z',
      },
    ]);

    // Já existe um caixa lançado manualmente para Brejinho referente a 2026-11-10 sem vínculo de lote
    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [
        {
          id: 'cx-manual-anterior',
          unidadeNome: 'Brejinho',
          dataCaixa: '2026-11-10',
          dataRecebimento: '2026-11-10',
          valorTotal: 300,
          valorDinheiro: 300,
          valorPix: 0,
          valorDebito: 0,
          valorCredito: 0,
          status: 'conferido',
          responsavel: 'Operador',
        },
      ],
      excluidos: [],
    });

    renderWithPeriod();

    const btnAbaPendentes = screen.getByRole('button', { name: /Conferência de Caixas/i });
    fireEvent.click(btnAbaPendentes);

    // PM Brejinho continua pendente; Brejinho sumiu porque já consta em Caixas Diários na data 2026-11-10
    expect(await screen.findByText('PM Brejinho')).toBeInTheDocument();
    expect(screen.queryByText('Brejinho')).not.toBeInTheDocument();

    // O botão Atualizar está presente e funcional
    const btnAtualizar = screen.getByRole('button', { name: /Atualizar/i });
    expect(btnAtualizar).toBeInTheDocument();
    fireEvent.click(btnAtualizar);
  });

  it('ao cadastrar manualmente em Caixas Diários um dia de um lote com múltiplas caixas, remove apenas o caixa já cadastrado de Lotes Enviados pelas Unidades', async () => {
    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u-bj', name: 'Brejinho', code: 'BJ' },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListSendDates').mockResolvedValue([
      { send_date: '2026-11-12', count: 2 },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([
      {
        id: 'evt-bj-mult',
        unit_id: 'u-bj',
        unit_name: 'Brejinho',
        send_date: '2026-11-12',
        event_type: 'sent',
        box_status: 'sent|boxes:2|ref:2026-11-10,2026-11-11',
        event_timestamp: '2026-11-12T10:00:00Z',
      },
    ]);
    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [],
      excluidos: [],
    });

    renderWithPeriod();

    // Cadastra manualmente o dia 2026-11-10 via Registrar Caixa Diário (sem alterar nada em Lotes Enviados)
    fireEvent.click(screen.getByRole('button', { name: /Registrar Caixa Diário/i }));
    fireEvent.change(screen.getByPlaceholderText('Digite ou selecione a unidade...'), {
      target: { value: 'Brejinho' },
    });
    fireEvent.change(screen.getByLabelText('Data do Caixa (Referente)'), {
      target: { value: '2026-11-10' },
    });
    fireEvent.change(screen.getByPlaceholderText('Digite ou selecione o responsável...'), {
      target: { value: 'Operador Manual' },
    });
    const inputs = screen.getAllByPlaceholderText('0,00');
    fireEvent.change(inputs[0], { target: { value: '200,00' } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar Caixa Diário/i }));

    expect(await screen.findByText('Caixa diário registrado com sucesso!')).toBeInTheDocument();

    // Ao abrir Lotes Enviados pelas Unidades, apenas 11/11/2026 deve permanecer; 10/11/2026 sumiu
    fireEvent.click(screen.getByRole('button', { name: /Conferência de Caixas/i }));
    expect(await screen.findByText('11/11/2026')).toBeInTheDocument();
    expect(screen.queryByText('10/11/2026')).not.toBeInTheDocument();
  });

  it('impede duplicação de caixas cadastrados e salva somente uma vez mesmo com cliques rápidos', async () => {
    const spySalvar = vi.spyOn(financeiroApi, 'financeiroSalvarCaixaDiario').mockImplementation(async (c) => c);

    renderWithPeriod();

    const btnNovo = screen.getByRole('button', { name: /Registrar Caixa Diário/i });
    fireEvent.click(btnNovo);

    const respInput = screen.getByPlaceholderText('Digite ou selecione o responsável...');
    fireEvent.change(respInput, { target: { value: 'Operador AntiDuplicacao' } });

    const inputs = screen.getAllByPlaceholderText('0,00');
    fireEvent.change(inputs[0], { target: { value: '350,00' } });

    const btnSalvar = screen.getByRole('button', { name: /Salvar Caixa Diário/i });
    // Dispara múltiplos cliques no botão de salvar
    fireEvent.click(btnSalvar);
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(screen.getByText('Caixa diário registrado com sucesso!')).toBeInTheDocument();
    });

    // Garante que a API de salvar só foi chamada exatamente 1 vez para o novo registro
    expect(spySalvar).toHaveBeenCalledTimes(1);

    // Na tabela de Caixas Diários, o responsável Operador AntiDuplicacao aparece apenas UMA vez
    const ocorrenciasResp = screen.getAllByText('Operador AntiDuplicacao');
    expect(ocorrenciasResp.length).toBe(1);
  });

  it('permite abrir o Rastreamento de Envio de Caixas diretamente pelo cabeçalho ou aba pendentes', async () => {
    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u-1', name: 'Brejinho', code: 'BR' },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([
      {
        id: 'evt-1',
        unit_id: 'u-1',
        unit_name: 'Brejinho',
        send_date: '2026-11-23',
        event_type: 'sent',
        box_status: 'sent|boxes:1|ref:2026-11-23',
        event_timestamp: '2026-11-23T10:00:00Z',
        barcode: '__BOX__',
      },
    ]);

    renderWithPeriod();

    const btnsRastrear = screen.getAllByRole('button', { name: /Rastrear Envio de Caixas/i });
    expect(btnsRastrear.length).toBeGreaterThan(0);

    // Clica no botão de rastreamento do cabeçalho
    fireEvent.click(btnsRastrear[0]);

    // O modal de rastreamento deve abrir
    expect(await screen.findByText('Rastreamento de Envio de Caixas')).toBeInTheDocument();
    expect(screen.getByText(/Acompanhe em tempo real o despacho, transporte e conferência física/i)).toBeInTheDocument();
  });

  it('cruza envios de /app/amostras com faturamento em Conferência de Caixas para não acusar "Não Enviado" quando o lote já está em conferência', async () => {
    const agora = new Date();
    const anoAtual = agora.getFullYear();
    const mesAtual = agora.getMonth() + 1;
    const mesStr = String(mesAtual).padStart(2, '0');
    const dataMock = `${anoAtual}-${mesStr}-05`;

    vi.spyOn(amostrasApi, 'amostrasListUnits').mockResolvedValue([
      { id: 'u-monteiro', name: 'Monteiro', code: 'MT' },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListSendDates').mockResolvedValue([
      { send_date: dataMock, count: 1 },
    ]);
    vi.spyOn(amostrasApi, 'amostrasListEvents').mockResolvedValue([
      {
        id: 'evt-mt-1',
        unit_id: 'u-monteiro',
        unit_name: 'Monteiro',
        send_date: dataMock,
        event_type: 'sent',
        box_status: `sent|boxes:1|ref:${dataMock}`,
        event_timestamp: `${dataMock}T14:00:00Z`,
        barcode: '__BOX__',
      },
    ]);
    vi.spyOn(faturamentoUnidadesService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue([
      {
        unidadeId: 'u-monteiro',
        unidadeNome: 'Monteiro',
        data: dataMock,
        valorTotal: 980,
      },
    ]);

    render(
      <MemoryRouter>
        <FinanceiroReceita />
      </MemoryRouter>,
    );

    const btnAbaConferencia = await screen.findByRole('button', { name: /Conferência de Caixas/i });
    fireEvent.click(btnAbaConferencia);

    // Na subvisão de Pendentes, Monteiro aparece com o valor faturado de referência
    expect(await screen.findByText('Monteiro')).toBeInTheDocument();
    expect(await screen.findByText(/Faturado ref\.:/i)).toBeInTheDocument();

    // Na subvisão Não Enviados (Faturamento), Monteiro NÃO conta como atraso pois já enviou e está em conferência
    const btnSubNaoEnviados = screen.getByRole('button', { name: /Caixas Não Enviados \(Faturamento\)/i });
    fireEvent.click(btnSubNaoEnviados);

    expect(await screen.findByText('1 em conferência')).toBeInTheDocument();
    expect(within(btnSubNaoEnviados).getByText('0')).toBeInTheDocument();

    // Ao abrir detalhes da unidade, permite ir direto para a conferência
    fireEvent.click(screen.getByRole('button', { name: /Ver Detalhes/i }));
    expect(await screen.findByText(/Enviado — Pendente na Matriz/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Ir para Conferência/i }));

    expect(await screen.findByRole('heading', { name: /Lotes Enviados pelas Unidades/i })).toBeInTheDocument();
  });

  it('abre diretamente a subvisão correta pelas rotas /receita/caixas-devidos e /receita/caixas-a-serem-resolvidos', async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/app/financeiro/receita/caixas-devidos']}>
        <FinanceiroReceita />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Controle de Caixas Não Enviados pelas Unidades')).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter initialEntries={['/app/financeiro/receita/caixas-a-serem-resolvidos']}>
        <FinanceiroReceita />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: /Caixas a serem resolvidos/i })).toBeInTheDocument();
  });
});
