import { describe, it, expect, beforeEach } from 'vitest';
import {
  salvarArquivoIndexedDb,
  obterArquivoIndexedDb,
  obterUrlArquivoIndexedDb,
  removerArquivosIndexedDb,
  hidratarUrlsContasComIndexedDb,
} from './contasPagarIndexedDb';
import { ContaPagarItem } from '../types/contasPagar';

describe('contasPagarIndexedDb', () => {
  it('exporta funções essenciais de persistência', () => {
    expect(typeof salvarArquivoIndexedDb).toBe('function');
    expect(typeof obterArquivoIndexedDb).toBe('function');
    expect(typeof obterUrlArquivoIndexedDb).toBe('function');
    expect(typeof removerArquivosIndexedDb).toBe('function');
    expect(typeof hidratarUrlsContasComIndexedDb).toBe('function');
  });

  it('hidratarUrlsContasComIndexedDb lida com array vazio ou nulo sem lançar exceção', async () => {
    const res = await hidratarUrlsContasComIndexedDb([]);
    expect(res).toEqual([]);
  });

  it('mantém URLs remotas já válidas intactas durante a hidratação', async () => {
    const contasMock: ContaPagarItem[] = [
      {
        id: 'cp-1',
        matrizId: 'matriz-padrao',
        unidadeId: 'u-condado',
        unidadeNome: 'Condado',
        tipoConta: 'CAGEPA',
        mesCompetencia: '11',
        anoCompetencia: '2026',
        dataVencimento: '2026-11-13',
        valor: 233.33,
        status: 'PENDENTE',
        arquivoConta: {
          nome: '11.13 - CAGEPA - CONDADO - 233,33.pdf',
          url: 'https://test.supabase.co/storage/v1/object/public/doc.pdf',
          tamanhoBytes: 50000,
        },
        createdAt: '2026-11-01',
        updatedAt: '2026-11-01',
      },
    ];

    const hidratadas = await hidratarUrlsContasComIndexedDb(contasMock);
    expect(hidratadas[0].arquivoConta.url).toBe('https://test.supabase.co/storage/v1/object/public/doc.pdf');
  });
});

