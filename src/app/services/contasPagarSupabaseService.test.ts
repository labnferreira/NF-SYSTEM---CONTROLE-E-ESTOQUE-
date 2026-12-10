import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  obterEscopoMatrizTenant,
  salvarContaPagarNoSupabase,
  salvarContaPagarNoSupabaseComStatus,
  salvarLoteContasPagarNoSupabase,
  sanitizarPathStorage,
  liquidarContaPagarNoSupabase,
  carregarContasPagarDoSupabase,
  excluirContaPagarDoSupabase,
  baixarBackupLocalContas,
  sincronizarComprovanteComDespesas,
  sincronizarTodasContasPagasComDespesas,
  resetarContasPagarDoSistema,
  arquivarNoCofrePermanenteBd,
  obterDoCofrePermanenteBd,
  listarCofrePermanenteBd,
  restaurarContasPagasDoCofrePermanente,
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
      unidadeId: 'u-matriz',
      unidadeNome: 'Matriz',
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
      unidadeId: 'u-matriz',
      unidadeNome: 'Matriz',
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
      unidadeId: 'u-matriz',
      unidadeNome: 'Matriz',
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
      unidadeId: 'u-matriz',
      unidadeNome: 'Matriz',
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
      unidadeId: 'u-matriz',
      unidadeNome: 'Matriz',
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

  it('reseta completamente os dados transitórios de contas a pagar preservando o cofre', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [],
    });

    const res = await resetarContasPagarDoSistema();
    expect(res).toBe(true);

    const lista = await carregarContasPagarDoSupabase();
    expect(lista).toHaveLength(0);
  });

  it('arquiva documento no cofre permanente do banco de dados e recupera com integridade', async () => {
    const fakeDataUrl = 'data:application/pdf;base64,JVBERi0xLjQKJVRlc3RlIERvY3VtZW50bw==';

    global.fetch = vi.fn().mockImplementation(async (url: any, opts?: any) => {
      if (opts?.method === 'POST') {
        return { ok: true, json: async () => ({ status: 'success' }) };
      }
      return {
        ok: true,
        json: async () => [
          {
            value: {
              key: 'financeiro:cofre_arquivos_permanentes:cp-cofre-1:comprovante',
              contaId: 'cp-cofre-1',
              tipo: 'comprovante',
              nomeArquivo: 'comprovante_energia.pdf',
              tipoMime: 'application/pdf',
              tamanhoBytes: 1500,
              conteudoDataUrl: fakeDataUrl,
              unidadeNome: 'Matriz',
              tipoConta: 'Energia',
              valor: 350.0,
              valorPago: 350.0,
              dataPagamento: '2026-11-18',
              arquivadoEm: '2026-11-18T10:00:00Z',
              protegido: true,
            },
          },
        ],
      };
    });

    const arquivado = await arquivarNoCofrePermanenteBd(
      {
        contaId: 'cp-cofre-1',
        tipo: 'comprovante',
        nomeArquivo: 'comprovante_energia.pdf',
        unidadeNome: 'Matriz',
        tipoConta: 'Energia',
        valor: 350.0,
        valorPago: 350.0,
        dataPagamento: '2026-11-18',
      },
      fakeDataUrl
    );

    expect(arquivado).not.toBeNull();
    expect(arquivado?.protegido).toBe(true);
    expect(arquivado?.conteudoDataUrl).toBe(fakeDataUrl);

    const recuperado = await obterDoCofrePermanenteBd('cp-cofre-1', 'comprovante');
    expect(recuperado).not.toBeNull();
    expect(recuperado?.contaId).toBe('cp-cofre-1');
    expect(recuperado?.conteudoDataUrl).toBe(fakeDataUrl);
  });

  it('restaura contas pagas e comprovantes a partir do cofre permanente no BD', async () => {
    global.fetch = vi.fn().mockImplementation(async (url: any) => {
      return {
        ok: true,
        json: async () => [
          {
            value: [
              {
                key: 'financeiro:cofre_arquivos_permanentes:cp-recup-1:comprovante',
                contaId: 'cp-recup-1',
                tipo: 'comprovante',
                nomeArquivo: 'comprovante_recup.pdf',
                tipoMime: 'application/pdf',
                tamanhoBytes: 2500,
                unidadeNome: 'Matriz',
                tipoConta: 'Aluguel',
                valor: 1500.0,
                valorPago: 1500.0,
                dataPagamento: '2026-11-15',
                arquivadoEm: '2026-11-15T12:00:00Z',
                protegido: true,
              },
            ],
          },
        ],
      };
    });

    const resultado = await restaurarContasPagasDoCofrePermanente();
    expect(resultado.totalRestauradas).toBeGreaterThanOrEqual(1);
    expect(resultado.contas.some((c) => c.id === 'cp-recup-1')).toBe(true);
  });

  it('sanitiza o caminho do Storage preservando barras de pasta e removendo acentos/vírgulas', () => {
    expect(
      sanitizarPathStorage('contas_pagar/deposito/2027/01/01.07 - ENERGIA ELÉTRICA - 2784,60.pdf')
    ).toBe('contas_pagar/deposito/2027/01/01.07_-_ENERGIA_ELETRICA_-_2784_60.pdf');
  });

  it('salva conta nova apenas no tenant principal (sem replicar 5x nem mandar DELETE inútil) e faz retry em falha transitória', async () => {
    let tentativasPost = 0;
    const fetchMock = vi.fn().mockImplementation(async (_url: any, opts?: any) => {
      if (opts?.method === 'POST') {
        tentativasPost += 1;
        if (tentativasPost === 1) {
          return { ok: false, status: 522, json: async () => ({}) };
        }
        return { ok: true, status: 201, json: async () => ({}) };
      }
      return { ok: true, status: 200, json: async () => [] };
    });
    global.fetch = fetchMock as any;

    const conta: ContaPagarItem = {
      id: 'cp-retry-1',
      matrizId: '8188',
      unidadeId: 'u-matriz',
      unidadeNome: 'Matriz',
      tipoConta: 'Energia',
      mesCompetencia: '01',
      anoCompetencia: '2027',
      dataVencimento: '2027-01-07',
      dataEmissao: '2026-12-10',
      valor: 320,
      status: 'PENDENTE',
      arquivoConta: { nome: '01.07 - ENERGIA.pdf', url: '#' },
      createdAt: '2026-12-10T10:00:00Z',
      updatedAt: '2026-12-10T10:00:00Z',
    };

    const res = await salvarContaPagarNoSupabaseComStatus(conta);
    expect(res.salvoNaNuvem).toBe(true);
    expect(tentativasPost).toBe(2);
    // Nenhum DELETE de tombstone deve ser enviado para conta nova
    expect(fetchMock.mock.calls.some((c) => c[1]?.method === 'DELETE')).toBe(false);
  });

  it('processa lote com concorrência limitada (máx 2) e reporta falhas reais da nuvem sem engolir erros', async () => {
    let ativos = 0;
    let picoAtivos = 0;

    global.fetch = vi.fn().mockImplementation(async (_url: any, opts?: any) => {
      if (opts?.method === 'POST') {
        ativos += 1;
        picoAtivos = Math.max(picoAtivos, ativos);
        await new Promise((r) => setTimeout(r, 15));
        ativos -= 1;
        const body = JSON.parse(String(opts.body || '{}'));
        if (String(body.key || '').includes('cp-lote-falha')) {
          return { ok: false, status: 522, json: async () => ({}) };
        }
        return { ok: true, status: 201, json: async () => ({}) };
      }
      return { ok: true, status: 200, json: async () => [] };
    }) as any;

    const criar = (id: string): ContaPagarItem => ({
      id,
      matrizId: '8188',
      unidadeId: 'u-matriz',
      unidadeNome: 'Matriz',
      tipoConta: 'Fornecedores',
      mesCompetencia: '01',
      anoCompetencia: '2027',
      dataVencimento: '2027-01-10',
      valor: 100,
      status: 'PENDENTE',
      arquivoConta: { nome: `${id}.pdf`, url: '#' },
      createdAt: '2026-12-10T10:00:00Z',
      updatedAt: '2026-12-10T10:00:00Z',
    });

    const itens = [
      { conta: criar('cp-lote-1') },
      { conta: criar('cp-lote-2') },
      { conta: criar('cp-lote-falha') },
      { conta: criar('cp-lote-4') },
      { conta: criar('cp-lote-5') },
    ];

    const res = await salvarLoteContasPagarNoSupabase(itens, { concorrencia: 2 });
    expect(picoAtivos).toBeLessThanOrEqual(2);
    expect(res.total).toBe(5);
    expect(res.salvasNuvem).toBe(4);
    expect(res.falhas).toHaveLength(1);
    expect(res.falhas[0].conta.id).toBe('cp-lote-falha');
  });
});
