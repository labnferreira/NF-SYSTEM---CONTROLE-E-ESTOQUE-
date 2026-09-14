import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import {
  parseNumericValue,
  parsePercentValue,
  subtrairMeses,
  calcularMediaReferenciaMeta,
  calcularMetaPelaFormula,
  encontrarUnidadeCorrespondente,
  processarPlanilhaFaturamento,
  converterLinhasParaItensFaturamento,
  encontrarAbaParaMesAno,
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

  it('subtrai corretamente meses tratando viradas de ano', () => {
    expect(subtrairMeses(2026, 8, 1)).toEqual({ ano: 2026, mes: 7 });
    expect(subtrairMeses(2026, 8, 2)).toEqual({ ano: 2026, mes: 6 });
    expect(subtrairMeses(2026, 8, 3)).toEqual({ ano: 2026, mes: 5 });

    expect(subtrairMeses(2026, 1, 1)).toEqual({ ano: 2025, mes: 12 });
    expect(subtrairMeses(2026, 1, 2)).toEqual({ ano: 2025, mes: 11 });
    expect(subtrairMeses(2026, 1, 3)).toEqual({ ano: 2025, mes: 10 });

    expect(subtrairMeses(2026, 2, 2)).toEqual({ ano: 2025, mes: 12 });
  });

  it('calcula a meta corporativa pela fórmula MÉDIA + (MÉDIA * % de Aumento)', () => {
    // Referências: Mês Anterior: 100k, Ano Anterior: 80k, Mês 2: 90k, Mês 3: 110k
    // Média = (100k + 80k + 90k + 110k) / 4 = 380k / 4 = 95k
    const { media, qtdUsada } = calcularMediaReferenciaMeta(100000, 80000, 90000, 110000);
    expect(media).toBe(95000);
    expect(qtdUsada).toBe(4);

    // Com +5% de aumento: 95.000 + (95.000 * 0.05) = 99.750
    expect(calcularMetaPelaFormula(media, 0.05)).toBe(99750);

    // Com 0% de aumento: 95.000
    expect(calcularMetaPelaFormula(media, 0)).toBe(95000);

    // Com -5% de aumento: 95.000 - 4.750 = 90.250
    expect(calcularMetaPelaFormula(media, -0.05)).toBe(90250);
  });

  it('faz parse de valores percentuais em diversos formatos', () => {
    expect(parsePercentValue('5%')).toBe(0.05);
    expect(parsePercentValue('10,5%')).toBe(0.105);
    expect(parsePercentValue(0.05)).toBe(0.05);
    expect(parsePercentValue(5)).toBe(0.05);
    expect(parsePercentValue('-5%')).toBe(-0.05);
    expect(parsePercentValue('')).toBe(0);
    expect(parsePercentValue(null)).toBe(0);
  });

  it('processa planilha contendo as colunas corporativas de referência e meta', async () => {
    const unidades = ['Matriz', 'Teixeira'];
    const dados = [
      {
        Unidade: 'Matriz',
        'Faturamento Total (R$)': '120.000,00',
        Dinheiro: '30.000,00',
        Pix: '90.000,00',
        'Faturamento Mês Anterior': '100.000,00',
        'Faturamento Ano Anterior': '80.000,00',
        'Farturamento Mês 2': '90.000,00',
        'Faturamento Mês 3': '110.000,00',
        '% de Aumento da Meta': '5%',
        Meta: '99.750,00',
      },
    ];

    const ws = XLSX.utils.json_to_sheet(dados);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Metas');
    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });

    const resultado = await processarPlanilhaFaturamento(buffer, unidades);
    expect(resultado.linhas).toHaveLength(1);
    const l = resultado.linhas[0];
    expect(l.unidadeIdentificada).toBe('Matriz');
    expect(l.valorTotal).toBe(120000);
    expect(l.faturamentoMesAnt).toBe(100000);
    expect(l.faturamentoAnoAnt).toBe(80000);
    expect(l.faturamentoMes2).toBe(90000);
    expect(l.faturamentoMes3).toBe(110000);
    expect(l.pctAumentoMeta).toBe(0.05);
    expect(l.metaPlanilha).toBe(99750);
  });

  it('encontra a aba correspondente ao mês e ano especificados', () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([['UNIDADE', 'Total']]);
    XLSX.utils.book_append_sheet(wb, ws, 'MTZ 2021');
    XLSX.utils.book_append_sheet(wb, ws, 'JUL26');
    XLSX.utils.book_append_sheet(wb, ws, 'AGO26');

    expect(encontrarAbaParaMesAno(wb, 2026, 8)).toBe('AGO26');
    expect(encontrarAbaParaMesAno(wb, 2026, 7)).toBe('JUL26');
  });

  it('processa perfeitamente a aba AGO26 da planilha modelo oficial com metas exatas', async () => {
    const fs = await import('fs');
    const path = 'C:/Users/Usuário/OneDrive/NFSYSTEM/planilha modelo/Faturamento Mensal das Unidades 1.xlsx';
    if (!fs.existsSync(path)) return;

    const buffer = fs.readFileSync(path);
    const unidades = ['Matriz', 'Cacimba de Areia', 'Detran', 'Jatobá', 'SJ Sabugi', 'Vista Serrana', 'SJ Espinharas', 'Condado', 'Serra Negra'];

    const res = await processarPlanilhaFaturamento(buffer, unidades, { ano: 2026, mes: 8 });
    expect(res.nomeArquivoProcessado).toBe('AGO26');

    const cacimba = res.linhas.find((l) => l.unidadeIdentificada === 'Cacimba de Areia');
    expect(cacimba).toBeDefined();
    expect(cacimba?.valorTotal).toBe(10087);
    expect(cacimba?.metaPlanilha).toBe(8651);
    expect(cacimba?.faturamentoMesAnt).toBe(11832);
    expect(cacimba?.faturamentoAnoAnt).toBe(6254);
    expect(cacimba?.faturamentoMes2).toBe(8598);
    expect(cacimba?.faturamentoMes3).toBe(7920);

    const detran = res.linhas.find((l) => l.unidadeIdentificada === 'Detran');
    expect(detran).toBeDefined();
    expect(detran?.valorTotal).toBe(14508);
    expect(Math.round(detran!.metaPlanilha! * 100) / 100).toBe(15245.79);
    expect(detran?.pctAumentoMeta).toBe(0.07);

    const sabugi = res.linhas.find((l) => l.unidadeIdentificada === 'SJ Sabugi');
    expect(sabugi).toBeDefined();
    expect(sabugi?.metaPlanilha).toBe(15038.5);

    const vista = res.linhas.find((l) => l.unidadeIdentificada === 'Vista Serrana');
    expect(vista).toBeDefined();
    expect(Math.round(vista!.metaPlanilha! * 100) / 100).toBe(2609.53);
  });

  it('processa a aba JUL26 com as metas que conferem 100% com a imagem fornecida pelo usuário', async () => {
    const fs = await import('fs');
    const path = 'C:/Users/Usuário/OneDrive/NFSYSTEM/planilha modelo/Faturamento Mensal das Unidades 1.xlsx';
    if (!fs.existsSync(path)) return;

    const buffer = fs.readFileSync(path);
    const unidades = ['Matriz', 'Cacimba de Areia', 'Detran', 'Jatobá', 'SJ Sabugi', 'Vista Serrana', 'SJ Espinharas', 'Condado', 'Serra Negra'];

    const res = await processarPlanilhaFaturamento(buffer, unidades, { ano: 2026, mes: 7 });
    expect(res.nomeArquivoProcessado).toBe('JUL26');

    const cacimba = res.linhas.find((l) => l.unidadeIdentificada === 'Cacimba de Areia');
    expect(cacimba?.metaPlanilha).toBe(8018.75);

    const jatoba = res.linhas.find((l) => l.unidadeIdentificada === 'Jatobá');
    expect(Math.round(jatoba!.metaPlanilha! * 100) / 100).toBe(8478.74);

    const sabugi = res.linhas.find((l) => l.unidadeIdentificada === 'SJ Sabugi');
    expect(sabugi?.metaPlanilha).toBe(14432.5);

    const matriz = res.linhas.find((l) => l.unidadeIdentificada === 'Matriz');
    expect(Math.round(matriz!.metaPlanilha!)).toBe(45000);
  });
});



