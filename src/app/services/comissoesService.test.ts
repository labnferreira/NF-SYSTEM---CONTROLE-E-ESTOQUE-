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
  isUnidadeMatriz,
  calcularApuracaoSupervisorVendas,
  sanitizarRegraComissaoEspeciaisParaMes,
} from './comissoesService';

describe('comissoesService', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('calcula comissão quando a meta é batida e o bônus supera o porto seguro', () => {
    // Faturamento = 50.000, Meta = 40.000 (batida), Bônus Meta = 2% sobre a meta (800), Bônus Faturamento = 500
    // Porto Seguro = 800, Ajuda de Custo = 300
    // Base Variável = 800 + 500 = 1.300 > Porto Seguro (800) -> Base = 1.300
    // Total = 1.300 + 300 = 1.600
    const res = calcularComissaoUnidade(50000, 40000, true, {
      portoSeguro: 800,
      ajudaCusto: 300,
      bonusMetaPercentual: 2,
      bonusFaturamentoValor: 500,
    });

    expect(res.bonusMeta).toBe(800);
    expect(res.bonusFaturamento).toBe(500);
    expect(res.foiPortoSeguro).toBe(false);
    expect(res.ajudaCusto).toBe(300);
    expect(res.totalCalculado).toBe(1600);
    expect(res.totalRecebido).toBe(1600);
  });

  it('aciona o Porto Seguro quando a meta é batida mas o bônus variável é inferior ao piso', () => {
    // Faturamento = 10.000, Meta = 8.000 (batida), Bônus Meta = 1% sobre a meta (80), Bônus Faturamento = 0
    // Porto Seguro = 1.200, Ajuda Custo = 200
    // Base Variável = 80 < Porto Seguro (1.200) -> Base = 1.200
    // Total = 1.200 + 200 = 1.400
    const res = calcularComissaoUnidade(10000, 8000, true, {
      portoSeguro: 1200,
      ajudaCusto: 200,
      bonusMetaPercentual: 1,
      bonusFaturamentoValor: 0,
    });

    expect(res.bonusMeta).toBe(80);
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

  it('garante que o ajuste manual foi desativado e o total recebido é soberanamente a remuneração calculada', () => {
    const res = calcularComissaoUnidade(50000, 40000, true, {
      portoSeguro: 1000,
      ajudaCusto: 0,
      bonusMetaPercentual: 1,
      valorAjusteManual: 2500,
    });

    expect(res.totalCalculado).toBe(1000); // 500 bônus < 1000 porto seguro
    expect(res.totalRecebido).toBe(1000); // ajuste manual desativado permanentemente, totalRecebido segue totalCalculado
    expect(res.valorAjusteManual).toBe(0);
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
    // Bônus meta (1% de 50000 da meta = 500) + Ajuda (500) + Hoje (600) + PASC (200) + Médico (300) + Prefeitura (400) = 2500
    expect(res.salarioPrevisaoTotal).toBe(2500);
  });

  it('GAP 11: copia regras de comissão do mês anterior com sucesso e zera bases de prefeitura do mês de referência', async () => {
    const regrasMes7 = {
      [obterChaveComissao('Unidade Alpha')]: {
        unidadeNome: 'Unidade Alpha',
        portoSeguroValor: 1800,
        bonusMetaPercentual: 2,
        valorAjusteManual: 350, // ajuste avulso do mês 7
        comissaoPrefeituraPercentual: 5,
        comissaoPrefeituraBase: 12000, // pago em julho
        comissoesEspeciais: [
          {
            id: 'esp_pref_auto_Alpha',
            categoria: 'prefeitura' as const,
            nome: 'Prefeitura Municipal',
            percentual: 5,
            base: 12000,
            valorCalculado: 600,
          },
          {
            id: 'esp_unimed',
            categoria: 'plano_saude' as const,
            nome: 'UNIMED',
            percentual: 3,
            base: 15000,
            valorCalculado: 450,
          },
        ],
      },
    };

    await salvarRegrasComissaoMes(2026, 7, regrasMes7);
    const clonadas = await copiarRegrasComissaoMesAnterior(2026, 7, 2026, 8);

    const regraClonada = clonadas[obterChaveComissao('Unidade Alpha')];
    expect(regraClonada.portoSeguroValor).toBe(1800);
    expect(regraClonada.bonusMetaPercentual).toBe(2);
    // O ajuste manual temporário deve ter sido zerado na cópia
    expect(regraClonada.valorAjusteManual).toBe(0);
    // As bases de prefeitura do mês de referência anterior devem ter sido zeradas na cópia
    expect(regraClonada.comissaoPrefeituraBase).toBe(0);
    expect(regraClonada.comissaoPrefeituraPercentual).toBe(5);
    const prefClonada = regraClonada.comissoesEspeciais?.find((e) => e.categoria === 'prefeitura');
    expect(prefClonada?.base).toBe(0);
    expect(prefClonada?.valorCalculado).toBe(0);
    expect(prefClonada?.percentual).toBe(5);
    // Outros contratos mantêm suas configurações de percentual e nome, mas zeram a base para o novo mês
    const unimedClonada = regraClonada.comissoesEspeciais?.find((e) => e.categoria === 'plano_saude');
    expect(unimedClonada?.nome).toBe('UNIMED');
    expect(unimedClonada?.percentual).toBe(3);
    expect(unimedClonada?.base).toBe(0);
    expect(unimedClonada?.valorCalculado).toBe(0);
  });

  it('reseta os valores de base de todas as Comissões Especiais Corporativas nos meses seguintes', async () => {
    const chaveCacimba = obterChaveComissao('Cacimba de Areia');
    const regrasOutubro = {
      [chaveCacimba]: {
        unidadeNome: 'Cacimba de Areia',
        salarioBase: 1068,
        comissaoPascPercentual: 5,
        comissaoPascBase: 4000,
        comissaoMedicoPercentual: 5,
        comissaoMedicoBase: 2500,
        comissaoPrefeituraPercentual: 5,
        comissaoPrefeituraBase: 8000,
        comissoesEspeciais: [
          {
            id: 'esp_pasc',
            categoria: 'plano_saude' as const,
            nome: 'PASC',
            percentual: 5,
            base: 4000,
            valorCalculado: 200,
          },
          {
            id: 'esp_medico',
            categoria: 'medico' as const,
            nome: 'Médico Parceiro',
            percentual: 5,
            base: 2500,
            valorCalculado: 125,
          },
          {
            id: 'esp_prefeitura',
            categoria: 'prefeitura' as const,
            nome: 'PM Cacimba de Areia',
            percentual: 5,
            base: 8000,
            valorCalculado: 400,
          },
        ],
      },
    };

    const salvoOutubro = await salvarRegrasComissaoMes(2026, 10, regrasOutubro);
    expect(salvoOutubro[chaveCacimba].competenciaBaseEspeciais).toBe('2026-10');
    expect(salvoOutubro[chaveCacimba].comissoesEspeciais?.map((c) => c.base)).toEqual([4000, 2500, 8000]);

    // 1. Ao copiar para novembro/2026, todas as bases especiais corporativas devem vir zeradas
    const copiadoNovembro = await copiarRegrasComissaoMesAnterior(2026, 10, 2026, 11);
    const regraNov = copiadoNovembro[chaveCacimba];
    expect(regraNov.comissaoPascBase).toBe(0);
    expect(regraNov.comissaoMedicoBase).toBe(0);
    expect(regraNov.comissaoPrefeituraBase).toBe(0);
    expect(regraNov.comissoesEspeciais?.map((c) => ({ nome: c.nome, percentual: c.percentual, base: c.base }))).toEqual([
      { nome: 'PASC', percentual: 5, base: 0 },
      { nome: 'Médico Parceiro', percentual: 5, base: 0 },
      { nome: 'PM Cacimba de Areia', percentual: 5, base: 0 },
    ]);

    // 2. Se uma regra salva em outubro/2026 for avaliada em novembro/2026, sanitizarRegraComissaoEspeciaisParaMes zera as bases
    const sanitizadaParaNovembro = sanitizarRegraComissaoEspeciaisParaMes(
      salvoOutubro[chaveCacimba],
      2026,
      11
    );
    expect(sanitizadaParaNovembro.comissaoPascBase).toBe(0);
    expect(sanitizadaParaNovembro.comissaoMedicoBase).toBe(0);
    expect(sanitizadaParaNovembro.comissaoPrefeituraBase).toBe(0);
    expect(sanitizadaParaNovembro.comissoesEspeciais?.every((c) => c.base === 0)).toBe(true);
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
      bonusMetaPercentual: 1, // padrão sobre meta
    };

    // Bateu a meta (meta = 9.000, faturamento = 11.000)
    // Bônus padrão sobre meta: 9.000 * 1% = 90
    // Faixa >= 10.000: 11.000 * 5% = 550
    // Total somado: 90 + 550 = 640
    const aval11k = avaliarBonusMeta(11000, true, regraComFaixasMeta, 9000);
    expect(aval11k.percentual).toBe(6); // 1 + 5
    expect(aval11k.valor).toBe(640);

    // Bateu a meta (meta = 7.000, faturamento = 8.500)
    // Bônus padrão sobre meta: 7.000 * 1% = 70
    // Faixa >= 8.000: 8.500 * 4% = 340
    // Total somado: 70 + 340 = 410
    const aval8500 = avaliarBonusMeta(8500, true, regraComFaixasMeta, 7000);
    expect(aval8500.percentual).toBe(5); // 1 + 4
    expect(aval8500.valor).toBe(410);
  });

  it('avalia Bônus de Meta com operador "se tiver abaixo de R$" somando-se à meta estabelecida', () => {
    const regraComFaixaMenor = {
      unidadeNome: 'Filial 2',
      bonusMetaPercentual: 1.5, // 1.5% sobre meta estabelecida
      bonusMetaFaixas: [
        { faturamentoMin: 8000, percentual: 0.5, operador: 'menor' as const },
        { faturamentoMin: 12000, percentual: 2.0, operador: 'maior_igual' as const },
      ],
    };

    // Cenário 1: Meta 6.000, Faturamento 7.000 (bateu a meta, mas está abaixo de 8.000)
    // Bônus padrão sobre meta: 6.000 * 1.5% = 90
    // Faixa abaixo de 8.000: 7.000 * 0.5% = 35
    // Total somado: 90 + 35 = 125
    const avalAbaixo = avaliarBonusMeta(7000, true, regraComFaixaMenor, 6000);
    expect(avalAbaixo.percentual).toBe(2.0); // 1.5 + 0.5
    expect(avalAbaixo.valor).toBe(125);

    // Cenário 2: Meta 10.000, Faturamento 15.000 (passou de 12.000)
    // Bônus padrão sobre meta: 10.000 * 1.5% = 150
    // Faixa >= 12.000: 15.000 * 2.0% = 300
    // Total somado: 150 + 300 = 450
    const avalAcima = avaliarBonusMeta(15000, true, regraComFaixaMenor, 10000);
    expect(avalAcima.percentual).toBe(3.5); // 1.5 + 2.0
    expect(avalAcima.valor).toBe(450);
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

  it('o Bônus de Meta Padrão é feito sem os descontos de toxicológicos e apenas as Faixas Condicionais são feitas com o desconto', () => {
    // Unidade com Faturamento de R$ 40.000, Meta R$ 30.000 (bateu meta), 10 exames toxicológicos a R$ 130 cada (= R$ 1.300 de desconto)
    const regraAtiva = {
      unidadeNome: 'Filial Toxicológico',
      descontoToxicologicoAtivo: true,
      toxicologicoPrecoUnitario: 130,
      toxicologicoQuantidade: 10,
      comissaoHojePercentual: 1, // 1%
      bonusMetaPercentual: 1, // 1%
      bonusMetaFaixas: [
        { faturamentoMin: 35000, percentual: 2, operador: 'maior_igual' as const },
      ],
      desativarPortoSeguro: true,
    };

    const resComDesconto = calcularComissaoUnidade(
      'Filial Toxicológico',
      undefined,
      undefined,
      30000,
      40000,
      true,
      regraAtiva
    );

    expect(resComDesconto.descontoToxicologicoAtivo).toBe(true);
    expect(resComDesconto.toxicologicoValorTotal).toBe(1300);
    // Comissão Hoje (Faturamento) permanece integral: 1% sobre 40.000 = R$ 400,00
    expect(resComDesconto.baseFaturamentoHoje).toBe(40000);
    expect(resComDesconto.comissaoHojeValor).toBe(400);

    // Bônus Padrão: 1% sobre a meta estabelecida (R$ 30.000) SEM desconto toxicológico = R$ 300,00
    expect(resComDesconto.baseFaturamentoBonusMeta).toBe(30000);
    // Faixa Condicional: 2% sobre base líquida de toxicológicos (40.000 - 1.300 = 38.700) = R$ 774,00
    expect(resComDesconto.baseFaturamentoBonusMetaFaixas).toBe(38700);
    // Total Bônus Meta = 300 + 774 = 1.074,00
    expect(resComDesconto.bonusMeta).toBe(1074);

    // Se a função estiver desativada:
    const regraDesativada = {
      ...regraAtiva,
      descontoToxicologicoAtivo: false,
    };
    const resSemDesconto = calcularComissaoUnidade(
      'Filial Toxicológico',
      undefined,
      undefined,
      30000,
      40000,
      true,
      regraDesativada
    );

    expect(resSemDesconto.descontoToxicologicoAtivo).toBe(false);
    expect(resSemDesconto.baseFaturamentoHoje).toBe(40000);
    expect(resSemDesconto.comissaoHojeValor).toBe(400);
    // Sem desconto: Bônus padrão é sobre a meta (30.000 * 1% = 300) + faixa sobre faturamento (40.000 * 2% = 800) = 1.100
    expect(resSemDesconto.bonusMeta).toBe(1100);
  });

  it('quando o desconto de Exames Toxicológicos está ativo, a multiplicação das Faixas Condicionais de Bônus Meta é feita com o faturamento atual menos o Total do Desconto de toxicológico', () => {
    // Unidade com Meta R$ 30.000 e Faturamento R$ 40.000 (bateu a meta).
    // Toxicológicos ativos: 10 testes x R$ 130 = R$ 1.300 de desconto.
    // Faturamento líquido = 40.000 - 1.300 = 38.700.
    // Bônus Meta Padrão: 0%.
    // Faixas Condicionais: 2% se >= 30.000.
    // Bônus Meta Faixa = 2% sobre 38.700 = R$ 774,00 (em vez de 2% de 40.000).
    const regraComToxicologico = {
      unidadeNome: 'Filial Toxicológico Bônus',
      descontoToxicologicoAtivo: true,
      toxicologicoPrecoUnitario: 130,
      toxicologicoQuantidade: 10,
      bonusMetaPercentual: 0,
      bonusMetaFaixas: [
        { faturamentoMin: 30000, percentual: 2, operador: 'maior_igual' as const },
      ],
      desativarPortoSeguro: true,
    };

    const res = calcularComissaoUnidade(
      'Filial Toxicológico Bônus',
      undefined,
      undefined,
      30000,
      40000,
      true,
      regraComToxicologico
    );

    expect(res.descontoToxicologicoAtivo).toBe(true);
    expect(res.toxicologicoValorTotal).toBe(1300);
    // Base líquida para multiplicação das Faixas de Bônus Meta = 40.000 - 1.300 = 38.700
    // Bônus Meta Faixas = 38.700 * 2% = 774
    expect(res.baseFaturamentoBonusMetaFaixas).toBe(38700);
    expect(res.bonusMeta).toBe(774);

    // Se o desconto estiver desativado, a Faixa volta a ser calculada sobre o faturamento integral (40.000 * 2% = 800)
    const resSemDesconto = calcularComissaoUnidade(
      'Filial Toxicológico Bônus',
      undefined,
      undefined,
      30000,
      40000,
      true,
      { ...regraComToxicologico, descontoToxicologicoAtivo: false }
    );
    expect(resSemDesconto.bonusMeta).toBe(800); // 40.000 * 2% = 800
  });

  it('identifica a unidade Matriz corretamente com isUnidadeMatriz', () => {
    expect(isUnidadeMatriz('Matriz')).toBe(true);
    expect(isUnidadeMatriz('MATRIZ')).toBe(true);
    expect(isUnidadeMatriz('matriz central')).toBe(true);
    expect(isUnidadeMatriz('Mátriz')).toBe(true);
    expect(isUnidadeMatriz('Cacimba de Areia')).toBe(false);
    expect(isUnidadeMatriz('Serra Negra')).toBe(false);
    expect(isUnidadeMatriz('Patos Centro')).toBe(false);
  });

  it('calcula apuração do Supervisor de Vendas excluindo a matriz e aplicando porcentagens distintas para quem bateu e não bateu meta', () => {
    const unidades = [
      { unidade: 'Matriz', meta: 50000, faturamentoAtual: 60000 }, // deve ser ignorada!
      { unidade: 'Filial A', meta: 20000, faturamentoAtual: 25000 }, // bateu (25.000 >= 20.000)
      { unidade: 'Filial B', meta: 30000, faturamentoAtual: 20000 }, // não bateu (20.000 < 30.000)
      { unidade: 'Filial C', meta: 10000, faturamentoAtual: 10000 }, // bateu (10.000 >= 10.000)
    ];

    // % bateu = 1.5%, % não bateu = 0.5%
    const apuracao = calcularApuracaoSupervisorVendas(unidades, 1.5, 0.5);

    expect(apuracao.itens.length).toBe(3); // exclui Matriz
    expect(apuracao.qtdBatidas).toBe(2); // Filial A e C
    expect(apuracao.qtdNaoBatidas).toBe(1); // Filial B
    expect(apuracao.totalFaturamento).toBe(55000); // 25k + 20k + 10k

    // Filial A: 25.000 * 1.5% = 375
    // Filial B: 20.000 * 0.5% = 100
    // Filial C: 10.000 * 1.5% = 150
    // Total comissão = 375 + 100 + 150 = 625
    expect(apuracao.totalComissao).toBe(625);

    const filialA = apuracao.itens.find((i) => i.unidadeNome === 'Filial A')!;
    expect(filialA.bateuMeta).toBe(true);
    expect(filialA.percentualAplicado).toBe(1.5);
    expect(filialA.valorComissao).toBe(375);

    const filialB = apuracao.itens.find((i) => i.unidadeNome === 'Filial B')!;
    expect(filialB.bateuMeta).toBe(false);
    expect(filialB.percentualAplicado).toBe(0.5);
    expect(filialB.valorComissao).toBe(100);
  });

  it('respeita a flag participaSupervisorVendas permitindo excluir filial ou incluir unidade personalizada', () => {
    const unidades = [
      { unidade: 'Matriz', meta: 50000, faturamentoAtual: 60000, participaSupervisorVendas: false },
      { unidade: 'Filial A', meta: 20000, faturamentoAtual: 25000, participaSupervisorVendas: true },
      { unidade: 'Filial B', meta: 30000, faturamentoAtual: 20000, participaSupervisorVendas: false }, // gestor desativou na aba de correção
    ];

    const apuracao = calcularApuracaoSupervisorVendas(unidades, 1.0, 0.5);

    expect(apuracao.itens.length).toBe(1); // Apenas Filial A
    expect(apuracao.itens[0].unidadeNome).toBe('Filial A');
    expect(apuracao.totalFaturamento).toBe(25000);
    expect(apuracao.totalComissao).toBe(250); // 25.000 * 1.0% = 250
  });

  it('calcularComissaoUnidade soma a comissão de Supervisor de Vendas no total salarial quando ativo', () => {
    const res = calcularComissaoUnidade('Supervisor Geral', undefined, undefined, 40000, 45000, true, {
      unidadeNome: 'Supervisor Geral',
      portoSeguroValor: 2000,
      ajudaCustoValor: 500,
      bonusMetaPercentual: 1, // 40.000 (meta) * 1% = 400
      supervisorVendasAtivo: true,
      supervisorValorTotal: 850, // comissão calculada sobre as filiais
      desativarPortoSeguro: true,
    });

    expect(res.supervisorVendasAtivo).toBe(true);
    expect(res.supervisorValorTotal).toBe(850);
    // Bônus meta (400) + Ajuda (500) + Supervisor (850) = 1750
    expect(res.salarioPrevisaoTotal).toBe(1750);
  });

  it('soma integralmente Salário Base (500) + Faixas Faturamento (500) + Bônus Padrão (310,11) + Faixas Bônus Meta (1171,70) = 2481,81', () => {
    // Exemplo real do usuário:
    // Meta = 15.505,25 | Faturamento = 15.749,00 | Toxicológico = 4.032,00 (56 un)
    // Base líquida para faixas = 11.717,00
    // 1. Salário Base = R$ 500,00
    // 2. Comissão Hoje (Faixas de Faturamento > 11000) = R$ 500,00
    // 3. Bônus Meta Padrão: 2% s/ meta (15.505,25) = R$ 310,11
    // 4. Faixas Bônus Meta: 10% s/ base líquida (11.717,00) = R$ 1.171,70
    // Total Salarial = 500 + 500 + 310,11 + 1171,70 = R$ 2.481,81
    const res = calcularComissaoUnidade('Unidade Teste', undefined, undefined, 15505.25, 15749.00, true, {
      unidadeNome: 'Unidade Teste',
      salarioBase: 500,
      portoSeguro: 500, // mesmo que esteja cadastrado como 500
      comissaoHojeFaixas: [
        { faturamentoMin: 11000, percentual: 500, operador: 'maior_igual' },
      ],
      bonusMetaPercentual: 2,
      bonusMetaFaixas: [
        { faturamentoMin: 11000, percentual: 10, operador: 'maior_igual' },
      ],
      descontoToxicologicoAtivo: true,
      toxicologicoQuantidade: 56,
      toxicologicoPrecoUnitario: 72,
      toxicologicoValorTotal: 4032,
    });

    expect(res.salarioBaseValor).toBe(500);
    expect(res.comissaoHojeValor).toBe(500);
    expect(res.bonusMetaPadraoValor).toBe(310.11);
    expect(res.bonusMetaFaixasValor).toBe(1171.70);
    expect(res.salarioPrevisaoTotal).toBe(2481.81);
  });

  it('Bônus de Meta Padrão com faixa condicional: se bater meta ganha X% e se não bater ganha Y%', () => {
    // Meta: 20.000 | Se bater: 2% (400) | Se não bater: 0.5% (100)
    const regraCondicional = {
      bonusMetaPercentual: 2, // 2% ao bater
      bonusMetaPercentualNaoBateuMeta: 0.5, // 0.5% se não bater
    };

    // Caso 1: Bateu a meta (fat 22.000 >= meta 20.000)
    const resBateu = avaliarBonusMeta(22000, true, regraCondicional, 20000);
    expect(resBateu.padraoPercentual).toBe(2);
    expect(resBateu.padraoValor).toBe(400); // 20.000 * 2% = 400
    expect(resBateu.condicaoAplicada).toBe('bateu');

    // Caso 2: Não bateu a meta (fat 18.000 < meta 20.000) sem faixas de faturamento
    const resNaoBateu = avaliarBonusMeta(18000, false, regraCondicional, 20000);
    expect(resNaoBateu.padraoPercentual).toBe(0.5);
    expect(resNaoBateu.padraoValor).toBe(100); // 20.000 * 0.5% = 100
    expect(resNaoBateu.condicaoAplicada).toBe('nao_bateu');
    expect(resNaoBateu.faixasValor).toBe(0);

    // Caso 3: Não bateu a meta e não tem percentual configurado para não bateu (default 0)
    const resSemNaoBateu = avaliarBonusMeta(18000, false, { bonusMetaPercentual: 2 }, 20000);
    expect(resSemNaoBateu.padraoPercentual).toBe(0);
    expect(resSemNaoBateu.padraoValor).toBe(0);
  });

  it('as Faixas Condicionais de Bônus de Meta são calculadas mesmo se a unidade NÃO bater a meta mensal', () => {
    // Meta: 25.000 | Faturamento: 22.000 (não bateu a meta)
    // Regra:
    // 1. Bônus Padrão: 2% se bater, 0.5% se não bater (25.000 * 0.5% = 125)
    // 2. Faixas Condicionais: >= 20.000 ganha 4% s/ faturamento (22.000 * 4% = 880)
    // Total esperado: 125 + 880 = 1005
    const regraComFaixas = {
      unidadeNome: 'Filial Litoral',
      bonusMetaPercentual: 2,
      bonusMetaPercentualNaoBateuMeta: 0.5,
      bonusMetaFaixas: [
        { faturamentoMin: 20000, percentual: 4, operador: 'maior_igual' as const },
      ],
    };

    const res = avaliarBonusMeta(22000, false, regraComFaixas, 25000);
    expect(res.padraoPercentual).toBe(0.5);
    expect(res.padraoValor).toBe(125);
    expect(res.faixasPercentual).toBe(4);
    expect(res.faixasValor).toBe(880);
    expect(res.valor).toBe(1005);
    expect(res.percentual).toBe(4.5);
  });

  it('calcularComissaoUnidade calcula corretamente quando unidade NÃO bate a meta mas possui percentual de não bateu meta', () => {
    // Meta: 30.000 | Faturamento: 25.000 (não bateu)
    // Se bater: 2% (600) | Se não bater: 1% (300)
    // Ajuda de Custo: 200 | Salário Base: 1000
    const res = calcularComissaoUnidade('Filial Interior', undefined, undefined, 30000, 25000, false, {
      unidadeNome: 'Filial Interior',
      salarioBase: 1000,
      desativarPortoSeguro: true,
      ajudaCustoValor: 200,
      bonusMetaPercentual: 2,
      bonusMetaPercentualNaoBateuMeta: 1, // 1% s/ 30.000 = 300
    });

    expect(res.bateuMeta).toBe(false);
    expect(res.bonusMetaPadraoValor).toBe(300);
    expect(res.bonusMetaPadraoPercentual).toBe(1);
    expect(res.bonusMetaPadraoCondicao).toBe('nao_bateu');
    // Salário Total: Salário Base (1000) + Bônus Meta (300) + Ajuda (200) = 1500
    expect(res.salarioPrevisaoTotal).toBe(1500);
  });

  it('calcularApuracaoSupervisorVendas preserva divisaoId e divisaoNome e respeita participaSupervisorVendas por divisão', () => {
    const unidades = [
      { unidade: 'Matriz', meta: 50000, faturamentoAtual: 60000, participaSupervisorVendas: false },
      {
        unidade: 'Serra Negra',
        divisaoId: 'div_1',
        divisaoNome: 'Geral',
        meta: 20000,
        faturamentoAtual: 25000,
        participaSupervisorVendas: true,
      },
      {
        unidade: 'Serra Negra',
        divisaoId: 'div_2',
        divisaoNome: 'Atendente',
        meta: 10000,
        faturamentoAtual: 12000,
        participaSupervisorVendas: false,
      },
      {
        unidade: 'Serra Negra',
        divisaoId: 'div_3',
        divisaoNome: 'Coleta',
        meta: 15000,
        faturamentoAtual: 10000,
        participaSupervisorVendas: true,
      },
    ];

    const apuracao = calcularApuracaoSupervisorVendas(unidades, 1.0, 0.5);

    expect(apuracao.itens).toHaveLength(2);
    expect(apuracao.itens[0]).toMatchObject({
      unidadeNome: 'Serra Negra',
      divisaoId: 'div_1',
      divisaoNome: 'Geral',
      bateuMeta: true,
      valorComissao: 250,
    });
    expect(apuracao.itens[1]).toMatchObject({
      unidadeNome: 'Serra Negra',
      divisaoId: 'div_3',
      divisaoNome: 'Coleta',
      bateuMeta: false,
      valorComissao: 50,
    });
    expect(apuracao.totalFaturamento).toBe(35000);
    expect(apuracao.totalComissao).toBe(300);
  });

  it('propaga automaticamente regras salvas em um mês para todos os meses seguintes sem afetar meses anteriores', async () => {
    const chaveMatriz = obterChaveComissao('Matriz');

    await salvarRegrasComissaoMes(2026, 11, {
      [chaveMatriz]: {
        unidadeNome: 'Matriz',
        salarioBase: 3200,
        portoSeguro: 3200,
        portoSeguroValor: 3200,
        ajudaCusto: 450,
        ajudaCustoValor: 450,
        bonusMetaPercentual: 2.5,
        bonusMetaPercentualNaoBateuMeta: 0.5,
        comissaoPascPercentual: 6,
        comissaoPascBase: 5000,
        comissoesEspeciais: [
          {
            id: 'esp_pasc',
            categoria: 'plano_saude',
            nome: 'PASC',
            percentual: 6,
            base: 5000,
          },
        ],
      },
    });

    // Mês anterior (Outubro/2026) NÃO recebe regras de Novembro
    const out2026 = await obterRegrasComissaoMes(2026, 10);
    expect(out2026[chaveMatriz]).toBeUndefined();

    // Meses seguintes (Dezembro/2026 e Março/2027) herdam automaticamente as regras com bases especiais zeradas
    const dez2026 = await obterRegrasComissaoMes(2026, 12);
    expect(dez2026[chaveMatriz]).toBeDefined();
    expect(dez2026[chaveMatriz].salarioBase).toBe(3200);
    expect(dez2026[chaveMatriz].ajudaCusto).toBe(450);
    expect(dez2026[chaveMatriz].bonusMetaPercentual).toBe(2.5);
    expect(dez2026[chaveMatriz].bonusMetaPercentualNaoBateuMeta).toBe(0.5);
    expect(dez2026[chaveMatriz].comissaoPascPercentual).toBe(6);
    expect(dez2026[chaveMatriz].comissaoPascBase).toBe(0);
    expect(dez2026[chaveMatriz].comissoesEspeciais?.[0]).toMatchObject({
      nome: 'PASC',
      percentual: 6,
      base: 0,
      competenciaBase: '2026-12',
    });

    const mar2027 = await obterRegrasComissaoMes(2027, 3);
    expect(mar2027[chaveMatriz]).toBeDefined();
    expect(mar2027[chaveMatriz].salarioBase).toBe(3200);
    expect(mar2027[chaveMatriz].bonusMetaPercentual).toBe(2.5);
    expect(mar2027[chaveMatriz].comissoesEspeciais?.[0].base).toBe(0);
  });

  it('ao modificar uma regra em Novembro, propaga para Dezembro e meses seguintes já salvos preservando bases mensais e outras unidades', async () => {
    const chaveMatriz = obterChaveComissao('Matriz');
    const chaveCondado = obterChaveComissao('Condado');

    // Estado inicial em Outubro, Novembro e Dezembro
    await salvarRegrasComissaoMes(2026, 10, {
      [chaveMatriz]: {
        unidadeNome: 'Matriz',
        salarioBase: 2000,
        bonusMetaPercentual: 1,
      },
    });

    await salvarRegrasComissaoMes(2026, 11, {
      [chaveMatriz]: {
        unidadeNome: 'Matriz',
        salarioBase: 2500,
        bonusMetaPercentual: 1.5,
        comissaoPascPercentual: 5,
        comissaoPascBase: 3000,
        comissoesEspeciais: [
          { id: 'esp_pasc', categoria: 'plano_saude', nome: 'PASC', percentual: 5, base: 3000 },
        ],
      },
    });

    // Dezembro já tinha regra salva com base de PASC própria de Dezembro (R$ 4.200) e regra específica de Condado
    await salvarRegrasComissaoMes(2026, 12, {
      [chaveMatriz]: {
        unidadeNome: 'Matriz',
        salarioBase: 2500,
        bonusMetaPercentual: 1.5,
        comissaoPascPercentual: 5,
        comissaoPascBase: 4200,
        comissoesEspeciais: [
          { id: 'esp_pasc', categoria: 'plano_saude', nome: 'PASC', percentual: 5, base: 4200 },
        ],
      },
      [chaveCondado]: {
        unidadeNome: 'Condado',
        salarioBase: 1900,
        bonusMetaPercentual: 2,
      },
    });

    // Usuário volta em Novembro e modifica apenas a Matriz (Salário Base 3500, Bônus 3%, PASC 7%)
    const novAtual = await obterRegrasComissaoMes(2026, 11);
    await salvarRegrasComissaoMes(2026, 11, {
      ...novAtual,
      [chaveMatriz]: {
        ...novAtual[chaveMatriz],
        salarioBase: 3500,
        bonusMetaPercentual: 3,
        comissaoPascPercentual: 7,
        comissoesEspeciais: [
          { id: 'esp_pasc', categoria: 'plano_saude', nome: 'PASC', percentual: 7, base: 3000 },
        ],
        _atualizadoEm: Date.now() + 100,
      },
    });

    // 1. Outubro (anterior) permanece inalterado
    const out = await obterRegrasComissaoMes(2026, 10);
    expect(out[chaveMatriz].salarioBase).toBe(2000);
    expect(out[chaveMatriz].bonusMetaPercentual).toBe(1);

    // 2. Dezembro (já existente) recebe a nova regra da Matriz, preserva sua base própria de PASC (4200) e mantém Condado intacto
    const dez = await obterRegrasComissaoMes(2026, 12);
    expect(dez[chaveMatriz].salarioBase).toBe(3500);
    expect(dez[chaveMatriz].bonusMetaPercentual).toBe(3);
    expect(dez[chaveMatriz].comissoesEspeciais?.[0]).toMatchObject({
      nome: 'PASC',
      percentual: 7,
      base: 4200,
      competenciaBase: '2026-12',
    });
    expect(dez[chaveCondado].salarioBase).toBe(1900);
    expect(dez[chaveCondado].bonusMetaPercentual).toBe(2);

    // 3. Janeiro/2027 (ainda não salvo) herda Matriz atualizada (base zerada) e Condado de Dezembro
    const jan = await obterRegrasComissaoMes(2027, 1);
    expect(jan[chaveMatriz].salarioBase).toBe(3500);
    expect(jan[chaveMatriz].bonusMetaPercentual).toBe(3);
    expect(jan[chaveMatriz].comissoesEspeciais?.[0]).toMatchObject({
      nome: 'PASC',
      percentual: 7,
      base: 0,
      competenciaBase: '2027-01',
    });
    expect(jan[chaveCondado].salarioBase).toBe(1900);

    // 4. Se depois alterar Dezembro para 4000, Novembro continua 3500 e Janeiro passa a herdar 4000
    await salvarRegrasComissaoMes(2026, 12, {
      ...dez,
      [chaveMatriz]: {
        ...dez[chaveMatriz],
        salarioBase: 4000,
        _atualizadoEm: Date.now() + 200,
      },
    });

    const novDepois = await obterRegrasComissaoMes(2026, 11);
    const janDepois = await obterRegrasComissaoMes(2027, 1);
    expect(novDepois[chaveMatriz].salarioBase).toBe(3500);
    expect(janDepois[chaveMatriz].salarioBase).toBe(4000);
  });

  it('sincronização multi-PC cloud-first: dados do Supabase vencem cache local desatualizado de outro computador', async () => {
    const chaveMatriz = obterChaveComissao('Matriz');

    // Simula cache local antigo neste PC (mesmo com relógio local adiantado)
    localStorage.setItem(
      'financeiro_comissoes_unidades_2026_12',
      JSON.stringify({
        _atualizadoEm: Date.now() + 999999,
        [chaveMatriz]: {
          unidadeNome: 'Matriz',
          salarioBase: 1500,
          ajudaCusto: 100,
        },
      })
    );

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = String(input);
      if (url.includes('comissoes_unidades')) {
        return new Response(
          JSON.stringify([
            {
              key: 'tenant:8188:financeiro:comissoes_unidades:2026-12',
              value: {
                _atualizadoEm: Date.now(),
                [chaveMatriz]: {
                  unidadeNome: 'Matriz',
                  salarioBase: 4800,
                  ajudaCusto: 650,
                  _atualizadoEm: Date.now(),
                },
              },
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });

    try {
      const carregado = await obterRegrasComissaoMes(2026, 12);
      expect(carregado[chaveMatriz].salarioBase).toBe(4800);
      expect(carregado[chaveMatriz].ajudaCusto).toBe(650);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
