import { describe, it, expect } from 'vitest';
import {
  calcularModulo10,
  calcularModulo11Concessionaria,
  extrairCodigoBoletoDePdfDoc,
  extrairCodigoBoletoDoTexto,
  extrairCodigoSalvoDaConta,
  validarBoletoBancario47,
  validarBoletoConcessionaria48,
} from './boletoLinhaDigitavel';

// Helpers para montar linhas digitáveis sintéticas matematicamente válidas (FEBRABAN)
const montarBoletoBancarioValido = (): { limpo: string; formatado: string } => {
  const c1 = '237933812';
  const dv1 = calcularModulo10(c1);
  const c2 = '6000000003';
  const dv2 = calcularModulo10(c2);
  const c3 = '0000000400';
  const dv3 = calcularModulo10(c3);
  const dvGeral = '1';
  const fatorValor = '84340000004990';
  const limpo = `${c1}${dv1}${c2}${dv2}${c3}${dv3}${dvGeral}${fatorValor}`;
  const formatado = `${c1.slice(0, 5)}.${c1.slice(5)}${dv1} ${c2.slice(0, 5)}.${c2.slice(5)}${dv2} ${c3.slice(0, 5)}.${c3.slice(5)}${dv3} ${dvGeral} ${fatorValor}`;
  return { limpo, formatado };
};

const montarConcessionariaValida = (mod: 10 | 11): { limpo: string; formatado: string } => {
  const idValor = mod === 10 ? '6' : '8';
  const b1 = `83${idValor}40000000`;
  const b2 = '49900048100';
  const b3 = '12345678901';
  const b4 = '98765432109';
  const calc = mod === 10 ? calcularModulo10 : calcularModulo11Concessionaria;
  const d1 = calc(b1);
  const d2 = calc(b2);
  const d3 = calc(b3);
  const d4 = calc(b4);
  const limpo = `${b1}${d1}${b2}${d2}${b3}${d3}${b4}${d4}`;
  const formatado = `${b1}-${d1} ${b2}-${d2} ${b3}-${d3} ${b4}-${d4}`;
  return { limpo, formatado };
};

describe('boletoLinhaDigitavel', () => {
  it('valida e extrai linha digitável de boleto bancário (47 dígitos)', () => {
    const { limpo, formatado } = montarBoletoBancarioValido();
    expect(validarBoletoBancario47(limpo)).toBe(true);

    const textoPdf = `
      BRADESCO S/A   237-2   ${formatado}
      Beneficiário: Provedor Internet LTDA
      Valor do documento: R$ 49,90
    `;

    const res = extrairCodigoBoletoDoTexto(textoPdf);
    expect(res).not.toBeNull();
    expect(res?.tipo).toBe('boleto_bancario');
    expect(res?.codigoLimpo).toBe(limpo);
    expect(res?.codigoFormatado).toBe(formatado);
  });

  it('valida e extrai boleto de concessionária (48 dígitos) em Módulo 10 e Módulo 11', () => {
    const mod10 = montarConcessionariaValida(10);
    expect(validarBoletoConcessionaria48(mod10.limpo)).toBe(true);
    const res10 = extrairCodigoBoletoDoTexto(`Fatura Energia\n${mod10.formatado}\nTotal R$ 49,90`);
    expect(res10?.tipo).toBe('concessionaria');
    expect(res10?.codigoLimpo).toBe(mod10.limpo);

    const mod11 = montarConcessionariaValida(11);
    expect(validarBoletoConcessionaria48(mod11.limpo)).toBe(true);
    const res11 = extrairCodigoBoletoDoTexto(`Fatura Água\n${mod11.limpo}`);
    expect(res11?.tipo).toBe('concessionaria');
    expect(res11?.codigoLimpo).toBe(mod11.limpo);
  });

  it('rejeita sequências de 47/48 dígitos com dígito verificador inválido', () => {
    const { limpo } = montarBoletoBancarioValido();
    // Corrompe o primeiro dígito verificador
    const dvOriginal = Number(limpo[9]);
    const corrompido = `${limpo.slice(0, 9)}${(dvOriginal + 1) % 10}${limpo.slice(10)}`;
    expect(validarBoletoBancario47(corrompido)).toBe(false);
    expect(extrairCodigoBoletoDoTexto(`Código inválido: ${corrompido}`)).toBeNull();
  });

  it('extrai PIX Copia e Cola quando não houver linha digitável de boleto', () => {
    const pix =
      '00020126580014BR.GOV.BCB.PIX0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913LAB NFERREIRA6005PATOS62070503***6304ABCD';
    const res = extrairCodigoBoletoDoTexto(`Pague via PIX:\n${pix}`);
    expect(res?.tipo).toBe('pix');
    expect(res?.codigoLimpo).toBe(pix);
  });

  it('recupera linha digitável salva na conta (campo próprio ou legado em observacoes)', () => {
    const { limpo, formatado } = montarBoletoBancarioValido();

    expect(extrairCodigoSalvoDaConta({ linhaDigitavel: limpo })?.codigoLimpo).toBe(limpo);
    expect(
      extrairCodigoSalvoDaConta({ observacoes: `Obs qualquer LINHA: ${formatado}` })?.codigoLimpo
    ).toBe(limpo);
  });

  it('extrai linha digitável fragmentada em múltiplos itens de texto de um PDFDocumentProxy', async () => {
    const { limpo, formatado } = montarBoletoBancarioValido();
    const partes = formatado.split(' ');

    const fakePdfDoc = {
      numPages: 1,
      getPage: async () => ({
        getTextContent: async () => ({
          items: [
            { str: 'BANCO 237-2', transform: [1, 0, 0, 1, 20, 750] },
            ...partes.map((p, idx) => ({
              str: p,
              transform: [1, 0, 0, 1, 100 + idx * 80, 750],
            })),
          ],
        }),
      }),
    };

    const res = await extrairCodigoBoletoDePdfDoc(fakePdfDoc);
    expect(res?.tipo).toBe('boleto_bancario');
    expect(res?.codigoLimpo).toBe(limpo);
  });
});
