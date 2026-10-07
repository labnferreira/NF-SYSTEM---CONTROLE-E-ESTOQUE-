import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  construirMatrizDespesasModelo,
  construirMatrizDespesasModeloComMetadata,
  criarWorkbookDespesasModelo,
  criarWorkbookExcelJSEstilizado,
  extrairDataDespesa,
  normalizarChaveTipo,
  normalizarChaveUnidade,
  obterMesesSelecionados,
  parseValorNumerico,
  tiposSaoEquivalentes,
} from './geradorPlanilhaDespesasModelo';
import type { FinanceiroDespesa } from './financeiroApi';

describe('geradorPlanilhaDespesasModelo', () => {
  const mockDespesas: FinanceiroDespesa[] = [
    {
      id: 1,
      tipo: 'ALUGUEL',
      unidade: 'Matriz',
      valor: 1000,
      data_transacao: '2024-01-10',
    },
    {
      id: 2,
      tipo: 'ALUGUEL',
      unidade: 'Condado',
      valor: 350,
      data_transacao: '2024-02-15',
    },
    {
      id: 3,
      tipo: 'ENERGIA',
      unidade: 'Matriz',
      valor: 450,
      data_transacao: '2024-03-20',
    },
    {
      id: 4,
      tipo: 'ALUGUEL',
      unidade: 'Matriz',
      valor: 1000,
      data_transacao: '2024-07-10', // 2º Semestre (Julho)
    },
  ];

  it('constrói a matriz semestral com cabeçalhos e totais corretos para o ano completo', () => {
    const rows = construirMatrizDespesasModelo({
      despesas: mockDespesas,
      dataInicio: '2024-01-01',
      dataFim: '2024-12-31',
      tiposSelecionados: ['ALUGUEL', 'ENERGIA'],
      unidadesSelecionadas: ['Matriz', 'Condado'],
    });

    expect(rows.length).toBeGreaterThan(20);

    // Linha de título do 1º Semestre
    const rTituloS1 = rows[7];
    expect(rTituloS1[3]).toContain('PRIMEIRO SEMESTRE');

    // Linha de meses do 1º Semestre
    const rMesesS1 = rows[8];
    expect(rMesesS1[3]).toBe('JAN');
    expect(rMesesS1[4]).toBe('DATA');
    expect(rMesesS1[5]).toBe('FEV');
    expect(rMesesS1[15]).toBe('TOTAL');

    // Verifica que ALUGUEL e ENERGIA foram criados
    const textoCompleto = rows.map((r) => r.join(' ')).join('\n');
    expect(textoCompleto).toContain('ALUGUEL');
    expect(textoCompleto).toContain('ENERGIA');
    expect(textoCompleto).toContain('MATRIZ');
    expect(textoCompleto).toContain('CONDADO');
    expect(textoCompleto).toContain('SEGUNDO SEMESTRE');
    expect(textoCompleto).toContain('TOTAL DE DESPESAS NO ANO =');
  });

  describe('Geração dinâmica estrita de meses (sem criar meses a mais)', () => {
    it('gera APENAS 1 mês quando selecionado apenas 1 mês (ex: Janeiro)', () => {
      const { rows } = construirMatrizDespesasModeloComMetadata({
        despesas: mockDespesas,
        dataInicio: '2024-01-01',
        dataFim: '2024-01-31',
        tiposSelecionados: ['ALUGUEL'],
        unidadesSelecionadas: ['Matriz', 'Condado'],
      });

      // Linha de cabeçalho dos meses
      const rMeses = rows[8];
      // Deve ter apenas JAN, DATA e TOTAL
      expect(rMeses[3]).toBe('JAN');
      expect(rMeses[4]).toBe('DATA');
      expect(rMeses[5]).toBe('TOTAL');
      expect(rMeses[6]).toBeUndefined();

      // NÃO deve conter FEV, MAR, ABR, MAI, JUN nem 2º Semestre
      const textoCompleto = rows.map((r) => r.join(' ')).join('\n');
      expect(textoCompleto).not.toContain('FEV');
      expect(textoCompleto).not.toContain('MAR');
      expect(textoCompleto).not.toContain('SEGUNDO SEMESTRE');
      expect(textoCompleto).not.toContain('TOTAL DE DESPESAS NO ANO =');
    });

    it('gera APENAS os 3 meses selecionados (ex: Jan a Mar) e omite o 2º Semestre', () => {
      const { rows } = construirMatrizDespesasModeloComMetadata({
        despesas: mockDespesas,
        dataInicio: '2024-01-01',
        dataFim: '2024-03-31',
        tiposSelecionados: ['ALUGUEL', 'ENERGIA'],
        unidadesSelecionadas: ['Matriz'],
      });

      const rMeses = rows[8];
      expect(rMeses[3]).toBe('JAN');
      expect(rMeses[4]).toBe('DATA');
      expect(rMeses[5]).toBe('FEV');
      expect(rMeses[6]).toBe('DATA');
      expect(rMeses[7]).toBe('MAR');
      expect(rMeses[8]).toBe('DATA');
      expect(rMeses[9]).toBe('TOTAL');

      const textoCompleto = rows.map((r) => r.join(' ')).join('\n');
      expect(textoCompleto).not.toContain('ABR');
      expect(textoCompleto).not.toContain('MAI');
      expect(textoCompleto).not.toContain('JUN');
      expect(textoCompleto).not.toContain('SEGUNDO SEMESTRE');
    });

    it('gera APENAS o 2º Semestre quando o intervalo selecionado for do 2º semestre', () => {
      const { rows } = construirMatrizDespesasModeloComMetadata({
        despesas: mockDespesas,
        dataInicio: '2024-07-01',
        dataFim: '2024-09-30',
        tiposSelecionados: ['ALUGUEL'],
        unidadesSelecionadas: ['Matriz'],
      });

      const textoCompleto = rows.map((r) => r.join(' ')).join('\n');
      expect(textoCompleto).not.toContain('PRIMEIRO SEMESTRE');
      expect(textoCompleto).toContain('SEGUNDO SEMESTRE');
      expect(textoCompleto).toContain('JUL');
      expect(textoCompleto).toContain('AGO');
      expect(textoCompleto).toContain('SET');
      expect(textoCompleto).not.toContain('OUT');
      expect(textoCompleto).not.toContain('NOV');
      expect(textoCompleto).not.toContain('DEZ');
    });
  });

  describe('Correção de valores em branco / nulos (matching robusto)', () => {
    it('preenche valores mesmo com variação de maiúsculas/minúsculas nas unidades', () => {
      const despesasComVariacoes: FinanceiroDespesa[] = [
        {
          id: 10,
          tipo: 'ALUGUEL',
          unidade: 'CACIMBA DE AREIA', // Uppercase
          valor: 350,
          data_transacao: '2024-01-15',
        },
        {
          id: 11,
          tipo: 'ALUGUEL',
          unidade: 'catingueira', // Lowercase
          valor: 750,
          data_transacao: '2024-01-16',
        },
      ];

      const { rows } = construirMatrizDespesasModeloComMetadata({
        despesas: despesasComVariacoes,
        dataInicio: '2024-01-01',
        dataFim: '2024-01-31',
        tiposSelecionados: ['ALUGUEL'],
        unidadesSelecionadas: ['Cacimba de Areia', 'Catingueira'], // Title Case
      });

      // Localiza linha da Cacimba de Areia
      const linhaCacimba = rows.find((r) => r[2] === 'CACIMBA DE AREIA');
      expect(linhaCacimba).toBeDefined();
      expect(linhaCacimba?.[3]).toBe(350); // Valor preenchido!
      expect(linhaCacimba?.[4]).toBe('15/01/2024'); // Data preenchida!
      expect(linhaCacimba?.[5]).toBe(350); // Total da unidade

      // Localiza linha da Catingueira
      const linhaCatingueira = rows.find((r) => r[2] === 'CATINGUEIRA');
      expect(linhaCatingueira).toBeDefined();
      expect(linhaCatingueira?.[3]).toBe(750);
      expect(linhaCatingueira?.[4]).toBe('16/01/2024');
      expect(linhaCatingueira?.[5]).toBe(750);
    });

    it('preenche valores quando o tipo de despesa usa sinônimos (ex: CAGEPA x Água, ENERGISA x Energia)', () => {
      const despesasSinonimos: FinanceiroDespesa[] = [
        {
          id: 20,
          tipo: 'CAGEPA',
          unidade: 'Condado',
          valor: 120.5,
          data_transacao: '2024-01-20',
        },
        {
          id: 21,
          tipo: 'ENERGISA',
          unidade: 'Condado',
          valor: 200,
          data_transacao: '2024-01-22',
        },
      ];

      const { rows } = construirMatrizDespesasModeloComMetadata({
        despesas: despesasSinonimos,
        dataInicio: '2024-01-01',
        dataFim: '2024-01-31',
        tiposSelecionados: ['AGUA', 'ENERGIA'],
        unidadesSelecionadas: ['Condado'],
      });

      // Encontra linhas do Condado sob ÁGUA e sob ENERGIA
      const linhasCondado = rows.filter((r) => r[2] === 'CONDADO');
      expect(linhasCondado.length).toBe(2);

      const linhaAgua = linhasCondado.find((r) => r[3] === 120.5);
      expect(linhaAgua).toBeDefined();
      expect(linhaAgua?.[4]).toBe('20/01/2024');

      const linhaEnergia = linhasCondado.find((r) => r[3] === 200);
      expect(linhaEnergia).toBeDefined();
      expect(linhaEnergia?.[4]).toBe('22/01/2024');
    });

    it('aceita datas no formato brasileiro DD/MM/YYYY e valores formatados em Real', () => {
      const despesasFormatadas: FinanceiroDespesa[] = [
        {
          id: 30,
          tipo: 'INTERNET',
          unidade: 'Matriz',
          valor: 'R$ 1.250,50' as any,
          data_transacao: '18/01/2024',
        },
      ];

      const { rows } = construirMatrizDespesasModeloComMetadata({
        despesas: despesasFormatadas,
        dataInicio: '2024-01-01',
        dataFim: '2024-01-31',
        tiposSelecionados: ['INTERNET'],
        unidadesSelecionadas: ['Matriz'],
      });

      const linhaMatriz = rows.find((r) => r[2] === 'MATRIZ');
      expect(linhaMatriz).toBeDefined();
      expect(linhaMatriz?.[3]).toBe(1250.5);
      expect(linhaMatriz?.[4]).toBe('18/01/2024');
      expect(linhaMatriz?.[5]).toBe(1250.5);
    });

    it('soma múltiplos lançamentos da mesma unidade e tipo no mesmo mês', () => {
      const lancamentosMultiplos: FinanceiroDespesa[] = [
        {
          id: 40,
          tipo: 'ENERGISA',
          unidade: 'Matriz',
          valor: 300,
          data_transacao: '2024-01-05',
        },
        {
          id: 41,
          tipo: 'ENERGISA',
          unidade: 'Matriz',
          valor: 250,
          data_transacao: '2024-01-20',
        },
      ];

      const { rows } = construirMatrizDespesasModeloComMetadata({
        despesas: lancamentosMultiplos,
        dataInicio: '2024-01-01',
        dataFim: '2024-01-31',
        tiposSelecionados: ['ENERGISA'],
        unidadesSelecionadas: ['Matriz'],
      });

      const linhaMatriz = rows.find((r) => r[2] === 'MATRIZ');
      expect(linhaMatriz?.[3]).toBe(550); // 300 + 250
      expect(linhaMatriz?.[5]).toBe(550);
    });
  });

  describe('Utilitários auxiliares de normalização e parse', () => {
    it('parseValorNumerico suporta strings diversas e números', () => {
      expect(parseValorNumerico(100)).toBe(100);
      expect(parseValorNumerico('100.50')).toBe(100.5);
      expect(parseValorNumerico('100,50')).toBe(100.5);
      expect(parseValorNumerico('R$ 1.250,75')).toBe(1250.75);
      expect(parseValorNumerico('')).toBe(0);
      expect(parseValorNumerico(null)).toBe(0);
    });

    it('tiposSaoEquivalentes reconhece variações semânticas comuns', () => {
      expect(tiposSaoEquivalentes('CAGEPA', 'Água')).toBe(true);
      expect(tiposSaoEquivalentes('ENERGISA', 'ENERGIA')).toBe(true);
      expect(tiposSaoEquivalentes('TELEFONES E CRÉDITOS', 'TELEFONE')).toBe(true);
      expect(tiposSaoEquivalentes('SISTEMAS E SOFTWARE', 'SISTEMA')).toBe(true);
      expect(tiposSaoEquivalentes('CONTADOR', 'CONTADOR DA EMPRESA')).toBe(true);
      expect(tiposSaoEquivalentes('ALUGUEL', 'ENERGIA')).toBe(false);
    });

    it('obterMesesSelecionados calcula lista correta de meses', () => {
      expect(obterMesesSelecionados('2024-01-01', '2024-01-31')).toEqual([1]);
      expect(obterMesesSelecionados('2024-01-01', '2024-03-31')).toEqual([1, 2, 3]);
      expect(obterMesesSelecionados('2024-07-01', '2024-08-31')).toEqual([7, 8]);
      expect(obterMesesSelecionados()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    });
  });

  it('cria workbook XLSX válido com aba CONTROLE DE DESPESA', () => {
    const wb = criarWorkbookDespesasModelo({
      despesas: mockDespesas,
      dataInicio: '2024-01-01',
      dataFim: '2024-12-31',
      tiposSelecionados: ['ALUGUEL', 'ENERGIA'],
      unidadesSelecionadas: ['Matriz', 'Condado'],
    });

    expect(wb.SheetNames).toContain('CONTROLE DE DESPESA');
    const ws = wb.Sheets['CONTROLE DE DESPESA'];
    expect(ws).toBeDefined();

    const data = XLSX.utils.sheet_to_json(ws, { header: 1 });
    expect(data.length).toBeGreaterThan(15);
  });

  it('cria workbook ExcelJS com design rico, cores, bordas, cabeçalhos executivos e formato de moeda', async () => {
    const wb = await criarWorkbookExcelJSEstilizado({
      despesas: mockDespesas,
      dataInicio: '2024-01-01',
      dataFim: '2024-06-30',
      tiposSelecionados: ['ALUGUEL', 'ENERGIA'],
      unidadesSelecionadas: ['Matriz', 'Condado'],
    });

    const ws = wb.getWorksheet('CONTROLE DE DESPESA');
    expect(ws).toBeDefined();

    // 1. Banner Superior com fundo Azul Marinho Corporativo
    const cellBanner = ws?.getCell('B2');
    expect(cellBanner?.value).toContain('NF SYSTEM');
    expect(cellBanner?.fill?.type).toBe('pattern');
    expect((cellBanner?.fill as any)?.fgColor?.argb).toBe('FF1E3A8A');
    expect(cellBanner?.font?.bold).toBe(true);

    // 2. Barra de Informações / Subtítulo
    const cellSub = ws?.getCell('B3');
    expect(cellSub?.value).toContain('Período:');
    expect(cellSub?.value).toContain('Categorias');
    expect((cellSub?.fill as any)?.fgColor?.argb).toBe('FFF1F5F9');

    // 3. Gridlines ativadas
    expect(ws?.views?.[0]?.showGridLines).toBe(true);

    // 4. Cabeçalho de Semestre e Colunas com realce
    const cellSemestre = ws?.getCell('B5');
    expect(cellSemestre?.value).toContain('1º SEMESTRE');
    expect((cellSemestre?.fill as any)?.fgColor?.argb).toBe('FF2563EB');

    // Cabeçalho da coluna TOTAL destacado em Dourado/Âmbar
    const rowHeaders = ws?.getRow(6);
    expect(rowHeaders).toBeDefined();

    // 5. Células de valores formatadas com padrão de moeda 'R$'
    let encontrouCelulaMoeda = false;
    ws?.eachRow((row) => {
      row.eachCell((cell) => {
        if (typeof cell.value === 'number' && cell.numFmt?.includes('R$')) {
          encontrouCelulaMoeda = true;
        }
      });
    });
    expect(encontrouCelulaMoeda).toBe(true);

    // 6. Geração de buffer válida sem corrupção
    const buffer = await wb.xlsx.writeBuffer();
    expect(buffer.byteLength).toBeGreaterThan(5000);
  });

  it('preserva os nomes de todas as unidades na Coluna C mesmo quando possuem despesas em Janeiro', async () => {
    const despesasJaneiro: FinanceiroDespesa[] = [
      {
        id: 101,
        tipo: 'TELEFONES E CRÉDITOS',
        unidade: 'Matriz',
        valor: 366.09,
        data_transacao: '2024-01-15',
      },
      {
        id: 102,
        tipo: 'CONTADOR',
        unidade: 'Condado',
        valor: 5186.0,
        data_transacao: '2024-01-20',
      },
      {
        id: 103,
        tipo: 'CONTADOR',
        unidade: 'Matriz',
        valor: 2698.34,
        data_transacao: '2024-01-22',
      },
    ];

    const wb = await criarWorkbookExcelJSEstilizado({
      despesas: despesasJaneiro,
      dataInicio: '2024-01-01',
      dataFim: '2024-01-31',
      tiposSelecionados: ['TELEFONES E CRÉDITOS', 'CONTADOR'],
      unidadesSelecionadas: ['Matriz', 'Condado', 'Cacimba de Areia'],
    });

    const ws = wb.getWorksheet('CONTROLE DE DESPESA');
    expect(ws).toBeDefined();

    // Procura por todas as linhas que têm nomes de unidades na Coluna C (coluna 3)
    const nomesEncontrados: string[] = [];
    const valoresJaneiroColD: number[] = [];

    ws?.eachRow((row, rowNumber) => {
      // Ignora as primeiras linhas de cabeçalho
      if (rowNumber <= 6) return;

      const cellC = row.getCell(3); // Coluna C (CATEGORIA / UNIDADE)
      const cellD = row.getCell(4); // Coluna D (JANEIRO VALOR)

      if (cellC.value && typeof cellC.value === 'string') {
        nomesEncontrados.push(cellC.value);
      }
      if (cellD.value && typeof cellD.value === 'number') {
        valoresJaneiroColD.push(cellD.value);
      }
    });

    // Os nomes das categorias e unidades devem existir na Coluna C
    expect(nomesEncontrados).toContain('TELEFONES E CRÉDITOS');
    expect(nomesEncontrados).toContain('CONTADOR');
    expect(nomesEncontrados).toContain('MATRIZ');
    expect(nomesEncontrados).toContain('CONDADO');
    expect(nomesEncontrados).toContain('CACIMBA DE AREIA');
    expect(nomesEncontrados).toContain('TOTAL DO SEMESTRE =');

    // NENHUM valor numérico de dinheiro deve estar na Coluna C
    ws?.eachRow((row, rowNumber) => {
      if (rowNumber <= 6) return;
      const cellC = row.getCell(3);
      if (cellC.value !== null && cellC.value !== undefined) {
        expect(typeof cellC.value).toBe('string');
        expect(typeof cellC.value).not.toBe('number');
      }
    });

    // Os valores de despesas de Janeiro devem estar exclusivamente na Coluna D (coluna 4)
    expect(valoresJaneiroColD).toContain(366.09);
    expect(valoresJaneiroColD).toContain(5186.0);
    expect(valoresJaneiroColD).toContain(2698.34);
  });

  it('garante isolamento estrito: combustivel ou gratificacao nao inflam SISTEMAS E SOFTWARE (cenario 1709.99 vs 7052.33)', async () => {
    const despesasCenario: FinanceiroDespesa[] = [
      {
        id: 101,
        tipo: 'Sistemas e software',
        unidade: 'Matriz',
        valor: 1199.0,
        data_transacao: '2026-01-30',
        descricao: 'WorkLab Sistemas',
      },
      {
        id: 102,
        tipo: 'Sistemas e software',
        unidade: 'Matriz',
        valor: 510.99,
        data_transacao: '2026-01-19',
        descricao: 'WorkLab - Interfaceamento Mquina Bioqumica 2 de 3 - 510,99',
      },
      {
        id: 103,
        tipo: 'COMBUSTÍVEL',
        unidade: 'Matriz',
        valor: 5342.34, // a soma anterior dava 7052.33 (1709.99 + 5342.34 = 7052.33)
        data_transacao: '2026-01-15',
        descricao: 'Posto de Combustível',
      },
      {
        id: 104,
        tipo: 'GRATIFICAÇÃO',
        unidade: 'Matriz',
        valor: 1500.0,
        data_transacao: '2026-01-20',
        descricao: 'Gratificação Equipe',
      },
    ];

    // Testa no gerador ExcelJS
    const wb = await criarWorkbookExcelJSEstilizado({
      despesas: despesasCenario,
      dataInicio: '2026-01-01',
      dataFim: '2026-01-31',
      tiposSelecionados: ['SISTEMAS E SOFTWARE', 'COMBUSTÍVEL', 'GRATIFICAÇÃO'],
      unidadesSelecionadas: ['Matriz'],
    });

    const ws = wb.getWorksheet('CONTROLE DE DESPESA');
    expect(ws).toBeDefined();

    // Localizar a linha da Matriz sob SISTEMAS E SOFTWARE
    let linhaMatrizSistemas: number | null = null;
    let dentroDeSistemas = false;

    ws?.eachRow((row, rowNumber) => {
      const cellC = row.getCell(3).value;
      if (typeof cellC === 'string' && cellC.includes('SISTEMAS E SOFTWARE')) {
        dentroDeSistemas = true;
      } else if (dentroDeSistemas && typeof cellC === 'string' && cellC === 'MATRIZ') {
        linhaMatrizSistemas = rowNumber;
        dentroDeSistemas = false;
      }
    });

    expect(linhaMatrizSistemas).not.toBeNull();
    const rowSistemas = ws?.getRow(linhaMatrizSistemas!);
    const valorJan = rowSistemas?.getCell(4).value; // Coluna D (Jan)
    const dataJan = rowSistemas?.getCell(5).value; // Coluna E (Data)
    const totalSistemas = rowSistemas?.getCell(6).value; // Coluna F (Total)

    // O valor deve ser EXATAMENTE 1.709,99 (1199.00 + 510.99), e NÃO 7052.33!
    expect(valorJan).toBe(1709.99);
    expect(totalSistemas).toBe(1709.99);
    expect(dataJan).toBe('30/01/2026');

    // Também testar via construirMatrizDespesasModeloComMetadata
    const resMetadata = construirMatrizDespesasModeloComMetadata({
      despesas: despesasCenario,
      dataInicio: '2026-01-01',
      dataFim: '2026-01-31',
      tiposSelecionados: ['SISTEMAS E SOFTWARE', 'COMBUSTÍVEL'],
      unidadesSelecionadas: ['Matriz'],
    });

    const linhaMatrizSistemasMeta = resMetadata.rows.find((r) => r[2] === 'MATRIZ');
    expect(linhaMatrizSistemasMeta).toBeDefined();
    // Coluna 3 é Jan valor
    expect(linhaMatrizSistemasMeta![3]).toBe(1709.99);
  });
});
