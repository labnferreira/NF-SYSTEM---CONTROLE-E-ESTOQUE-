import { describe, it, expect } from 'vitest';
import { extrairDadosDoNomeArquivoConta } from './contasPagarNomeParser';

describe('extrairDadosDoNomeArquivoConta', () => {
  const unidades = ['MATRIZ', 'UNIDADE SERRA NEGRA', 'CATINGUEIRA', 'SANTA GERTRUDES'];
  const tipos = ['Energia Elétrica', 'Água', 'Aluguel', 'Internet', 'Telefonia'];

  it('extrai data, tipo, unidade e valor do formato padrão oficial do sistema mapeando Patos para Matriz', () => {
    const nome = '10.15 - ENERGIA ELÉTRICA - UNIDADE PATOS - R$ 350,00.pdf';
    const dados = extrairDadosDoNomeArquivoConta(nome, unidades, tipos, 2026);

    expect(dados.dataVencimento).toBe('2026-10-15');
    expect(dados.tipoConta).toBe('Energia Elétrica');
    expect(dados.unidadeNome).toBe('Matriz');
    expect(dados.valor).toBe('350.00');
    expect(dados.detectados).toContain('Data de Vencimento');
    expect(dados.detectados).toContain('Valor');
    expect(dados.detectados).toContain('Unidade');
    expect(dados.detectados).toContain('Tipo de Conta');
  });

  it('extrai valor formatado com milhares e sem espaço no R$', () => {
    const nome = '10.20 - ALUGUEL - PATOS - R$1.500,00.pdf';
    const dados = extrairDadosDoNomeArquivoConta(nome, unidades, tipos, 2026);

    expect(dados.dataVencimento).toBe('2026-10-20');
    expect(dados.tipoConta).toBe('Aluguel');
    expect(dados.unidadeNome).toBe('Matriz');
    expect(dados.valor).toBe('1500.00');
  });

  it('extrai com data em formato ISO YYYY-MM-DD e valor simples', () => {
    const nome = '2026-11-05 - AGUA - MATRIZ - 120,50.pdf';
    const dados = extrairDadosDoNomeArquivoConta(nome, unidades, tipos, 2026);

    expect(dados.dataVencimento).toBe('2026-11-05');
    expect(dados.tipoConta).toBe('Água');
    expect(dados.unidadeNome).toBe('MATRIZ');
    expect(dados.valor).toBe('120.50');
  });

  it('extrai com data em formato brasileiro DD-MM-YYYY', () => {
    const nome = '25-10-2026 - INTERNET - SERRA NEGRA - R$ 99,90.pdf';
    const dados = extrairDadosDoNomeArquivoConta(nome, unidades, tipos, 2026);

    expect(dados.dataVencimento).toBe('2026-10-25');
    expect(dados.tipoConta).toBe('Internet');
    expect(dados.unidadeNome).toBe('UNIDADE SERRA NEGRA');
    expect(dados.valor).toBe('99.90');
  });

  it('reconhece sinônimo "LUZ" como "Energia Elétrica" e Patos como Matriz', () => {
    const nome = '10.12 - LUZ - PATOS - R$ 412,30.pdf';
    const dados = extrairDadosDoNomeArquivoConta(nome, unidades, tipos, 2026);

    expect(dados.dataVencimento).toBe('2026-10-12');
    expect(dados.tipoConta).toBe('Energia Elétrica');
    expect(dados.unidadeNome).toBe('Matriz');
    expect(dados.valor).toBe('412.30');
  });

  it('suporta nomes de arquivo com underscores no lugar de espaços', () => {
    const nome = '10.15_-_ENERGIA_ELETRICA_-_UNIDADE_PATOS_-_R$350,00.pdf';
    const dados = extrairDadosDoNomeArquivoConta(nome, unidades, tipos, 2026);

    expect(dados.dataVencimento).toBe('2026-10-15');
    expect(dados.tipoConta).toBe('Energia Elétrica');
    expect(dados.unidadeNome).toBe('Matriz');
    expect(dados.valor).toBe('350.00');
  });
});
