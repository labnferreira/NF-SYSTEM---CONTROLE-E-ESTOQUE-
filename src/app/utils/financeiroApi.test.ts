import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  financeiroCriarRegraImportacao,
  financeiroExcluirRegraImportacao,
  financeiroListarCatalogos,
  financeiroListarRegrasImportacao,
  financeiroSalvarCatalogos,
} from './financeiroApi';
import { setSession } from './session';

const createJsonResponse = (body: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(body), {
    status: init?.status ?? 200,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  });

const createTextResponse = (body: string, init?: ResponseInit) =>
  new Response(body, {
    status: init?.status ?? 200,
    headers: init?.headers,
  });

describe('financeiroApi fallback local', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    setSession({
      role: 'gestor',
      nome: 'Gestor Teste',
      email: 'gestor@lab.com',
      matrizSlug: 'matriz-teste',
      matrizCodigo: '1234',
    });
  });

  it('mantém exclusões de catálogo quando o PUT remoto retorna 404', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(createTextResponse('404 Not Found', { status: 404 }))
      .mockResolvedValueOnce(createTextResponse('404 Not Found', { status: 404 }))
      .mockResolvedValueOnce(
        createJsonResponse({
          custo: ['Categoria antiga'],
          fonte_financeira: [],
          unidade: ['Unidade remota'],
          tipo: [],
          forma_pagamento: [],
        }),
      );

    await expect(
      financeiroSalvarCatalogos({
        custo: ['Categoria antiga', 'Categoria mantida'],
        fonte_financeira: [],
        unidade: [],
        tipo: [],
        forma_pagamento: [],
      }),
    ).resolves.toEqual({
      custo: ['Categoria antiga', 'Categoria mantida'],
      fonte_financeira: [],
      unidade: [],
      tipo: [],
      forma_pagamento: [],
    });

    await expect(
      financeiroSalvarCatalogos({
        custo: ['Categoria mantida'],
        fonte_financeira: [],
        unidade: [],
        tipo: [],
        forma_pagamento: [],
      }),
    ).resolves.toEqual({
      custo: ['Categoria mantida'],
      fonte_financeira: [],
      unidade: [],
      tipo: [],
      forma_pagamento: [],
    });

    await expect(financeiroListarCatalogos()).resolves.toEqual({
      custo: ['Categoria mantida'],
      fonte_financeira: [],
      unidade: ['Unidade remota'],
      tipo: [],
      forma_pagamento: [],
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('mantém exclusões de regras quando o backend remoto só suporta leitura parcial', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(createTextResponse('404 Not Found', { status: 404 }))
      .mockResolvedValueOnce(createTextResponse('404 Not Found', { status: 404 }))
      .mockResolvedValueOnce(
        createJsonResponse([
          {
            id: 'regra-remota-antiga',
            palavra_chave: 'Uber',
            custo: 'Transporte',
            created_at: '2026-07-15T19:00:00.000Z',
            updated_at: '2026-07-15T19:00:00.000Z',
          },
        ]),
      );

    const regra = await financeiroCriarRegraImportacao({
      palavra_chave: 'Uber',
      custo: 'Transporte',
      fonte_financeira: null,
      unidade: null,
      tipo: null,
      forma_pagamento: null,
    });

    await expect(financeiroExcluirRegraImportacao(regra.id)).resolves.toEqual({ deleted: 1 });
    await expect(financeiroListarRegrasImportacao()).resolves.toEqual([]);

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('extrai dados financeiros de texto com heurística local (data, valor, forma de pagamento, vencimento)', async () => {
    const { inferirDadosFinanceirosDeTexto } = await import('./financeiroApi');
    const texto = `
      Comprovante de Pagamento PIX
      Data da transação: 15/08/2026
      Valor: R$ 450,80
      Vencimento: 20/08/2026
      Fornecedor: Kalunga Papelaria LTDA
    `;
    const resultado = inferirDadosFinanceirosDeTexto(texto, 'comprovante-kalunga.pdf');
    expect(resultado.data_transacao).toBe('2026-08-15');
    expect(resultado.valor).toBe(450.8);
    expect(resultado.forma_pagamento).toBe('PIX');
    expect(resultado.vencimento).toBe('2026-08-20');
    expect(resultado.competencia).toBe('2026-08');
  });

  it('extrai dados de comprovante de transferência bancária com rótulo "Valor da transferência" e ignora tarifa zero', async () => {
    const { inferirDadosFinanceirosDeTexto } = await import('./financeiroApi');
    const texto = `
      Comprovante de Transferência entre contas
      Data da transferência: 21/09/2026
      Conta de débito: 1234 / 56789-0
      Conta de crédito: 4321 / 98765-4
      Favorecido: LAB N FERREIRA LTDA
      Tarifa: R$ 0,00
      Valor da transferência: R$ 1.850,00
      Autenticação: ABC123XYZ
    `;
    const resultado = inferirDadosFinanceirosDeTexto(texto, 'comprovante_transferencia.pdf');
    expect(resultado.data_transacao).toBe('2026-09-21');
    expect(resultado.data_pagamento).toBe('2026-09-21');
    expect(resultado.valor).toBe(1850);
    expect(resultado.forma_pagamento).toBe('Transferência');
  });

  it('extrai dados de comprovante Nubank com data por extenso e valor multilinhas', async () => {
    const { inferirDadosFinanceirosDeTexto } = await import('./financeiroApi');
    const texto = `
      Comprovante de transferência
      21 de setembro de 2026 - 11:30:00

      Valor
      R$ 350,00

      Tipo de transferência
      Pix

      Destino
      Nome: Fornecedor ABC
      CPF/CNPJ: 12.345.678/0001-90
    `;
    const resultado = inferirDadosFinanceirosDeTexto(texto, 'comprovante_nu.pdf');
    expect(resultado.data_transacao).toBe('2026-09-21');
    expect(resultado.valor).toBe(350);
    expect(resultado.forma_pagamento).toBe('PIX');
  });

  it('extrai dados de comprovante com data separada por pontos e "Valor transferido"', async () => {
    const { inferirDadosFinanceirosDeTexto } = await import('./financeiroApi');
    const texto = `
      SANTANDER EMPRESAS
      Comprovante de TED
      Data da Operação: 18.08.2026
      Valor transferido: 2.450,50
      Finalidade: Crédito em Conta
    `;
    const resultado = inferirDadosFinanceirosDeTexto(texto, 'ted_santander.pdf');
    expect(resultado.data_transacao).toBe('2026-08-18');
    expect(resultado.valor).toBe(2450.5);
    expect(resultado.forma_pagamento).toBe('Transferência');
  });

  it('extrai dados de comprovante com mês abreviado "15 SET 2026"', async () => {
    const { inferirDadosFinanceirosDeTexto } = await import('./financeiroApi');
    const texto = `
      BANCO INTER
      COMPROVANTE DE ENVIO PIX
      15 SET 2026 às 14:20:00
      Valor do Pix: R$ 890,00
      Recebedor: Distribuidora de Medicamentos
    `;
    const resultado = inferirDadosFinanceirosDeTexto(texto, 'pix_inter.pdf');
    expect(resultado.data_transacao).toBe('2026-09-15');
    expect(resultado.valor).toBe(890);
    expect(resultado.forma_pagamento).toBe('PIX');
  });

  it('extrai dados do nome do arquivo quando o PDF escaneado não possui texto', async () => {
    const { inferirDadosFinanceirosDeTexto } = await import('./financeiroApi');
    const resultado = inferirDadosFinanceirosDeTexto('', 'transferencia_21-09-2026_valor_1500,00.pdf');
    expect(resultado.data_transacao).toBe('2026-09-21');
    expect(resultado.valor).toBe(1500);
  });

  it('extrai data e valor de fotos no formato "xx.xx - x,x...png" (data depois o valor da despesa)', async () => {
    const { extrairDadosDeNomeArquivoEspecial, inferirDadosFinanceirosDeTexto } = await import('./financeiroApi');
    const anoAtual = new Date().getFullYear();

    // 1. Padrão básico: 21.09 - 150,00.png
    const foto1 = extrairDadosDeNomeArquivoEspecial('21.09 - 150,00.png');
    expect(foto1.data).toBe(`${anoAtual}-09-21`);
    expect(foto1.valor).toBe(150);
    expect(foto1.descricao).toBe('21.09 - 150,00');

    // 2. Valor com milhar: 21.09 - 1.500,00.png
    const foto2 = extrairDadosDeNomeArquivoEspecial('21.09 - 1.500,00.png');
    expect(foto2.data).toBe(`${anoAtual}-09-21`);
    expect(foto2.valor).toBe(1500);

    // 3. Outro mês e centavos: 15.08 - 45,50.jpg
    const foto3 = extrairDadosDeNomeArquivoEspecial('15.08 - 45,50.jpg');
    expect(foto3.data).toBe(`${anoAtual}-08-15`);
    expect(foto3.valor).toBe(45.5);

    // 4. Valor baixo: 05.02 - 7,25.png
    const foto4 = extrairDadosDeNomeArquivoEspecial('05.02 - 7,25.png');
    expect(foto4.data).toBe(`${anoAtual}-02-05`);
    expect(foto4.valor).toBe(7.25);

    // 5. Com descrição extra no nome: 21.09 - 150,00 - Padaria Real.png (descrição é o nome do arquivo)
    const foto5 = extrairDadosDeNomeArquivoEspecial('21.09 - 150,00 - Padaria Real.png');
    expect(foto5.data).toBe(`${anoAtual}-09-21`);
    expect(foto5.valor).toBe(150);
    expect(foto5.descricao).toBe('21.09 - 150,00 - Padaria Real');

    // 6. Com sufixo de cópia/download duplicado: 21.09 - 150,00 (1).png
    const foto6 = extrairDadosDeNomeArquivoEspecial('21.09 - 150,00 (1).png');
    expect(foto6.data).toBe(`${anoAtual}-09-21`);
    expect(foto6.valor).toBe(150);

    // 7. Com prefixo de foto ou câmera: Foto 21.09 - 150,00.png
    const foto7 = extrairDadosDeNomeArquivoEspecial('Foto 21.09 - 150,00.png');
    expect(foto7.data).toBe(`${anoAtual}-09-21`);
    expect(foto7.valor).toBe(150);

    // 8. Com ano explícito no nome: 21.09.2026 - 350,00.png
    const foto8 = extrairDadosDeNomeArquivoEspecial('21.09.2026 - 350,00.png');
    expect(foto8.data).toBe('2026-09-21');
    expect(foto8.valor).toBe(350);

    // 9. Integração completa via inferirDadosFinanceirosDeTexto (sem texto / foto pura)
    const ingestaoFoto = inferirDadosFinanceirosDeTexto('', '21.09 - 150,00.png');
    expect(ingestaoFoto.data_transacao).toBe(`${anoAtual}-09-21`);
    expect(ingestaoFoto.data_pagamento).toBe(`${anoAtual}-09-21`);
    expect(ingestaoFoto.valor).toBe(150);
    expect(ingestaoFoto.competencia).toBe(`${anoAtual}-09`);
    expect(ingestaoFoto.descricao).toBe('21.09 - 150,00');
  });

  it('extrai a descrição do pagamento de Pix Sicredi pelo texto logo acima do valor (Foto 1)', async () => {
    const { inferirDadosFinanceirosDeTexto } = await import('./financeiroApi');

    const textoPixSicredi = `
Comprovante de Pagamento Pix

Sicredi

Salário Set 26
Valor: R$ 1.502,55

Realizado em: 29/09/2026 - 15:51:23
Solicitante: IGOR NOBREGA FERREIRA
Cooperativa e conta origem: 2201/69323-5
Nome do destinatário: MARIA EDUARDA TORRES PEREIRA
CPF do destinatário: ***.140.644-**
Instituição do destinatário: NU PAGAMENTOS - IP
Nome do pagador: Igor Nobrega Ferreira Eireli
CNPJ do pagador: 21.346.312/0001-21
Instituição do pagador: BANCO COOPERATIVO SICREDI S.A.
ID da transação: E35571249202609291847490yTfFKahi
Autenticação Eletrônica: E355.7124.9202.6092.9184.7490.yTfF.Kahi
`;

    const res = inferirDadosFinanceirosDeTexto(textoPixSicredi, 'comprovante_pix_aleatorio.pdf');
    expect(res.descricao).toBe('Salário Set 26');
    expect(res.valor).toBe(1502.55);
    expect(res.forma_pagamento).toBe('PIX');
    expect(res.data_transacao).toBe('2026-09-29');
  });

  it('extrai a descrição do pagamento de Boleto Sicredi em "Descrição do Pagamento:" (Foto 2)', async () => {
    const { inferirDadosFinanceirosDeTexto } = await import('./financeiroApi');

    const textoBoletoSicredi = `
Sicredi
Associado: IGOR NOBREGA FERREIRA EIRELI
Cooperativa: 2201
Conta Corrente: 69323-5

Boletos

Cooperativa Origem: 02201
Conta Origem: 69323-5
CPF/CNPJ Pagador Efetivo: 21.346.312/0001-21
Instituição Emissora: BCO DO BRASIL S A
Razão Social Beneficiário: DIAGNOSTICA INDUSTRIA E COMERCIO LTDA ME
Nome Fantasia Beneficiário: DIAGNOSTICA INDUSTRIA E COMERCIO LTDA
CPF/CNPJ Beneficiário: 11.462.456/0002-70
Nome Pagador: IGOR NOBREGA FERREIRA LTDA
CPF/CNPJ Pagador: 21.346.312/0001-21
Número de Controle: 3276468353
Código de Barras: 00190000090338097700300118710177115520000094819
Data de Vencimento: 28/08/2026
Data da Transação: 01/09/2026
Hora da Transação: 17:12
Data do Pagamento: 01/09/2026
Valor do Título (R$): 948,19
Valor do Desconto (R$): 0,00
Valor do Juros/Mora (R$): 5,04
Valor da Multa (R$): 18,96
Valor do Abatimento (R$): 0,00
Valor Pago (R$): 972,19
Descrição do Pagamento: CDH Reagentes
Autenticação Eletrônica: 3098.1C69.02AF.C334.7FE6.E72C.885.
`;

    const res = inferirDadosFinanceirosDeTexto(textoBoletoSicredi, 'arquivo_boleto_123.pdf');
    expect(res.descricao).toBe('CDH Reagentes');
    expect(res.valor).toBe(972.19);
    expect(res.data_transacao).toBe('2026-09-01');
    expect(res.forma_pagamento).toBe('Boleto');
  });

  it('extrai a descrição do pagamento de Contas de Consumo Sicredi em "Descrição do Pagamento:" (Foto 3)', async () => {
    const { inferirDadosFinanceirosDeTexto } = await import('./financeiroApi');

    const textoConsumoSicredi = `
Sicredi
Associado: IGOR NOBREGA FERREIRA EIRELI
Cooperativa: 2201
Conta Corrente: 69323-5

Contas de Consumo

Cooperativa Origem: 02201
Conta Origem: 69323-5
Número de Controle: 3279453761
Tipo de Pagamento: Telecomunicações
Nome da Empresa: TIM CELULAR-COD.BARRAS
Linha Digitável: 846700000017949701095216300015717568701113695434
Data do Pagamento: 03/09/2026
Hora do Pagamento: 17:16:39
Valor Total (R$): 194,97
Descrição do Pagamento: TIM Matriz Ago 26
Autenticação Eletrônica: CF5D.0D0A.D9DE.16D3.4063.6010.A24C.CBF8
`;

    const res = inferirDadosFinanceirosDeTexto(textoConsumoSicredi, 'comprovante_consumo.pdf');
    expect(res.descricao).toBe('TIM Matriz Ago 26');
    expect(res.valor).toBe(194.97);
    expect(res.data_transacao).toBe('2026-09-03');
  });

  it('extrai corretamente "Internet BrisaNet Matriz" em boleto com nome sicredi_1790188185.pdf', async () => {
    const { inferirDadosFinanceirosDeTexto } = await import('./financeiroApi');

    const textoBoletoBrisanet = `
Conta Origem: 69323-5
CPF/CNPJ Pagador Efetivo: 21.346.312/0001-21
Instituição Emissora: BCO BRADESCO S A
Razão Social Beneficiário: BRISANET
Nome Fantasia Beneficiário: BRISANET
CPF/CNPJ Beneficiário: 04.601.397/0001-28
Nome Pagador: IGOR NOBREGA FERREIRA
CPF/CNPJ Pagador: 090.221.184-60
Número de Controle: 3302534977
Código de Barras: 2379238702200033873621000022850511580000009990
Data de Vencimento: 25/09/2026
Data da Transação: 23/09/2026
Hora da Transação: 15:29
Data do Pagamento: 23/09/2026
Valor do Título (R$): 99,90
Valor do Desconto (R$): 0,00
Valor do Juros/Mora (R$): 0,00
Valor da Multa (R$): 0,00
Valor do Abatimento (R$): 0,00
Valor Pago (R$): 99,90
Descrição do Pagamento: Internet BrisaNet Matriz
Autenticação Eletrônica: FFD9.41BA.E23C.EE8F.74F7.148D.D20...
`;

    const res = inferirDadosFinanceirosDeTexto(textoBoletoBrisanet, 'sicredi_1790188185.pdf');
    expect(res.descricao).toBe('Internet BrisaNet Matriz');
    expect(res.valor).toBe(99.9);
    expect(res.data_transacao).toBe('2026-09-23');
    expect(res.vencimento).toBe('2026-09-25');
    expect(res.forma_pagamento).toBe('Boleto');
    expect(res.unidade).toBe('Matriz');
  });

  it('usa o nome do arquivo como fallback seguro se o documento não possuir descrição interna identificável', async () => {
    const { inferirDadosFinanceirosDeTexto } = await import('./financeiroApi');

    // Documento sem campo de descrição nem linha descritiva
    const resLocal = inferirDadosFinanceirosDeTexto(
      'Comprovante genérico valor R$ 120,00 em 10/05/2026',
      'Conta_Agua_Maio_2026.pdf',
    );
    expect(resLocal.descricao).toBe('Conta_Agua_Maio_2026');
  });
});
