import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ModalConferenciaRecebimentoCaixas from './ModalConferenciaRecebimentoCaixas';

const amostrasListUnitsMock = vi.fn();
const amostrasListEventsMock = vi.fn();
const amostrasCreateBatchMock = vi.fn();

vi.mock('../utils/amostrasApi', () => ({
  amostrasListUnits: (...args: unknown[]) => amostrasListUnitsMock(...args),
  amostrasListEvents: (...args: unknown[]) => amostrasListEventsMock(...args),
  amostrasCreateBatch: (...args: unknown[]) => amostrasCreateBatchMock(...args),
}));

describe('ModalConferenciaRecebimentoCaixas', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    amostrasListUnitsMock.mockResolvedValue([
      { id: 'u1', name: 'Patos', code: 'PAT', active: true },
      { id: 'u2', name: 'Serra Negra', code: 'SN', active: true },
    ]);

    amostrasListEventsMock.mockResolvedValue([
      {
        id: 'e1',
        unit_id: 'u1',
        event_type: 'sent',
        barcode: '__BOX__',
        box_status: 'sent|boxes:3|ref:2026-11-10,2026-11-11',
        send_date: '2026-11-11',
      },
    ]);
  });

  it('renderiza o modal aberto com os dados da unidade e lote de caixas declaradas', async () => {
    render(
      <ModalConferenciaRecebimentoCaixas
        open={true}
        onOpenChange={vi.fn()}
        dataReferenciaIso="2026-11-11"
        usuarioNome="Técnico João"
      />
    );

    expect(
      await screen.findByText('Confirmação de Recebimento de Caixas')
    ).toBeInTheDocument();
    expect(screen.getByText('3 caixas declaradas')).toBeInTheDocument();
    expect(
      screen.getByText(/A unidade informou o envio de/i)
    ).toBeInTheDocument();
  });

  it('permite ajustar a quantidade de caixas recebidas e confirmar recebimento', async () => {
    const onConfirmadoMock = vi.fn();
    const onOpenChangeMock = vi.fn();

    render(
      <ModalConferenciaRecebimentoCaixas
        open={true}
        onOpenChange={onOpenChangeMock}
        dataReferenciaIso="2026-11-11"
        usuarioNome="Técnico João"
        onConfirmado={onConfirmadoMock}
      />
    );

    expect(await screen.findByText('3 caixas declaradas')).toBeInTheDocument();
    expect(await screen.findByDisplayValue('3')).toBeInTheDocument();

    // Diminui de 3 para 2 caixas
    const btnDiminuir = screen.getByLabelText('Diminuir quantidade de caixas');
    fireEvent.click(btnDiminuir);

    expect(screen.getByDisplayValue('2')).toBeInTheDocument();
    expect(screen.getByText('caixas recebidos')).toBeInTheDocument();

    // Clica em confirmar recebimento
    const btnConfirmar = screen.getByRole('button', {
      name: /Confirmar Recebimento \(2 cx\)/i,
    });
    fireEvent.click(btnConfirmar);

    await waitFor(() => {
      expect(amostrasCreateBatchMock).toHaveBeenCalledWith(
        expect.objectContaining({
          unit_id: 'u1',
          send_date: '2026-11-11',
          event_type: 'received',
          barcodes: ['__BOX__'],
          box_status: expect.stringContaining('sent|received|boxes:2|ref:2026-11-10,2026-11-11|por:'),
        })
      );
      expect(onConfirmadoMock).toHaveBeenCalledWith(
        expect.stringContaining('Recebimento de 2 caixa(s)')
      );
      expect(onOpenChangeMock).toHaveBeenCalledWith(false);
    });
  });

  it('permite marcar o lote como não recebido', async () => {
    const onConfirmadoMock = vi.fn();
    const onOpenChangeMock = vi.fn();

    render(
      <ModalConferenciaRecebimentoCaixas
        open={true}
        onOpenChange={onOpenChangeMock}
        dataReferenciaIso="2026-11-11"
        usuarioNome="Técnico João"
        onConfirmado={onConfirmadoMock}
      />
    );

    expect(await screen.findByText('3 caixas declaradas')).toBeInTheDocument();
    expect(await screen.findByDisplayValue('3')).toBeInTheDocument();

    const btnNaoRecebido = screen.getByRole('button', {
      name: /Marcar como não recebido/i,
    });
    fireEvent.click(btnNaoRecebido);

    await waitFor(() => {
      expect(amostrasCreateBatchMock).toHaveBeenCalledWith(
        expect.objectContaining({
          unit_id: 'u1',
          send_date: '2026-11-11',
          event_type: 'received',
          barcodes: ['__BOX__'],
          box_status: expect.stringContaining('sent|not_received|boxes:3|ref:2026-11-10,2026-11-11|por:'),
        })
      );
      expect(onConfirmadoMock).toHaveBeenCalledWith(
        expect.stringContaining('NÃO RECEBIDO')
      );
      expect(onOpenChangeMock).toHaveBeenCalledWith(false);
    });
  });

  it('exibe mensagem indicando o usuário que conferiu anteriormente', async () => {
    amostrasListEventsMock.mockResolvedValue([
      {
        id: 'e1',
        unit_id: 'u1',
        event_type: 'sent',
        barcode: '__BOX__',
        box_status: 'sent|boxes:1',
        send_date: '2026-11-11',
      },
      {
        id: 'e2',
        unit_id: 'u1',
        event_type: 'received',
        barcode: '__BOX__',
        box_status: 'sent|received|boxes:1|por:Maria%20Silva',
        send_date: '2026-11-11',
        user_name: 'Maria Silva',
      },
    ]);

    render(
      <ModalConferenciaRecebimentoCaixas
        open={true}
        onOpenChange={vi.fn()}
        dataReferenciaIso="2026-11-11"
        usuarioNome="Técnico João"
      />
    );

    expect(
      await screen.findByText(/Já conferido anteriormente \(1 caixa\(s\) confirmada\(s\)\), por Maria Silva\./i)
    ).toBeInTheDocument();
  });
});
