import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { ModalBoletoParaPdf } from './ModalBoletoParaPdf';
import {
  barrasBancaria44ParaLinha47,
  calcularModulo11Bancario,
} from '../utils/boletoFebrabanParser';
import * as boletoPdfGerador from '../utils/boletoParaPdfGerador';

const criarLinha47Valida = () => {
  const campoLivre = '3381260000000030000000400';
  const semDv = `237916550000004990${campoLivre}`;
  const dv = calcularModulo11Bancario(semDv);
  const barras44 = `2379${dv}16550000004990${campoLivre}`;
  return barrasBancaria44ParaLinha47(barras44);
};

describe('ModalBoletoParaPdf', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('valida linha digitável, exibe dados decodificados, baixa PDF e lança em Contas a Pagar', async () => {
    const spyDownload = vi
      .spyOn(boletoPdfGerador, 'baixarBoletoPdf')
      .mockReturnValue('12.09 - INTERNET - MATRIZ - R$ 49,90.pdf');
    const onLancar = vi.fn().mockResolvedValue(undefined);
    const onOpenChange = vi.fn();

    render(
      <ModalBoletoParaPdf
        open={true}
        onOpenChange={onOpenChange}
        unidadesNomes={['Matriz', 'Teixeira']}
        tiposConta={['Energia', 'Internet / Telefonia']}
        onLancarContaPagar={onLancar}
      />
    );

    const textarea = screen.getByLabelText(/Linha Digitável ou Código de Barras/i);
    fireEvent.change(textarea, { target: { value: criarLinha47Valida() } });

    expect(await screen.findByText(/Boleto Bancário Válido \(FEBRABAN\)/i)).toBeInTheDocument();
    expect(screen.getByText('Bradesco')).toBeInTheDocument();
    expect(screen.getByText(/49,90/)).toBeInTheDocument();

    // Baixar PDF
    fireEvent.click(screen.getByRole('button', { name: /Baixar PDF/i }));
    expect(spyDownload).toHaveBeenCalledTimes(1);

    // Lançar em Contas a Pagar
    fireEvent.click(screen.getByRole('button', { name: /Lançar em Contas a Pagar/i }));
    await waitFor(() => {
      expect(onLancar).toHaveBeenCalledWith(
        expect.objectContaining({
          unidadeNome: 'Matriz',
          valor: 49.9,
          arquivoPdf: expect.any(File),
        })
      );
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });
});
