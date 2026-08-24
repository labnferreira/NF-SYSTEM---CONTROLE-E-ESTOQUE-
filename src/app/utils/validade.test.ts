import { describe, expect, it } from 'vitest';
import { extrairValidadeELoteDoTexto, normalizarValidade, parseValidade } from './validade';

describe('normalizarValidade', () => {
  it('normaliza datas no formato DD/MM/AAAA', () => {
    expect(normalizarValidade('25/11/2027')).toBe('25/11/2027');
    expect(normalizarValidade('5/8/2026')).toBe('05/08/2026');
  });

  it('normaliza datas no formato ISO AAAA-MM-DD', () => {
    expect(normalizarValidade('2028-12-31')).toBe('31/12/2028');
  });

  it('normaliza datas no formato MM/AAAA para o primeiro dia do mes 01/MM/AAAA', () => {
    expect(normalizarValidade('12/2026')).toBe('01/12/2026');
  });

  it('normaliza datas com apenas 8 digitos (AAAAMMDD ou DDMMAAAA)', () => {
    expect(normalizarValidade('20261220')).toBe('20/12/2026');
    expect(normalizarValidade('20122026')).toBe('20/12/2026');
  });
});

describe('extrairValidadeELoteDoTexto', () => {
  it('extrai validade no padrao xx/xx/xxxx com label VAL/VALIDADE', () => {
    const texto1 = 'REAGENTE GLICOSE 250ML VAL: 20/12/2026 LOTE: 1234';
    const res1 = extrairValidadeELoteDoTexto(texto1);
    expect(res1.validade).toBe('20/12/2026');
    expect(res1.lote).toBe('1234');

    const texto2 = 'TUBO EDTA 4ML VALIDADE 15/08/2027';
    const res2 = extrairValidadeELoteDoTexto(texto2);
    expect(res2.validade).toBe('15/08/2027');

    const texto3 = 'ALCOOL 70% 1000ML VAL. 10/05/2026';
    const res3 = extrairValidadeELoteDoTexto(texto3);
    expect(res3.validade).toBe('10/05/2026');

    const texto4 = 'AGULHA 25X7 VENC: 30/11/2028';
    const res4 = extrairValidadeELoteDoTexto(texto4);
    expect(res4.validade).toBe('30/11/2028');
  });

  it('extrai validade no padrao xx/xx/xxxx direta sem label explicito', () => {
    const texto = 'PRODUTO HOSPITALAR ABC 25/10/2027 CX C/ 100';
    const res = extrairValidadeELoteDoTexto(texto);
    expect(res.validade).toBe('25/10/2027');
  });

  it('extrai validade com separadores ponto ou hifen e normaliza para xx/xx/xxxx', () => {
    const textoPonto = 'REAGENTE CALIBRADOR VAL 15.09.2026';
    const resPonto = extrairValidadeELoteDoTexto(textoPonto);
    expect(resPonto.validade).toBe('15/09/2026');

    const textoHifen = 'FITA TESTE GLICEMIA VAL: 10-06-2027';
    const resHifen = extrairValidadeELoteDoTexto(textoHifen);
    expect(resHifen.validade).toBe('10/06/2027');
  });

  it('extrai lote no padrao LOTE, LT ou LOT', () => {
    const texto = 'LUVAS CIRURGICAS 7.5 LOTE: AB-9876 VALIDADE 01/01/2029';
    const res = extrairValidadeELoteDoTexto(texto);
    expect(res.validade).toBe('01/01/2029');
    expect(res.lote).toBe('AB-9876');
  });

  it('retorna vazio se o texto nao tiver data valida', () => {
    const texto = 'GAZE HIDROFILA 7.5X7.5 PACOTE COM 500 UNIDADES';
    const res = extrairValidadeELoteDoTexto(texto);
    expect(res.validade).toBe('');
    expect(res.lote).toBe('');
  });
});
