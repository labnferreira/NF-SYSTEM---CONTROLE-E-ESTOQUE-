import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import {
  processarPlanilhaFaturamentoDiario,
  converterLinhasParaItensFaturamentoDiario,
  parseDataExcelOuString,
} from './planilhaFaturamentoParser';

describe('planilhaFaturamentoParser - Faturamento Diário', () => {
  it('processa planilha com coluna de Data, Unidade e Valor Total', async () => {
    const dados = [
      ['Data', 'Unidade', 'Dinheiro', 'Pix', 'Cartao Debito', 'Cartao Credito', 'Total'],
      ['05/08/2026', 'Matriz', 100, 200, 50, 150, 500],
      ['05/08/2026', 'Filial 01 - Patos', 300, 400, 100, 200, 1000],
      ['06/08/2026', 'Matriz', 200, 300, 50, 150, 700],
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(dados);
    XLSX.utils.book_append_sheet(wb, ws, 'Movimento Diário');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });

    const res = await processarPlanilhaFaturamentoDiario(new Uint8Array(buf), {
      anoPadrao: 2026,
      mesPadrao: 8,
    });

    expect(res.linhas.length).toBe(3);
    expect(res.totalGeral).toBe(2200);
    expect(res.diasIdentificados).toEqual(['2026-08-05', '2026-08-06']);

    const itens = converterLinhasParaItensFaturamentoDiario(res.linhas, 2026, 8, 'movimento_diario.xlsx');
    expect(itens.length).toBe(3);

    const matrizDia5 = itens.find((it) => it.unidadeNome === 'Matriz' && it.dia === 5);
    expect(matrizDia5).toBeDefined();
    expect(matrizDia5?.valorTotal).toBe(500);
    expect(matrizDia5?.valorPix).toBe(200);

    const filialDia5 = itens.find((it) => it.unidadeNome.includes('Patos') && it.dia === 5);
    expect(filialDia5).toBeDefined();
    expect(filialDia5?.valorTotal).toBe(1000);
  });

  it('processa relatório do tipo Movimento Diário Detalhado com período no cabeçalho', async () => {
    const dados = [
      ['RELATORIO MOVIMENTO DIARIO DETALHADO'],
      ['Periodo de 10/08/2026 a 10/08/2026'],
      ['Unidade: Matriz'],
      ['Data', 'OS', 'Paciente', 'Convenio', 'Pago', 'Total', 'Forma Pagamento', 'Unidade'],
      ['10/08/2026', '1001', 'JOAO DA SILVA', 'PARTICULAR', 1200, 1200, 'PIX', 'Matriz'],
      ['10/08/2026', '1002', 'MARIA DOS SANTOS', 'PARTICULAR', 800, 800, 'CARTAO DE CREDITO', 'Matriz'],
      ['10/08/2026', '1003', 'CARLOS OLIVEIRA', 'PARTICULAR', 500, 500, 'DINHEIRO', 'Matriz'],
      ['10/08/2026', '1004', 'ANA PEREIRA', 'PARTICULAR', 300, 300, 'CARTAO DE DEBITO', 'Matriz'],
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(dados);
    XLSX.utils.book_append_sheet(wb, ws, 'Relatorio');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });

    const res = await processarPlanilhaFaturamentoDiario(new Uint8Array(buf), {
      anoPadrao: 2026,
      mesPadrao: 8,
    });

    expect(res.linhas.length).toBe(1);
    expect(res.linhas[0].unidadeIdentificada).toBe('Matriz');
    expect(res.linhas[0].data).toBe('2026-08-10');
    expect(res.linhas[0].valorTotal).toBe(2800);
    expect(res.linhas[0].valorPix).toBe(1200);
    expect(res.linhas[0].valorDinheiro).toBe(500);
  });

  it('processa planilha mensal com múltiplas ocorrências da mesma unidade (ex: Serra Negra matriz e atendente)', async () => {
    const dados = [
      ['Unidade', 'Faturamento Anterior', 'Faturamento Ano Anterior', 'Faturamento Mes 2', 'Faturamento Mes 3', '% Aumento', 'Meta', 'Faturamento Realizado'],
      ['Serra Negra', 40000, 40000, 40000, 40000, 0.10, 44201.83, 44201.83],
      ['Serra Negra - Atendente Leticia', 7000, 7000, 7000, 7000, 0.00, 7432.58, 7432.58],
      ['Matriz', 80000, 80000, 80000, 80000, 0.05, 84000.00, 85000.00],
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(dados);
    XLSX.utils.book_append_sheet(wb, ws, 'Metas e Faturamento');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });

    const { processarPlanilhaFaturamento, converterLinhasParaItensFaturamento, extrairNomeDivisao } = await import('./planilhaFaturamentoParser');

    // Teste isolado do extrator de nomes
    expect(extrairNomeDivisao('Serra Negra (Atendente)', 2)).toBe('Atendente');
    expect(extrairNomeDivisao('Serra Negra - Leticia', 2)).toBe('Leticia');
    expect(extrairNomeDivisao('Serra Negra', 1)).toBe('Geral');
    expect(extrairNomeDivisao('Serra Negra', 2)).toBe('Atendente');

    const res = await processarPlanilhaFaturamento(new Uint8Array(buf), ['Serra Negra', 'Matriz']);

    expect(res.linhas.length).toBe(3);

    const linhasSerraNegra = res.linhas.filter((l) => l.unidadeIdentificada.toLowerCase().includes('serra negra'));
    expect(linhasSerraNegra.length).toBe(2);

    expect(linhasSerraNegra[0].divisaoIndex).toBe(1);
    expect(linhasSerraNegra[0].divisaoId).toBe('div-1');
    expect(linhasSerraNegra[0].metaPlanilha).toBe(44201.83);

    expect(linhasSerraNegra[1].divisaoIndex).toBe(2);
    expect(linhasSerraNegra[1].divisaoId).toBe('div-2');
    expect(linhasSerraNegra[1].metaPlanilha).toBe(7432.58);
    expect(linhasSerraNegra[1].divisaoNome).toBe('Atendente Leticia');

    const itens = converterLinhasParaItensFaturamento(res.linhas, 2026, 8, 'fechamento_agosto.xlsx');
    expect(itens.length).toBe(3);

    const itensSerraNegra = itens.filter((it) => it.unidadeNome.toLowerCase().includes('serra negra'));
    expect(itensSerraNegra.length).toBe(2);
    expect(itensSerraNegra[0].metaPlanilha).toBe(44201.83);
    expect(itensSerraNegra[1].metaPlanilha).toBe(7432.58);
    expect(itensSerraNegra[0].divisaoId).toBe('div-1');
    expect(itensSerraNegra[1].divisaoId).toBe('div-2');
  });

  it('identifica corretamente o nome da unidade no faturamento diário independente do nome do arquivo excel (ex: SJ Espinharas.xls contendo São José do Egito)', async () => {
    // Conteúdo gerado pelo ERP com cabeçalho "Unidade: São José do Egito" e nome de arquivo genérico
    const dados = [
      ['RELATÓRIO MOVIMENTO DIÁRIO DETALHADO'],
      ['Período de 16/09/2026 a 16/09/2026'],
      ['Unidade: São José do Egito'],
      ['Data', 'Cadastro', 'Paciente', 'Convênio', 'Pago', 'Total', 'Forma Pagamento', 'Unidade'],
      ['16/09/2026', '5001', 'MARIA TESTE', 'PARTICULAR', 92.00, 42.37, 'DINHEIRO', 'São José do Egito'],
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(dados);
    XLSX.utils.book_append_sheet(wb, ws, 'Movimento');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xls' });

    // Passamos unidades cadastradas incluindo "São José do Egito"
    const unidadesCadastradas = ['Matriz', 'São José do Egito', 'Patos', 'Cacimba de Areia'];

    const res = await processarPlanilhaFaturamentoDiario(new Uint8Array(buf), unidadesCadastradas, {
      anoPadrao: 2026,
      mesPadrao: 9,
    });

    expect(res.tipoLayoutDetectado).toBe('relatorio_movimento_diario');
    expect(res.periodoDetectado).toBe('16/09/2026 a 16/09/2026');
    expect(res.totalGeral).toBe(92.00);
    expect(res.totalDinheiro).toBe(92.00);
    expect(res.qtdReconhecidas).toBe(1);

    expect(res.linhas.length).toBe(1);
    expect(res.linhas[0].unidadeIdentificada).toBe('São José do Egito');
    expect(res.linhas[0].unidadeNome).toBe('São José do Egito');
    expect(res.linhas[0].unidadeReconhecida).toBe(true);
    expect(res.linhas[0].data).toBe('2026-09-16');
    expect(res.linhas[0].dia).toBe(16);

    const itens = converterLinhasParaItensFaturamentoDiario(res.linhas, 2026, 9, 'SJ Espinharas.xls');
    expect(itens.length).toBe(1);
    expect(itens[0].unidadeNome).toBe('São José do Egito');
    expect(itens[0].data).toBe('2026-09-16');
    expect(itens[0].valorTotal).toBe(92.00);
    expect(itens[0].valorDinheiro).toBe(92.00);
    expect(itens[0].nomeArquivoOrigem).toBe('SJ Espinharas.xls');
  });

  it('interpreta corretamente 30/10 sem passar para o outro mês mesmo quando mesPadrao for Novembro', () => {
    // 1. Formato "30/10" sem ano (mesPadrao = 11 Novembro)
    const resDiaMes = parseDataExcelOuString('30/10', 2026, 11);
    expect(resDiaMes).not.toBeNull();
    expect(resDiaMes?.dia).toBe(30);
    expect(resDiaMes?.mes).toBe(10); // Deve ser Outubro, NÃO Novembro!
    expect(resDiaMes?.ano).toBe(2026);
    expect(resDiaMes?.dataIso).toBe('2026-10-30');

    // 2. Formato "30/10/26" com ano de 2 dígitos
    const resBr2 = parseDataExcelOuString('30/10/26', 2026, 11);
    expect(resBr2).not.toBeNull();
    expect(resBr2?.dia).toBe(30);
    expect(resBr2?.mes).toBe(10);
    expect(resBr2?.ano).toBe(2026);
    expect(resBr2?.dataIso).toBe('2026-10-30');

    // 3. Formato "30/10/2026"
    const resBr4 = parseDataExcelOuString('30/10/2026', 2026, 11);
    expect(resBr4).not.toBeNull();
    expect(resBr4?.dia).toBe(30);
    expect(resBr4?.mes).toBe(10);
    expect(resBr4?.dataIso).toBe('2026-10-30');

    // 4. Formato "30-10-2026"
    const resHifen = parseDataExcelOuString('30-10-2026', 2026, 11);
    expect(resHifen).not.toBeNull();
    expect(resHifen?.mes).toBe(10);
    expect(resHifen?.dia).toBe(30);
  });

  it('converterLinhasParaItensFaturamentoDiario extrai ano e mês de linha.data e não herda mês incorreto', () => {
    const linhas = [
      {
        data: '2026-10-30',
        dia: 30,
        unidadeOriginal: 'Matriz',
        unidadeIdentificada: 'Matriz',
        unidadeNome: 'Matriz',
        unidadeReconhecida: true,
        valorTotal: 5000,
        valorDinheiro: 2000,
        valorPix: 3000,
      },
    ];

    // Passa mes=11 (Novembro) por engano
    const itens = converterLinhasParaItensFaturamentoDiario(linhas, 2026, 11, 'caixas.xlsx');
    expect(itens.length).toBe(1);
    expect(itens[0].data).toBe('2026-10-30');
    expect(itens[0].dia).toBe(30);
    expect(itens[0].mes).toBe(10); // Deve ser estritamente 10 (Outubro)!
    expect(itens[0].ano).toBe(2026);
  });
});

