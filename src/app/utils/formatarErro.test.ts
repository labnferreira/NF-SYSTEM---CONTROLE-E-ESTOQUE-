import { describe, expect, it } from 'vitest';
import { formatarErro } from './formatarErro';

describe('formatarErro', () => {
  it('retorna mensagem amigável para Failed to fetch', () => {
    const err = new TypeError('Failed to fetch');
    expect(formatarErro(err)).toMatch(/não foi possível conectar ao servidor/i);
  });

  it('retorna message de Error', () => {
    expect(formatarErro(new Error('boom'))).toBe('boom');
  });

  it('retorna string literal', () => {
    expect(formatarErro('x')).toBe('x');
  });

  it('serializa objetos com message', () => {
    expect(formatarErro({ message: 'nope', code: '123' })).toContain('nope');
  });
});

