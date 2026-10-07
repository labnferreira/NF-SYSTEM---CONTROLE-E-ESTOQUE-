import { describe, it, expect } from 'vitest';
import {
  isMatriz8188,
  calcularDataAlvoWorklab,
  obterUnidadesWorklabMapeamento,
  gerarCodigoUnidadeWorklab,
} from './constants';
import { identificarCodigoUnidadePorNomeArquivo } from './worklabBatchParser';
import { interpretarMensagemContingenciaComIA, auditarConsistenciaWorklab } from './worklabAiAgent';

describe('Integração Worklab - Matriz 8188', () => {
  describe('Isolamento Multi-tenant (isMatriz8188)', () => {
    it('permite acesso apenas para a Matriz com código ou slug 8188', () => {
      expect(isMatriz8188({ role: 'admin', matrizCodigo: '8188' })).toBe(true);
      expect(isMatriz8188({ role: 'gestor', matrizSlug: '8188' })).toBe(true);
      expect(isMatriz8188({ role: 'admin', matrizCodigo: '0001' })).toBe(false);
      expect(isMatriz8188({ role: 'admin', matrizCodigo: '1020' })).toBe(false);
      expect(isMatriz8188(null)).toBe(false);
      expect(isMatriz8188(undefined)).toBe(false);
    });
  });

  describe('Identificação dos Nomes dos Arquivos Worklab', () => {
    it('identifica corretamente os 10 arquivos do Worklab', () => {
      expect(identificarCodigoUnidadePorNomeArquivo('movimento_diario_CAC.xls')).toBe('CAC');
      expect(identificarCodigoUnidadePorNomeArquivo('movimento_diario_DET.xls')).toBe('DET');
      expect(identificarCodigoUnidadePorNomeArquivo('movimento_diario_JTB.xls')).toBe('JTB');
      expect(identificarCodigoUnidadePorNomeArquivo('movimento_diario_SBG.xls')).toBe('SBG');
      expect(identificarCodigoUnidadePorNomeArquivo('movimento_diario_VIS.xls')).toBe('VIS');
      expect(identificarCodigoUnidadePorNomeArquivo('movimento_diario_SJE.xls')).toBe('SJE');
      expect(identificarCodigoUnidadePorNomeArquivo('movimento_diario_CON.xls')).toBe('CON');
      expect(identificarCodigoUnidadePorNomeArquivo('movimento_diario_SNE.xls')).toBe('SNE');
      expect(identificarCodigoUnidadePorNomeArquivo('movimento_diario_SNE_CFS.xls')).toBe('SNE_CFS');
      expect(identificarCodigoUnidadePorNomeArquivo('movimento_diario_MTZ.xls')).toBe('MTZ');
    });

    it('dá precedência para SNE_CFS frente a SNE geral', () => {
      expect(identificarCodigoUnidadePorNomeArquivo('movimento_diario_SNE_CFS.xls')).toBe('SNE_CFS');
      expect(identificarCodigoUnidadePorNomeArquivo('SNE_CFS.xlsx')).toBe('SNE_CFS');
      expect(identificarCodigoUnidadePorNomeArquivo('movimento_diario_SNE.xls')).toBe('SNE');
    });
  });

  describe('Regras de Dias Úteis e Sábados da Matriz 8188', () => {
    it('na segunda-feira, unidades com sábado buscam o sábado (2 dias atrás)', () => {
      // 2026-10-05 é Segunda-feira
      const segunda = new Date(2026, 9, 5); // mês 9 é outubro no JS
      const resDet = calcularDataAlvoWorklab('DET', segunda);
      expect(resDet.ehSabado).toBe(true);
      expect(resDet.dataIso).toBe('2026-10-03'); // Sábado 03/10

      const resMtz = calcularDataAlvoWorklab('MTZ', segunda);
      expect(resMtz.ehSabado).toBe(true);
      expect(resMtz.dataIso).toBe('2026-10-03');

      const resSneCfs = calcularDataAlvoWorklab('SNE_CFS', segunda);
      expect(resSneCfs.ehSabado).toBe(true);
      expect(resSneCfs.dataIso).toBe('2026-10-03');
    });

    it('na segunda-feira, unidades sem sábado buscam a sexta-feira (3 dias atrás)', () => {
      const segunda = new Date(2026, 9, 5);
      const resCac = calcularDataAlvoWorklab('CAC', segunda);
      expect(resCac.ehSabado).toBe(false);
      expect(resCac.dataIso).toBe('2026-10-02'); // Sexta-feira 02/10

      const resJtb = calcularDataAlvoWorklab('JTB', segunda);
      expect(resJtb.ehSabado).toBe(false);
      expect(resJtb.dataIso).toBe('2026-10-02');
    });
  });

  describe('Agente de IA: Contingência e Auditoria da Matriz 8188', () => {
    it('interpreta mensagem de WhatsApp e extrai faturamento e meios de pagamento', async () => {
      const msg = 'Fechamento Jatobá 06/10: Total R$ 1.500,00, Dinheiro R$ 500,00, Pix R$ 800,00, Débito R$ 200,00';
      const res = await interpretarMensagemContingenciaComIA(msg, 2026, 10, '2026-10-06');
      expect(res.sucesso).toBe(true);
      expect(res.item).toBeDefined();
      expect(res.item?.unidadeNome).toBe('Jatobá');
      expect(res.item?.valorTotal).toBe(1500);
      expect(res.item?.valorDinheiro).toBe(500);
      expect(res.item?.valorPix).toBe(800);
      expect(res.item?.valorDebito).toBe(200);
    });

    it('gera relatório de auditoria apontando total consolidado e pendências', () => {
      const mockResultado = {
        statusUnidades: {
          CAC: { codigo: 'CAC', nomeExibicao: 'Cacimba de Areia', arquivoRecebido: true, valorTotal: 1000, valorDinheiro: 400, valorPix: 600, valorDebito: 0, valorCredito: 0, valorOutros: 0, linhasQtd: 1 },
          SNE_CFS: { codigo: 'SNE_CFS', nomeExibicao: 'Serra Negra', divisaoExibicao: 'CARTÃO FIDELIDADE - SN', arquivoRecebido: true, valorTotal: 300, valorDinheiro: 0, valorPix: 300, valorDebito: 0, valorCredito: 0, valorOutros: 0, linhasQtd: 1 },
        } as any,
        totalArquivos: 2,
        totalReconhecidos: 2,
        totalGeral: 1300,
        totalDinheiro: 400,
        totalPix: 900,
        totalDebito: 0,
        totalCredito: 0,
        totalOutros: 0,
        itensParaGravar: [],
        erros: [],
      };

      const relatorio = auditarConsistenciaWorklab(mockResultado);
      expect(relatorio).toContain('Total Consolidado do Dia: R$ 1.300,00');
      expect(relatorio).toContain('CARTÃO FIDELIDADE');
      expect(relatorio).toContain('PENDÊNCIAS DE ARQUIVO');
    });
  });

  describe('Mapeamento Dinâmico a partir de Configuração das Unidades (Faturamento e Metas)', () => {
    it('mantém as 10 unidades base quando não há configuração customizada', () => {
      const unidades = obterUnidadesWorklabMapeamento(null);
      expect(unidades.length).toBe(10);
      expect(unidades.some((u) => u.codigo === 'CAC')).toBe(true);
      expect(unidades.some((u) => u.codigo === 'MTZ')).toBe(true);
      expect(unidades.some((u) => u.codigo === 'SNE_CFS')).toBe(true);
    });

    it('adiciona nova unidade marcada como "Fatura" (temFaturamento: true) para a Central Worklab', () => {
      const configMock = {
        teixeira: {
          unidadeNome: 'Teixeira',
          temFaturamento: true,
          temMeta: true,
          visivelNoFaturamento: true,
        },
      };

      const unidades = obterUnidadesWorklabMapeamento(configMock);
      expect(unidades.length).toBe(11);
      const nova = unidades.find((u) => u.nomeNFSystem === 'Teixeira');
      expect(nova).toBeDefined();
      expect(nova?.codigo).toBe('TEI');
      expect(nova?.termoBusca).toBe('Teixeira');
    });

    it('gera código sem colisão quando uma nova unidade é adicionada', () => {
      const codigos = new Set(['CAC', 'DET', 'TEI']);
      const codigo = gerarCodigoUnidadeWorklab('Teixeira', codigos);
      expect(codigo).not.toBe('TEI');
      expect(typeof codigo).toBe('string');
      expect(codigo.length).toBeGreaterThanOrEqual(3);
    });

    it('identifica arquivo de faturamento da nova unidade mapeada dinamicamente', () => {
      const configMock = {
        teixeira: {
          unidadeNome: 'Teixeira',
          temFaturamento: true,
          temMeta: true,
          visivelNoFaturamento: true,
        },
        princesa_isabel: {
          unidadeNome: 'Princesa Isabel',
          temFaturamento: true,
          temMeta: false,
          visivelNoFaturamento: true,
        },
      };

      const unidadesMapeadas = obterUnidadesWorklabMapeamento(configMock);
      expect(unidadesMapeadas.length).toBe(12);

      // Reconhece pelo código gerado ou pelo nome no arquivo
      const codTei = identificarCodigoUnidadePorNomeArquivo('movimento_diario_TEI.xls', unidadesMapeadas);
      expect(codTei).toBe('TEI');

      const codTeiNome = identificarCodigoUnidadePorNomeArquivo('relatorio_teixeira_outubro.xls', unidadesMapeadas);
      expect(codTeiNome).toBe('TEI');

      const codPriNome = identificarCodigoUnidadePorNomeArquivo('movimento_diario_princesa_isabel.xls', unidadesMapeadas);
      expect(codPriNome).toBe('PRI');
    });

    it('exclui unidade base se o usuário marcar explicitamente como "Não Fatura" (temFaturamento: false)', () => {
      const configMock = {
        cacimba_de_areia: {
          unidadeNome: 'Cacimba de Areia',
          temFaturamento: false, // Marcado como Não Fatura
          temMeta: true,
          visivelNoFaturamento: true,
        },
      };

      const unidades = obterUnidadesWorklabMapeamento(configMock);
      expect(unidades.length).toBe(9);
      expect(unidades.some((u) => u.codigo === 'CAC')).toBe(false);
    });
  });
});
