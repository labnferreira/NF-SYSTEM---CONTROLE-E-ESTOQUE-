import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import type { FinanceiroDespesa } from './financeiroApi';
import { normalizarTexto, obterNomeCanonicoUnidade } from './planilhaFaturamentoParser';

export interface ParametrosGeracaoPlanilha {
  despesas: FinanceiroDespesa[];
  dataInicio: string; // YYYY-MM-DD
  dataFim: string;   // YYYY-MM-DD
  tiposSelecionados: string[];
  unidadesSelecionadas: string[];
  nomeArquivo?: string;
}

export interface MesConfig {
  nome: string;
  num: number; // 1..12
  semestre: 1 | 2;
}

export const TODOS_MESES: MesConfig[] = [
  { nome: 'JAN', num: 1, semestre: 1 },
  { nome: 'FEV', num: 2, semestre: 1 },
  { nome: 'MAR', num: 3, semestre: 1 },
  { nome: 'ABR', num: 4, semestre: 1 },
  { nome: 'MAI', num: 5, semestre: 1 },
  { nome: 'JUN', num: 6, semestre: 1 },
  { nome: 'JUL', num: 7, semestre: 2 },
  { nome: 'AGO', num: 8, semestre: 2 },
  { nome: 'SET', num: 9, semestre: 2 },
  { nome: 'OUT', num: 10, semestre: 2 },
  { nome: 'NOV', num: 11, semestre: 2 },
  { nome: 'DEZ', num: 12, semestre: 2 },
];

/**
 * Converte valor em formato string ou número para float numérico seguro
 */
export function parseValorNumerico(val: unknown): number {
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  if (!val) return 0;
  const str = String(val).replace('R$', '').replace(/\s/g, '').trim();
  if (str.includes(',') && str.includes('.')) {
    return parseFloat(str.replace(/\./g, '').replace(',', '.')) || 0;
  }
  if (str.includes(',')) {
    return parseFloat(str.replace(',', '.')) || 0;
  }
  const n = parseFloat(str);
  return isNaN(n) ? 0 : n;
}

/**
 * Faz o parse robusto de qualquer data string ou serial
 */
function parseDataInfo(str?: unknown): { ano: number; mes: number; dia: number; iso: string; formatada: string } {
  if (str == null) return { ano: 0, mes: 0, dia: 0, iso: '', formatada: '' };

  // Excel serial date (ex: 45672)
  if (typeof str === 'number' && str > 20000 && str < 60000) {
    const date = new Date(Math.round((str - 25569) * 86400 * 1000));
    const ano = date.getUTCFullYear();
    const mes = date.getUTCMonth() + 1;
    const dia = date.getUTCDate();
    const iso = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    const formatada = `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}`;
    return { ano, mes, dia, iso, formatada };
  }

  const s = String(str).trim();
  if (!s) return { ano: 0, mes: 0, dia: 0, iso: '', formatada: '' };

  // YYYY-MM-DD ou YYYY-MM-DDTHH:mm:ss
  const matchIso = s.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
  if (matchIso) {
    const ano = parseInt(matchIso[1], 10);
    const mes = parseInt(matchIso[2], 10);
    const dia = matchIso[3] ? parseInt(matchIso[3], 10) : 1;
    const iso = `${matchIso[1]}-${matchIso[2]}-${String(dia).padStart(2, '0')}`;
    const formatada = `${String(dia).padStart(2, '0')}/${matchIso[2]}/${matchIso[1]}`;
    return { ano, mes, dia, iso, formatada };
  }

  // DD/MM/YYYY ou DD-MM-YYYY
  const matchBr = s.match(/^(\d{2})[/-](\d{2})[/-](\d{4})/);
  if (matchBr) {
    const dia = parseInt(matchBr[1], 10);
    const mes = parseInt(matchBr[2], 10);
    const ano = parseInt(matchBr[3], 10);
    const iso = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    const formatada = `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}`;
    return { ano, mes, dia, iso, formatada };
  }

  // MM/YYYY
  const matchMesAno = s.match(/^(\d{2})[/-](\d{4})/);
  if (matchMesAno) {
    const mes = parseInt(matchMesAno[1], 10);
    const ano = parseInt(matchMesAno[2], 10);
    const iso = `${ano}-${String(mes).padStart(2, '0')}-01`;
    const formatada = `01/${String(mes).padStart(2, '0')}/${ano}`;
    return { ano, mes, dia: 1, iso, formatada };
  }

  return { ano: 0, mes: 0, dia: 0, iso: '', formatada: '' };
}

/**
 * Extrai data e mês de qualquer registro de despesa, checando todos os campos possíveis
 * (data_transacao, data_pagamento, vencimento, competencia, created_at)
 */
