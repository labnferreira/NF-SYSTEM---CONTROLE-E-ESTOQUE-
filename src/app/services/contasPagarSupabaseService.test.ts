import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  obterEscopoMatrizTenant,
  salvarContaPagarNoSupabase,
  liquidarContaPagarNoSupabase,
  carregarContasPagarDoSupabase,
  excluirContaPagarDoSupabase,
  baixarBackupLocalContas,
  sincronizarComprovanteComDespesas,
  sincronizarTodasContasPagasComDespesas,
} from './contasPagarSupabaseService';
import { ContaPagarItem } from '../types/contasPagar';

describe('contasPagarSupabaseService', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('retorna o escopo do tenant da matriz', () => {
    const tenant = obterEscopoMatrizTenant();
    expect(typeof tenant).toBe('string');
    expect(tenant.length).toBeGreaterThan(0);
  });

  it('salva uma nova conta a pagar e persiste localmente e na nuvem', async () => {
    const novaConta: ContaPagarItem = {
      id: 'cp-teste-1',
      matrizId: 'matriz-teste',
      unidadeId: 'u-patos',
      unidadeNome: 'UNIDADE PATOS',
      tipoConta: 'Energia Elétrica',
      mesCompetencia: '09',
      anoCompetencia: '2026',
      dataVencimento: '2026-09-15',
      dataEmissao: '2026-09-01',
      valor: 450.5,
      status: 'PENDENTE',
      arquivoConta: {
        nome: 'conta_luz.pdf',
        url: '#',
        pathOneDrive: 'Depósito para pagamento/09 - Setembro/conta_luz.pdf',
        tamanhoBytes: 120000,
      },
      createdAt: '2026-09-03T10:00:00Z',
      updatedAt: '2026-09-03T10:00:00Z',
    };

    // Mock do fetch para o Supabase REST (POST salva, GET retorna o registro)
    global.fetch = vi.fn().mockImplementation(async (url: any, opts?: any) => {
      if (opts?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({ status: 'success' }),
        };
      }
      if (String(url).includes('contas_pagar_excluidos')) {
        return {
          ok: true,
          json: async () => [],
        };
      }
      return {
        ok: true,
        json: async () => [{ value: novaConta }],
      };
    });

    const salva = await salvarContaPagarNoSupabase(novaConta);
    expect(salva.id).toBe('cp-teste-1');
    expect(salva.valor).toBe(450.5);

    const lista = await carregarContasPagarDoSupabase();
    expect(lista.some((c) => c.id === 'cp-teste-1')).toBe(true);
  });

  it('liquida uma conta a pagar e atualiza para PAGO com comprovante', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'success' }),
    });

    const novaConta: ContaPagarItem = {
      id: 'cp-teste-2',
      matrizId: 'matriz-teste',
      unidadeId: 'u-patos',
      unidadeNome: 'UNIDADE PATOS',
      tipoConta: 'Água',
      mesCompetencia: '09',
      anoCompetencia: '2026',
      dataVencimento: '2026-09-10',
      dataEmissao: '2026-09-01',
      valor: 80.0,
      status: 'PENDENTE',
      arquivoConta: {
        nome: 'conta_agua.pdf',
        url: '#',
        pathOneDrive: 'Depósito para pagamento/09 - Setembro/conta_agua.pdf',
        tamanhoBytes: 85000,
      },
      createdAt: '2026-09-03T10:00:00Z',
      updatedAt: '2026-09-03T10:00:00Z',
    };

    await salvarContaPagarNoSupabase(novaConta);

    const liquidada = await liquidarContaPagarNoSupabase({
      contaId: 'cp-teste-2',
      dataPagamento: '2026-09-05',
      valorPago: 80.0,
      formaPagamento: 'PIX',
      comprovanteNome: 'comprovante_pix_agua.pdf',
    });

    expect(liquidada.status).toBe('PAGO');
    expect(liquidada.dataPagamento).toBe('2026-09-05');
    expect(liquidada.arquivoComprovante?.nome).toBeDefined();
  });

  it('exclui uma conta a pagar localmente e da nuvem', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'success' }),
    });

    const conta: ContaPagarItem = {
      id: 'cp-teste-del',
      matrizId: 'matriz-teste',
      unidadeId: 'u-patos',
      unidadeNome: 'UNIDADE PATOS',
      tipoConta: 'Internet',
      mesCompetencia: '09',
      anoCompetencia: '2026',
      dataVencimento: '2026-09-20',
      dataEmissao: '2026-09-01',
      valor: 150.0,
      status: 'PENDENTE',
      arquivoConta: {
        nome: 'internet.pdf',
        url: '#',
        tamanhoBytes: 50000,
      },
      createdAt: '2026-09-03T10:00:00Z',
      updatedAt: '2026-09-03T10:00:00Z',
    };

    await salvarContaPagarNoSupabase(conta);
    await excluirContaPagarDoSupabase('cp-teste-del');

    const lista = await carregarContasPagarDoSupabase();
    expect(lista.some((c) => c.id === 'cp-teste-del')).toBe(false);
  });

  it('gera backup local sem erros', () => {
    // Mock para window.URL e document.createElement('a')
    const createObjectUrlMock = vi.fn().mockReturnValue('blob:mock-url');
    const revokeObjectUrlMock = vi.fn();
    window.URL.createObjectURL = createObjectUrlMock;
    window.URL.revokeObjectURL = revokeObjectUrlMock;

    const appendSpy = vi.spyOn(document.body, 'appendChild');
    const removeSpy = vi.spyOn(document.body, 'removeChild');

    baixarBackupLocalContas([]);

    expect(createObjectUrlMock).toHaveBeenCalled();
    expect(appendSpy).toHaveBeenCalled();
    expect(removeSpy).toHaveBeenCalled();
  });

  it('sincroniza comprovante de conta paga criando a despesa correspondente', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: 999, status: 'success' }),
    });

    const contaPaga: ContaPagarItem = {
      id: 'cp-teste-pago',
      matrizId: 'matriz-teste',
      unidadeId: 'u-patos',
      unidadeNome: 'UNIDADE PATOS',
      tipoConta: 'Energia Elétrica',
      mesCompetencia: '09',
      anoCompetencia: '2026',
      dataVencimento: '2026-09-10',
      dataPagamento: '2026-09-08',
      valor: 350.0,
      valorPago: 350.0,
      formaPagamento: 'PIX',
      status: 'PAGO',
      arquivoConta: {
        nome: 'conta.pdf',
        url: '#',
      },
      arquivoComprovante: {
        nome: '08.09 - ENERGIA - MATRIZ - 350,00.pdf',
        url: '#',
      },
      createdAt: '2026-09-03T10:00:00Z',
      updatedAt: '2026-09-03T10:00:00Z',
    };

    const res = await sincronizarComprovanteComDespesas(contaPaga);
    expect(res.ok).toBe(true);
    expect(res.despesaId).toBeDefined();
  });

  it('sincroniza todas as contas pagas que possuem comprovante', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: 1001, status: 'success' }),
    });

    const contaPaga: ContaPagarItem = {
      id: 'cp-teste-todas',
      matrizId: 'matriz-teste',
      unidadeId: 'u-patos',
      unidadeNome: 'UNIDADE PATOS',
      tipoConta: 'Energia',
      mesCompetencia: '09',
      anoCompetencia: '2026',
      dataVencimento: '2026-09-10',
      dataPagamento: '2026-09-08',
      valor: 200.0,
      valorPago: 200.0,
      status: 'PAGO',
      arquivoConta: { nome: 'conta.pdf', url: '#' },
      arquivoComprovante: { nome: 'comprovante.pdf', url: '#' },
      createdAt: '2026-09-03T10:00:00Z',
      updatedAt: '2026-09-03T10:00:00Z',
    };

    await salvarContaPagarNoSupabase(contaPaga);
    const resultado = await sincronizarTodasContasPagasComDespesas();
    expect(resultado.totalPagas).toBeGreaterThanOrEqual(1);
    expect(resultado.sincronizadas).toBeGreaterThanOrEqual(1);
  });
});
