import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ModalRastreamentoEnvioCaixas from './ModalRastreamentoEnvioCaixas';

const amostrasListUnitsMock = vi.fn();
const amostrasListEventsMock = vi.fn();

vi.mock('../utils/amostrasApi', () => ({
  amostrasListUnits: (...args: unknown[]) => amostrasListUnitsMock(...args),
  amostrasListEvents: (...args: unknown[]) => amostrasListEventsMock(...args),
}));

describe('ModalRastreamentoEnvioCaixas', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    amostrasListUnitsMock.mockResolvedValue([
      { id: 'u1', name: 'Brejinho', code: 'BRE', active: true },
      { id: 'u2', name: 'Serra Negra', code: 'SN', active: true },
      { id: 'u3', name: 'Jatobá', code: 'JTB', active: true },
    ]);

    amostrasListEventsMock.mockResolvedValue([
      // Brejinho: Em trânsito (2 caixas)
      {
        id: 'e1',
        unit_id: 'u1',
        unit_name: 'Brejinho',
        event_type: 'sent',
        barcode: '__BOX__',
        box_status: 'sent|boxes:2|ref:2026-11-23',
        send_date: '2026-11-23',
        send_time: '09:30',
        user_name: 'Ana Clara',
        event_timestamp: '2026-11-23T09:30:00Z',
      },
      // Serra Negra: Recebido integralmente (3 caixas)
      {
        id: 'e2',
        unit_id: 'u2',
        unit_name: 'Serra Negra',
        event_type: 'sent',
        barcode: '__BOX__',
        box_status: 'sent|boxes:3|ref:2026-11-23',
        send_date: '2026-11-23',
        send_time: '08:45',
        user_name: 'Anniele',
        event_timestamp: '2026-11-23T08:45:00Z',
      },
      {
        id: 'e3',
        unit_id: 'u2',
        unit_name: 'Serra Negra',
        event_type: 'received',
        barcode: '__BOX__',
        box_status: 'sent|received|boxes:3|por:Maria%20Silva',
        send_date: '2026-11-23',
        user_name: 'Maria Silva',
        event_timestamp: '2026-11-23T11:00:00Z',
      },
      // Jatobá: Recebido parcial (enviou 2, recebeu 1)
      {
        id: 'e4',
        unit_id: 'u3',
        unit_name: 'Jatobá',
        event_type: 'sent',
        barcode: '__BOX__',
        box_status: 'sent|boxes:2|ref:2026-11-23',
        send_date: '2026-11-23',
        send_time: '09:15',
        user_name: 'Juliane',
        event_timestamp: '2026-11-23T09:15:00Z',
      },
      {
        id: 'e5',
        unit_id: 'u3',
        unit_name: 'Jatobá',
        event_type: 'received',
        barcode: '__BOX__',
        box_status: 'sent|received|boxes:1|por:Carlos%20Recepcao',
        send_date: '2026-11-23',
        user_name: 'Carlos Recepcao',
        event_timestamp: '2026-11-23T11:20:00Z',
      },
    ]);
  });

  it('renderiza o modal de rastreamento com título, métricas e listagem de remessas', async () => {
    render(
      <ModalRastreamentoEnvioCaixas
        open={true}
        onOpenChange={vi.fn()}
        dataReferenciaIso="2026-11-23"
      />
    );

    expect(await screen.findByText('Rastreamento de Envio de Caixas')).toBeInTheDocument();
    expect(
      screen.getByText(/Acompanhe em tempo real o despacho, transporte e conferência física/i)
    ).toBeInTheDocument();

    // Métricas: Total caixas: 2 + 3 + 2 = 7 caixas em 3 remessas
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText('3 remessa(s)')).toBeInTheDocument();

    // Exibe unidades
    expect(screen.getByRole('heading', { name: 'Brejinho' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Serra Negra' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Jatobá' })).toBeInTheDocument();

    // Status visual
    expect(screen.getByText(/Em Trânsito para a Matriz/i)).toBeInTheDocument();
    expect(screen.getByText(/Recebido na Matriz \(3\/3\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Recebido Parcial \(1\/2 caixas\)/i)).toBeInTheDocument();
  });

  it('permite filtrar por status de rastreamento', async () => {
    render(
      <ModalRastreamentoEnvioCaixas
        open={true}
        onOpenChange={vi.fn()}
        dataReferenciaIso="2026-11-23"
      />
    );

    expect(await screen.findByRole('heading', { name: 'Brejinho' })).toBeInTheDocument();

    // Filtra apenas "Em Trânsito"
    const statusSelect = screen.getByLabelText(/Status de Rastreamento/i);
    fireEvent.change(statusSelect, { target: { value: 'em_transito' } });

    // Apenas Brejinho deve continuar visível nos cards
    expect(screen.getByRole('heading', { name: 'Brejinho' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Serra Negra' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Jatobá' })).not.toBeInTheDocument();
  });

  it('permite filtrar por busca textual (nome da filial ou responsável)', async () => {
    render(
      <ModalRastreamentoEnvioCaixas
        open={true}
        onOpenChange={vi.fn()}
        dataReferenciaIso="2026-11-23"
      />
    );

    expect(await screen.findByRole('heading', { name: 'Brejinho' })).toBeInTheDocument();

    const inputBusca = screen.getByPlaceholderText(/Buscar por filial, responsável pelo envio/i);
    fireEvent.change(inputBusca, { target: { value: 'Serra' } });

    expect(screen.getByRole('heading', { name: 'Serra Negra' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Brejinho' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Jatobá' })).not.toBeInTheDocument();
  });

  it('permite clicar em "Conferir Recebimento" para acionar conferência daquela filial', async () => {
    const onAbrirConferenciaMock = vi.fn();
    const onOpenChangeMock = vi.fn();

    render(
      <ModalRastreamentoEnvioCaixas
        open={true}
        onOpenChange={onOpenChangeMock}
        dataReferenciaIso="2026-11-23"
        onAbrirConferenciaUnidade={onAbrirConferenciaMock}
      />
    );

    expect(await screen.findByRole('heading', { name: 'Brejinho' })).toBeInTheDocument();

    const btnConferir = screen.getByRole('button', { name: /Conferir Recebimento/i });
    fireEvent.click(btnConferir);

    expect(onOpenChangeMock).toHaveBeenCalledWith(false);
    expect(onAbrirConferenciaMock).toHaveBeenCalledWith('u1', '2026-11-23');
  });

  it('exibe mensagem quando não há envios de caixas para a data', async () => {
    amostrasListEventsMock.mockResolvedValue([]);

    render(
      <ModalRastreamentoEnvioCaixas
        open={true}
        onOpenChange={vi.fn()}
        dataReferenciaIso="2026-11-23"
      />
    );

    expect(
      await screen.findByText(/Nenhum envio de caixa encontrado para 23\/11\/2026/i)
    ).toBeInTheDocument();
  });
});