export function extrairDataDespesa(d: FinanceiroDespesa): {
  ano: number;
  mes: number;
  dataIso: string;
  dataFormatada: string;
} {
  const candidatos = [
    d.data_transacao,
    d.data_pagamento,
    d.vencimento,
    d.competencia,
    d.created_at,
  ];

  for (const cand of candidatos) {
    if (!cand) continue;
    const res = parseDataInfo(cand);
    if (res.ano > 0 && res.mes >= 1 && res.mes <= 12) {
      return {
        ano: res.ano,
        mes: res.mes,
        dataIso: res.iso,
        dataFormatada: res.formatada,
      };
    }
  }

  return { ano: 0, mes: 0, dataIso: '', dataFormatada: '' };
}

/**
 * Normaliza o nome da unidade para matching exato e flexível
 */
export function normalizarChaveUnidade(u?: string | null): string {
  if (!u) return 'matriz';
  const str = String(u).trim();
  if (!str) return 'matriz';
  const canon = obterNomeCanonicoUnidade(str);
  return normalizarTexto(canon || str);
}

/**
 * Normaliza o nome do tipo para matching exato e flexível
 */
export function normalizarChaveTipo(t?: string | null): string {
  if (!t) return '';
  return normalizarTexto(t);
}

// Grupos semânticos fechados de equivalência estrita para tipos de conta e concessionárias
const GRUPOS_EQUIVALENCIA_FECHADOS: string[][] = [
  // Concessionárias de Água / Saneamento
  ['agua', 'cagepa', 'saneamento', 'aguasaneamento'],
  // Concessionárias de Energia Elétrica
  ['energia', 'energisa', 'energiaeletrica', 'luz'],
  // Telefonia
  ['telefone', 'telefones', 'telefonia', 'telefonesecreditos'],
  // Conexão de Internet
  ['internet', 'provedor', 'bandalarga', 'fibra', 'internetfibra'],
  // Contabilidade
  ['contador', 'contadordaempresa', 'contabilidade', 'escritoriocontabil'],
  // Sistemas e Software (apenas variações diretas da mesma categoria de softwares)
  [
    'sistema',
    'sistemas',
    'software',
    'softwares',
    'sistemasesoftware',
    'sistemasessoftware',
    'sistemassoftware',
    'sistemasdesoftware',
    'licencadesoftware',
    'licencasdesoftware',
  ],
];

/**
 * Verifica equivalência semântica estrita entre tipos de despesa
 * (ex: ÁGUA e CAGEPA, ENERGIA e ENERGISA, TELEFONES E CRÉDITOS e TELEFONE, SISTEMAS E SOFTWARE e SISTEMA)
 * Sem matching permissivo por substring genérica (evita que combustivel ou gratificacao entrem em sistemas).
 */
export function tiposSaoEquivalentes(t1: string, t2: string): boolean {
  const norm1 = normalizarTexto(t1);
  const norm2 = normalizarTexto(t2);
  if (!norm1 || !norm2) return false;
  if (norm1 === norm2) return true;

  // Verifica se ambos pertencem ao mesmo grupo semântico fechado
  for (const grupo of GRUPOS_EQUIVALENCIA_FECHADOS) {
    if (grupo.includes(norm1) && grupo.includes(norm2)) {
      return true;
    }
  }

  return false;
}

/**
 * Determina quais meses devem ser incluídos com base no intervalo de datas selecionado
 */
export function obterMesesSelecionados(dataInicio?: string, dataFim?: string): number[] {
  if (!dataInicio && !dataFim) {
    return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  }

  const pIni = parseDataInfo(dataInicio);
  const pFim = parseDataInfo(dataFim);

  if (pIni.ano > 0 && pFim.ano > 0 && pIni.ano === pFim.ano) {
    const minM = Math.max(1, Math.min(pIni.mes, pFim.mes));
    const maxM = Math.min(12, Math.max(pIni.mes, pFim.mes));
    const res: number[] = [];
    for (let m = minM; m <= maxM; m++) {
      res.push(m);
    }
    return res;
  }

  if (pIni.mes >= 1 && pIni.mes <= 12 && (!pFim.mes || pFim.mes === 0)) {
    const res: number[] = [];
    for (let i = pIni.mes; i <= 12; i++) res.push(i);
    return res;
  }

  if ((!pIni.mes || pIni.mes === 0) && pFim.mes >= 1 && pFim.mes <= 12) {
    const res: number[] = [];
    for (let i = 1; i <= pFim.mes; i++) res.push(i);
    return res;
  }

  return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
}

/**
 * Busca valor em mapaValores garantindo isolamento estrito de tipo, unidade e mês
 */
