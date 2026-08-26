import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AmostrasHistorico from './AmostrasHistorico';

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
    expect(screen.getByText('Esta unidade enviou 2 caixas. Verifique cada uma:')).toBeInTheDocument();
    expect(screen.getByText('Caixa 1 de 2')).toBeInTheDocument();
    expect(screen.getByText('Caixa 2 de 2')).toBeInTheDocument();
    expect(screen.getByText('24/08/2026')).toBeInTheDocument();
    expect(screen.getAllByText('25/08/2026').length).toBeGreaterThan(0);

    // Clica em confirmar recebimento
    const btnConfirmar = screen.getByRole('button', { name: /Confirmar Recebimento \(2 caixa\(s\)\)/i });
    fireEvent.click(btnConfirmar);

    await waitFor(() => {
      expect(amostrasCreateBatchMock).toHaveBeenCalledWith(
        expect.objectContaining({
          unit_id: 'u2',
          event_type: 'received',
          box_status: 'sent|received',
        }),
      );
    });
  });
});
