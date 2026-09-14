import { describe, expect, it, vi } from 'vitest';
import {
  formatarDataEtiqueta,
  formatarHoraEtiqueta,
  gerarHtmlEtiquetaLote50x25,
  imprimirEtiquetaLote50x25,
  type DadosEtiquetaLote,
} from './etiquetaLoteImpressao';

describe('etiquetaLoteImpressao (Etiqueta Térmica 50x25mm)', () => {
  it('formata datas ISO e normais corretamente', () => {
    expect(formatarDataEtiqueta('2026-09-10')).toBe('10/09/2026');
    expect(formatarDataEtiqueta('10/09/2026')).toBe('10/09/2026');
    expect(formatarDataEtiqueta('')).toBeTruthy();
  });

  it('formata horários corretamente', () => {
    expect(formatarHoraEtiqueta('14:35:00')).toBe('14:35');
    expect(formatarHoraEtiqueta('08:00')).toBe('08:00');
    expect(formatarHoraEtiqueta()).toMatch(/^\d{2}:\d{2}$/);
    // Testa string ISO com data/hora
    expect(formatarHoraEtiqueta('2026-09-10T15:30:00.000Z')).toMatch(/^\d{2}:\d{2}$/);
  });

  it('gera HTML da etiqueta com dimensões 50mm x 25mm e caixa enviado', () => {
    const dados: DadosEtiquetaLote = {
      unidadeNome: 'Vista Serrana',
      dataEnvio: '2026-09-10',
      horaEnvio: '15:30',
      qtdAmostras: 14,
      boxStatusEnvio: 'sent',
      boxQuantity: 2,
      boxRefDates: ['2026-09-09', '2026-09-10'],
      loteId: 'lote_u2_2026-09-10',
    };

    const html = gerarHtmlEtiquetaLote50x25(dados);

    // Valida dimensões e regras de impressão para 50x25mm
    expect(html).toContain('size: 50mm 25mm');
    expect(html).toContain('width: 50mm');
    expect(html).toContain('height: 25mm');

    // Valida dados essenciais solicitados
    expect(html).toContain('VISTA SERRANA');
    expect(html).toContain('10/09/2026');
    expect(html).toContain('15:30');
    expect(html).toContain('AMOSTRAS: 14 UN');
    expect(html).toContain('CAIXA: ENVIADO (2 cx)');
    expect(html).toContain('Ref: 09/09, 10/09');
    expect(html).toContain('lote_u2_2026-09-10');
  });

  it('renderiza corretamente unidades com nomes longos como Cacimba de Areia sem max-width restritivo', () => {
    const dados: DadosEtiquetaLote = {
      unidadeNome: 'Cacimba de Areia',
      dataEnvio: '2026-09-10',
      horaEnvio: '15:30',
      qtdAmostras: 0,
      boxStatusEnvio: 'sent',
      boxQuantity: 1,
      boxRefDates: ['2026-09-10'],
    };

    const html = gerarHtmlEtiquetaLote50x25(dados);
    expect(html).toContain('CACIMBA DE AREIA');
    expect(html).not.toContain('max-width: 29mm');
  });

  it('gera HTML da etiqueta quando o caixa não foi enviado', () => {
    const dados: DadosEtiquetaLote = {
      unidadeNome: 'Matriz Central',
      dataEnvio: '2026-09-10',
      horaEnvio: '10:00',
      qtdAmostras: 8,
      boxStatusEnvio: 'not_sent',
    };

    const html = gerarHtmlEtiquetaLote50x25(dados);

    expect(html).toContain('MATRIZ CENTRAL');
    expect(html).toContain('AMOSTRAS: 8 UN');
    expect(html).toContain('CAIXA: NÃO ENVIADO');
    expect(html).not.toContain('Ref:');
  });

  it('aciona a impressão sem quebrar quando executado no ambiente de teste', () => {
    const printMock = vi.fn();
    window.print = printMock;

    const dados: DadosEtiquetaLote = {
      unidadeNome: 'Patos',
      dataEnvio: '2026-09-10',
      qtdAmostras: 5,
      boxStatusEnvio: 'not_sent',
    };

    const resultado = imprimirEtiquetaLote50x25(dados);
    expect(typeof resultado).toBe('boolean');
  });
});
