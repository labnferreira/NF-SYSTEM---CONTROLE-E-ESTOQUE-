import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  listarFaturamentosPrefeituras,
  salvarTodosFaturamentosPrefeituras,
  atualizarStatusFaturamentoPrefeitura,
  atualizarFaturamentoPrefeitura,
  obterPrefeiturasCadastradas,
  obterPrefeiturasCadastradasRemoto,
  adicionarPrefeitura,
  obterSupabaseKeyItens,
  obterSupabaseKeyListaPrefeituras,
  STORAGE_KEY_FATURAMENTOS,
  STORAGE_KEY_PREFEITURAS,
  FATURAMENTO_PREFEITURAS_UPDATED_EVENT,
} from './prefeiturasFaturamentoApi';

describe('prefeiturasFaturamentoApi - Sincronização em Nuvem e Atualização de Status', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('gera as chaves de tenant do Supabase corretamente', () => {
    const keyItens = obterSupabaseKeyItens();
    const keyLista = obterSupabaseKeyListaPrefeituras();

    expect(keyItens).toContain('financeiro:faturamento_prefeituras:itens');
    expect(keyLista).toContain('financeiro:faturamento_prefeituras:lista');
  });

  it('salva faturamentos no localStorage e faz POST no Supabase kv_store_6f68749b com Prefer merge-duplicates', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify([{ success: true }]), { status: 200 })
    );

    const itensTeste = [
      {
        id: 'pref-test-1',
        prefeitura: 'PM Teste',
        periodoInicial: '2026-01-01',
        periodoFinal: '2026-01-31',
        numeroNotaFiscal: '9999',
        dataEmissao: '2026-02-01',
        valorFaturamento: 1000,
        acrescimosOuParcelas: 0,
        valorTotal: 1000,
        valorPago: 0,
        valorPendente: 1000,
        vencimento: '2026-02-28',
        dataPagamento: '',
        status: 'PENDENTE',
        formaPagamento: 'PIX',
        fonteFinanceira: 'SICREDI',
      },
    ];

    await salvarTodosFaturamentosPrefeituras(itensTeste);

    // Garante persistência local
    const salvoLocal = JSON.parse(localStorage.getItem(STORAGE_KEY_FATURAMENTOS) || '[]');
    expect(salvoLocal).toHaveLength(1);
    expect(salvoLocal[0].numeroNotaFiscal).toBe('9999');

    // Garante envio ao Supabase
    expect(fetchSpy).toHaveBeenCalled();
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toContain('kv_store_6f68749b');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({
      Prefer: 'resolution=merge-duplicates',
      'Content-Type': 'application/json',
    });
  });

  it('atualiza o status de um lançamento para PAGO e sincroniza para outros usuários', async () => {
    const itensTeste = [
      {
        id: 'pref-status-1',
        prefeitura: 'PM Patos',
        periodoInicial: '2026-01-01',
        periodoFinal: '2026-01-31',
        numeroNotaFiscal: '1234',
        dataEmissao: '2026-02-01',
        valorFaturamento: 5000,
        acrescimosOuParcelas: 0,
        valorTotal: 5000,
        valorPago: 0,
        valorPendente: 5000,
        vencimento: '2026-02-15',
        dataPagamento: '',
        status: 'PENDENTE',
        formaPagamento: 'TRANSFERÊNCIA',
        fonteFinanceira: 'SICREDI',
      },
    ];
    localStorage.setItem(STORAGE_KEY_FATURAMENTOS, JSON.stringify(itensTeste));

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify([{ success: true }]), { status: 200 })
    );

    let eventoDisparado = false;
    window.addEventListener(FATURAMENTO_PREFEITURAS_UPDATED_EVENT, () => {
      eventoDisparado = true;
    });

    const atualizado = await atualizarStatusFaturamentoPrefeitura('pref-status-1', 'PAGO');

    expect(atualizado.status).toBe('PAGO');
    expect(atualizado.valorPago).toBe(5000);
    expect(atualizado.valorPendente).toBe(0);
    expect(atualizado.dataPagamento).toBeTruthy();

    // Verificação no storage local e no envio remoto
    const noStorage = JSON.parse(localStorage.getItem(STORAGE_KEY_FATURAMENTOS) || '[]');
    expect(noStorage[0].status).toBe('PAGO');
    expect(noStorage[0].valorPago).toBe(5000);
    expect(fetchSpy).toHaveBeenCalled();
    expect(eventoDisparado).toBe(true);
  });

  it('respeita o status explícito fornecido em atualizarFaturamentoPrefeitura quando informações de pagamento estiverem completas', async () => {
    const itensTeste = [
      {
        id: 'pref-edit-1',
        prefeitura: 'PM Sousa',
        periodoInicial: '2026-01-01',
        periodoFinal: '2026-01-31',
        numeroNotaFiscal: '5555',
        dataEmissao: '2026-02-01',
        valorFaturamento: 2000,
        acrescimosOuParcelas: 0,
        valorTotal: 2000,
        valorPago: 1000,
        valorPendente: 1000,
        vencimento: '2026-01-10', // vencimento passado
        dataPagamento: '',
        status: 'PENDENTE',
        formaPagamento: 'BOLETO',
        fonteFinanceira: 'INTER',
      },
    ];
    localStorage.setItem(STORAGE_KEY_FATURAMENTOS, JSON.stringify(itensTeste));

    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () => new Response(JSON.stringify([{ success: true }]), { status: 200 })
    );

    // Se tentar marcar como PAGO sem data de pagamento, deve lançar erro
    await expect(
      atualizarFaturamentoPrefeitura('pref-edit-1', {
        status: 'PAGO',
      })
    ).rejects.toThrow(/obrigatório informar a Data de Pagamento/i);

    // Com todas as informações fornecidas, deve salvar com sucesso
    const atualizado = await atualizarFaturamentoPrefeitura('pref-edit-1', {
      status: 'PAGO',
      valorPago: 2000,
      dataPagamento: '2026-01-08',
      formaPagamento: 'PIX',
      fonteFinanceira: 'SICREDI',
    });

    expect(atualizado.status).toBe('PAGO');
    expect(atualizado.dataPagamento).toBe('2026-01-08');
    expect(atualizado.formaPagamento).toBe('PIX');
    expect(atualizado.fonteFinanceira).toBe('SICREDI');
  });

  it('carrega dados do Supabase se existirem na nuvem e atualiza o cache local', async () => {
    const itensRemotos = [
      {
        id: 'pref-remoto-100',
        prefeitura: 'PM Nuvem',
        periodoInicial: '2026-03-01',
        periodoFinal: '2026-03-31',
        numeroNotaFiscal: '7777',
        dataEmissao: '2026-04-01',
        valorFaturamento: 8000,
        acrescimosOuParcelas: 0,
        valorTotal: 8000,
        valorPago: 8000,
        valorPendente: 0,
        vencimento: '2026-04-20',
        dataPagamento: '2026-04-18',
        status: 'PAGO',
        formaPagamento: 'PIX',
        fonteFinanceira: 'SICREDI',
      },
    ];

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify([{ value: itensRemotos }]), { status: 200 })
    );

    const faturamentos = await listarFaturamentosPrefeituras();

    expect(faturamentos).toHaveLength(1);
    expect(faturamentos[0].id).toBe('pref-remoto-100');
    expect(faturamentos[0].prefeitura).toBe('PM Nuvem');

    // Confirma que o cache local foi atualizado com o dado da nuvem
    const cache = JSON.parse(localStorage.getItem(STORAGE_KEY_FATURAMENTOS) || '[]');
    expect(cache[0].id).toBe('pref-remoto-100');
  });
});
