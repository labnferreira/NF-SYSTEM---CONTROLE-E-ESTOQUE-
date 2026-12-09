import { describe, it, expect } from 'vitest';
import {
  barrasBancaria44ParaLinha47,
  calcularModulo11Bancario,
  decodificarBoletoFebraban,
} from './boletoFebrabanParser';
import {
  codificarBarrasItf,
  gerarArquivoPdfBoleto,
  gerarBoletoPdf,
  montarNomeArquivoBoletoPdf,
} from './boletoParaPdfGerador';

const criarBoletoDecodificadoMock = () => {
  const campoLivre = '3381260000000030000000400';
  const semDv = `237916550000004990${campoLivre}`;
  const dv = calcularModulo11Bancario(semDv);
  const barras44 = `2379${dv}16550000004990${campoLivre}`;
  const linha47 = barrasBancaria44ParaLinha47(barras44);
  return decodificarBoletoFebraban(linha47, new Date(2026, 11, 9));
};

describe('boletoParaPdfGerador', () => {
  it('codifica os 44 dígitos no padrão ITF (start + 22 pares x 10 elementos + stop)', () => {
    const boleto = criarBoletoDecodificadoMock();
    const elementos = codificarBarrasItf(boleto.codigoBarras44!);
    // 4 (start) + 22*10 (dados) + 3 (stop) = 227 elementos
    expect(elementos).toHaveLength(227);
  });

  it('gera PDF A4 da ficha de compensação e objeto File application/pdf válido', () => {
    const boleto = criarBoletoDecodificadoMock();

    const doc = gerarBoletoPdf({
      boleto,
      beneficiario: 'Brisanet Telecom',
      unidadeNome: 'Matriz',
      tipoConta: 'Internet / Telefonia',
      observacoes: 'Fatura mensal',
    });
    expect(doc.getNumberOfPages()).toBe(1);

    const file = gerarArquivoPdfBoleto({
      boleto,
      unidadeNome: 'Matriz',
      tipoConta: 'Internet',
    });
    expect(file).toBeInstanceOf(File);
    expect(file.type).toBe('application/pdf');
    expect(file.size).toBeGreaterThan(1500);
    expect(
      montarNomeArquivoBoletoPdf({ boleto, unidadeNome: 'Matriz', tipoConta: 'Internet' })
    ).toBe('12.09 - INTERNET - MATRIZ - R$ 49,90.pdf');
  });
});
