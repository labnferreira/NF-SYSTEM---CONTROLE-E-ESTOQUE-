import { describe, expect, it } from 'vitest';
import {
  calcularDataLimiteEnvio,
  calcularDiasAtraso,
  conciliarFaturamentoComCaixas,
  gerarChaveConciliacao,
  detectarUnidadesComDuplicidades,
  obterRegrasDuplicidadesCaixas,
  salvarRegrasDuplicidadesCaixas,
  type MapaRegrasDuplicidadesCaixa,
} from './conciliacaoCaixaFaturamentoService';
import { CaixaDiarioItem } from '../utils/financeiroApi';
import { FaturamentoDiarioUnidadeItem } from './faturamentoUnidadesService';

describe('conciliacaoCaixaFaturamentoService', () => {
  describe('calcularDataLimiteEnvio (Prazo D+1 útil)', () => {
    it('segunda-feira vence na terça-feira (+1 dia)', () => {
      // 2026-10-19 é Segunda-feira
      expect(calcularDataLimiteEnvio('2026-10-19')).toBe('2026-10-20');
    });

    it('quinta-feira vence na sexta-feira (+1 dia)', () => {
      // 2026-10-15 é Quinta-feira
      expect(calcularDataLimiteEnvio('2026-10-15')).toBe('2026-10-16');
    });

    it('sexta-feira vence na segunda-feira subsequente (+3 dias)', () => {
      // 2026-10-16 é Sexta-feira
      expect(calcularDataLimiteEnvio('2026-10-16')).toBe('2026-10-19');
    });

    it('sábado vence na segunda-feira subsequente (+2 dias)', () => {
      // 2026-10-17 é Sábado
      expect(calcularDataLimiteEnvio('2026-10-17')).toBe('2026-10-19');
    });

    it('domingo vence na segunda-feira subsequente (+1 dia)', () => {
      // 2026-10-18 é Domingo
      expect(calcularDataLimiteEnvio('2026-10-18')).toBe('2026-10-19');
    });
  });

  describe('calcularDiasAtraso', () => {
    it('data limite no futuro ou hoje retorna status no_prazo e 0 dias de atraso', () => {
      const res = calcularDiasAtraso('2026-10-20', '2026-10-20');
      expect(res.status).toBe('no_prazo');
      expect(res.diasEmAtraso).toBe(0);

      const resFuturo = calcularDiasAtraso('2026-10-22', '2026-10-20');
      expect(resFuturo.status).toBe('no_prazo');
      expect(resFuturo.diasEmAtraso).toBe(0);
    });

    it('data de hoje posterior à data limite retorna em_atraso com o número exato de dias', () => {
      // Limite era 2026-10-16, hoje é 2026-10-20 -> 4 dias de atraso
      const res = calcularDiasAtraso('2026-10-16', '2026-10-20');
      expect(res.status).toBe('em_atraso');
      expect(res.diasEmAtraso).toBe(4);
    });
  });

  describe('conciliarFaturamentoComCaixas', () => {
    const mockFaturamentos: FaturamentoDiarioUnidadeItem[] = [
      // Unidade A - Dia 10/10 com caixa pago
      {
        id: 'f1',
        ano: 2026,
        mes: 10,
        dia: 10,
        data: '2026-10-10',
        unidadeNome: 'Petrolina',
        valorTotal: 1000,
        valorDinheiro: 400,
        valorPix: 300,
        valorDebito: 200,
        valorCredito: 100,
      },
      // Unidade A - Dia 14/10 sem caixa (atrasado)
      {
        id: 'f2',
        ano: 2026,
        mes: 10,
        dia: 14,
        data: '2026-10-14',
        unidadeNome: 'Petrolina',
        valorTotal: 1500,
        valorDinheiro: 500,
        valorPix: 500,
        valorDebito: 300,
        valorCredito: 200,
      },
      // Unidade B - Dia 20/10 (faturado hoje, no prazo D+1)
      {
        id: 'f3',
        ano: 2026,
        mes: 10,
        dia: 20,
        data: '2026-10-20',
        unidadeNome: 'Juazeiro',
        valorTotal: 800,
        valorDinheiro: 200,
        valorPix: 600,
        valorDebito: 0,
        valorCredito: 0,
      },
      // Faturamento zerado (não deve gerar obrigação de caixa)
      {
        id: 'f4',
        ano: 2026,
        mes: 10,
        dia: 15,
        data: '2026-10-15',
        unidadeNome: 'Juazeiro',
        valorTotal: 0,
        valorDinheiro: 0,
        valorPix: 0,
        valorDebito: 0,
        valorCredito: 0,
      },
    ];

    const mockCaixas: CaixaDiarioItem[] = [
      {
        id: 'c1',
        unidadeNome: 'PETROLINA',
        dataCaixa: '2026-10-10',
        dataRecebimento: '2026-10-12',
        valorDinheiro: 400,
        valorPix: 300,
        valorDebito: 200,
        valorCredito: 100,
        valorOutros: 0,
        valorTotal: 1000,
        status: 'conferido',
        responsavel: 'Financeiro',
      },
    ];

    it('cruza corretamente e identifica caixas quitados, em atraso e no prazo', () => {
      const hoje = '2026-10-21';
      const relatorio = conciliarFaturamentoComCaixas(mockFaturamentos, mockCaixas, hoje);

      // Deve ter 2 unidades com faturamento > 0
      expect(relatorio.unidades.length).toBe(2);

      // Petrolina deve estar com 1 caixa devendo (dia 14/10) e 1 enviado (dia 10/10)
      const uPetrolina = relatorio.unidades.find((u) => u.unidadeNome.includes('Petrolina'));
      expect(uPetrolina).toBeDefined();
      expect(uPetrolina?.totalDiasFaturados).toBe(2);
      expect(uPetrolina?.totalCaixasEnviados).toBe(1);
      expect(uPetrolina?.totalCaixasDevendo).toBe(1);
      expect(uPetrolina?.valorTotalFaturadoSemCaixa).toBe(1500);
      expect(uPetrolina?.maiorAtrasoDias).toBe(6);
      expect(uPetrolina?.statusGeral).toBe('critico'); // 6 dias de atraso é crítico (>= 3 dias)
      expect(uPetrolina?.diasDevidos[0].dataFaturamento).toBe('2026-10-14');
      expect(uPetrolina?.diasDevidos[0].status).toBe('em_atraso');

      // Juazeiro faturou dia 20/10. Com prazo D+1 (21/10), hoje (21/10) ainda está no prazo
      const uJuazeiro = relatorio.unidades.find((u) => u.unidadeNome.includes('Juazeiro'));
      expect(uJuazeiro).toBeDefined();
      expect(uJuazeiro?.totalDiasFaturados).toBe(1);
      expect(uJuazeiro?.totalCaixasDevendo).toBe(0);
      expect(uJuazeiro?.totalCaixasNoPrazo).toBe(1);
      expect(uJuazeiro?.statusGeral).toBe('em_dia');

      // Indicadores gerais
      expect(relatorio.totalGeralCaixasDevendo).toBe(1);
      expect(relatorio.totalUnidadesComAtraso).toBe(1);
      expect(relatorio.valorGeralRetidoSemEnvio).toBe(1500);
    });

    it('filtra por competência quando especificado', () => {
      const relatorioNovembro = conciliarFaturamentoComCaixas(mockFaturamentos, mockCaixas, '2026-11-01', '2026-11');
      expect(relatorioNovembro.unidades.length).toBe(0);
      expect(relatorioNovembro.totalGeralCaixasDevendo).toBe(0);
    });

    it('respeita configuração de duplicidades e cobra envio de caixa apenas da divisão escolhida', () => {
      const hoje = '2026-10-21';
      // Unidade Serra Negra com 2 duplicidades/divisões: 'Geral' e 'Atendente Letícia'
      const faturamentosDuplicidades: FaturamentoDiarioUnidadeItem[] = [
        {
          id: 'sn-1',
          ano: 2026,
          mes: 10,
          dia: 10,
          data: '2026-10-10',
          unidadeNome: 'Serra Negra',
          divisaoId: 'div-1',
          divisaoNome: 'Geral / Base',
          valorTotal: 500,
          valorDinheiro: 200,
          valorPix: 300,
          valorDebito: 0,
          valorCredito: 0,
        },
        {
          id: 'sn-2',
          ano: 2026,
          mes: 10,
          dia: 12, // Neste dia apenas Atendente Letícia faturou
          data: '2026-10-12',
          unidadeNome: 'Serra Negra',
          divisaoId: 'div-2',
          divisaoNome: 'Atendente Letícia',
          valorTotal: 250,
          valorDinheiro: 100,
          valorPix: 150,
          valorDebito: 0,
          valorCredito: 0,
        },
      ];

      // Caso 1: Sem regra (ambas contam, gerando 2 dias de obrigatoriedade)
      const relatorioPadrao = conciliarFaturamentoComCaixas(faturamentosDuplicidades, [], hoje);
      const uSemRegra = relatorioPadrao.unidades.find((u) => u.unidadeNome.includes('Serra Negra'));
      expect(uSemRegra?.totalDiasFaturados).toBe(2);
      expect(uSemRegra?.totalCaixasDevendo).toBe(2);

      // Caso 2: Com regra configurando que APENAS 'div-1' (Geral) manda caixa para a matriz
      const regras: MapaRegrasDuplicidadesCaixa = {
        'serra negra': {
          unidadeNome: 'Serra Negra',
          modoEnvio: 'apenas_divisao',
          divisaoId: 'div-1',
          divisaoNome: 'Geral / Base',
        },
      };

      const relatorioComRegra = conciliarFaturamentoComCaixas(faturamentosDuplicidades, [], hoje, undefined, regras);
      const uComRegra = relatorioComRegra.unidades.find((u) => u.unidadeNome.includes('Serra Negra'));

      // Apenas o dia 10 (Geral) deve ser cobrado; o dia 12 (Atendente Letícia) foi dispensado de mandar caixa
      expect(uComRegra?.totalDiasFaturados).toBe(1);
      expect(uComRegra?.totalCaixasDevendo).toBe(1);
      expect(uComRegra?.valorTotalFaturadoSemCaixa).toBe(500);
      expect(uComRegra?.diasDevidos[0].dataFaturamento).toBe('2026-10-10');
    });

    it('detectarUnidadesComDuplicidades identifica unidades com múltiplas divisões no faturamento ou em configurações', () => {
      const faturamentos: FaturamentoDiarioUnidadeItem[] = [
        {
          id: 'sn-1',
          ano: 2026,
          mes: 10,
          dia: 10,
          data: '2026-10-10',
          unidadeNome: 'Serra Negra',
          divisaoId: 'div-1',
          divisaoNome: 'Geral',
          valorTotal: 500,
          valorDinheiro: 0,
          valorPix: 0,
          valorDebito: 0,
          valorCredito: 0,
        },
        {
          id: 'sn-2',
          ano: 2026,
          mes: 10,
          dia: 11,
          data: '2026-10-11',
          unidadeNome: 'Serra Negra',
          divisaoId: 'div-2',
          divisaoNome: 'Atendente Letícia',
          valorTotal: 300,
          valorDinheiro: 0,
          valorPix: 0,
          valorDebito: 0,
          valorCredito: 0,
        },
        {
          id: 'mon-1',
          ano: 2026,
          mes: 10,
          dia: 10,
          data: '2026-10-10',
          unidadeNome: 'Monteiro',
          valorTotal: 400,
          valorDinheiro: 0,
          valorPix: 0,
          valorDebito: 0,
          valorCredito: 0,
        },
      ];

      const duplicidades = detectarUnidadesComDuplicidades(faturamentos);
      // Deve detectar Serra Negra (com 2 divisões) e ignorar Monteiro (sem divisões)
      expect(duplicidades.length).toBe(1);
      expect(duplicidades[0].unidadeCanonico).toBe('Serra Negra');
      expect(duplicidades[0].divisoes.length).toBe(2);
      expect(duplicidades[0].divisoes.map((d) => d.nome)).toContain('Geral');
      expect(duplicidades[0].divisoes.map((d) => d.nome)).toContain('Atendente Letícia');
    });

    it('persiste e recupera regras de duplicidades localmente', async () => {
      localStorage.clear();
      const regrasParaSalvar: MapaRegrasDuplicidadesCaixa = {
        'matriz': {
          unidadeNome: 'Matriz',
          modoEnvio: 'apenas_divisao',
          divisaoId: 'div-1',
          divisaoNome: 'Geral',
        },
      };

      await salvarRegrasDuplicidadesCaixas(regrasParaSalvar);
      const recuperadas = await obterRegrasDuplicidadesCaixas();
      expect(recuperadas['matriz']).toBeDefined();
      expect(recuperadas['matriz'].divisaoNome).toBe('Geral');
    });

    it('contém as unidades com faturamento de /app/financeiro/faturamento/unidades, mostrando as que faltam mandar ou não seus caixas', () => {
      const hoje = '2026-11-05';
      const competencia = '2026-10';

      // Faturamento mensal vindo de /app/financeiro/faturamento/unidades
      const itensFaturamentoMensal = [
        // Unidade 1: faturou R$ 15.000, mas não enviou nenhum caixa
        {
          id: 'fat-1',
          ano: 2026,
          mes: 10,
          unidadeNome: 'Monteiro',
          valorTotal: 15000,
          valorDinheiro: 3000,
          valorPix: 7000,
          valorDebito: 3000,
          valorCredito: 2000,
        },
        // Unidade 2: faturou R$ 22.000 e já enviou seus caixas à matriz
        {
          id: 'fat-2',
          ano: 2026,
          mes: 10,
          unidadeNome: 'Arcoverde',
          valorTotal: 22000,
          valorDinheiro: 4000,
          valorPix: 10000,
          valorDebito: 5000,
          valorCredito: 3000,
        },
        // Unidade 3: cadastrada com faturamento zerado (não deve constar)
        {
          id: 'fat-3',
          ano: 2026,
          mes: 10,
          unidadeNome: 'Unidade Inativa Sem Faturamento',
          valorTotal: 0,
          valorDinheiro: 0,
          valorPix: 0,
          valorDebito: 0,
          valorCredito: 0,
        },
      ];

      // Caixas registrados na Matriz para a competência
      const caixasMatriz: CaixaDiarioItem[] = [
        {
          id: 'cx-arc-1',
          unidadeNome: 'Arcoverde',
          dataCaixa: '2026-10-15',
          dataRecebimento: '2026-10-16',
          valorDinheiro: 4000,
          valorPix: 10000,
          valorDebito: 5000,
          valorCredito: 3000,
          valorTotal: 22000,
          status: 'conferido',
          responsavel: 'Tesouraria',
        },
      ];

      const relatorio = conciliarFaturamentoComCaixas(
        [],
        caixasMatriz,
        hoje,
        competencia,
        undefined,
        undefined,
        itensFaturamentoMensal
      );

      // Deve conter exatamente as unidades que tiveram faturamento em /app/financeiro/faturamento/unidades
      expect(relatorio.unidades.length).toBe(2);
      const nomes = relatorio.unidades.map((u) => u.unidadeNome);
      expect(nomes).toContain('Monteiro');
      expect(nomes).toContain('Arcoverde');
      expect(nomes).not.toContain('Unidade Inativa Sem Faturamento');

      // Unidade que FALTA mandar caixa (Monteiro)
      const uFaltaMandar = relatorio.unidades.find((u) => u.unidadeNome === 'Monteiro');
      expect(uFaltaMandar).toBeDefined();
      expect(uFaltaMandar?.totalCaixasDevendo).toBe(1);
      expect(uFaltaMandar?.totalCaixasEnviados).toBe(0);
      expect(uFaltaMandar?.valorTotalFaturadoSemCaixa).toBe(15000);
      expect(uFaltaMandar?.valorTotalDinheiroSemCaixa).toBe(3000);
      expect(uFaltaMandar?.statusGeral).toBe('critico');

      // Unidade que NÃO FALTA mandar caixa (Arcoverde)
      const uNaoFaltaMandar = relatorio.unidades.find((u) => u.unidadeNome === 'Arcoverde');
      expect(uNaoFaltaMandar).toBeDefined();
      expect(uNaoFaltaMandar?.totalCaixasDevendo).toBe(0);
      expect(uNaoFaltaMandar?.totalCaixasEnviados).toBe(1);
      expect(uNaoFaltaMandar?.valorTotalFaturadoSemCaixa).toBe(0);
      expect(uNaoFaltaMandar?.statusGeral).toBe('em_dia');

      // Totais consolidados
      expect(relatorio.totalGeralCaixasDevendo).toBe(1);
      expect(relatorio.totalGeralCaixasEnviados).toBe(1);
      expect(relatorio.totalUnidadesComAtraso).toBe(1);
      expect(relatorio.valorGeralRetidoSemEnvio).toBe(15000);
    });
  });
});
