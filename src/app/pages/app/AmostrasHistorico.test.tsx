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
    expect(screen.getByText('Conferido')).toBeInTheDocument();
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
});
