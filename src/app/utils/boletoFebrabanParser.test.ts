import { describe, it, expect } from 'vitest';
import {
  barrasBancaria44ParaLinha47,
  calcularModulo11Bancario,
  decodificarBoletoFebraban,
  decodificarFatorVencimento,
  linhaBancaria47ParaBarras44,
} from './boletoFebrabanParser';
import { calcularModulo10 } from './boletoLinhaDigitavel';

const montarCodigoBarrasBancarioValido = (
  banco = '237',
  fator = '1655', // 2025-02-22 + 655 dias = 2026-12-09
  valorCentavos = '0000004990' // R$ 49,90
): { barras44: string; linha47: string } => {
  const campoLivre = '3381260000000030000000400'; // 25 dígitos
  const semDv = `${banco}9${fator}${valorCentavos}${campoLivre}`;
  const dvGeral = calcularModulo11Bancario(semDv);
  const barras44 = `${banco}9${dvGeral}${fator}${valorCentavos}${campoLivre}`;
  const linha47 = barrasBancaria44ParaLinha47(barras44);
  return { barras44, linha47 };
};

const montarConcessionariaEnergia = (valorCentavos = '00000018550'): string => {
  // Segmento 3 (Energia), idValor 6 (Módulo 10, valor efetivo)
  const b1 = `836${valorCentavos.slice(0, 8)}`; // 11 dígitos
  const b2 = `${valorCentavos.slice(8)}12345678`; // 11 dígitos
  const b3 = '00001234567';
  const b4 = '89012345678';
  return [b1, b2, b3, b4].map((b) => `${b}${calcularModulo10(b)}`).join('');
};

describe('boletoFebrabanParser', () => {
  it('decodifica linha digitável bancária de 47 dígitos e converte corretamente para 44 dígitos', () => {
    const { barras44, linha47 } = montarCodigoBarrasBancarioValido('237', '1655', '0000004990');
    expect(linhaBancaria47ParaBarras44(linha47)).toBe(barras44);

    const res = decodificarBoletoFebraban(linha47, new Date(2026, 11, 9));
    expect(res.valido).toBe(true);
    expect(res.tipo).toBe('boleto_bancario');
    expect(res.bancoCodigo).toBe('237');
    expect(res.bancoNome).toBe('Bradesco');
    expect(res.valor).toBeCloseTo(49.9, 2);
    expect(res.dataVencimento).toBe('2026-12-09');
    expect(res.codigoBarras44).toBe(barras44);
  });

  it('decodifica código de barras bancário puro de 44 dígitos e gera linha digitável de 47 dígitos', () => {
    const { barras44, linha47 } = montarCodigoBarrasBancarioValido('341', '1655', '0000012500');
    const res = decodificarBoletoFebraban(barras44, new Date(2026, 11, 9));

    expect(res.valido).toBe(true);
    expect(res.bancoNome).toBe('Itaú Unibanco');
    expect(res.valor).toBeCloseTo(125.0, 2);
    expect(res.linhaDigitavelLimpa).toBe(linha47);
  });

  it('trata corretamente a virada do fator de vencimento FEBRABAN de 22/02/2025', () => {
    // Pós virada: fator 1000 = 2025-02-22
    expect(decodificarFatorVencimento('1000', new Date(2025, 2, 1))).toBe('2025-02-22');
    // Pré virada: fator 9999 = 2025-02-21
    expect(decodificarFatorVencimento('9999', new Date(2025, 1, 20))).toBe('2025-02-21');
  });

  it('decodifica boleto de concessionária de 48 dígitos com segmento e valor', () => {
    const linha48 = montarConcessionariaEnergia('00000018550'); // R$ 185,50
    const res = decodificarBoletoFebraban(linha48);

    expect(res.valido).toBe(true);
    expect(res.tipo).toBe('concessionaria');
    expect(res.segmentoCodigo).toBe('3');
    expect(res.segmentoNome).toMatch(/Energia/i);
    expect(res.tipoContaSugerido).toBe('Energia');
    expect(res.codigoBarras44).toHaveLength(44);
  });

  it('rejeita códigos incompletos ou com dígitos verificadores inválidos', () => {
    expect(decodificarBoletoFebraban('12345').valido).toBe(false);

    const { linha47 } = montarCodigoBarrasBancarioValido();
    const corrompido = `${linha47.slice(0, 9)}${(Number(linha47[9]) + 1) % 10}${linha47.slice(10)}`;
    expect(decodificarBoletoFebraban(corrompido).valido).toBe(false);
  });
});
