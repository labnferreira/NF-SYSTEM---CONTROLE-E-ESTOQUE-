import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Amostras from './Amostras';

const navigateMock = vi.fn();
const setSessionMock = vi.fn();
const getSessionMock = vi.fn();
const amostrasMeMock = vi.fn();
const amostrasListUnitsMock = vi.fn();
const amostrasListEventsMock = vi.fn();
const amostrasListDiscrepanciesMock = vi.fn();
const amostrasCreateBatchMock = vi.fn();
const resolverCapacidadesAmostrasMock = vi.fn();
const pdfSaveMock = vi.fn();

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

vi.mock('../../components/AmostrasShell', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('jspdf', () => ({
  jsPDF: class {
    internal = { pageSize: { getWidth: () => 210, getHeight: () => 297 } };
    setFont() {}
    setFontSize() {}
    setTextColor() {}
    text() {}
    setDrawColor() {}
    line() {}
    addPage() {}
    getNumberOfPages() {
      return 1;
    }
    setPage() {}
    save = pdfSaveMock;
  },
}));

vi.mock('../../utils/amostrasApi', () => ({
  amostrasMe: (...args: unknown[]) => amostrasMeMock(...args),
  amostrasListUnits: (...args: unknown[]) => amostrasListUnitsMock(...args),
  amostrasListEvents: (...args: unknown[]) => amostrasListEventsMock(...args),
  amostrasListDiscrepancies: (...args: unknown[]) => amostrasListDiscrepanciesMock(...args),
  amostrasCreateBatch: (...args: unknown[]) => amostrasCreateBatchMock(...args),
}));

vi.mock('../../utils/session', () => ({
  getSession: () => getSessionMock(),
  setSession: (...args: unknown[]) => setSessionMock(...args),
}));

vi.mock('../../utils/amostrasPermissoes', () => ({
  resolverCapacidadesAmostras: (...args: unknown[]) => resolverCapacidadesAmostrasMock(...args),
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <Amostras />
    </MemoryRouter>,
  );

describe('Amostras', () => {
  beforeEach(() => {
    navigateMock.mockReset();
    setSessionMock.mockReset();
    getSessionMock.mockReset();
    amostrasMeMock.mockReset();
    amostrasListUnitsMock.mockReset();
    amostrasListEventsMock.mockReset();
    amostrasListDiscrepanciesMock.mockReset();
    amostrasCreateBatchMock.mockReset();
    resolverCapacidadesAmostrasMock.mockReset();
    pdfSaveMock.mockReset();

    getSessionMock.mockReturnValue({ role: 'gestor', email: 'gestor@lab.com' });
    amostrasMeMock.mockResolvedValue({
      id: 'u1',
      username: 'angelica',
      full_name: 'Angelica',
      role: 'gestor',
      unit_id: null,
    });
    amostrasListUnitsMock.mockResolvedValue([
      { id: 'm1', name: 'Matriz' },
      { id: 'u2', name: 'Vista Serrana' },
    ]);
    amostrasListEventsMock.mockResolvedValue([
      {
        id: 'e1',
        unit_id: 'm1',
        unit_name: 'Matriz',
        barcode: '13760411',
        event_type: 'received',
        user_name: 'angelica',
        event_timestamp: '2026-07-27T08:12:54Z',
      },
    ]);
    amostrasListDiscrepanciesMock.mockResolvedValue([
      { unit_id: 'm1', barcode: '13760411', sent_count: 2, received_count: 1, pending: 1 },
    ]);
    resolverCapacidadesAmostrasMock.mockReturnValue({
      podeSelecionarOutraUnidade: true,
      podeControlarRecebimento: true,
      podeExportarDiscrepancias: true,
    });
  });

  it('carrega resumo e registra novos envios', async () => {
    amostrasCreateBatchMock.mockResolvedValue({ ok: true });

    renderPage();

    expect(await screen.findByText('Últimos registros')).toBeInTheDocument();
    expect(screen.getByText('13760411')).toBeInTheDocument();
    expect(screen.getAllByText('Recebido').length).toBeGreaterThan(0);

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: 'u2' } });
    fireEvent.change(selects[1], { target: { value: 'sent' } });
    fireEvent.change(selects[2], { target: { value: 'received' } });
    fireEvent.change(screen.getByPlaceholderText('Escaneie ou digite os códigos aqui...'), {
      target: { value: '111\n222' },
    });
    fireEvent.click(screen.getByText('Registrar Envios'));

    await waitFor(() => {
      expect(amostrasCreateBatchMock).toHaveBeenCalledWith({
        unit_id: 'u2',
        event_type: 'sent',
        barcodes: ['111', '222'],
        box_status: 'sent|received',
      });
    });
  });

  it('exporta o relatório PDF de discrepâncias', async () => {
    renderPage();

    await screen.findByText('Últimos registros');
    fireEvent.click(screen.getByText('Exportar Relatório PDF'));

    await waitFor(() => {
      expect(pdfSaveMock).toHaveBeenCalled();
    });
  });
});
