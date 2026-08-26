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
const amostrasListSendDatesMock = vi.fn();
const amostrasListDiscrepanciesMock = vi.fn();
const amostrasCreateBatchMock = vi.fn();
const resolverCapacidadesAmostrasMock = vi.fn();
const pdfSaveMock = vi.fn();

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return {
    ...actual,
    useNavigate: () => navigateMock,
    useLocation: () => ({ pathname: '/app/amostras', search: '' }),
  };
});

vi.mock('../../components/AmostrasShell', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('../../utils/amostrasApi', () => ({
  amostrasMe: (...args: unknown[]) => amostrasMeMock(...args),
  amostrasListUnits: (...args: unknown[]) => amostrasListUnitsMock(...args),
  amostrasListEvents: (...args: unknown[]) => amostrasListEventsMock(...args),
  amostrasListSendDates: (...args: unknown[]) => amostrasListSendDatesMock(...args),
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
    amostrasListSendDatesMock.mockReset();
    resolverCapacidadesAmostrasMock.mockReset();
    pdfSaveMock.mockReset();

    const hoje = new Date().toISOString().slice(0, 10);
    const ontem = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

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
    amostrasListSendDatesMock.mockResolvedValue([
      { send_date: hoje, count: 358 },
      { send_date: ontem, count: 399 },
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

  it('carrega registros e realiza novo envio de amostras com caixas e datas de referência', async () => {
    const hoje = new Date().toISOString().slice(0, 10);
    amostrasCreateBatchMock.mockResolvedValue({ ok: true });

    renderPage();

    expect(await screen.findByText('Histórico de Envios')).toBeInTheDocument();
    expect(await screen.findByText('Últimos registros')).toBeInTheDocument();
    expect(screen.getByText('13760411')).toBeInTheDocument();
    expect(screen.getAllByText('Recebido').length).toBeGreaterThan(0);

    // Os selects de mês e ano ficam no cabeçalho do Histórico de Envios
    const selects = screen.getAllByRole('combobox');
    // selects[0] = Mês, selects[1] = Ano, selects[2] = Unidade, selects[3] = Status Envio
    fireEvent.change(selects[2], { target: { value: 'u2' } });
    fireEvent.change(selects[3], { target: { value: 'sent' } });

    // Quando seleciona "Caixa enviado", aparecem os campos de detalhes
    expect(screen.getByText('Detalhes do Envio')).toBeInTheDocument();
    expect(screen.getByText('Quantas caixas?')).toBeInTheDocument();
    expect(screen.getByText('De quais dias são referentes?')).toBeInTheDocument();
    expect(screen.getByText(/Nenhum dia selecionado/i)).toBeInTheDocument();

    // Com 1 caixa: adiciona a primeira data
    fireEvent.click(screen.getByText('+ Adicionar'));
    expect(screen.getByText(/Limite de 1 dia atingido/i)).toBeInTheDocument();
    expect(screen.getByText('+ Adicionar')).toBeDisabled();

    // Aumenta para 2 caixas: botão volta a ficar disponível
    fireEvent.click(screen.getByLabelText('Aumentar quantidade de caixas'));
    expect(screen.getByText('2 caixas')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Escaneie ou digite os códigos aqui...'), {
      target: { value: '111\n222' },
    });
    fireEvent.click(screen.getByText('Registrar Envios'));

    await waitFor(() => {
      expect(amostrasCreateBatchMock).toHaveBeenCalledWith({
        unit_id: 'u2',
        event_type: 'sent',
        barcodes: ['111', '222'],
        box_status: `sent|boxes:2|ref:${hoje}`,
      });
    });
  });

  it('renderiza os botões dos dias do mês e navega para o histórico com a data clicada', async () => {
    const hoje = new Date().toISOString().slice(0, 10);
    renderPage();

    expect(await screen.findByText('Histórico de Envios')).toBeInTheDocument();
    expect(screen.getByText('358 itens')).toBeInTheDocument();

    const botaoDia = screen.getByText('358 itens').closest('button');
    expect(botaoDia).toBeTruthy();
    fireEvent.click(botaoDia!);

    expect(navigateMock).toHaveBeenCalledWith(`/app/amostras/historico?data=${encodeURIComponent(hoje)}`);
  });

  it('exibe mensagem quando não há registros cadastrados', async () => {
    amostrasListEventsMock.mockResolvedValueOnce([]);

    renderPage();

    expect(await screen.findByText('Últimos registros')).toBeInTheDocument();
    expect(screen.getByText('Nenhum registro encontrado.')).toBeInTheDocument();
  });
});
