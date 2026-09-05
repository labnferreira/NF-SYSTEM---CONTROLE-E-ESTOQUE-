import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import {
  parseNumericValue,
  encontrarUnidadeCorrespondente,
  processarPlanilhaFaturamento,
  converterLinhasParaItensFaturamento,
} from './planilhaFaturamentoParser';

describe('planilhaFaturamentoParser', () => {
  it('converte diferentes formatos de texto/moeda para número', () => {
    expect(parseNumericValue(1500)).toBe(1500);
    expect(parseNumericValue('1500.50')).toBe(1500.5);
    expect(parseNumericValue('R$ 1.250,75')).toBe(1250.75);
    expect(parseNumericValue('  50.000,00  ')).toBe(50000);
    expect(parseNumericValue('R$ 0,00')).toBe(0);
    expect(parseNumericValue(null)).toBe(0);
    expect(parseNumericValue('')).toBe(0);
  });

  it('faz correspondência inteligente entre o nome digitado na planilha e unidades cadastradas', () => {
    const cadastradas = ['UNIDADE MATRIZ', 'UNIDADE PATOS', 'UNIDADE CATOLÉ'];

    const patos = encontrarUnidadeCorrespondente('Patos', cadastradas);
    expect(patos.reconhecida).toBe(true);
    expect(patos.unidade).toBe('UNIDADE PATOS');

    const matriz = encontrarUnidadeCorrespondente('Matriz Central', cadastradas);
    expect(matriz.reconhecida).toBe(true);
    expect(matriz.unidade).toBe('UNIDADE MATRIZ');

    const catole = encontrarUnidadeCorrespondente('Unidade Catole', cadastradas);
    expect(catole.reconhecida).toBe(true);
    expect(catole.unidade).toBe('UNIDADE CATOLÉ');

    const desconhecida = encontrarUnidadeCorrespondente('Nova Filial Externa', cadastradas);
    expect(desconhecida.reconhecida).toBe(false);
    expect(desconhecida.unidade).toBe('Nova Filial Externa');
  });

  it('processa planilha Excel gerada em memória com colunas de pagamento', async () => {
    const unidades = ['UNIDADE MATRIZ', 'UNIDADE PATOS'];

    const dadosPlanilha = [
      {
        Unidade: 'UNIDADE MATRIZ',
        'Valor Total': '100.000,00',
        Dinheiro: '15.000,00',
        Pix: '50.000,00',
        'Cartão Débito': '20.000,00',
        'Cartão Crédito': '15.000,00',
        Outros: '0,00',
      },
      {
        Unidade: 'Patos',
        'Valor Total': '60.000,00',
        Dinheiro: '10.000,00',
        Pix: '30.000,00',
        'Cartão Débito': '10.000,00',
        'Cartão Crédito': '10.000,00',
        Outros: '0,00',
      },
    ];

    const ws = XLSX.utils.json_to_sheet(dadosPlanilha);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Faturamento');
    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });

    const resultado = await processarPlanilhaFaturamento(buffer, unidades);

    expect(resultado.linhas).toHaveLength(2);
    expect(resultado.totalGeral).toBe(160000);
    expect(resultado.totalPix).toBe(80000);
    expect(resultado.totalDinheiro).toBe(25000);
    expect(resultado.totalDebito).toBe(30000);
    expect(resultado.totalCredito).toBe(25000);
    expect(resultado.qtdReconhecidas).toBe(2);
    expect(resultado.qtdNaoReconhecidas).toBe(0);

    const itens = converterLinhasParaItensFaturamento(resultado.linhas, 2026, 8, 'fechamento_agosto.xlsx');
    expect(itens).toHaveLength(2);
    expect(itens[0].ano).toBe(2026);
    expect(itens[0].mes).toBe(8);
  });

  it('processa exatamente o layout real de Relatorio Movimento Diario com resumo no rodape (MTZ -> Matriz)', async () => {
    const unidadesCadastradas = ['Matriz', 'Teixeira', 'Cacimba de Areia', 'Jatobá'];

    const grid = [
      ['', '', '', 'MOVIMENTO DIÁRIO'],
      ['Convenio: Todos'],
      ['Unidade:'],
      ['Local: Todos'],
      ['Periodo de 01/08/2026 a 31/08/2026'],
      [''],
      ['', '', '', 'Relatorio Movimento Diário Detalhado'],
      [
        'Cadastro',
        'Unidade',
        'Código',
        'Paciente',
        'Convenio',
        'Total R$',
        'Desc. R$',
        'Acres. R$',
        'Pago R$',
        'Form. Pag.',
        'Atendente',
        'A Pag. R$',
      ],
      [
        '28/05/2026',
        'MTZ',
        '131130',
        'CARLA VITÓRIA JOSIAS BERNARDO',
        'CLINICA VIVAMED',
        'R$ 0,00',
        'R$ 0,00',
        'R$ 0,00',
        'R$ 18,20',
        'PIX',
        'NILMARA DA SILVA COUTINHO',
        'R$ 0,00',
      ],
      [
        '17/07/2026',
        'MTZ',
        '136892',
        'GERALFO DOMINGOS DE ALMEIDA',
        'CARTÃO FIDELIDADE',
        'R$ 0,00',
        'R$ 0,00',
        'R$ 0,00',
        'R$ 20,00',
        'Dinheiro',
        'MARIA EDUARDA TORRES PEREIRA',
        'R$ 0,00',
      ],
      [
        '24/07/2026',
        'MTZ',
        '137727',
        'MIRIAN CARNEIRO LAVOR',
        'CARTÃO FIDELIDADE',
        'R$ 0,00',
        'R$ 0,00',
        'R$ 0,00',
        'R$ 257,00',
        'Cartão de débito',
        'MARIA EDUARDA TORRES PEREIRA',
        'R$ 0,00',
      ],
      [
        '31/07/2026',
        'MTZ',
        '138586',
        'RAVI VICTOR SILVA MEDEIROS',
        'CARTÃO FIDELIDADE',
        'R$ 0,00',
        'R$ 0,00',
        'R$ 0,00',
        'R$ 990,00',
        'Cartão de crédito',
        'MARIA EDUARDA TORRES PEREIRA',
        'R$ 0,00',
      ],
      [
        '01/08/2026',
        'MTZ',
        '138596',
        'ANTONIA SIMONE NOBREGA DE OLIVEIRA',
        'CARTÃO FIDELIDADE',
        'R$ 270,14',
        'R$ 0,14',
        'R$ 0,00',
        'R$ 0,00',
        '',
        'NILMARA DA SILVA COUTINHO',
        'R$ 270,00',
      ],
      [
        '',
        '',
        '',
        'Total:',
        '',
        'R$ 51.418,81',
        'R$ 1.858,08',
        'R$ 8,00',
        'R$ 51.187,27',
        '',
        '',
        'R$ 978,66',
      ],
      ['Cartão de crédito:', '', '', '', '', '', '', '', '', '', '', 'R$ 17.875,21'],
      ['Cartão de débito:', '', '', '', '', '', '', '', '', '', '', 'R$ 4.299,00'],
      ['Dinheiro:', '', '', '', '', '', '', '', '', '', '', 'R$ 9.394,50'],
      ['PIX:', '', '', '', '', '', '', '', '', '', '', 'R$ 19.618,56'],
    ];

    const ws = XLSX.utils.aoa_to_sheet(grid);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Movimento');
    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });

    const resultado = await processarPlanilhaFaturamento(buffer, unidadesCadastradas);

    expect(resultado.tipoLayoutDetectado).toBe('movimento_diario');
    expect(resultado.periodoDetectado).toBe('01/08/2026 a 31/08/2026');
    expect(resultado.mesDetectado).toBe(8);
    expect(resultado.anoDetectado).toBe(2026);
    expect(resultado.totalGeral).toBe(51187.27);
    expect(resultado.totalPix).toBe(19618.56);
    expect(resultado.totalDinheiro).toBe(9394.50);
    expect(resultado.totalDebito).toBe(4299.00);
    expect(resultado.totalCredito).toBe(17875.21);
    expect(resultado.totalBrutoNominal).toBe(51418.81);
    expect(resultado.totalAPagar).toBe(978.66);

    expect(resultado.linhas).toHaveLength(1);
    const linhaMatriz = resultado.linhas[0];
    expect(linhaMatriz.unidadeOriginal).toBe('MTZ');
    expect(linhaMatriz.unidadeIdentificada).toBe('Matriz');
    expect(linhaMatriz.unidadeReconhecida).toBe(true);
    expect(linhaMatriz.valorTotal).toBe(51187.27);
    expect(linhaMatriz.valorPix).toBe(19618.56);
    expect(linhaMatriz.valorDinheiro).toBe(9394.50);
    expect(linhaMatriz.valorDebito).toBe(4299.00);
    expect(linhaMatriz.valorCredito).toBe(17875.21);
  });

  it('processa relatorio com multiplas unidades segregando por sigla (MTZ, CBA, TEIX)', async () => {
    const unidadesCadastradas = ['Matriz', 'Cacimba de Areia', 'Teixeira'];

    const grid = [
      ['MOVIMENTO DIÁRIO'],
      ['Periodo de 01/08/2026 a 31/08/2026'],
      [
        'Cadastro',
        'Unidade',
        'Código',
        'Paciente',
        'Convenio',
        'Total R$',
        'Desc. R$',
        'Acres. R$',
        'Pago R$',
        'Form. Pag.',
        'Atendente',
        'A Pag. R$',
      ],
      ['01/08/2026', 'MTZ', '1', 'Paciente 1', 'PARTICULAR', '100,00', '0,00', '0,00', '100,00', 'PIX', 'Atendente', '0,00'],
      ['01/08/2026', 'CBA', '2', 'Paciente 2', 'PARTICULAR', '50,00', '0,00', '0,00', '50,00', 'Dinheiro', 'Atendente', '0,00'],
      ['01/08/2026', 'TEIX', '3', 'Paciente 3', 'PARTICULAR', '80,00', '0,00', '0,00', '80,00', 'Cartão de crédito', 'Atendente', '0,00'],
      ['02/08/2026', 'MTZ', '4', 'Paciente 4', 'PARTICULAR', '200,00', '0,00', '0,00', '200,00', 'Cartão de débito', 'Atendente', '0,00'],
      ['Total:', '', '', '', '', '430,00', '0,00', '0,00', '430,00', '', '', '0,00'],
    ];

    const ws = XLSX.utils.aoa_to_sheet(grid);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Movimento');
    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });

    const resultado = await processarPlanilhaFaturamento(buffer, unidadesCadastradas);

    expect(resultado.linhas).toHaveLength(3);
    const mtz = resultado.linhas.find((l) => l.unidadeIdentificada === 'Matriz');
    const cba = resultado.linhas.find((l) => l.unidadeIdentificada === 'Cacimba de Areia');
    const teix = resultado.linhas.find((l) => l.unidadeIdentificada === 'Teixeira');

    expect(mtz).toBeDefined();
    expect(mtz?.valorTotal).toBe(300);
    expect(mtz?.valorPix).toBe(100);
    expect(mtz?.valorDebito).toBe(200);

    expect(cba).toBeDefined();
    expect(cba?.valorTotal).toBe(50);
    expect(cba?.valorDinheiro).toBe(50);

    expect(teix).toBeDefined();
    expect(teix?.valorTotal).toBe(80);
    expect(teix?.valorCredito).toBe(80);

    expect(resultado.totalGeral).toBe(430);
  });

  it('processa perfeitamente o arquivo real do usuario relMovimentoDiarioDetalhado_04_09_2026 (6).xls com debito e credito (SNE -> Serra Negra)', async () => {
    const fs = await import('fs');
    const path = 'c:/Users/Usuário/Downloads/relMovimentoDiarioDetalhado_04_09_2026 (6).xls';
    if (!fs.existsSync(path)) return;

    const buffer = fs.readFileSync(path);
    const unidadesCadastradas = ['Matriz', 'Serra Negra', 'Teixeira', 'Condado'];

    const resultado = await processarPlanilhaFaturamento(buffer, unidadesCadastradas);

    expect(resultado.tipoLayoutDetectado).toBe('movimento_diario');
    expect(resultado.totalGeral).toBe(43299);
    expect(resultado.totalDinheiro).toBe(14236);
    expect(resultado.totalPix).toBe(23824);
    expect(resultado.totalDebito).toBe(95);
    expect(resultado.totalCredito).toBe(5144);
    expect(resultado.totalBrutoNominal).toBe(42790.61);
    expect(resultado.totalAPagar).toBe(16548);

    expect(resultado.linhas).toHaveLength(1);
    const linha = resultado.linhas[0];
    expect(linha.unidadeOriginal).toBe('SNE');
    expect(linha.unidadeIdentificada).toBe('Serra Negra');
    expect(linha.unidadeReconhecida).toBe(true);
    expect(linha.valorTotal).toBe(43299);
    expect(linha.valorDinheiro).toBe(14236);
    expect(linha.valorPix).toBe(23824);
    expect(linha.valorDebito).toBe(95);
    expect(linha.valorCredito).toBe(5144);
  });
});


