import { describe, expect, it } from 'vitest';
import { formatCotacaoNumero, reservarNumerosCotacao } from './cotacao_numeracao';

describe('formatCotacaoNumero', () => {
  it('mantem tres digitos com zeros a esquerda', () => {
    expect(formatCotacaoNumero(1)).toBe('001');
    expect(formatCotacaoNumero(9)).toBe('009');
    expect(formatCotacaoNumero(99)).toBe('099');
    expect(formatCotacaoNumero(100)).toBe('100');
  });
});

describe('reservarNumerosCotacao', () => {
  it('reserva a sequencia a partir do proximo numero persistido', () => {
    const result = reservarNumerosCotacao({ nextNumero: 7 }, 3, '2026-07-14T00:00:00.000Z');

    expect(result.numeros).toEqual(['007', '008', '009']);
    expect(result.meta.nextNumero).toBe(10);
    expect(result.meta.lastNumeroReservado).toBe('009');
    expect(result.meta.updatedAt).toBe('2026-07-14T00:00:00.000Z');
  });

  it('reinicia de 001 quando nao existe meta anterior', () => {
    const result = reservarNumerosCotacao(null, 1);

    expect(result.numeros).toEqual(['001']);
    expect(result.meta.nextNumero).toBe(2);
  });
});
