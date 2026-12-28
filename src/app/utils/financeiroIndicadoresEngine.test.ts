import { describe, expect, it } from 'vitest';
import {
  calcularDashboardFinanceiro,
  classificarNaturezaDespesa,
  criarConfigPadraoDashboard,
} from './financeiroIndicadoresEngine';
import type { DashboardDadosBrutos, DashboardFiltros } from '../types/financeiroDashboard';

const filtrosBase: DashboardFiltros = {
  dataInicio: '2026-12-01',
  dataFim: '2026-12-31',
  unidade: 'TODAS',
  regime: 'competencia',
  canal: 'TODOS',
};

const criarDadosMock = (): DashboardDadosBrutos => {
  const config = criarConfigPadraoDashboard();
  config.parametros = {
    saldoCaixaBancos: 50000,
    ativoCirculanteOutros: 0,
    passivoCirculanteOutros: 0,
    investimentoTotal: 200000,
    patrimonioLiquido: 150000,
    aliquotaImpostoPadraoPct: 0,
    depreciacaoAmortizacaoMensal: 0,
  };
  config.classificacaoPorTipo = {
    'Aluguel': 'fixo',
    'Insumos': 'variavel',
    'Impostos': 'imposto',
    'Juros': 'juros',
    'Depreciação': 'depreciacao_amortizacao',
  };
  config.projetosRoi = [
    {
      id: 'roi-1',
      nome: 'Equipamento Hematologia',
      categoria: 'Equipamento',
      unidadeNome: 'Matriz',
      valorInvestido: 10000,
      retornoAcumulado: 15000,
      dataInicio: '2026-10-01',
      status: 'ativo',
      createdAt: '2026-10-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
  ];

  return {
    despesas: [
      { id: 1, tipo: 'Insumos', unidade: 'Matriz', valor: 40000, competencia: '2026-12-01', data_pagamento: '2026-12-05' },
      { id: 2, tipo: 'Aluguel', unidade: 'Matriz', valor: 20000, competencia: '2026-12-01', data_pagamento: '2026-12-10' },
      { id: 3, tipo: 'Impostos', unidade: 'Matriz', valor: 5000, competencia: '2026-12-01', data_pagamento: '2026-12-20' },
      { id: 4, tipo: 'Depreciação', unidade: 'Matriz', valor: 2000, competencia: '2026-12-01' },
      { id: 5, tipo: 'Juros', unidade: 'Matriz', valor: 3000, competencia: '2026-12-01', data_pagamento: '2026-12-15' },
    ],
    catalogos: { custo: [], fonte_financeira: [], unidade: ['Matriz'], tipo: [], forma_pagamento: [] },
    caixas: [
      {
        id: 'cx-1',
        unidadeNome: 'Matriz',
        dataCaixa: '2026-12-10',
        dataRecebimento: '2026-12-10',
        valorDinheiro: 10000,
        valorPix: 25000,
        valorDebito: 15000,
        valorCredito: 20000,
        valorOutros: 0,
        valorTotal: 70000,
        status: 'conferido',
        responsavel: 'Ana',
      },
    ],
    faturamentosPrefeituras: [
      {
        id: 'pref-1',
        prefeitura: 'Patos',
        periodoInicial: '2026-12-01',
        periodoFinal: '2026-12-31',
        numeroNotaFiscal: '101',
        dataEmissao: '2026-12-15',
        valorFaturamento: 30000,
        acrescimosOuParcelas: 0,
        valorTotal: 30000,
        valorPago: 10000,
        valorPendente: 20000,
        vencimento: '2026-12-20',
        dataPagamento: '2026-12-18',
        status: 'PARCIAL',
        formaPagamento: 'TED',
        fonteFinanceira: 'Banco',
      },
    ],
    faturamentosPlanos: [],
    faturamentosOngs: [],
    contasPagar: [
      {
        id: 'cp-1',
        matrizId: 'm1',
        unidadeId: 'u1',
        unidadeNome: 'Matriz',
        tipoConta: 'Energia',
        mesCompetencia: '12',
        anoCompetencia: '2026',
        dataVencimento: '2027-01-10',
        valor: 30000,
        status: 'PENDENTE',
        arquivoConta: { nome: 'energia.pdf', url: '' },
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ],
    despesasPrevistas: [
      {
        id: 'dp-1',
        matrizId: 'm1',
        unidadeId: 'u1',
        unidadeNome: 'Matriz',
        descricao: 'Software Lab',
        status: 'PENDENTE',
        dataVencimentoPrevista: '2027-01-05',
        valorPrevisto: 10000,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ],
    produtosEstoque: [
      { id: 'p1', nome: 'Kit Reagente', qtdDisponivel: 100, valorUnitario: 200 },
    ],
    estoqueHistorico: [
      { type: 'movimentacao', movimento: 'saida', at: '2026-12-12T10:00:00Z', produtoId: 'p1', quantidade: 50 },
    ],
    unidadesDisponiveis: ['Matriz'],
    config,
  };
};

describe('financeiroIndicadoresEngine', () => {
  it('calcula todos os 15 indicadores + TPV corretamente no regime de competência', () => {
    const resultado = calcularDashboardFinanceiro(criarDadosMock(), filtrosBase);

    // 1. Faturamento = 70.000 (caixa) + 30.000 (prefeitura) = 100.000
    expect(resultado.faturamento).toBe(100000);

    // 2. Lucro Bruto = 100.000 - 40.000 = 60.000
    expect(resultado.lucroBruto).toBe(60000);

    // 5. Margem de Contribuição = 60%
    expect(resultado.margemContribuicao).toBeCloseTo(60, 2);

    // 3. Ponto de Equilíbrio = 20.000 / 0.60 = 33.333,33
    expect(resultado.pontoEquilibrio).toBeCloseTo(33333.33, 1);
    expect(resultado.faltaParaPontoEquilibrio).toBe(0);

    // 7. EBITDA = 100.000 - 40.000 - 20.000 - 5.000 = 35.000
    expect(resultado.ebitda).toBe(35000);

    // LAJIR = 35.000 - 2.000 (D&A) = 33.000; Lucro Líquido = 33.000 - 3.000 (Juros) = 30.000
    expect(resultado.lucroOperacional).toBe(33000);
    expect(resultado.lucroLiquido).toBe(30000);

    // 4 & 8. Margem de Lucro e Lucratividade = 30%
    expect(resultado.margemLucro).toBeCloseTo(30, 2);
    expect(resultado.lucratividade).toBeCloseTo(30, 2);

    // 9. Rentabilidade = 30.000 / 200.000 = 15%
    expect(resultado.rentabilidade).toBeCloseTo(15, 2);

    // 10. ROI = (15.000 - 10.000) / 10.000 = 50%
    expect(resultado.roiConsolidado).toBeCloseTo(50, 2);

    // 11. Ticket Médio = 100.000 / 2 lançamentos = 50.000
    expect(resultado.ticketMedio).toBe(50000);

    // 12. Giro de Estoque: Estoque = 100 * 200 = 20.000; Saída = 50 * 200 = 10.000 => 0.5x
    expect(resultado.valorEstoqueAtual).toBe(20000);
    expect(resultado.cmvPeriodo).toBe(10000);
    expect(resultado.giroEstoque).toBeCloseTo(0.5, 2);

    // 6. Liquidez Corrente: Ativo = 50.000 (caixa) + 20.000 (recebíveis pendentes) + 20.000 (estoque) = 90.000
    // Passivo = 30.000 (contas pagar) + 10.000 (despesas previstas) = 40.000 => 2.25
    expect(resultado.ativoCirculante).toBe(90000);
    expect(resultado.passivoCirculante).toBe(40000);
    expect(resultado.liquidezCorrente).toBeCloseTo(2.25, 2);
    expect(resultado.capitalGiro).toBe(50000);

    // 13. Custos Fixos & Variáveis
    expect(resultado.custosFixos).toBe(20000);
    expect(resultado.custosVariaveis).toBe(40000);
    expect(resultado.custosFixosPct).toBeCloseTo(20, 2);

    // 14. ROE = 30.000 / 150.000 = 20%
    expect(resultado.roe).toBeCloseTo(20, 2);

    // 15. Cobertura de Juros = 33.000 / 3.000 = 11x
    expect(resultado.indiceCoberturaJuros).toBeCloseTo(11, 2);

    // TPV = Pix 25k + Deb 15k + Cred 20k = 60.000
    expect(resultado.tpv.totalTpv).toBe(60000);
    expect(resultado.tpv.dinheiro).toBe(10000);
  });

  it('alterna corretamente para regime de caixa considerando apenas valores pagos/recebidos', () => {
    const resultado = calcularDashboardFinanceiro(criarDadosMock(), {
      ...filtrosBase,
      regime: 'caixa',
    });

    // No regime de caixa: caixa = 70.000 + prefeitura pago = 10.000 => 80.000
    expect(resultado.faturamento).toBe(80000);
    // Depreciação não tem data_pagamento -> não entra como desembolso no caixa
    expect(resultado.depreciacaoAmortizacao).toBe(0);
  });

  it('classifica despesas por heurística automática quando não há mapeamento explícito', () => {
    const config = criarConfigPadraoDashboard();
    expect(classificarNaturezaDespesa({ id: 1, tipo: 'Aluguel Unidade' }, config).natureza).toBe('fixo');
    expect(classificarNaturezaDespesa({ id: 2, tipo: 'Compra de Reagente' }, config).natureza).toBe('variavel');
    expect(classificarNaturezaDespesa({ id: 3, tipo: 'DAS Simples Nacional' }, config).natureza).toBe('imposto');
    expect(classificarNaturezaDespesa({ id: 4, tipo: 'Juros Bancários' }, config).natureza).toBe('juros');
  });

  it('respeita o campo custo Fixo/Variável de cada despesa individualmente mesmo com o mesmo tipo', () => {
    const config = criarConfigPadraoDashboard();
    const despesaFixa = { id: 10, tipo: 'Energia / Apoio', custo: 'Fixo', valor: 1000 };
    const despesaVariavel = { id: 11, tipo: 'Energia / Apoio', custo: 'Variável', valor: 2500 };

    expect(classificarNaturezaDespesa(despesaFixa, config)).toEqual({ natureza: 'fixo', explicita: true });
    expect(classificarNaturezaDespesa(despesaVariavel, config)).toEqual({ natureza: 'variavel', explicita: true });

    // Override individual por despesa.id sobrepõe apenas aquele lançamento
    config.classificacaoPorDespesaId = { '10': 'juros' };
    expect(classificarNaturezaDespesa(despesaFixa, config)).toEqual({ natureza: 'juros', explicita: true });
    expect(classificarNaturezaDespesa(despesaVariavel, config)).toEqual({ natureza: 'variavel', explicita: true });
  });

  it('lida com base vazia sem divisões por zero ou NaN', () => {
    const vazio: DashboardDadosBrutos = {
      despesas: [],
      catalogos: { custo: [], fonte_financeira: [], unidade: [], tipo: [], forma_pagamento: [] },
      caixas: [],
      faturamentosPrefeituras: [],
      faturamentosPlanos: [],
      faturamentosOngs: [],
      contasPagar: [],
      despesasPrevistas: [],
      produtosEstoque: [],
      estoqueHistorico: [],
      unidadesDisponiveis: ['Matriz'],
      config: criarConfigPadraoDashboard(),
    };

    const resultado = calcularDashboardFinanceiro(vazio, filtrosBase);
    expect(resultado.faturamento).toBe(0);
    expect(resultado.pontoEquilibrio).toBeNull();
    expect(resultado.liquidezCorrente).toBeNull();
    expect(resultado.roe).toBeNull();
    expect(resultado.rentabilidade).toBeNull();
    expect(resultado.roiConsolidado).toBeNull();
    expect(resultado.giroEstoque).toBeNull();
    expect(resultado.indiceCoberturaJuros).toBeNull();
  });

  it('não infla custosFixos com despesas sem classificação, aceita competência MM/YYYY e separa fixos explícitos de inferidos', () => {
    const base = criarDadosMock();
    base.despesas = [
      { id: 1, tipo: 'Aluguel', custo: 'Fixo', unidade: 'Matriz', valor: 10000, competencia: '01/2026' },
      { id: 2, tipo: 'Folha de pagamento', custo: '', unidade: 'Matriz', valor: 5000, competencia: '2026-02-01' },
      { id: 3, tipo: 'Despesa Eventual', custo: '', unidade: 'Matriz', valor: 2500, data_transacao: '2026-03-10' },
      { id: 4, tipo: 'Taxa Local', custo: 'Outros', unidade: 'Matriz', valor: 1500, competencia: '2026-04-01' },
    ];
    base.caixas = [];
    base.faturamentosPrefeituras = [];

    const res = calcularDashboardFinanceiro(base, {
      dataInicio: '2026-01-01',
      dataFim: '2026-12-31',
      unidade: 'TODAS',
      regime: 'competencia',
      canal: 'TODOS',
    });

    expect(res.custosFixosExplicitos).toBe(10000);
    expect(res.custosFixosInferidos).toBe(5000);
    expect(res.custosFixos).toBe(10000);
    expect(res.despesasInferidasTotal).toBe(5000);
    expect(res.despesasNaoClassificadas).toBe(4000);
    expect(res.dre.some((d) => d.chave === 'despesas_inferidas' && d.valor === -5000)).toBe(true);
    expect(res.dre.some((d) => d.chave === 'despesas_nao_classificadas' && d.valor === -4000)).toBe(true);
    expect(res.ebitda).toBe(-19000);
  });

  it('deduplica caixas, desconta valorSaida, respeita caixasExcluidos/Worklab e trata status pipe pendente', () => {
    const base = criarDadosMock();
    base.despesas = [];
    base.faturamentosPrefeituras = [];
    base.caixasExcluidos = [{ id: 'cx-excl', unidadeNome: 'Matriz', dataCaixa: '2026-12-10' }];
    base.caixas = [
      {
        id: 'cx-dup',
        unidadeNome: 'Matriz',
        dataCaixa: '2026-12-10',
        dataRecebimento: '2026-12-10',
        valorDinheiro: 1000,
        valorPix: 500,
        valorDebito: 0,
        valorCredito: 0,
        valorOutros: 0,
        valorSaida: 200,
        valorTotal: 0,
        status: 'sent|received|checked',
        responsavel: 'Ana',
      },
      {
        id: 'cx-dup',
        unidadeNome: 'Matriz',
        dataCaixa: '2026-12-10',
        dataRecebimento: '2026-12-10',
        valorDinheiro: 1000,
        valorPix: 500,
        valorDebito: 0,
        valorCredito: 0,
        valorOutros: 0,
        valorSaida: 200,
        valorTotal: 0,
        status: 'sent|received|checked',
        responsavel: 'Ana',
      },
      {
        id: 'cx-excl',
        unidadeNome: 'Matriz',
        dataCaixa: '2026-12-10',
        valorDinheiro: 9999,
        valorPix: 0,
        valorDebito: 0,
        valorCredito: 0,
        valorOutros: 0,
        valorTotal: 9999,
        status: 'conferido',
        responsavel: 'Bia',
      },
      {
        id: 'cx-worklab',
        unidadeNome: 'Matriz',
        dataCaixa: '2026-12-10',
        valorDinheiro: 8888,
        valorPix: 0,
        valorDebito: 0,
        valorCredito: 0,
        valorOutros: 0,
        valorTotal: 8888,
        status: 'conferido',
        responsavel: 'Central Worklab (8188)',
      },
      {
        id: 'cx-pend',
        unidadeNome: 'Matriz',
        dataCaixa: '2026-12-11',
        valorDinheiro: 400,
        valorPix: 0,
        valorDebito: 0,
        valorCredito: 0,
        valorOutros: 0,
        valorSaida: 50,
        valorTotal: 350,
        status: 'sent|not_received',
        responsavel: 'Carla',
      },
    ];

    const resComp = calcularDashboardFinanceiro(base, { ...filtrosBase, regime: 'competencia' });
    expect(resComp.faturamento).toBe(1650);
    expect(resComp.recebiveisPendentesTotal).toBe(350);

    const resCaixa = calcularDashboardFinanceiro(base, { ...filtrosBase, regime: 'caixa' });
    expect(resCaixa.faturamento).toBe(1300);
  });

  it('filtra faturamentos por vínculo de unidade e evita dupla contagem entre Contas a Pagar e Despesas Previstas CADASTRADO', () => {
    const base = criarDadosMock();
    base.despesas = [];
    base.caixas = [];
    base.vinculosPrefeituras = { 'Patos': 'Condado', 'Taperoá': 'Taperoá' };
    base.vinculosOngs = { 'ONG Vida': 'Condado' };
    base.faturamentosPrefeituras = [
      {
        id: 'p1',
        prefeitura: 'Patos',
        periodoInicial: '2026-12-01',
        periodoFinal: '2026-12-31',
        numeroNotaFiscal: '1',
        dataEmissao: '2026-12-10',
        valorFaturamento: 5000,
        acrescimosOuParcelas: 0,
        valorTotal: 0,
        valorPago: 0,
        valorPendente: 5000,
        vencimento: '15/01/2026',
        dataPagamento: '',
        status: 'PENDENTE',
        formaPagamento: 'TED',
        fonteFinanceira: 'Banco',
      },
      {
        id: 'p2',
        prefeitura: 'Taperoá',
        periodoInicial: '2026-12-01',
        periodoFinal: '2026-12-31',
        numeroNotaFiscal: '2',
        dataEmissao: '2026-12-10',
        valorFaturamento: 8000,
        acrescimosOuParcelas: 0,
        valorTotal: 8000,
        valorPago: 0,
        valorPendente: 8000,
        vencimento: '2027-02-01',
        dataPagamento: '',
        status: 'PENDENTE',
        formaPagamento: 'TED',
        fonteFinanceira: 'Banco',
      },
    ];
    base.faturamentosOngs = [
      {
        id: 'o1',
        ong: 'ONG Vida',
        periodoInicial: '2026-12-01',
        periodoFinal: '2026-12-31',
        numeroNotaFiscal: '3',
        dataEmissao: '2026-12-12',
        valorFaturamento: 2000,
        acrescimosOuParcelas: 0,
        valorTotal: 2000,
        valorPago: 0,
        valorPendente: 2000,
        vencimento: '2026-12-15',
        dataPagamento: '',
        status: 'VENCIDO',
        formaPagamento: 'PIX',
        fonteFinanceira: 'Banco',
      },
    ];
    base.contasPagar = [
      {
        id: 'cp-1',
        matrizId: 'm1',
        unidadeId: 'u-condado',
        unidadeNome: 'Condado',
        tipoConta: 'Aluguel',
        mesCompetencia: '12',
        anoCompetencia: '2026',
        dataVencimento: '2027-01-10',
        valor: 3000,
        status: 'PENDENTE',
        contaReceberVinculadaId: 'dp-vinc',
        arquivoConta: { nome: 'aluguel.pdf', url: '' },
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ];
    base.despesasPrevistas = [
      {
        id: 'dp-cadastrado',
        matrizId: 'm1',
        unidadeId: 'u-condado',
        unidadeNome: 'Condado',
        descricao: 'Já lançada em Contas a Pagar',
        status: 'CADASTRADO',
        dataVencimentoPrevista: '2027-01-05',
        valorPrevisto: 9000,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      {
        id: 'dp-vinc',
        matrizId: 'm1',
        unidadeId: 'u-condado',
        unidadeNome: 'Condado',
        descricao: 'Vinculada a cp-1',
        status: 'PENDENTE',
        dataVencimentoPrevista: '2027-01-05',
        valorPrevisto: 3000,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      {
        id: 'dp-aberta',
        matrizId: 'm1',
        unidadeId: 'u-condado',
        unidadeNome: 'Condado',
        descricao: 'Prevista ainda aberta',
        status: 'PENDENTE',
        dataVencimentoPrevista: '2027-01-08',
        valorPrevisto: 1500,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ];

    const res = calcularDashboardFinanceiro(base, {
      ...filtrosBase,
      unidade: 'Condado',
    });

    // Patos (5000, valorTotal 0 -> fallback valorFaturamento) + ONG Vida (2000), excluindo Taperoá (8000)
    expect(res.faturamento).toBe(7000);
    // Obrigações: cp-1 (3000) + dp-aberta (1500), ignorando dp-cadastrado e dp-vinc
    expect(res.obrigacoesPendentesTotal).toBe(4500);
    // Recebíveis atrasados: Patos (venc 15/01/2026 < hoje) + ONG Vida (VENCIDO)
    expect(res.recebiveisAtrasadosTotal).toBe(7000);
  });

  it('gera série mensal dinâmica de 12 meses no filtro anual, consolida unidades/fontes, CapEx e auditoria transversal', () => {
    const base = criarDadosMock();
    base.despesas = [
      {
        id: 1,
        tipo: 'Aluguel',
        custo: 'Fixo',
        fonte_financeira: 'SICREDI',
        unidade: 'Matriz',
        valor: 5000,
        competencia: '2026-01-01',
        data_transacao: '2025-12-29',
      },
      {
        id: 2,
        tipo: 'Equipamento',
        custo: 'Investimento',
        fonte_financeira: 'Banco do Brasil',
        unidade: 'Condado',
        valor: 12000,
        competencia: '2026-03-01',
        data_transacao: '2026-03-05',
      },
    ];
    base.faturamentoUnidadesItens = [
      {
        id: 'fw-1',
        ano: 2026,
        mes: 12,
        unidadeNome: 'Matriz',
        valorTotal: 80000,
        valorDinheiro: 20000,
        valorPix: 30000,
        valorDebito: 15000,
        valorCredito: 15000,
        metaPlanilha: 75000,
      },
    ];
    base.regrasComissaoPorMes = {
      '2026-12': {
        Matriz: {
          unidadeNome: 'Matriz',
          portoSeguroValor: 2500,
          bonusMetaPercentual: 1,
        },
      },
    };
    base.contasPagar = [
      {
        id: 'cp-paga-sem-desp',
        matrizId: 'm1',
        unidadeId: 'u1',
        unidadeNome: 'Matriz',
        tipoConta: 'Energia',
        mesCompetencia: '12',
        anoCompetencia: '2026',
        dataVencimento: '2026-12-10',
        valor: 900,
        valorPago: 900,
        status: 'PAGO',
        arquivoConta: { nome: 'energia.pdf', url: '' },
        arquivoComprovante: { nome: 'comp.pdf', url: '' },
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ];
    base.despesasPrevistas = [
      {
        id: 'dp-sem-valor',
        matrizId: 'm1',
        unidadeId: 'u1',
        unidadeNome: 'Matriz',
        descricao: 'Guia ainda sem valor',
        status: 'PENDENTE',
        dataVencimentoPrevista: '2026-12-28',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ];
    base.amostrasPendentesLotesCount = 2;

    const resAnual = calcularDashboardFinanceiro(base, {
      dataInicio: '2026-01-01',
      dataFim: '2026-12-31',
      unidade: 'TODAS',
      regime: 'competencia',
      canal: 'TODOS',
      criterioDataDespesa: 'competencia',
    });

    expect(resAnual.serieMensal).toHaveLength(12);
    expect(resAnual.investimentosDespesa).toBe(12000);
    expect(resAnual.dre.some((d) => d.chave === 'investimentos_capex' && d.valor === -12000)).toBe(true);
    expect(resAnual.auditoria?.contasPagasSemDespesaQtd).toBe(1);
    expect(resAnual.auditoria?.contasPagasSemDespesaValor).toBe(900);
    expect(resAnual.auditoria?.despesasPrevistasSemValorQtd).toBe(1);
    expect(resAnual.auditoria?.amostrasPendentesLotesCount).toBe(2);
    expect(resAnual.auditoria?.despesasCompetenciaDivergenteQtd).toBe(1);
    expect(resAnual.desempenhoPorUnidade?.find((u) => u.unidade === 'Matriz')?.faturamentoWorklab).toBe(80000);
    expect(resAnual.desempenhoPorUnidade?.find((u) => u.unidade === 'Matriz')?.atingimentoMetaPct).toBeCloseTo(106.67, 1);
    expect(resAnual.desempenhoPorUnidade?.find((u) => u.unidade === 'Matriz')?.comissoesPrevistas).toBeGreaterThan(0);
    expect(resAnual.resumoPorFonteFinanceira?.some((f) => f.fonte === 'SICREDI' && f.saidas === 5000)).toBe(true);

    // Filtro por Data da Transação exclui despesa 1 (transação 2025-12-29) em 2026
    const resTransacao = calcularDashboardFinanceiro(base, {
      dataInicio: '2026-01-01',
      dataFim: '2026-12-31',
      unidade: 'TODAS',
      regime: 'competencia',
      canal: 'TODOS',
      criterioDataDespesa: 'transacao',
    });
    expect(resTransacao.custosFixos).toBe(0);

    // Filtro por Fonte Financeira SICREDI mantém apenas despesas SICREDI
    const resSicredi = calcularDashboardFinanceiro(base, {
      dataInicio: '2026-01-01',
      dataFim: '2026-12-31',
      unidade: 'TODAS',
      regime: 'competencia',
      canal: 'TODOS',
      fonteFinanceira: 'SICREDI',
    });
    expect(resSicredi.custosFixos).toBe(5000);
    expect(resSicredi.investimentosDespesa).toBe(0);
  });

  it('bate 100% com a listagem de despesas para Fixo, Variável, Inferidos e Sem Classificação usando Data da Transação', () => {
    const base = criarDadosMock();
    base.config.classificacaoPorTipo = {};
    base.despesas = [
      // Fixo explícito em 2026 pela data_transacao (mesmo com competência 2025-12)
      { id: 1, tipo: 'Aluguel', custo: 'Fixo', unidade: 'Matriz', valor: 10000, competencia: '2025-12-01', data_transacao: '2026-01-05' },
      // Variável explícito em 2026 pela data_transacao
      { id: 2, tipo: 'Reagentes', custo: 'Variável', unidade: 'Matriz', valor: 6000, data_transacao: '2026-02-10' },
      // Inferido como Fixo (Custo em branco)
      { id: 3, tipo: 'Folha de pagamento', custo: '', unidade: 'Matriz', valor: 4000, data_transacao: '2026-03-10' },
      // Inferido como Variável (Custo em branco)
      { id: 4, tipo: 'Insumos', custo: '', unidade: 'Matriz', valor: 2500, data_transacao: '2026-04-10' },
      // Sem classificação (Custo em branco e categoria não inferível)
      { id: 5, tipo: 'Diversos', custo: '', unidade: 'Matriz', valor: 1200, data_transacao: '2026-05-10' },
      // Fixo explícito sem data_transacao (não entra no filtro de data da listagem em 2026)
      { id: 6, tipo: 'Aluguel', custo: 'Fixo', unidade: 'Matriz', valor: 999, competencia: '2026-06-01' },
    ];
    base.caixas = [];
    base.faturamentosPrefeituras = [];

    const res = calcularDashboardFinanceiro(base, {
      dataInicio: '2026-01-01',
      dataFim: '2026-12-31',
      unidade: 'TODAS',
      regime: 'competencia',
      canal: 'TODOS',
      criterioDataDespesa: 'transacao',
    });

    expect(res.custosFixos).toBe(10000);
    expect(res.custosVariaveis).toBe(6000);
    expect(res.custosFixosInferidos).toBe(4000);
    expect(res.custosVariaveisInferidos).toBe(2500);
    expect(res.despesasInferidasTotal).toBe(6500);
    expect(res.despesasNaoClassificadas).toBe(1200);
    expect(res.ebitda).toBe(-(10000 + 6000 + 6500 + 1200));
  });
});
