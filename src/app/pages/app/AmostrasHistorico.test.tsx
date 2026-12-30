import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AmostrasHistorico from './AmostrasHistorico';
import {
  confirmarBipagemLote,
  limparTodasColetas,
  registrarLoteAmostrasParaColeta,
} from '../../services/coletaService';

const amostrasMeMock = vi.fn();
const amostrasListSendDatesMock = vi.fn();
const amostrasListUnitsMock = vi.fn();
const amostrasListEventsMock = vi.fn();
const amostrasCreateBatchMock = vi.fn();
const amostrasDeleteSampleMock = vi.fn();
const getSessionMock = vi.fn();
const resolverCapacidadesAmostrasMock = vi.fn();

vi.mock('../../components/AmostrasShell', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('../../components/ui/alert-dialog', () => ({
  AlertDialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? <div>{children}</div> : null),
  AlertDialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogTitle: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogDescription: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogCancel: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button {...props}>{children}</button>,
  AlertDialogAction: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button {...props}>{children}</button>,
}));

vi.mock('../../components/ui/dialog', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogDescription: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('../../utils/amostrasApi', () => ({
  amostrasMe: (...args: unknown[]) => amostrasMeMock(...args),
  amostrasListSendDates: (...args: unknown[]) => amostrasListSendDatesMock(...args),
  amostrasListUnits: (...args: unknown[]) => amostrasListUnitsMock(...args),
  amostrasListEvents: (...args: unknown[]) => amostrasListEventsMock(...args),
  amostrasCreateBatch: (...args: unknown[]) => amostrasCreateBatchMock(...args),
  amostrasDeleteSample: (...args: unknown[]) => amostrasDeleteSampleMock(...args),
}));

vi.mock('../../utils/session', () => ({
  getSession: () => getSessionMock(),
}));

vi.mock('../../utils/amostrasPermissoes', () => ({
  resolverCapacidadesAmostras: (...args: unknown[]) => resolverCapacidadesAmostrasMock(...args),
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <AmostrasHistorico />
    </MemoryRouter>,
  );

describe('AmostrasHistorico', () => {
  beforeEach(() => {
    localStorage.clear();
    limparTodasColetas();
    vi.stubGlobal('crypto', { randomUUID: () => 'obs-1' });
    amostrasMeMock.mockReset();
    amostrasListSendDatesMock.mockReset();
    amostrasListUnitsMock.mockReset();
    amostrasListEventsMock.mockReset();
    amostrasCreateBatchMock.mockReset();
    amostrasDeleteSampleMock.mockReset();
    getSessionMock.mockReset();
    resolverCapacidadesAmostrasMock.mockReset();

    getSessionMock.mockReturnValue({ role: 'gestor', email: 'gestor@lab.com' });
    resolverCapacidadesAmostrasMock.mockReturnValue({
      podeControlarRecebimento: true,
    });
    amostrasMeMock.mockResolvedValue({
      id: 'u1',
      username: 'paloma',
      full_name: 'Paloma',
      role: 'gestor',
      unit_id: null,
    });
    amostrasListSendDatesMock.mockResolvedValue([
      { send_date: '2026-07-24', count: 8 },
    ]);
    amostrasListUnitsMock.mockResolvedValue([
      { id: 'u1', name: 'Vista Serrana' },
    ]);
    amostrasListEventsMock.mockResolvedValue([
      {
        id: 's1',
        unit_id: 'u1',
        unit_name: 'Vista Serrana',
        barcode: '13745688',
        event_type: 'sent',
        user_name: 'paloma',
        event_timestamp: '2026-07-24T08:00:00Z',
        box_status: 'not_sent|not_received',
      },
      {
        id: 'r1',
        unit_id: 'u1',
        unit_name: 'Vista Serrana',
        barcode: '13745688',
        event_type: 'received',
        user_name: 'paloma',
        event_timestamp: '2026-07-24T08:05:00Z',
      },
      {
        id: 's2',
        unit_id: 'u1',
        unit_name: 'Vista Serrana',
        barcode: '13766637',
        event_type: 'received',
        user_name: 'paloma',
        event_timestamp: '2026-07-24T08:10:00Z',
      },
    ]);
  });

  it('renderiza a conferência e registra recebidos na data selecionada', async () => {
    amostrasCreateBatchMock.mockResolvedValue({ ok: true });

    renderPage();

    expect(await screen.findByText('Conferência de Envios')).toBeInTheDocument();
    expect(screen.getAllByText('Conferido').length).toBeGreaterThan(0);
    expect(screen.getByText('Extra (1)')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Cole ou escaneie os códigos recebidos aqui (um por linha)...'), {
      target: { value: '999\n888' },
    });
    fireEvent.click(screen.getByText('Registrar Recebidos'));

    await waitFor(() => {
      expect(amostrasCreateBatchMock).toHaveBeenCalledWith({
        unit_id: 'u1',
        send_date: '2026-07-24',
        event_type: 'received',
        barcodes: ['999', '888'],
      });
    });
  });

  it('adiciona observação e exclui amostra da conferência', async () => {
    amostrasDeleteSampleMock.mockResolvedValue({ deleted: true });

    renderPage();

    await screen.findByText('Observações e Comentários');

    fireEvent.change(screen.getByPlaceholderText('Escreva sua observação...'), {
      target: { value: 'Conferência revisada pela matriz.' },
    });
    fireEvent.click(screen.getByText('Enviar Comentário'));
    expect(screen.getByText('Conferência revisada pela matriz.')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Excluir amostra 13745688 da conferência'));
    expect(screen.getByText('Excluir esta amostra?')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Confirmar exclusão'));

    await waitFor(() => {
      expect(amostrasDeleteSampleMock).toHaveBeenCalledWith({
        unit_id: 'u1',
        barcode: '13745688',
        send_date: '2026-07-24',
      });
    });
  });

  it('desabilita unidades sem envio e exibe badges com status pendente e conferido', async () => {
    amostrasListUnitsMock.mockResolvedValue([
      { id: 'u1', name: 'Vista Serrana' },
      { id: 'u2', name: 'Brejinho' },
      { id: 'u3', name: 'Condado' },
    ]);
    amostrasListEventsMock.mockResolvedValue([
      // u1: 1 enviado, 1 recebido => conferido
      {
        id: 'e1',
        unit_id: 'u1',
        barcode: '111',
        event_type: 'sent',
      },
      {
        id: 'e2',
        unit_id: 'u1',
        barcode: '111',
        event_type: 'received',
      },
      // u2: 1 enviado, 0 recebido => pendente
      {
        id: 'e3',
        unit_id: 'u2',
        barcode: '222',
        event_type: 'sent',
      },
      // u3: sem eventos => sem_envio
    ]);

    renderPage();

    await screen.findByText('Conferência de Envios');

    const options = screen.getAllByRole('option');
    // Option de Vista Serrana (u1) -> Conferido
    const optU1 = options.find((o) => o.textContent?.includes('Vista Serrana'));
    expect(optU1).toBeTruthy();
    expect(optU1?.hasAttribute('disabled')).toBe(false);
    expect(optU1?.textContent).toContain('Conferido');

    // Option de Brejinho (u2) -> Pendente
    const optU2 = options.find((o) => o.textContent?.includes('Brejinho'));
    expect(optU2).toBeTruthy();
    expect(optU2?.hasAttribute('disabled')).toBe(false);
    expect(optU2?.textContent).toContain('Pendente');

    // Option de Condado (u3) -> Sem envios (disabled)
    const optU3 = options.find((o) => o.textContent?.includes('Condado'));
    expect(optU3).toBeTruthy();
    expect(optU3?.hasAttribute('disabled')).toBe(true);
    expect(optU3?.textContent).toContain('Sem envios');
  });

  it('abre o modal de confirmação de recebimento ao selecionar unidade pendente com múltiplas caixas', async () => {
    amostrasMeMock.mockResolvedValue({
      id: 'usr-admin',
      username: 'admin',
      role: 'admin',
      unit_id: null,
    });
    amostrasListSendDatesMock.mockResolvedValue([{ send_date: '2026-08-25', count: 2 }]);
    amostrasListUnitsMock.mockResolvedValue([
      { id: 'u1', name: 'Vista Serrana', code: 'VS' },
      { id: 'u2', name: 'Brejinho', code: 'BR' },
    ]);
    amostrasListEventsMock.mockResolvedValue([
      // u1: conferido
      { id: 'e1', unit_id: 'u1', barcode: '111', event_type: 'sent' },
      { id: 'e2', unit_id: 'u1', barcode: '111', event_type: 'received' },
      // u2: pendente com 2 caixas enviadas
      {
        id: 'e3',
        unit_id: 'u2',
        barcode: '222',
        event_type: 'sent',
        box_status: 'sent|boxes:2|ref:2026-08-24,2026-08-25',
      },
    ]);
    amostrasCreateBatchMock.mockResolvedValue({ ok: true });

    renderPage();

    await screen.findByText('Conferência de Envios');

    // Ao selecionar a unidade pendente Brejinho (u2)
    const selects = screen.getAllByRole('combobox');
    const unitSelect = selects[0];
    fireEvent.change(unitSelect, { target: { value: 'u2' } });

    // Modal deve abrir automaticamente
    expect(await screen.findByText('Confirmação de Recebimento de Caixas')).toBeInTheDocument();
    expect(screen.getByText(/A unidade informou o envio de/i)).toBeInTheDocument();
    expect(screen.getByText('2 caixas declaradas')).toBeInTheDocument();
    expect(screen.getByText('Quantidade de Caixas Recebidas pela Matriz')).toBeInTheDocument();

    // Clica em confirmar recebimento
    const btnConfirmar = screen.getByRole('button', { name: /Confirmar Recebimento \(2 caixa\(s\)\)/i });
    fireEvent.click(btnConfirmar);

    await waitFor(() => {
      expect(amostrasCreateBatchMock).toHaveBeenCalledWith(
        expect.objectContaining({
          unit_id: 'u2',
          event_type: 'received',
          barcodes: ['__BOX__'],
          box_status: expect.stringContaining('sent|received'),
        }),
      );
    });
  });

  it('permite marcar caixas enviados pela unidade como não recebidos no modal', async () => {
    amostrasMeMock.mockResolvedValue({
      id: 'usr-admin',
      username: 'admin',
      role: 'admin',
      unit_id: null,
    });
    amostrasListSendDatesMock.mockResolvedValue([{ send_date: '2026-08-25', count: 1 }]);
    amostrasListUnitsMock.mockResolvedValue([
      { id: 'u3', name: 'São Bento', code: 'SB' },
    ]);
    amostrasListEventsMock.mockResolvedValue([
      {
        id: 'e30',
        unit_id: 'u3',
        barcode: '333',
        event_type: 'sent',
        box_status: 'sent|boxes:1|ref:2026-08-25',
      },
    ]);
    amostrasCreateBatchMock.mockResolvedValue({ ok: true });

    renderPage();

    await screen.findByText('Conferência de Envios');

    // Modal deve abrir automaticamente para a unidade pendente
    expect(await screen.findByText('Confirmação de Recebimento de Caixas')).toBeInTheDocument();

    const btnNaoRecebido = screen.getByRole('button', { name: /Marcar como não recebido/i });
    expect(btnNaoRecebido).toBeInTheDocument();
    fireEvent.click(btnNaoRecebido);

    await waitFor(() => {
      expect(amostrasCreateBatchMock).toHaveBeenCalledWith(
        expect.objectContaining({
          unit_id: 'u3',
          event_type: 'received',
          box_status: expect.stringContaining('sent|not_received'),
        }),
      );
    });
  });

  it('renderiza corretamente a tabela quando a unidade envia apenas caixa físico sem amostras com código de barras', async () => {
    amostrasMeMock.mockResolvedValue({
      id: 'usr-admin',
      username: 'admin',
      role: 'admin',
      unit_id: null,
    });
    amostrasListSendDatesMock.mockResolvedValue([{ send_date: '2026-08-25', count: 1 }]);
    amostrasListUnitsMock.mockResolvedValue([
      { id: 'u4', name: 'Jardim do Seridó', code: 'JS' },
    ]);
    amostrasListEventsMock.mockResolvedValue([
      {
        id: 'e40',
        unit_id: 'u4',
        barcode: '__BOX__',
        event_type: 'sent',
        box_status: 'sent|boxes:2|ref:2026-08-24,2026-08-25',
      },
    ]);

    renderPage();

    await screen.findByText('Conferência de Envios');
    expect(await screen.findByText(/Envio de Caixa\(s\) Físico\(s\) \(2 caixas\)/i)).toBeInTheDocument();
    expect(screen.getAllByText(/24\/08\/2026, 25\/08\/2026/i).length).toBeGreaterThanOrEqual(1);
  });

  it('exibe o responsável apenas após a conferência dos códigos recebidos', async () => {
    amostrasListSendDatesMock.mockResolvedValue([{ send_date: '2026-08-27', count: 2 }]);
    amostrasListUnitsMock.mockResolvedValue([
      { id: 'u5', name: 'Caicó', code: 'CA' },
    ]);
    amostrasListEventsMock.mockResolvedValue([
      {
        id: 'ev-s1',
        unit_id: 'u5',
        unit_name: 'Caicó',
        barcode: 'CODIGO-PENDENTE',
        event_type: 'sent',
        user_name: 'enviador_unidade',
        event_timestamp: '2026-08-27T08:00:00Z',
        box_status: 'sent|boxes:1',
      },
      {
        id: 'ev-s2',
        unit_id: 'u5',
        unit_name: 'Caicó',
        barcode: 'CODIGO-CONFERIDO',
        event_type: 'sent',
        user_name: 'enviador_unidade',
        event_timestamp: '2026-08-27T08:01:00Z',
      },
      {
        id: 'ev-r2',
        unit_id: 'u5',
        unit_name: 'Caicó',
        barcode: 'CODIGO-CONFERIDO',
        event_type: 'received',
        user_name: 'conferente_matriz',
        event_timestamp: '2026-08-27T08:30:00Z',
      },
    ]);

    renderPage();

    await screen.findByText('Conferência de Envios');

    // O código pendente deve ter '-' como responsável
    const rowPendente = (await screen.findByText('CODIGO-PENDENTE')).closest('tr');
    expect(rowPendente).toHaveTextContent('-');
    expect(rowPendente).not.toHaveTextContent('enviador_unidade');

    // O código conferido deve ter 'conferente_matriz' como responsável (quem recebeu)
    const rowConferido = (await screen.findByText('CODIGO-CONFERIDO')).closest('tr');
    expect(rowConferido).toHaveTextContent('conferente_matriz');
  });

  it('impede selecionar uma quantidade de caixas recebidas maior do que a quantidade enviada pela unidade', async () => {
    amostrasMeMock.mockResolvedValue({
      id: 'usr-admin',
      username: 'admin',
      role: 'admin',
      unit_id: null,
    });
    amostrasListSendDatesMock.mockResolvedValue([{ send_date: '2026-08-25', count: 1 }]);
    amostrasListUnitsMock.mockResolvedValue([
      { id: 'u3', name: 'São Bento', code: 'SB' },
    ]);
    // Unidade enviou 2 caixas
    amostrasListEventsMock.mockResolvedValue([
      {
        id: 'e30',
        unit_id: 'u3',
        barcode: '333',
        event_type: 'sent',
        box_status: 'sent|boxes:2|ref:2026-08-24,2026-08-25',
      },
    ]);
    amostrasCreateBatchMock.mockResolvedValue({ ok: true });

    renderPage();

    await screen.findByText('Conferência de Envios');

    // Abre modal de confirmação de recebimento de caixas
    expect(await screen.findByText('Confirmação de Recebimento de Caixas')).toBeInTheDocument();

    const inputQtd = screen.getByRole('spinbutton');
    expect(inputQtd).toBeInTheDocument();
    expect(inputQtd).toHaveAttribute('max', '2');
    expect(inputQtd).toHaveValue(2);

    // Botão de aumentar quantidade (+) deve estar desabilitado pois já está no máximo enviado (2)
    const btnAumentar = screen.getByRole('button', { name: /Aumentar quantidade de caixas/i });
    expect(btnAumentar).toBeDisabled();

    // Se o usuário tentar digitar 5, deve ser limitado a 2
    fireEvent.change(inputQtd, { target: { value: '5' } });
    expect(inputQtd).toHaveValue(2);

    // Diminui para 1 caixa
    const btnDiminuir = screen.getByRole('button', { name: /Diminuir quantidade de caixas/i });
    fireEvent.click(btnDiminuir);
    expect(inputQtd).toHaveValue(1);

    // Agora o botão + fica habilitado novamente
    expect(btnAumentar).not.toBeDisabled();
  });

  it('permite abrir modal de edição de lote e adicionar novas amostras ao lote cadastrado', async () => {
    getSessionMock.mockReturnValue({ role: 'unidade', email: 'unidade@lab.com' });
    resolverCapacidadesAmostrasMock.mockReturnValue({
      podeRegistrarAmostras: true,
      podeControlarRecebimento: false,
    });
    amostrasMeMock.mockResolvedValue({
      id: 'u1',
      username: 'unidade1',
      full_name: 'Posto Vista Serrana',
      role: 'unidade',
      unit_id: 'u1',
    });
    amostrasListSendDatesMock.mockResolvedValue([
      { send_date: '2026-07-24', count: 2 },
    ]);
    amostrasListUnitsMock.mockResolvedValue([
      { id: 'u1', name: 'Vista Serrana', code: 'teste' },
    ]);
    amostrasListEventsMock.mockResolvedValue([
      {
        id: 's1',
        unit_id: 'u1',
        unit_name: 'Vista Serrana',
        barcode: '13745688',
        event_type: 'sent',
        send_date: '2026-07-24',
        event_timestamp: '2026-07-24T08:00:00Z',
      },
    ]);
    amostrasCreateBatchMock.mockResolvedValue({ ok: true });

    renderPage();

    expect(await screen.findByText('Conferência de Envios')).toBeInTheDocument();

    // Localiza e clica no botão de edição de lote / adicionar amostras
    const btnEditarLote = screen.getByTitle('Adicionar novas amostras a este lote já cadastrado');
    expect(btnEditarLote).toBeInTheDocument();
    fireEvent.click(btnEditarLote);

    // O modal abre
    expect(screen.getByText('Editar Lote: Adicionar Novas Amostras')).toBeInTheDocument();

    // Digita uma nova amostra e uma que já existe (padrão 8 dígitos)
    const textareaNovosCodigos = screen.getByPlaceholderText(
      'Cole ou escaneie os novos códigos de barras aqui (um por linha)...'
    );
    fireEvent.change(textareaNovosCodigos, {
      target: { value: '99911122\n13745688\n88833344' },
    });

    // Deve alertar sobre a amostra duplicada 13745688
    expect(screen.getByText(/Aviso de duplicidade \(1\)/i)).toBeInTheDocument();

    // O botão deve indicar 2 novas para adicionar
    const btnConfirmar = screen.getByRole('button', {
      name: /Adicionar 2 Amostra\(s\) ao Lote/i,
    });
    expect(btnConfirmar).toBeInTheDocument();
    fireEvent.click(btnConfirmar);

    // Verifica que amostrasCreateBatch foi chamado com os códigos novos e is_append: true
    await waitFor(() => {
      expect(amostrasCreateBatchMock).toHaveBeenCalledWith(
        expect.objectContaining({
          unit_id: 'u1',
          send_date: '2026-07-24',
          event_type: 'sent',
          barcodes: ['99911122', '88833344'],
          is_append: true,
          allow_append: true,
        })
      );
    });
  });

  it('respeita o parametro fromUnidade na URL para selecionar a unidade informada', async () => {
    getSessionMock.mockReturnValue({ role: 'gestor', email: 'gestor@lab.com' });
    resolverCapacidadesAmostrasMock.mockReturnValue({
      podeRegistrarAmostras: true,
      podeControlarRecebimento: true,
    });
    amostrasMeMock.mockResolvedValue({
      id: 'admin1',
      username: 'admin',
      role: 'gestor',
      unit_id: null,
    });
    amostrasListSendDatesMock.mockResolvedValue([
      { send_date: '2026-07-24', count: 5 },
    ]);
    amostrasListUnitsMock.mockResolvedValue([
      { id: 'u1', name: 'Matriz', code: 'matriz' },
      { id: 'u2', name: 'Unidade Teste', code: 'teste' },
    ]);
    amostrasListEventsMock.mockResolvedValue([
      {
        id: 's2',
        unit_id: 'u2',
        unit_name: 'Unidade Teste',
        barcode: 'ABC1234',
        event_type: 'sent',
        send_date: '2026-07-24',
      },
    ]);

    render(
      <MemoryRouter initialEntries={['/app/amostras/historico?fromUnidade=teste']}>
        <AmostrasHistorico />
      </MemoryRouter>
    );

    expect(await screen.findByText('Conferência de Envios')).toBeInTheDocument();

    // A unidade "Unidade Teste" deve estar selecionada
    await waitFor(() => {
      expect(screen.getAllByText(/Unidade Teste/i).length).toBeGreaterThan(0);
    });
  });

  it('reflete automaticamente como Conferido na Tabela de Conferência e no seletor de unidades quando as amostras já foram conferidas na Triagem', async () => {
    amostrasListSendDatesMock.mockResolvedValue([{ send_date: '2026-12-30', count: 2 }]);
    amostrasListUnitsMock.mockResolvedValue([
      { id: 'u-cacimba', name: 'Cacimba de Areia', code: 'cacimba' },
    ]);
    // Na tabela de amostras só existem eventos 'sent' (sem eventos 'received' ainda)
    amostrasListEventsMock.mockResolvedValue([
      {
        id: 's1',
        unit_id: 'u-cacimba',
        unit_name: 'Cacimba de Areia',
        barcode: '15788102',
        event_type: 'sent',
        send_date: '2026-12-30',
        user_name: 'Unidade',
        event_timestamp: '2026-12-30T08:00:00Z',
        box_status: 'sent|received|boxes:1|ref:2026-12-29',
      },
      {
        id: 's2',
        unit_id: 'u-cacimba',
        unit_name: 'Cacimba de Areia',
        barcode: '15789001',
        event_type: 'sent',
        send_date: '2026-12-30',
        user_name: 'Unidade',
        event_timestamp: '2026-12-30T08:01:00Z',
      },
    ]);

    // Na Triagem (/app/coleta), o lote foi conferido pelo Técnico Roberto
    await registrarLoteAmostrasParaColeta({
      unidadeNome: 'Cacimba de Areia',
      unidadeId: 'u-cacimba',
      usuarioNome: 'Unidade',
      dataEnvio: '2026-12-30',
      codigosBarras: ['15788102', '15789001'],
    });
    confirmarBipagemLote(['15788102', '15789001'], 'Técnico Roberto');

    renderPage();

    expect(await screen.findByText('Conferência de Envios')).toBeInTheDocument();

    // Deve exibir 2 Conferido e 0 Pendente (mesmo status da Triagem)
    expect(await screen.findByText('2 Conferido')).toBeInTheDocument();
    expect(screen.getByText('0 Pendente')).toBeInTheDocument();

    // As linhas da tabela devem exibir Conferido e o responsável Técnico Roberto
    const row1 = (await screen.findByText('15788102')).closest('tr');
    expect(row1).toHaveTextContent('Conferido');
    expect(row1).toHaveTextContent('Técnico Roberto');

    const row2 = (await screen.findByText('15789001')).closest('tr');
    expect(row2).toHaveTextContent('Conferido');
    expect(row2).toHaveTextContent('Técnico Roberto');

    // No seletor de unidades deve aparecer como Conferido (🟢)
    const options = screen.getAllByRole('option');
    const optCacimba = options.find((o) => o.textContent?.includes('Cacimba de Areia'));
    expect(optCacimba?.textContent).toContain('Conferido');
  });
});