function buscarValor(
  tipo: string,
  unidade: string,
  mes: number,
  mapaValores: Map<string, { valorTotal: number; datas: string[] }>,
  todosTiposNorm?: string[]
): { valorTotal: number; datas: string[] } | undefined {
  const tKey = normalizarChaveTipo(tipo);
  const uKey = normalizarChaveUnidade(unidade);

  let totalEncontrado = 0;
  const datasEncontradas: string[] = [];
  let encontrou = false;

  for (const [key, val] of mapaValores.entries()) {
    const [storedT, storedU, storedM] = key.split(':::');
    if (storedU === uKey && parseInt(storedM, 10) === mes) {
      if (storedT === tKey) {
        // 1. Match exato entre a despesa e o tipo da linha da planilha
        encontrou = true;
        totalEncontrado += val.valorTotal;
        for (const dt of val.datas) {
          if (!datasEncontradas.includes(dt)) {
            datasEncontradas.push(dt);
          }
        }
      } else if (tiposSaoEquivalentes(storedT, tKey)) {
        // 2. Equivalência estrita (apenas se a planilha NÃO tiver uma categoria própria de match exato para storedT)
        const temMatchExatoNaPlanilha = todosTiposNorm && todosTiposNorm.includes(storedT);
        if (!temMatchExatoNaPlanilha) {
          encontrou = true;
          totalEncontrado += val.valorTotal;
          for (const dt of val.datas) {
            if (!datasEncontradas.includes(dt)) {
              datasEncontradas.push(dt);
            }
          }
        }
      }
    }
  }

  if (encontrou) {
    return {
      valorTotal: Math.round(totalEncontrado * 100) / 100,
      datas: datasEncontradas,
    };
  }

  return undefined;
}

export interface ResultadoMatrizDespesas {
  rows: any[][];
  merges: XLSX.Range[];
  maxColunas: number;
}

/**
 * Monta as linhas da matriz de despesas respeitando estritamente os meses selecionados
 * e resolvendo o matching correto dos registros e valores (compatibilidade SheetJS).
 */
