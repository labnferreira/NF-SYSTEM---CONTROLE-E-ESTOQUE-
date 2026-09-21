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

  it('garante que a descrição é sempre rigorosamente o nome do arquivo (sem extensão) mesmo com resposta remota discordante', async () => {
    const { financeiroIngestArquivo, inferirDadosFinanceirosDeTexto } = await import('./financeiroApi');

    // 1. inferirDadosFinanceirosDeTexto com texto contendo descrição diferente
    const resLocal = inferirDadosFinanceirosDeTexto(
      'Pagamento Sabesp água e saneamento R$ 120,00 em 10/05/2026',
      'Conta_Agua_Maio_2026.pdf',
    );
    expect(resLocal.descricao).toBe('Conta_Agua_Maio_2026');

    // 2. financeiroIngestArquivo com arquivo de texto cujo endpoint remoto retorna descrição própria
    const file = new File(['texto do boleto'], 'Boleto_Energia_Enel.txt', { type: 'text/plain' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      createJsonResponse({
        descricao: 'Enel Distribuição São Paulo',
        valor: 340.2,
        data_transacao: '2026-06-15',
      }),
    );

    const resArquivo = await financeiroIngestArquivo(file);
    expect(resArquivo.descricao).toBe('Boleto_Energia_Enel');
    expect(resArquivo.valor).toBe(340.2);
  });
});
