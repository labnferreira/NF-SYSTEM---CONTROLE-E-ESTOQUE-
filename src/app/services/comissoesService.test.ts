import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  calcularComissaoUnidade,
  obterChaveComissao,
  obterRegrasComissaoMes,
  salvarRegrasComissaoMes,
  copiarRegrasComissaoMesAnterior,
  avaliarComissaoHoje,
  avaliarBonusMeta,
  avaliarBonusFaturamento,
  gerarFormulaExcelSe,
  FAIXAS_BONUS_FATURAMENTO_PADRAO,
  REGRA_COMISSAO_PADRAO,
} from './comissoesService';

describe('comissoesService', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('calcula comissão quando a meta é batida e o bônus supera o porto seguro', () => {
    // Faturamento = 50.000, Meta = 40.000 (batida), Bônus Meta = 2% (1.000), Bônus Faturamento = 500
    // Porto Seguro = 800, Ajuda de Custo = 300
    // Base Variável = 1.000 + 500 = 1.500 > Porto Seguro (800) -> Base = 1.500
    // Total = 1.500 + 300 = 1.800
    const res = calcularComissaoUnidade(50000, 40000, true, {
      portoSeguro: 800,
      ajudaCusto: 300,
      bonusMetaPercentual: 2,
      bonusFaturamentoValor: 500,
    });

    expect(res.bonusMeta).toBe(1000);
    expect(res.bonusFaturamento).toBe(500);
    expect(res.foiPortoSeguro).toBe(false);
    expect(res.ajudaCusto).toBe(300);
    expect(res.totalCalculado).toBe(1800);
    expect(res.totalRecebido).toBe(1800);
  });

  it('aciona o Porto Seguro quando a meta é batida mas o bônus variável é inferior ao piso', () => {
    // Faturamento = 10.000, Meta = 8.000 (batida), Bônus Meta = 1% (100), Bônus Faturamento = 0
    // Porto Seguro = 1.200, Ajuda Custo = 200
    // Base Variável = 100 < Porto Seguro (1.200) -> Base = 1.200
    // Total = 1.200 + 200 = 1.400
    const res = calcularComissaoUnidade(10000, 8000, true, {
      portoSeguro: 1200,
      ajudaCusto: 200,
      bonusMetaPercentual: 1,
      bonusFaturamentoValor: 0,
    });

    expect(res.bonusMeta).toBe(100);
    expect(res.foiPortoSeguro).toBe(true);
    expect(res.totalCalculado).toBe(1400);
    expect(res.totalRecebido).toBe(1400);
  });

  it('quando a meta não é batida, garante o Porto Seguro + Ajuda de Custo sem bônus', () => {
    // Faturamento = 30.000, Meta = 40.000 (não batida)
    // Porto Seguro = 1.000, Ajuda Custo = 250
    // Total = 1.000 + 250 = 1.250
    const res = calcularComissaoUnidade(30000, 40000, false, {
      portoSeguro: 1000,
      ajudaCusto: 250,
      bonusMetaPercentual: 2,
      bonusFaturamentoValor: 500,
    });

    expect(res.bonusMeta).toBe(0);
    expect(res.bonusFaturamento).toBe(0);
    expect(res.totalCalculado).toBe(1250);
    expect(res.totalRecebido).toBe(1250);
  });

  it('respeita valor de ajuste manual informado pelo gestor', () => {
    const res = calcularComissaoUnidade(50000, 40000, true, {
      portoSeguro: 1000,
      ajudaCusto: 0,
      bonusMetaPercentual: 1,
      valorAjusteManual: 2500,
    });

    expect(res.totalCalculado).toBe(1000); // 500 bônus < 1000 porto seguro
    expect(res.totalRecebido).toBe(2500); // ajuste manual prevalece
  });

  it('salva e recupera regras de comissões por mês no localStorage com fallback', async () => {
    const regrasExemplo = {
      [obterChaveComissao('Serra Negra', 'div-1')]: {
        unidadeNome: 'Serra Negra',
        divisaoId: 'div-1',
        divisaoNome: 'Geral',
        portoSeguro: 1500,
        ajudaCusto: 400,
        bonusMetaPercentual: 2.5,
        bonusFaturamentoValor: 300,
      },
      [obterChaveComissao('Serra Negra', 'div-2')]: {
        unidadeNome: 'Serra Negra',
        divisaoId: 'div-2',
        divisaoNome: 'Atendente Letícia',
        portoSeguro: 1200,
        ajudaCusto: 0,
        bonusMetaPercentual: 3.0,
        bonusFaturamentoValor: 200,
      },
    };

    await salvarRegrasComissaoMes(2026, 8, regrasExemplo);
    const carregado = await obterRegrasComissaoMes(2026, 8);

    expect(carregado[obterChaveComissao('Serra Negra', 'div-1')].portoSeguro).toBe(1500);
    expect(carregado[obterChaveComissao('Serra Negra', 'div-2')].bonusMetaPercentual).toBe(3.0);
  });

  it('avalia % Base Comissão com fórmula estilo Serra Negra =SE(...)', () => {
    // Exemplo do usuário: SERRA NEGRA : COMISSÃO HOJE : =SE(B260>=10000;0,5%;SE(B260>=9000;0,5%;SE(B260>=8000;0,5%;0,5%)))
    const regraSerraNegra = {
      unidadeNome: 'Serra Negra',
      comissaoHojeFormula: '=SE(B260>=10000;0,5%;SE(B260>=9000;0,5%;SE(B260>=8000;0,5%;0,5%)))',
    };

    const aval12k = avaliarComissaoHoje(12000, regraSerraNegra);
    expect(aval12k.percentual).toBe(0.5);

    const aval8500 = avaliarComissaoHoje(8500, regraSerraNegra);
    expect(aval8500.percentual).toBe(0.5);

    // Teste no cálculo completo com a assinatura de interface
    const res = calcularComissaoUnidade(
      'Serra Negra',
      undefined,
      'Geral',
      9000,
      12000,
      true,
      regraSerraNegra
    );
    expect(res.comissaoHojePercentual).toBe(0.5);
    expect(res.comissaoHojeValor).toBe(60); // 12.000 * 0.5% = 60
  });

  it('avalia % Base Comissão com faixas escalonadas (7% a 10%)', () => {
    const regraEscalonada = {
      unidadeNome: 'Unidade Centro',
      comissaoHojeFaixas: [
        { faturamentoMin: 10000, percentual: 10 },
        { faturamentoMin: 9000, percentual: 9 },
        { faturamentoMin: 8000, percentual: 8 },
        { faturamentoMin: 0, percentual: 7 },
      ],
    };

    expect(avaliarComissaoHoje(15000, regraEscalonada).percentual).toBe(10);
    expect(avaliarComissaoHoje(9500, regraEscalonada).percentual).toBe(9);
    expect(avaliarComissaoHoje(8200, regraEscalonada).percentual).toBe(8);
    expect(avaliarComissaoHoje(5000, regraEscalonada).percentual).toBe(7);
  });

  it('GAP 5: avalia Bônus de Faturamento pelas faixas escalonadas da planilha NFSYSTEM', () => {
    const regraComFaixas = {
      unidadeNome: 'Teste',
      bonusFaturamentoFaixas: FAIXAS_BONUS_FATURAMENTO_PADRAO,
    };

    expect(avaliarBonusFaturamento(12000, true, regraComFaixas).valor).toBe(500); // >= 11000
    expect(avaliarBonusFaturamento(10500, true, regraComFaixas).valor).toBe(400); // >= 10000
    expect(avaliarBonusFaturamento(9200, true, regraComFaixas).valor).toBe(300); // >= 9000
    expect(avaliarBonusFaturamento(8100, true, regraComFaixas).valor).toBe(200); // >= 8000
    expect(avaliarBonusFaturamento(7500, true, regraComFaixas).valor).toBe(100); // >= 7000
    expect(avaliarBonusFaturamento(6100, true, regraComFaixas).valor).toBe(50); // >= 6000
    expect(avaliarBonusFaturamento(5000, true, regraComFaixas).valor).toBe(0); // < 6000
  });

  it('GAP 6: desativação explícita de Porto Seguro não força o piso de R$ 2.500', () => {
    const res = calcularComissaoUnidade('Catingueira', undefined, 'Geral', 10000, 5000, false, {
      unidadeNome: 'Catingueira',
      desativarPortoSeguro: true,
      portoSeguroValor: 0,
      ajudaCustoValor: 150,
    });

    expect(res.portoSeguroValor).toBe(0);
    expect(res.portoSeguroAtivo).toBe(false);
    expect(res.ajudaCustoValor).toBe(150);
    expect(res.salarioPrevisaoTotal).toBe(150);
  });

  it('GAPs 2, 3 e 4: calcula comissões especiais PASC, Médico e Prefeitura', () => {
    const res = calcularComissaoUnidade('Matriz', undefined, 'Geral', 50000, 60000, true, {
      unidadeNome: 'Matriz',
      comissaoHojePercentual: 1, // 60.000 * 1% = 600
      comissaoPascPercentual: 5,
      comissaoPascBase: 4000, // 4000 * 5% = 200
      comissaoMedicoPercentual: 5,
      comissaoMedicoBase: 6000, // 6000 * 5% = 300
      comissaoPrefeituraPercentual: 5,
      comissaoPrefeituraBase: 8000, // 8000 * 5% = 400
      ajudaCustoValor: 500,
      desativarPortoSeguro: true,
    });

    expect(res.comissaoHojeValor).toBe(600);
    expect(res.comissaoPascValor).toBe(200);
    expect(res.comissaoMedicoValor).toBe(300);
    expect(res.comissaoPrefeituraValor).toBe(400);
    expect(res.ajudaCustoValor).toBe(500);
    // Bônus meta (1% de 60000 = 600) + Ajuda (500) + Hoje (600) + PASC (200) + Médico (300) + Prefeitura (400) = 2600
    expect(res.salarioPrevisaoTotal).toBe(2600);
  });

  it('GAP 11: copia regras de comissão do mês anterior com sucesso', async () => {
    const regrasMes7 = {
      [obterChaveComissao('Unidade Alpha')]: {
        unidadeNome: 'Unidade Alpha',
        portoSeguroValor: 1800,
        bonusMetaPercentual: 2,
        valorAjusteManual: 350, // ajuste avulso do mês 7
      },
    };

    await salvarRegrasComissaoMes(2026, 7, regrasMes7);
    const clonadas = await copiarRegrasComissaoMesAnterior(2026, 7, 2026, 8);

    expect(clonadas[obterChaveComissao('Unidade Alpha')].portoSeguroValor).toBe(1800);
    expect(clonadas[obterChaveComissao('Unidade Alpha')].bonusMetaPercentual).toBe(2);
    // O ajuste manual temporário deve ter sido zerado na cópia
    expect(clonadas[obterChaveComissao('Unidade Alpha')].valorAjusteManual).toBe(0);
  });

  it('constrói fórmula Excel =SE(...) dinâmica e avalia faixas de comissão (ex: >=10000 5%, >=8000 4%)', () => {
    const faixas = [
      { faturamentoMin: 10000, percentual: 5 },
      { faturamentoMin: 8000, percentual: 4 },
    ];
    const formulaGerada = gerarFormulaExcelSe(faixas, 0);
    expect(formulaGerada).toBe('=SE(Fat>=10000;5%;SE(Fat>=8000;4%;0%))');

    const res12k = avaliarComissaoHoje(12000, { comissaoHojeFaixas: faixas });
    expect(res12k.percentual).toBe(5);

    const res8500 = avaliarComissaoHoje(8500, { comissaoHojeFaixas: faixas });
    expect(res8500.percentual).toBe(4);

    const res6k = avaliarComissaoHoje(6000, { comissaoHojeFaixas: faixas, comissaoHojePercentual: 0 });
    expect(res6k.percentual).toBe(0);
  });

  it('avalia Bônus de Meta Batida com faixas dinâmicas idênticas a % Base Hoje', () => {
    const regraComFaixasMeta = {
      unidadeNome: 'Filial 1',
      bonusMetaFaixas: [
        { faturamentoMin: 10000, percentual: 5 },
        { faturamentoMin: 8000, percentual: 4 },
      ],
      bonusMetaPercentual: 1, // padrão abaixo de 8k
    };

    // Bateu a meta com faturamento 11.000 -> faixa >= 10.000 (5%)
    const aval11k = avaliarBonusMeta(11000, true, regraComFaixasMeta);
    expect(aval11k.percentual).toBe(5);
    expect(aval11k.valor).toBe(550); // 11000 * 5% = 550

    // Bateu a meta com faturamento 8.500 -> faixa >= 8.000 (4%)
    const aval8500 = avaliarBonusMeta(8500, true, regraComFaixasMeta);
    expect(aval8500.percentual).toBe(4);
    expect(aval8500.valor).toBe(340); // 8500 * 4% = 340
  });

  it('avalia faixas condicionais com operadores (ex: abaixo de 6000 ganha R$ 0, se passar de 10000 ganha R$ 400)', () => {
    const faixas = [
      { faturamentoMin: 6000, percentual: 0, operador: 'menor' as const },
      { faturamentoMin: 10000, percentual: 400, operador: 'maior_igual' as const },
      { faturamentoMin: 7000, percentual: 100, operador: 'maior_igual' as const },
    ];

    // Faturamento 5.000 (abaixo de 6000) -> ganha 0
    const res5k = avaliarComissaoHoje(5000, { comissaoHojeFaixas: faixas, comissaoHojePercentual: 0 });
    expect(res5k.valor).toBe(0);

    // Faturamento 12.000 (passou de 10.000) -> ganha 400
    const res12k = avaliarComissaoHoje(12000, { comissaoHojeFaixas: faixas, comissaoHojePercentual: 0 });
    expect(res12k.valor).toBe(400);

    // Faturamento 8.000 (passou de 7.000) -> ganha 100
    const res8k = avaliarComissaoHoje(8000, { comissaoHojeFaixas: faixas, comissaoHojePercentual: 0 });
    expect(res8k.valor).toBe(100);

    // Faturamento 6.500 (não é <6k nem >=7k) -> cai no padrão 0
    const res6500 = avaliarComissaoHoje(6500, { comissaoHojeFaixas: faixas, comissaoHojePercentual: 0 });
    expect(res6500.valor).toBe(0);

    // Fórmula gerada
    const formula = gerarFormulaExcelSe(faixas, 0, false);
    expect(formula).toBe('=SE(Fat<6000;0;SE(Fat>=10000;400;SE(Fat>=7000;100;0)))');
  });

  it('calcula rigorosamente 1% da Base PASC mesmo se digitado sem vírgula (955820 para base de R$ 9.558,20)', () => {
    // Caso real da Matriz: Faturamento R$ 39.799,50 | Meta R$ 49.921,43 | Base PASC 955820 | 1%
    const res = calcularComissaoUnidade('Matriz', undefined, 'Geral', 49921.43, 39799.5, false, {
      unidadeNome: 'Matriz',
      comissaoPascPercentual: 1,
      comissaoPascBase: 955820, // Digitado sem vírgula
      desativarPortoSeguro: true,
    });

    expect(res.comissaoPascPercentual).toBe(1);
    expect(res.comissaoPascBase).toBe(9558.2);
    // 1% de R$ 9.558,20 = R$ 95,58 (e NÃO R$ 9.558,20!)
    expect(res.comissaoPascValor).toBe(95.58);
    expect(res.salarioPrevisaoTotal).toBe(95.58);
  });

  it('aplica Desconto Toxicológico deduzindo do faturamento para formar a base ("Hoje") quando ativado', () => {
    // Unidade com Faturamento de R$ 40.000, 10 exames toxicológicos a R$ 130 cada (= R$ 1.300 de desconto)
    const regraAtiva = {
      unidadeNome: 'Filial Toxicológico',
      descontoToxicologicoAtivo: true,
      toxicologicoPrecoUnitario: 130,
      toxicologicoQuantidade: 10,
      comissaoHojePercentual: 1, // 1%
      desativarPortoSeguro: true,
    };

    const resComDesconto = calcularComissaoUnidade(
      'Filial Toxicológico',
      undefined,
      undefined,
      50000,
      40000,
      false,
      regraAtiva
    );

    expect(resComDesconto.descontoToxicologicoAtivo).toBe(true);
    expect(resComDesconto.toxicologicoValorTotal).toBe(1300);
    // Base hoje = 40000 - 1300 = 38700
    expect(resComDesconto.baseFaturamentoHoje).toBe(38700);
    // 1% sobre 38.700 = R$ 387,00 (e não 400,00)
    expect(resComDesconto.comissaoHojeValor).toBe(387);

    // Se a função estiver desativada, a base mantém os 40.000 integrais
    const regraDesativada = {
      ...regraAtiva,
      descontoToxicologicoAtivo: false,
    };
    const resSemDesconto = calcularComissaoUnidade(
      'Filial Toxicológico',
      undefined,
      undefined,
      50000,
      40000,
      false,
      regraDesativada
    );

    expect(resSemDesconto.descontoToxicologicoAtivo).toBe(false);
    expect(resSemDesconto.baseFaturamentoHoje).toBe(40000);
    expect(resSemDesconto.comissaoHojeValor).toBe(400);
  });
});