export function construirMatrizDespesasModeloComMetadata(params: ParametrosGeracaoPlanilha): ResultadoMatrizDespesas {
  const { despesas, dataInicio, dataFim, tiposSelecionados, unidadesSelecionadas } = params;

  const anoRef = dataInicio ? parseInt(dataInicio.slice(0, 4), 10) : new Date().getFullYear();

  const tiposNorm = tiposSelecionados.map((t) => normalizarChaveTipo(t));
  const unidadesNorm = unidadesSelecionadas.map((u) => normalizarChaveUnidade(u));

  // Popula mapa de valores com chaves normalizadas
  const mapaValores = new Map<string, { valorTotal: number; datas: string[] }>();

  despesas.forEach((d) => {
    const { ano, mes, dataIso, dataFormatada } = extrairDataDespesa(d);
    const valor = parseValorNumerico(d.valor);
    if (valor <= 0) return;
    if (!mes || mes < 1 || mes > 12) return;

    // Filtro por data se fornecido
    if (dataInicio && dataIso && dataIso < dataInicio) return;
    if (dataFim && dataIso && dataIso > dataFim) return;

    // Unidade padrão Matriz se vazio
    const unidadeNormalizada = d.unidade && d.unidade.trim() ? d.unidade : 'MATRIZ';
    const tKey = normalizarChaveTipo(d.tipo);
    const uKey = normalizarChaveUnidade(unidadeNormalizada);

    // Filtro por tipo
    if (tiposNorm.length > 0) {
      const matchTipo = tiposNorm.some((tn) => tn === tKey || tiposSaoEquivalentes(tn, tKey));
      if (!matchTipo) return;
    }

    // Filtro por unidade
    if (unidadesNorm.length > 0) {
      const matchUnidade = unidadesNorm.some((un) => un === uKey);
      if (!matchUnidade) return;
    }

    const key = `${tKey}:::${uKey}:::${mes}`;
    const item = mapaValores.get(key) || { valorTotal: 0, datas: [] };
    item.valorTotal = Math.round((item.valorTotal + valor) * 100) / 100;
    if (dataFormatada && !item.datas.includes(dataFormatada)) {
      item.datas.push(dataFormatada);
    }
    mapaValores.set(key, item);
  });

  const tipos = tiposSelecionados.length > 0 ? tiposSelecionados : ['DESPESAS'];
  const unidades = unidadesSelecionadas.length > 0 ? unidadesSelecionadas : ['MATRIZ'];

  // Determina exatamente os meses selecionados
  const mesesSelecionados = obterMesesSelecionados(dataInicio, dataFim);
  const mesesS1 = TODOS_MESES.filter((m) => m.semestre === 1 && mesesSelecionados.includes(m.num));
  const mesesS2 = TODOS_MESES.filter((m) => m.semestre === 2 && mesesSelecionados.includes(m.num));

  const rows: any[][] = [];
  const merges: XLSX.Range[] = [];
  let maxColunas = 6;

  // Linhas iniciais em branco (padrão de espaçamento clássico)
  for (let i = 0; i < 7; i++) {
    rows.push(new Array(maxColunas).fill(''));
  }

  // Função auxiliar para renderizar o bloco de um semestre
  const renderizarBlocoSemestre = (
    tituloSemestre: string,
    mesesConfig: MesConfig[],
    offsetColTitulo: number
  ): { rowsSemestre: any[][]; totalSemestre: number; colunasSemestre: number } => {
    const mesesComColunas = mesesConfig.map((m, idx) => ({
      ...m,
      valCol: 3 + idx * 2,
      dateCol: 3 + idx * 2 + 1,
    }));

    const totalCol = 3 + mesesConfig.length * 2;
    const numCols = totalCol + 1;
    const rowsSem: any[][] = [];

    // Linha de Título do Semestre
    const rTitulo = new Array(numCols).fill('');
    rTitulo[offsetColTitulo] = tituloSemestre;
    rowsSem.push(rTitulo);

    // Linha de Cabeçalho dos meses
    const rCab = new Array(numCols).fill('');
    mesesComColunas.forEach((m) => {
      rCab[m.valCol] = m.nome;
      rCab[m.dateCol] = 'DATA';
    });
    rCab[totalCol] = 'TOTAL';
    rowsSem.push(rCab);

    let totalGeralSemestre = 0;
    const totaisMes: number[] = new Array(mesesConfig.length).fill(0);

    const tiposNorm = tipos.map((t) => normalizarChaveTipo(t));

    tipos.forEach((tipo, tIdx) => {
      // Linha de Categoria / Tipo
      const rTipo = new Array(numCols).fill('');
      rTipo[1] = tIdx + 1;
      rTipo[2] = `${tipo.toUpperCase()} `;
      rowsSem.push(rTipo);

      // Linhas para cada unidade
      unidades.forEach((unidade) => {
        const rUnidade = new Array(numCols).fill('');
        rUnidade[2] = unidade.toUpperCase();
        let totalUnidade = 0;

        mesesComColunas.forEach((m, mIdx) => {
          const data = buscarValor(tipo, unidade, m.num, mapaValores, tiposNorm);
          if (data && data.valorTotal > 0) {
            rUnidade[m.valCol] = data.valorTotal;
            rUnidade[m.dateCol] = data.datas[0] || '';
            totalUnidade += data.valorTotal;
            totaisMes[mIdx] += data.valorTotal;
          }
        });

        rUnidade[totalCol] = Math.round(totalUnidade * 100) / 100;
        totalGeralSemestre += totalUnidade;
        rowsSem.push(rUnidade);
      });

      // Linha em branco de separação entre categorias
      rowsSem.push(new Array(numCols).fill(''));
    });

    // Linha de Total do Semestre
    const rTotal = new Array(numCols).fill('');
    rTotal[1] = 'TOTAL =';
    mesesComColunas.forEach((m, mIdx) => {
      rTotal[m.valCol] = totaisMes[mIdx] > 0 ? Math.round(totaisMes[mIdx] * 100) / 100 : '';
    });
    rTotal[totalCol] = Math.round(totalGeralSemestre * 100) / 100;
    rowsSem.push(rTotal);

    return {
      rowsSemestre: rowsSem,
      totalSemestre: Math.round(totalGeralSemestre * 100) / 100,
      colunasSemestre: numCols,
    };
  };

  let totalS1 = 0;
  let totalS2 = 0;

  // 1º SEMESTRE
  if (mesesS1.length > 0) {
    const rowIndexTituloS1 = rows.length;
    let tituloS1 = ` DESPESAS MENSAIS ${anoRef}- PRIMEIRO SEMESTRE`;
    if (mesesS1.length < 6) {
      tituloS1 += ` (${mesesS1[0].nome}${mesesS1.length > 1 ? ` A ${mesesS1[mesesS1.length - 1].nome}` : ''})`;
    }

    const blocoS1 = renderizarBlocoSemestre(tituloS1, mesesS1, 3);
    rows.push(...blocoS1.rowsSemestre);
    totalS1 = blocoS1.totalSemestre;
    if (blocoS1.colunasSemestre > maxColunas) maxColunas = blocoS1.colunasSemestre;

    const totalColS1 = 3 + mesesS1.length * 2;
    merges.push({
      s: { r: rowIndexTituloS1, c: 3 },
      e: { r: rowIndexTituloS1, c: totalColS1 },
    });
  }

  // 2º SEMESTRE
  if (mesesS2.length > 0) {
    if (mesesS1.length > 0) {
      rows.push(new Array(maxColunas).fill(''));
    }

    const rowIndexTituloS2 = rows.length;
    let tituloS2 = ` DESPESAS MENSAIS - SEGUNDO SEMESTRE`;
    if (mesesS2.length < 6) {
      tituloS2 += ` (${mesesS2[0].nome}${mesesS2.length > 1 ? ` A ${mesesS2[mesesS2.length - 1].nome}` : ''})`;
    }

    const blocoS2 = renderizarBlocoSemestre(tituloS2, mesesS2, 2);
    rows.push(...blocoS2.rowsSemestre);
    totalS2 = blocoS2.totalSemestre;
    if (blocoS2.colunasSemestre > maxColunas) maxColunas = blocoS2.colunasSemestre;

    const totalColS2 = 3 + mesesS2.length * 2;
    merges.push({
      s: { r: rowIndexTituloS2, c: 2 },
      e: { r: rowIndexTituloS2, c: totalColS2 },
    });
  }

  // Linha de Total Geral do Ano
  if (mesesS1.length > 0 && mesesS2.length > 0) {
    rows.push(new Array(maxColunas).fill(''));
    const rTotalAno = new Array(maxColunas).fill('');
    rTotalAno[2] = 'TOTAL DE DESPESAS NO ANO =';
    rTotalAno[maxColunas - 1] = Math.round((totalS1 + totalS2) * 100) / 100;
    rows.push(rTotalAno);
  }

  return { rows, merges, maxColunas };
}

