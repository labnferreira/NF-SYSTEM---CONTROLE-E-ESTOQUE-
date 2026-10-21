import { describe, expect, it } from 'vitest';
import {
  filtrarRegrasImportacaoPadraoPendentes,
  FINANCEIRO_CATALOGOS_PADRAO_LEGADO,
  normalizeFinanceiroRuleKeyword,
  extrairPalavraChaveDeNomeArquivo,
  regraCorrespondeAoTexto,
  encontrarRegraAplicavel,
} from './financeiroImportRulesDefaults';

describe('financeiroImportRulesDefaults', () => {
  it('normaliza palavras-chave ignorando acentos e caixa', () => {
    expect(normalizeFinanceiroRuleKeyword('  Cartao de Credito  ')).toBe('cartao de credito');
    expect(normalizeFinanceiroRuleKeyword('Água')).toBe('agua');
  });

  it('retorna apenas regras padrao ainda nao cadastradas', () => {
    const pendentes = filtrarRegrasImportacaoPadraoPendentes([
      {
        id: '1',
        palavra_chave: 'Uber',
        custo: 'Transporte',
      },
      {
        id: '2',
        palavra_chave: 'Água',
        custo: 'Utilidades',
      },
    ]);

    expect(pendentes.some((item) => item.palavra_chave === 'uber')).toBe(false);
    expect(pendentes.some((item) => item.palavra_chave === 'agua')).toBe(false);
    expect(pendentes.some((item) => item.palavra_chave === 'pix')).toBe(true);
  });

  it('expõe catalogos padrao para regras legadas', () => {
    expect(FINANCEIRO_CATALOGOS_PADRAO_LEGADO.custo).toContain('Transporte');
    expect(FINANCEIRO_CATALOGOS_PADRAO_LEGADO.forma_pagamento).toContain('PIX');
    expect(FINANCEIRO_CATALOGOS_PADRAO_LEGADO.tipo).toContain('Despesa Operacional');
  });

  describe('extrairPalavraChaveDeNomeArquivo', () => {
    it('extrai corretamente a palavra-chave limpa removendo data e valor do padrão especial', () => {
      expect(extrairPalavraChaveDeNomeArquivo('01.05 - 1.000,00 - Aluguel Jatobá.jpeg')).toBe('Aluguel Jatobá');
      expect(extrairPalavraChaveDeNomeArquivo('04.08 - 1.739,35- CDH 3 de 3.jpg')).toBe('CDH');
      expect(extrairPalavraChaveDeNomeArquivo('21.09 - 150,00 - Padaria Real.png')).toBe('Padaria Real');
      expect(extrairPalavraChaveDeNomeArquivo('Foto 21.09 - 150,00 - Fornecedor X.png')).toBe('Fornecedor X');
      expect(extrairPalavraChaveDeNomeArquivo('Comprovante_Enel_Agosto.pdf')).toBe('Enel Agosto');
      expect(extrairPalavraChaveDeNomeArquivo('Comprovante de pagamento - CEMIG - R$ 250,00.pdf')).toBe('CEMIG');
      expect(extrairPalavraChaveDeNomeArquivo('Aluguel Jatobá.pdf')).toBe('Aluguel Jatobá');
    });
  });

  describe('regraCorrespondeAoTexto', () => {
    it('respeita limites de palavra evitando correspondências falsas em números ou substrings', () => {
      // 99 não pode casar em 199,00
      expect(regraCorrespondeAoTexto('99', '01.05 - 199,00 - Padaria.jpeg')).toBe(false);
      // 99 casa quando for palavra isolada
      expect(regraCorrespondeAoTexto('99', 'Recibo corrida 99 taxi.pdf')).toBe(true);
      // CD não pode casar dentro de CDH
      expect(regraCorrespondeAoTexto('CD', '04.08 - 1.739,35- CDH 3 de 3.jpg')).toBe(false);
      // CDH casa perfeitamente
      expect(regraCorrespondeAoTexto('CDH', '04.08 - 1.739,35- CDH 3 de 3.jpg')).toBe(true);
      // Aluguel Jatobá casa mesmo com pontuações no arquivo
      expect(regraCorrespondeAoTexto('Aluguel Jatobá', '01.05 - 1.000,00 - Aluguel Jatobá.jpeg')).toBe(true);
    });
  });

  describe('encontrarRegraAplicavel', () => {
    it('prioriza regras mais específicas (palavras-chave mais longas) sobre regras genéricas', () => {
      const regras = [
        {
          id: '1',
          palavra_chave: 'Aluguel',
          custo: 'Estrutura',
          unidade: 'Matriz',
        },
        {
          id: '2',
          palavra_chave: 'Aluguel Jatobá',
          custo: 'Estrutura',
          unidade: 'Jatobá',
        },
      ];

      const resultado = encontrarRegraAplicavel(
        { descricao: '01.05 - 1.000,00 - Aluguel Jatobá' },
        '01.05 - 1.000,00 - Aluguel Jatobá.jpeg',
        regras,
      );

      // Deve escolher "Aluguel Jatobá" e não "Aluguel"
      expect(resultado?.id).toBe('2');
      expect(resultado?.unidade).toBe('Jatobá');
    });

    it('não casa falsamente em campos de formulário como tipo ou forma de pagamento', () => {
      const regras = [
        {
          id: 'regra-pix',
          palavra_chave: 'pix',
          tipo: 'Despesa Operacional',
        },
      ];

      // O arquivo é para "CDH Diagnóstica" pago via PIX
      const resultado = encontrarRegraAplicavel(
        {
          descricao: '04.08 - 1.739,35 - CDH',
          forma_pagamento: 'PIX', // Não deve casar na forma de pagamento
          tipo: 'Despesa Fixa',
        },
        '04.08 - 1.739,35 - CDH.jpg',
        regras,
      );

      expect(resultado).toBeNull();
    });
  });
});
