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

  it('puxa o tipo automaticamente a partir das palavras-chave das regras de importação (/app/financeiro/configuracoes)', () => {
    const regras = [
      {
        id: 'regra-1',
        palavra_chave: 'energisa',
        tipo: 'Energia Elétrica',
        custo: 'Utilidades',
      },
      {
        id: 'regra-2',
        palavra_chave: 'cagepa',
        tipo: 'Água',
        custo: 'Utilidades',
      },
      {
        id: 'regra-3',
        palavra_chave: 'brisanet',
        tipo: 'Internet',
        custo: 'Tecnologia',
        unidade: 'Santa Gertrudes',
      },
      {
        id: 'regra-4',
        palavra_chave: 'uber',
        custo: 'Transporte',
      },
    ];

    // Arquivo mencionando apenas "Energisa"
    const dados1 = extrairDadosDoNomeArquivoConta('fatura_energisa_11_2026.pdf', unidades, tipos, 2026, regras);
    expect(dados1.tipoConta).toBe('Energia Elétrica');
    expect(dados1.regraAplicada).toBe('energisa');
    expect(dados1.detectados).toContain('Tipo de Conta');

    // Arquivo mencionando "Cagepa"
    const dados2 = extrairDadosDoNomeArquivoConta('boleto_cagepa_venc_10.15.pdf', unidades, tipos, 2026, regras);
    expect(dados2.tipoConta).toBe('Água');
    expect(dados2.regraAplicada).toBe('cagepa');

    // Arquivo mencionando "BrisaNet" (puxa tipo Internet e unidade Santa Gertrudes da regra)
    const dados3 = extrairDadosDoNomeArquivoConta('documento_brisanet_fibra.pdf', unidades, tipos, 2026, regras);
    expect(dados3.tipoConta).toBe('Internet');
    expect(dados3.unidadeNome).toBe('Santa Gertrudes');
    expect(dados3.regraAplicada).toBe('brisanet');

    // Arquivo com Uber mapeado para custo Transporte
    const dados4 = extrairDadosDoNomeArquivoConta('recibo_uber_viagem.pdf', unidades, [...tipos, 'Transporte'], 2026, regras);
    expect(dados4.tipoConta).toBe('Transporte');
    expect(dados4.regraAplicada).toBe('uber');
  });

  it('ajusta automaticamente para o próximo ano (2027) quando o mês do boleto MM.DD é anterior ao mês atual (virada de ano)', () => {
    // Em Dezembro/2026 (mês 12), boletos de Janeiro (01.07, 01.10) pertencem a 2027
    const boletoJan = extrairDadosDoNomeArquivoConta(
      '01.07 - DIAGFARMA - MATRIZ - 2784,60.pdf',
      unidades,
      tipos,
      2026,
      undefined,
      12
    );
    expect(boletoJan.dataVencimento).toBe('2027-01-07');

    // Já um boleto de Dezembro (12.15) enviado em Dezembro/2026 permanece em 2026
    const boletoDez = extrairDadosDoNomeArquivoConta(
      '12.15 - ENERGIA - MATRIZ - 450,00.pdf',
      unidades,
      tipos,
      2026,
      undefined,
      12
    );
    expect(boletoDez.dataVencimento).toBe('2026-12-15');

    // Ano explícito no nome sempre prevalece
    const boletoExplicito = extrairDadosDoNomeArquivoConta(
      '12.10 - 2027 - ENERGIA - MATRIZ - 450,00.pdf',
      unidades,
      tipos,
      2026,
      undefined,
      12
    );
    expect(boletoExplicito.dataVencimento).toBe('2027-12-10');
  });
});