/**
 * Monta as linhas de uma planilha no formato da TABELA DE DESPESAS.xlsx
 */
export function construirMatrizDespesasModelo(params: ParametrosGeracaoPlanilha): any[][] {
  return construirMatrizDespesasModeloComMetadata(params).rows;
}

/**
 * Cria o workbook XLSX básico (compatibilidade legada SheetJS)
 */
export function criarWorkbookDespesasModelo(params: ParametrosGeracaoPlanilha): XLSX.WorkBook {
  const { rows, merges, maxColunas } = construirMatrizDespesasModeloComMetadata(params);
  const ws = XLSX.utils.aoa_to_sheet(rows);

  const cols: { wch: number }[] = [
    { wch: 4 },
    { wch: 6 },
    { wch: 28 },
  ];
  for (let c = 3; c < maxColunas; c++) {
    cols.push({ wch: 14 });
  }
  ws['!cols'] = cols;
  ws['!merges'] = merges;

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'CONTROLE DE DESPESA');

  return wb;
}

/**
 * Constrói uma planilha Excel profissional, executiva, ricamente estilizada
 * com cores harmônicas, tipografia cuidada, bordas, linhas zebradas e formatação monetária nativa.
 */
export async function criarWorkbookExcelJSEstilizado(params: ParametrosGeracaoPlanilha): Promise<ExcelJS.Workbook> {
  const { despesas, dataInicio, dataFim, tiposSelecionados, unidadesSelecionadas } = params;

  const anoRef = dataInicio ? parseInt(dataInicio.slice(0, 4), 10) : new Date().getFullYear();
  const tiposNorm = tiposSelecionados.map((t) => normalizarChaveTipo(t));
  const unidadesNorm = unidadesSelecionadas.map((u) => normalizarChaveUnidade(u));

  const mapaValores = new Map<string, { valorTotal: number; datas: string[] }>();
  despesas.forEach((d) => {
    const { ano, mes, dataIso, dataFormatada } = extrairDataDespesa(d);
    const valor = parseValorNumerico(d.valor);
    if (valor <= 0) return;
    if (!mes || mes < 1 || mes > 12) return;

    if (dataInicio && dataIso && dataIso < dataInicio) return;
    if (dataFim && dataIso && dataIso > dataFim) return;

    const unidadeNormalizada = d.unidade && d.unidade.trim() ? d.unidade : 'MATRIZ';
    const tKey = normalizarChaveTipo(d.tipo);
    const uKey = normalizarChaveUnidade(unidadeNormalizada);

    if (tiposNorm.length > 0) {
      const matchTipo = tiposNorm.some((tn) => tn === tKey || tiposSaoEquivalentes(tn, tKey));
      if (!matchTipo) return;
    }

    if (unidadesNorm.length > 0) {
      const matchUnidade = unidadesNorm.some((un) => un === uKey);
      if (!matchUnidade) return;
    }

    const key = `${tKey}:::${uKey}:::${mes}`;
    const item = mapaValores.get(key) || { valorTotal: 0, datas: [] };
    item.valorTotal = Math.round((item.valorTotal + valor) * 100) / 100;
    if (dataFormatada && !item.datas.includes(dataFormatada)) {
      item.datas.push(dataFormatada);
    }
    mapaValores.set(key, item);
  });

  const tipos = tiposSelecionados.length > 0 ? tiposSelecionados : ['DESPESAS'];
  const unidades = unidadesSelecionadas.length > 0 ? unidadesSelecionadas : ['MATRIZ'];

  const mesesSelecionados = obterMesesSelecionados(dataInicio, dataFim);
  const mesesS1 = TODOS_MESES.filter((m) => m.semestre === 1 && mesesSelecionados.includes(m.num));
  const mesesS2 = TODOS_MESES.filter((m) => m.semestre === 2 && mesesSelecionados.includes(m.num));

  const maxMeses = Math.max(mesesS1.length, mesesS2.length, 1);
  const totalColIndex = 4 + maxMeses * 2;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'NF SYSTEM - RASTREABILIDADE E GESTÃO FINANCEIRA';
  wb.created = new Date();

  const ws = wb.addWorksheet('CONTROLE DE DESPESA', {
    views: [{ showGridLines: true }],
  });

  // Configuração otimizada das larguras de coluna
  const cols: Partial<ExcelJS.Column>[] = [
    { width: 3 },  // Col 1 (A)
    { width: 6 },  // Col 2 (B - Nº)
    { width: 30 }, // Col 3 (C - Categoria / Unidade)
  ];
  for (let i = 0; i < maxMeses; i++) {
    cols.push({ width: 16 }); // Valor do Mês (D, F, H...)
    cols.push({ width: 13 }); // Data (E, G, I...)
  }
  cols.push({ width: 18 }); // Total
  ws.columns = cols;

  // 1. Top Brand Banner
  ws.mergeCells(2, 2, 2, totalColIndex);
  const rowBanner = ws.getRow(2);
  rowBanner.height = 34;
  const cellBanner = ws.getCell(2, 2);
  cellBanner.value = 'NF SYSTEM  |  CONTROLE GERENCIAL DE DESPESAS';
  cellBanner.font = { name: 'Segoe UI', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  cellBanner.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
  cellBanner.alignment = { vertical: 'middle', horizontal: 'center' };

  // 2. Subtitle Information Bar
  ws.mergeCells(3, 2, 3, totalColIndex);
  const rowSub = ws.getRow(3);
  rowSub.height = 20;
  const cellSub = ws.getCell(3, 2);
  const dIniBr = dataInicio ? dataInicio.split('-').reverse().join('/') : 'Início';
  const dFimBr = dataFim ? dataFim.split('-').reverse().join('/') : 'Fim';
  const dataHoje = new Date().toLocaleDateString('pt-BR');
  cellSub.value = `Período: ${dIniBr} até ${dFimBr}  •  ${tipos.length} Categorias  •  ${unidades.length} Unidades  •  Exportado em ${dataHoje}`;
  cellSub.font = { name: 'Segoe UI', size: 9, italic: true, color: { argb: 'FF475569' } };
  cellSub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  cellSub.alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getRow(4).height = 10;
  let currRow = 5;

  const numFmtMoeda = '"R$"\\ #,##0.00;[Red]-"R$"\\ #,##0.00;"-"';
  const borderPadrao: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  };

  const renderizarBlocoSemestreExcelJS = (
    tituloSemestre: string,
    mesesConfig: MesConfig[],
    corBannerArgb: string
  ): number => {
    const totalColBloco = 4 + mesesConfig.length * 2;

    // Linha de Título do Semestre
    ws.mergeCells(currRow, 2, currRow, totalColBloco);
    const rSem = ws.getRow(currRow);
    rSem.height = 26;
    const cSem = ws.getCell(currRow, 2);
    cSem.value = tituloSemestre;
    cSem.font = { name: 'Segoe UI', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cSem.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: corBannerArgb } };
    cSem.alignment = { vertical: 'middle', horizontal: 'center' };
    currRow++;

    // Linha de Cabeçalho das Colunas
    const rHeader = ws.getRow(currRow);
    rHeader.height = 24;

    const setHeaderCell = (col: number, val: string, isTotal = false) => {
      const cell = ws.getCell(currRow, col);
      cell.value = val;
      cell.font = { name: 'Segoe UI', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isTotal ? 'FFD97706' : 'FF0F172A' },
      };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF334155' } },
        bottom: { style: 'thin', color: { argb: 'FF334155' } },
        left: { style: 'thin', color: { argb: 'FF1E293B' } },
        right: { style: 'thin', color: { argb: 'FF1E293B' } },
      };
    };

    setHeaderCell(2, 'Nº');
    setHeaderCell(3, 'CATEGORIA / UNIDADE');

    const mesesComColunas = mesesConfig.map((m, idx) => ({
      ...m,
      valCol: 4 + idx * 2,
      dateCol: 4 + idx * 2 + 1,
    }));

    mesesComColunas.forEach((m) => {
      setHeaderCell(m.valCol, m.nome);
      setHeaderCell(m.dateCol, 'DATA');
    });
    setHeaderCell(totalColBloco, 'TOTAL', true);
    currRow++;

    let totalGeralSemestre = 0;
    const totaisMes: number[] = new Array(mesesConfig.length).fill(0);
    const tiposNorm = tipos.map((t) => normalizarChaveTipo(t));

    tipos.forEach((tipo, tIdx) => {
      // Linha de Categoria
      const rCat = ws.getRow(currRow);
      rCat.height = 22;

      // Col B: Número da Categoria
      const cCatNum = ws.getCell(currRow, 2);
      cCatNum.value = tIdx + 1;
      cCatNum.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FF4338CA' } };
      cCatNum.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2FF' } };
      cCatNum.alignment = { vertical: 'middle', horizontal: 'center' };
      cCatNum.border = {
        top: { style: 'thin', color: { argb: 'FFC7D2FE' } },
        bottom: { style: 'thin', color: { argb: 'FFC7D2FE' } },
      };

      // Col C: Nome da Categoria
      const cCatName = ws.getCell(currRow, 3);
      cCatName.value = tipo.toUpperCase();
      cCatName.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FF312E81' } };
      cCatName.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2FF' } };
      cCatName.alignment = { vertical: 'middle', horizontal: 'left' };
      cCatName.border = {
        top: { style: 'thin', color: { argb: 'FFC7D2FE' } },
        bottom: { style: 'thin', color: { argb: 'FFC7D2FE' } },
      };

      // Restante da linha da categoria com o mesmo fundo elegante
      for (let c = 4; c <= totalColBloco; c++) {
        const cell = ws.getCell(currRow, c);
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2FF' } };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFC7D2FE' } },
          bottom: { style: 'thin', color: { argb: 'FFC7D2FE' } },
        };
      }
      currRow++;

      // Linhas de Unidades
      unidades.forEach((unidade, uIdx) => {
        const rUni = ws.getRow(currRow);
        rUni.height = 20;
        const bgZebra = uIdx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';

        // Col B: vazio
        const cB = ws.getCell(currRow, 2);
        cB.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgZebra } };
        cB.border = borderPadrao;

        // Col C: Nome da Unidade
        const cUni = ws.getCell(currRow, 3);
        cUni.value = unidade.toUpperCase();
        cUni.font = { name: 'Segoe UI', size: 9.5, bold: false, color: { argb: 'FF334155' } };
        cUni.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgZebra } };
        cUni.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
        cUni.border = borderPadrao;

        let totalUnidade = 0;

        mesesComColunas.forEach((m, mIdx) => {
          const data = buscarValor(tipo, unidade, m.num, mapaValores, tiposNorm);

          // Valor
          const cVal = ws.getCell(currRow, m.valCol);
          cVal.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgZebra } };
          cVal.border = borderPadrao;
          if (data && data.valorTotal > 0) {
            cVal.value = data.valorTotal;
            cVal.numFmt = numFmtMoeda;
            cVal.font = { name: 'Segoe UI', size: 9.5, color: { argb: 'FF0F172A' } };
            cVal.alignment = { vertical: 'middle', horizontal: 'right' };
            totalUnidade += data.valorTotal;
            totaisMes[mIdx] += data.valorTotal;
          }

          // Data
          const cDate = ws.getCell(currRow, m.dateCol);
          cDate.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgZebra } };
          cDate.border = borderPadrao;
          if (data && data.datas.length > 0) {
            cDate.value = data.datas[0];
            cDate.font = { name: 'Segoe UI', size: 8.5, color: { argb: 'FF64748B' } };
            cDate.alignment = { vertical: 'middle', horizontal: 'center' };
          }
        });

        // Total da Unidade (Realce suave em âmbar)
        const cTot = ws.getCell(currRow, totalColBloco);
        if (totalUnidade > 0) {
          cTot.value = totalUnidade;
          cTot.numFmt = numFmtMoeda;
        }
        cTot.font = { name: 'Segoe UI', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
        cTot.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
        cTot.alignment = { vertical: 'middle', horizontal: 'right' };
        cTot.border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };

        totalGeralSemestre += totalUnidade;
        currRow++;
      });

      // Espaço entre categorias
      ws.getRow(currRow).height = 6;
      currRow++;
    });

    // Linha de Total do Semestre (Formatação clássica de contabilidade com linha dupla)
    const rTotSem = ws.getRow(currRow);
    rTotSem.height = 25;

    const borderTotal: Partial<ExcelJS.Borders> = {
      top: { style: 'thin', color: { argb: 'FF94A3B8' } },
      bottom: { style: 'double', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    };

    const cTotB = ws.getCell(currRow, 2);
    cTotB.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    cTotB.border = borderTotal;

    const cTotLbl = ws.getCell(currRow, 3);
    cTotLbl.value = 'TOTAL DO SEMESTRE =';
    cTotLbl.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FF0F172A' } };
    cTotLbl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    cTotLbl.alignment = { vertical: 'middle', horizontal: 'right' };
    cTotLbl.border = borderTotal;

    mesesComColunas.forEach((m, mIdx) => {
      const cValTot = ws.getCell(currRow, m.valCol);
      if (totaisMes[mIdx] > 0) {
        cValTot.value = totaisMes[mIdx];
        cValTot.numFmt = numFmtMoeda;
      }
      cValTot.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FF0F172A' } };
      cValTot.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      cValTot.alignment = { vertical: 'middle', horizontal: 'right' };
      cValTot.border = borderTotal;

      const cDateTot = ws.getCell(currRow, m.dateCol);
      cDateTot.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      cDateTot.border = borderTotal;
    });

    const cTotFinal = ws.getCell(currRow, totalColBloco);
    cTotFinal.value = totalGeralSemestre;
    cTotFinal.numFmt = numFmtMoeda;
    cTotFinal.font = { name: 'Segoe UI', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
    cTotFinal.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDE68A' } };
    cTotFinal.alignment = { vertical: 'middle', horizontal: 'right' };
    cTotFinal.border = {
      top: { style: 'thin', color: { argb: 'FF94A3B8' } },
      bottom: { style: 'double', color: { argb: 'FF0F172A' } },
      left: { style: 'medium', color: { argb: 'FFD97706' } },
      right: { style: 'thin', color: { argb: 'FF94A3B8' } },
    };

    currRow++;
    ws.getRow(currRow).height = 14;
    currRow++;

    return Math.round(totalGeralSemestre * 100) / 100;
  };

  let totalS1 = 0;
  let totalS2 = 0;

  if (mesesS1.length > 0) {
    let tituloS1 = `1º SEMESTRE - DESPESAS MENSAIS ${anoRef}`;
    if (mesesS1.length === 1) {
      tituloS1 += ` (${mesesS1[0].nome})`;
    } else if (mesesS1.length < 6) {
      tituloS1 += ` (${mesesS1[0].nome} A ${mesesS1[mesesS1.length - 1].nome})`;
    }
    totalS1 = renderizarBlocoSemestreExcelJS(tituloS1, mesesS1, 'FF2563EB');
  }

  if (mesesS2.length > 0) {
    let tituloS2 = `2º SEMESTRE - DESPESAS MENSAIS ${anoRef}`;
    if (mesesS2.length === 1) {
      tituloS2 += ` (${mesesS2[0].nome})`;
    } else if (mesesS2.length < 6) {
      tituloS2 += ` (${mesesS2[0].nome} A ${mesesS2[mesesS2.length - 1].nome})`;
    }
    totalS2 = renderizarBlocoSemestreExcelJS(tituloS2, mesesS2, 'FF4F46E5');
  }

  // Card do Total Geral Consolidado se ambos os semestres estiverem presentes
  if (mesesS1.length > 0 && mesesS2.length > 0) {
    const rTotAno = ws.getRow(currRow);
    rTotAno.height = 32;

    ws.mergeCells(currRow, 2, currRow, totalColIndex - 1);
    const cLblAno = ws.getCell(currRow, 2);
    cLblAno.value = 'TOTAL GERAL CONSOLIDADO DE DESPESAS NO ANO =';
    cLblAno.font = { name: 'Segoe UI', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cLblAno.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cLblAno.alignment = { vertical: 'middle', horizontal: 'right' };

    const cValAno = ws.getCell(currRow, totalColIndex);
    cValAno.value = Math.round((totalS1 + totalS2) * 100) / 100;
    cValAno.numFmt = numFmtMoeda;
    cValAno.font = { name: 'Segoe UI', size: 12, bold: true, color: { argb: 'FFFDE047' } };
    cValAno.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cValAno.alignment = { vertical: 'middle', horizontal: 'right' };
    cValAno.border = {
      top: { style: 'medium', color: { argb: 'FF38BDF8' } },
      bottom: { style: 'double', color: { argb: 'FFFDE047' } },
    };
    currRow++;
  }

  // Footer Discreto de Identificação
  ws.getRow(currRow).height = 10;
  currRow++;
  ws.mergeCells(currRow, 2, currRow, totalColIndex);
  const rFoot = ws.getRow(currRow);
  rFoot.height = 18;
  const cFoot = ws.getCell(currRow, 2);
  cFoot.value = 'Documento gerado automaticamente pelo Sistema NF System de Transferência e Rastreabilidade';
  cFoot.font = { name: 'Segoe UI', size: 8, italic: true, color: { argb: 'FF94A3B8' } };
  cFoot.alignment = { vertical: 'middle', horizontal: 'center' };

  return wb;
}

/**
 * Gera e dispara o download do arquivo Excel (.xlsx) altamente estilizado no navegador
 */
export async function baixarPlanilhaDespesasModelo(params: ParametrosGeracaoPlanilha): Promise<void> {
  const wb = await criarWorkbookExcelJSEstilizado(params);

  const anoRef = params.dataInicio ? params.dataInicio.slice(0, 4) : new Date().getFullYear();
  const nomePadrao = params.nomeArquivo || `CONTROLE_DE_DESPESAS_${anoRef}.xlsx`;

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomePadrao;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
