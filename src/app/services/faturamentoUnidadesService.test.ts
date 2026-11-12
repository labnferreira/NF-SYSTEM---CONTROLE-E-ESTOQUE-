import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as faturamentoService from './faturamentoUnidadesService';
import {
  obterFaturamentoDiarioUnidadesMes,
  salvarFaturamentoDiarioUnidadesMes,
  removerFaturamentoDiarioDia,
  limparFaturamentoDiarioMes,
  type FaturamentoDiarioUnidadeItem,
} from './faturamentoUnidadesService';

describe('faturamentoUnidadesService - Faturamento Diário', () => {
  beforeEach(async () => {
    localStorage.clear();
    await limparFaturamentoDiarioMes(2026, 8);
  });

  it('não falha a gravação (Central Worklab) quando o localStorage excede a cota', async () => {
    const original = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k.startsWith('financeiro_faturamento_diario_unidades_')) {
        const err = new Error(`Failed to execute 'setItem' on 'Storage': Setting the value of '${k}' exceeded the quota.`);
        err.name = 'QuotaExceededError';
        throw err;
      }
      return original.call(this, k, v);
    });
    try {
      const item: FaturamentoDiarioUnidadeItem = {
        id: 'fatdia_2026-08-11_matriz',
        ano: 2026,
        mes: 8,
        dia: 11,
        data: '2026-08-11',
        unidadeNome: 'Matriz',
        valorTotal: 2070.79,
        valorPix: 2070.79,
        valorDinheiro: 0,
        valorDebito: 0,
        valorCredito: 0,
      };
      await expect(
        salvarFaturamentoDiarioUnidadesMes(2026, 8, [item], 'Lote Worklab 8188')
      ).resolves.toBeTruthy();
      const lido = await obterFaturamentoDiarioUnidadesMes(2026, 8);
      expect(lido?.itens.some((i) => i.valorTotal === 2070.79)).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it('salva e recupera lançamentos diários para um determinado mês', async () => {
    const itensDia1: FaturamentoDiarioUnidadeItem[] = [
      {
        id: 'fatdia_2026-08-01_matriz',
        ano: 2026,
        mes: 8,
        dia: 1,
        data: '2026-08-01',
        unidadeNome: 'Matriz',
        valorTotal: 1500,
        valorPix: 800,
        valorDinheiro: 700,
        valorDebito: 0,
        valorCredito: 0,
        valorOutros: 0,
      },
      {
        id: 'fatdia_2026-08-01_patos',
        ano: 2026,
        mes: 8,
        dia: 1,
        data: '2026-08-01',
        unidadeNome: 'Patos',
        valorTotal: 900,
        valorPix: 500,
        valorDinheiro: 400,
        valorDebito: 0,
        valorCredito: 0,
        valorOutros: 0,
      },
    ];

    await salvarFaturamentoDiarioUnidadesMes(2026, 8, itensDia1, 'dia01.xlsx');

    const res = await obterFaturamentoDiarioUnidadesMes(2026, 8);
    expect(res).not.toBeNull();
    expect(res?.itens.length).toBe(2);
    expect(res?.itens[0].valorTotal).toBe(1500);

    // Salva dia 2 e garante que o dia 1 não seja perdido (mesclagem cumulativa)
    const itensDia2: FaturamentoDiarioUnidadeItem[] = [
      {
        id: 'fatdia_2026-08-02_matriz',
        ano: 2026,
        mes: 8,
        dia: 2,
        data: '2026-08-02',
        unidadeNome: 'Matriz',
        valorTotal: 2000,
        valorPix: 1500,
        valorDinheiro: 500,
        valorDebito: 0,
        valorCredito: 0,
        valorOutros: 0,
      },
    ];

    await salvarFaturamentoDiarioUnidadesMes(2026, 8, itensDia2, 'dia02.xlsx');

    const resMesclado = await obterFaturamentoDiarioUnidadesMes(2026, 8);
    expect(resMesclado?.itens.length).toBe(3); // 2 do dia 1 + 1 do dia 2

    // Remove apenas o dia 2 da Matriz
    await removerFaturamentoDiarioDia(2026, 8, 2, 'Matriz');

    const resAposRemover = await obterFaturamentoDiarioUnidadesMes(2026, 8);
    expect(resAposRemover?.itens.length).toBe(2);
    expect(resAposRemover?.itens.some((it) => it.dia === 2)).toBe(false);

    // Limpa todos os lançamentos diários do mês
    await limparFaturamentoDiarioMes(2026, 8);
    const resVazio = await obterFaturamentoDiarioUnidadesMes(2026, 8);
    expect(resVazio).toBeNull();
  });

  it('suporta faturamento diário com divisões distintas para a mesma unidade', async () => {
    const itensComDivisao: FaturamentoDiarioUnidadeItem[] = [
      {
        id: 'fatdia_2026-08-01_serra_negra_div1',
        ano: 2026,
        mes: 8,
        dia: 1,
        data: '2026-08-01',
        unidadeNome: 'Serra Negra',
        divisaoId: 'div-1',
        divisaoNome: 'Geral',
        divisaoIndex: 1,
        valorTotal: 1800,
        valorPix: 1000,
        valorDinheiro: 800,
        valorDebito: 0,
        valorCredito: 0,
        valorOutros: 0,
      },
      {
        id: 'fatdia_2026-08-01_serra_negra_div2',
        ano: 2026,
        mes: 8,
        dia: 1,
        data: '2026-08-01',
        unidadeNome: 'Serra Negra',
        divisaoId: 'div-2',
        divisaoNome: 'Atendente Leticia',
        divisaoIndex: 2,
        valorTotal: 450,
        valorPix: 450,
        valorDinheiro: 0,
        valorDebito: 0,
        valorCredito: 0,
        valorOutros: 0,
      },
    ];

    await salvarFaturamentoDiarioUnidadesMes(2026, 8, itensComDivisao, 'dia01_serra_negra.xlsx');

    const res = await obterFaturamentoDiarioUnidadesMes(2026, 8);
    expect(res).not.toBeNull();
    expect(res?.itens.length).toBe(2);

    const div1 = res?.itens.find((it) => it.divisaoId === 'div-1');
    const div2 = res?.itens.find((it) => it.divisaoId === 'div-2');

    expect(div1).toBeDefined();
    expect(div1?.valorTotal).toBe(1800);
    expect(div1?.divisaoNome).toBe('Geral');

    expect(div2).toBeDefined();
    expect(div2?.valorTotal).toBe(450);
    expect(div2?.divisaoNome).toBe('Atendente Leticia');
  });

  it('retorna escopos multiescopo incluindo aliases conhecidos para sincronização entre computadores', () => {
    const escopos = faturamentoService.obterEscoposMatrizFaturamento();
    expect(escopos).toContain('laboratorio-teste');
    expect(escopos).toContain('demo-matriz');
    expect(escopos).toContain('matriz-padrao');

    const persistencia = faturamentoService.obterEscoposAlvoPersistencia();
    expect(persistencia).toContain('laboratorio-teste');
    expect(persistencia).toContain('demo-matriz');
    expect(persistencia).toContain('matriz-padrao');
  });

  it('salva e recupera metas personalizadas das unidades no localStorage com suporte a nuvem', async () => {
    const metasTeste = {
      'matriz_2026_8': {
        unidadeNome: 'Matriz',
        ano: 2026,
        mes: 8,
        metaManual: 50000,
        pctAumentoManual: 10,
        diasUteisManual: 22,
      },
      'cacimba_de_areia_2026_8': {
        unidadeNome: 'Cacimba de Areia',
        ano: 2026,
        mes: 8,
        metaManual: 15000,
        pctAumentoManual: 5,
        diasUteisManual: 22,
      },
    };

    await faturamentoService.salvarMetasConfigUnidades(metasTeste);
    const carregadas = await faturamentoService.obterMetasConfigUnidades();

    expect(carregadas['matriz_2026_8']).toBeDefined();
    expect(carregadas['matriz_2026_8'].metaManual).toBe(50000);
    expect(carregadas['cacimba_de_areia_2026_8'].metaManual).toBe(15000);
  });

  it('impede que lançamentos de 30/10 fiquem salvos em outro mês (ex: Novembro) e garante roteamento para Outubro', async () => {
    const item30Out: FaturamentoDiarioUnidadeItem = {
      id: 'fatdia_2026-10-30_matriz',
      ano: 2026,
      mes: 10,
      dia: 30,
      data: '2026-10-30',
      unidadeNome: 'Matriz',
      valorTotal: 3450.50,
      valorPix: 2000,
      valorDinheiro: 1450.50,
      valorDebito: 0,
      valorCredito: 0,
      valorOutros: 0,
    };

    // Tenta salvar por engano chamando a função com mês 11 (Novembro)
    await salvarFaturamentoDiarioUnidadesMes(2026, 11, [item30Out]);

    // O mês de Novembro (11) não deve conter o lançamento de 30/10
    const envNovembro = await obterFaturamentoDiarioUnidadesMes(2026, 11);
    expect(envNovembro?.itens.some((it) => it.data === '2026-10-30')).toBeFalsy();

    // O mês de Outubro (10) deve ter recebido o lançamento no dia 30
    const envOutubro = await obterFaturamentoDiarioUnidadesMes(2026, 10);
    expect(envOutubro).not.toBeNull();
    const itemEncontrado = envOutubro?.itens.find((it) => it.data === '2026-10-30');
    expect(itemEncontrado).toBeDefined();
    expect(itemEncontrado?.valorTotal).toBe(3450.50);
    expect(itemEncontrado?.mes).toBe(10);
    expect(itemEncontrado?.dia).toBe(30);
  });

  it('garante que salvar metas, faturamento e configurações na nuvem nunca envia updated_at no payload do Supabase', async () => {
    const fetchBodies: any[] = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (init?.method === 'POST') {
        try {
          fetchBodies.push(JSON.parse(String(init.body)));
        } catch {}
      }
      return new Response(JSON.stringify([{ success: true }]), { status: 201 });
    });

    // 1. Salvar metas
    await faturamentoService.salvarMetasConfigUnidades({
      'serra_negra_2026_8': { pctAumentoManual: 0.2 },
    });

    // 2. Salvar faturamento mensal
    await faturamentoService.salvarFaturamentoUnidadesMes(2026, 8, [
      {
        id: 'fat-1',
        ano: 2026,
        mes: 8,
        unidadeNome: 'Serra Negra',
        valorTotal: 5000,
        valorDinheiro: 2000,
        valorPix: 3000,
        valorDebito: 0,
        valorCredito: 0,
      },
    ]);

    // 3. Salvar configuração de unidades
    await faturamentoService.salvarConfiguracaoUnidades({
      'serra negra': {
        unidadeNome: 'Serra Negra',
        temFaturamento: true,
        temMeta: true,
        visivelNoFaturamento: true,
      },
    });

    // 4. Salvar faturamento diário
    await faturamentoService.salvarFaturamentoDiarioUnidadesMes(2026, 8, [
      {
        id: 'fatdia-1',
        ano: 2026,
        mes: 8,
        dia: 1,
        data: '2026-08-01',
        unidadeNome: 'Serra Negra',
        valorTotal: 500,
        valorDinheiro: 200,
        valorPix: 300,
        valorDebito: 0,
        valorCredito: 0,
      },
    ]);

    expect(fetchBodies.length).toBeGreaterThan(0);
    for (const body of fetchBodies) {
      expect(body).toHaveProperty('key');
      expect(body).toHaveProperty('value');
      expect(body).not.toHaveProperty('updated_at');
    }

    fetchSpy.mockRestore();
  });

  it('PC 2 com cache desatualizado não desfaz a % alterada no PC 1 ao salvar outra meta', async () => {
    // Estado da nuvem: PC 1 acabou de mudar Serra Negra para 25%
    let nuvem: Record<string, any> = {
      'Serra Negra_2026_10': { unidadeNome: 'Serra Negra', pctAumentoManual: 0.25, metaManual: 45000 },
      'Matriz_2026_10': { unidadeNome: 'Matriz', pctAumentoManual: 0.05 },
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      if (init?.method === 'POST') {
        nuvem = JSON.parse(String(init.body)).value;
        return new Response('', { status: 201 });
      }
      return new Response(JSON.stringify([{ value: nuvem }]), { status: 200 });
    });

    // PC 2 ainda tem Serra Negra em 10% no cache e altera somente a Matriz
    const mapaDesatualizadoPc2 = {
      'Serra Negra_2026_10': { unidadeNome: 'Serra Negra', pctAumentoManual: 0.1, metaManual: 35000 },
      'Matriz_2026_10': { unidadeNome: 'Matriz', pctAumentoManual: 0.08 },
    };
    const resultado = await faturamentoService.salvarMetasConfigUnidades(mapaDesatualizadoPc2, ['Matriz_2026_10']);

    expect(nuvem['Serra Negra_2026_10'].pctAumentoManual).toBe(0.25);
    expect(nuvem['Serra Negra_2026_10'].metaManual).toBe(45000);
    expect(nuvem['Matriz_2026_10'].pctAumentoManual).toBe(0.08);
    expect(resultado['Serra Negra_2026_10'].pctAumentoManual).toBe(0.25);

    fetchSpy.mockRestore();
  });

  it('lança erro explícito quando a nuvem recusa a gravação das metas (não falha em silêncio)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(JSON.stringify({ code: 'PGRST204' }), { status: 400 })
    );

    await expect(
      faturamentoService.salvarMetasConfigUnidades({ 'Matriz_2026_10': { pctAumentoManual: 0.1 } })
    ).rejects.toThrow(/apenas neste computador/);

    fetchSpy.mockRestore();
  });

  it('ajustarFaturamentoTotalUnidadeMes substitui totalmente o faturamento anterior da unidade e não se soma', async () => {
    // 1. Grava dois lançamentos para a Matriz em Agosto/2026 (dia 5: 10.000, dia 10: 10.000 = total 20.000)
    const itensIniciais: FaturamentoDiarioUnidadeItem[] = [
      {
        id: 'fatdia-ini-1',
        ano: 2026,
        mes: 8,
        dia: 5,
        data: '2026-08-05',
        unidadeNome: 'Matriz',
        valorTotal: 10000,
        valorPix: 10000,
        valorDinheiro: 0,
        valorDebito: 0,
        valorCredito: 0,
      },
      {
        id: 'fatdia-ini-2',
        ano: 2026,
        mes: 8,
        dia: 10,
        data: '2026-08-10',
        unidadeNome: 'Matriz',
        valorTotal: 10000,
        valorPix: 5000,
        valorDinheiro: 5000,
        valorDebito: 0,
        valorCredito: 0,
      },
    ];
    await salvarFaturamentoDiarioUnidadesMes(2026, 8, itensIniciais, 'iniciais.xlsx');

    const antes = await obterFaturamentoDiarioUnidadesMes(2026, 8);
    const totalAntes = (antes?.itens || []).reduce((acc, it) => acc + it.valorTotal, 0);
    expect(totalAntes).toBe(20000);

    // 2. Chama ajustarFaturamentoTotalUnidadeMes para ajustar totalmente para R$ 35.000
    const { diarioEnvelope, mensalEnvelope } = await faturamentoService.ajustarFaturamentoTotalUnidadeMes(
      2026,
      8,
      'Matriz',
      35000
    );

    // 3. Verifica que o faturamento da Matriz foi totalmente substituído para 35.000 (e NÃO somado para 55.000!)
    const totalDepoisDiario = diarioEnvelope.itens
      .filter((it) => it.unidadeNome === 'Matriz')
      .reduce((acc, it) => acc + it.valorTotal, 0);
    expect(totalDepoisDiario).toBe(35000);

    const itemMensal = mensalEnvelope.itens.find((it) => it.unidadeNome === 'Matriz');
    expect(itemMensal?.valorTotal).toBe(35000);

    // 4. Confirma na persistência local
    const persistido = await obterFaturamentoDiarioUnidadesMes(2026, 8);
    const totalPersistido = (persistido?.itens || [])
      .filter((it) => it.unidadeNome === 'Matriz')
      .reduce((acc, it) => acc + it.valorTotal, 0);
    expect(totalPersistido).toBe(35000);
  });

  it('ao colocar mais de um caixa do mesmo dia, o mais novo substitui o mais antigo e não soma os valores', async () => {
    // 1. Grava o primeiro caixa do dia 15 (mais antigo) com R$ 500,00
    const caixaAntigo: FaturamentoDiarioUnidadeItem = {
      id: 'cx-antigo-dia-15',
      ano: 2026,
      mes: 8,
      dia: 15,
      data: '2026-08-15',
      unidadeNome: 'Matriz',
      valorTotal: 500,
      valorDinheiro: 200,
      valorPix: 300,
      valorDebito: 0,
      valorCredito: 0,
    };
    await salvarFaturamentoDiarioUnidadesMes(2026, 8, [caixaAntigo]);

    const resPrimeiro = await obterFaturamentoDiarioUnidadesMes(2026, 8);
    expect(resPrimeiro?.itens.length).toBe(1);
    expect(resPrimeiro?.itens[0].valorTotal).toBe(500);

    // 2. Coloca um segundo caixa no mesmo dia 15 com R$ 850,00
    const caixaNovo: FaturamentoDiarioUnidadeItem = {
      id: 'cx-novo-dia-15',
      ano: 2026,
      mes: 8,
      dia: 15,
      data: '2026-08-15',
      unidadeNome: 'Matriz',
      valorTotal: 850,
      valorDinheiro: 350,
      valorPix: 500,
      valorDebito: 0,
      valorCredito: 0,
    };
    await salvarFaturamentoDiarioUnidadesMes(2026, 8, [caixaNovo]);

    // 3. O novo caixa deve substituir o mais antigo, tomando o seu lugar (total = 850, NÃO 1350)
    const resSegundo = await obterFaturamentoDiarioUnidadesMes(2026, 8);
    const itensDia15 = (resSegundo?.itens || []).filter((it) => it.dia === 15);
    expect(itensDia15.length).toBe(1);
    expect(itensDia15[0].valorTotal).toBe(850);
    expect(itensDia15[0].valorPix).toBe(500);
    expect(itensDia15[0].valorDinheiro).toBe(350);
  });
});


