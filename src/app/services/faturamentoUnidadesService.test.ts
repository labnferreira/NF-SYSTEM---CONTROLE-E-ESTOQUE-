import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  isMesSobNovoModelo,
  obterFaturamentoUnidadesMes,
  salvarFaturamentoUnidadesMes,
  removerFaturamentoUnidadesMes,
  type FaturamentoUnidadeMesItem,
} from './faturamentoUnidadesService';

describe('faturamentoUnidadesService', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('determina corretamente o marco de corte em Agosto de 2026', () => {
    // Meses anteriores (devem permanecer sob o modelo antigo de caixas diários)
    expect(isMesSobNovoModelo(2025, 12)).toBe(false);
    expect(isMesSobNovoModelo(2026, 1)).toBe(false);
    expect(isMesSobNovoModelo(2026, 7)).toBe(false);

    // A partir de Agosto de 2026 (novo modelo de importação de planilha mensal)
    expect(isMesSobNovoModelo(2026, 8)).toBe(true);
    expect(isMesSobNovoModelo(2026, 9)).toBe(true);
    expect(isMesSobNovoModelo(2026, 12)).toBe(true);
    expect(isMesSobNovoModelo(2027, 1)).toBe(true);
  });

  it('salva e recupera dados de faturamento do mês no cache local e Supabase', async () => {
    const itensMock: FaturamentoUnidadeMesItem[] = [
      {
        id: 'fat_2026_08_patos',
        ano: 2026,
        mes: 8,
        unidadeNome: 'UNIDADE PATOS',
        valorTotal: 50000,
        valorDinheiro: 5000,
        valorPix: 25000,
        valorDebito: 10000,
        valorCredito: 10000,
        valorOutros: 0,
      },
    ];

    // Mock fetch para o Supabase
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ value: { ano: 2026, mes: 8, itens: itensMock } }],
    } as any);

    const salvo = await salvarFaturamentoUnidadesMes(2026, 8, itensMock, 'fechamento_agosto.xlsx');
    expect(salvo.itens).toHaveLength(1);
    expect(salvo.itens[0].valorTotal).toBe(50000);
    expect(salvo.nomeArquivoOrigem).toBe('fechamento_agosto.xlsx');

    const recuperado = await obterFaturamentoUnidadesMes(2026, 8);
    expect(recuperado).not.toBeNull();
    expect(recuperado?.itens[0].unidadeNome).toBe('UNIDADE PATOS');
    expect(recuperado?.itens[0].valorPix).toBe(25000);
  });

  it('remove dados de faturamento do mês ao resetar', async () => {
    const itensMock: FaturamentoUnidadeMesItem[] = [
      {
        id: 'fat_2026_08_matriz',
        ano: 2026,
        mes: 8,
        unidadeNome: 'UNIDADE MATRIZ',
        valorTotal: 80000,
        valorDinheiro: 10000,
        valorPix: 40000,
        valorDebito: 15000,
        valorCredito: 15000,
      },
    ];

    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => [] } as any);

    await salvarFaturamentoUnidadesMes(2026, 8, itensMock);
    await removerFaturamentoUnidadesMes(2026, 8);

    expect(localStorage.getItem('financeiro_faturamento_unidades_2026_08')).toBeNull();
  });
});
