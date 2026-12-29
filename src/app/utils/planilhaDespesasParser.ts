import * as XLSX from 'xlsx';
import { obterNomeCanonicoUnidade, normalizarTexto } from './planilhaFaturamentoParser';
import type { FinanceiroDespesaPayload } from './financeiroApi';

export interface DespesaImportadaItem extends FinanceiroDespesaPayload {
  idTemporario: string;
  linhaPlanilha?: number;
  tipo: string;
  unidade: string;
  valor: number;
  data_transacao: string; // YYYY-MM-DD
  descricao: string;
}

export interface ResultadoParsePlanilhaDespesas {
  todasDespesas: DespesaImportadaItem[];
  unidadesDisponiveis: string[];
  tiposDisponiveis: string[];
  dataMinima: string;
  dataMaxima: string;
  totalValor: number;
  formatoDetectado: 'matriz_semestral' | 'tabela_padrao';
}

/**
 * Converte valor de moeda do Excel (número, string 'R$ 1.250,50', '1,250.50', etc.) para number
 */
export function parsearMoedaExcel(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (!val) return null;
  const str = String(val).trim();
  if (!str) return null;

  let limpo = str
    .replace(/R\$\s*/gi, '')
    .replace(/\s+/g, '');

  const lastComma = limpo.lastIndexOf(',');
  const lastDot = limpo.lastIndexOf('.');

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      limpo = limpo.replace(/\./g, '').replace(',', '.');
    } else {
      limpo = limpo.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    limpo = limpo.replace(',', '.');
  } else if (lastDot !== -1 && /^-?\d{1,3}(\.\d{3})+$/.test(limpo)) {
    limpo = limpo.replace(/\./g, '');
  }

  const num = parseFloat(limpo);
  return Number.isFinite(num) ? num : null;
}

/**
 * Converte data opcional do Excel (serial, 'DD/MM/YYYY', 'YYYY-MM-DD', etc.) para 'YYYY-MM-DD'.
 * Retorna '' quando a célula estiver vazia ou inválida.
 */
export function formatarDataOpcionalExcel(val: unknown): string {
  const pad = (n: number | string) => String(n).padStart(2, '0');

  if (val == null || val === '') return '';

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return `${val.getUTCFullYear()}-${pad(val.getUTCMonth() + 1)}-${pad(val.getUTCDate())}`;
  }

  if (typeof val === 'number' && val > 0) {
    try {
      const formatted = XLSX.SSF.format('yyyy-mm-dd', val);
      if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
        return formatted;
      }
    } catch {
      // ignora erro de serial
    }
  }

  if (typeof val === 'string') {
    const s = val.trim();
    if (!s) return '';

    const matchIso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
    if (matchIso) {
      return `${matchIso[1]}-${matchIso[2]}-${matchIso[3]}`;
    }

    const matchSlash = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (matchSlash) {
      const p1 = parseInt(matchSlash[1], 10);
      const p2 = parseInt(matchSlash[2], 10);
      const ano = matchSlash[3];
      // Padrão BR DD/MM/YYYY; se o 2º bloco > 12 e o 1º <= 12, trata como M/D/YYYY
      const [dia, mes] = p2 > 12 && p1 <= 12 ? [p2, p1] : [p1, p2];
      return `${ano}-${pad(mes)}-${pad(dia)}`;
    }

    // Tratamento de pequenas variações/erros de digitação comuns (ex: 14/102025 ou 26/007/2025)
    const matchTypo = s.match(/^(\d{1,2})\/(\d{1,3})[/\\]?(\d{4})$/);
    if (matchTypo) {
      const mesStr = matchTypo[2].slice(-2);
      return `${matchTypo[3]}-${pad(mesStr)}-${pad(matchTypo[1])}`;
    }
  }

  return '';
}

/**
 * Converte data do Excel (número serial, 'DD/MM/YYYY', 'YYYY-MM-DD', etc.) para 'YYYY-MM-DD'
 */
export function formatarDataExcel(val: unknown, fallbackMesIdx = 0, fallbackAno = 2024): string {
  const parsed = formatarDataOpcionalExcel(val);
  if (parsed) return parsed;

  const pad = (n: number | string) => String(n).padStart(2, '0');
  // Fallback seguro usando o mês da coluna e ano
  const mesFormatado = pad(Math.max(1, Math.min(12, fallbackMesIdx + 1)));
  return `${fallbackAno}-${mesFormatado}-15`;
}

/**
 * Converte competência do Excel (serial, 'MM/YYYY', 'YYYY-MM', 'YYYY-MM-DD') para 'YYYY-MM'
 */
export function formatarCompetenciaExcel(val: unknown, fallbackDate: string): string {
  const pad = (n: number | string) => String(n).padStart(2, '0');

  if (typeof val === 'number' && val > 0) {
    try {
      const formatted = XLSX.SSF.format('yyyy-mm', val);
      if (/^\d{4}-\d{2}$/.test(formatted)) {
        return formatted;
      }
    } catch {
      // fallback abaixo
    }
  }

  if (typeof val === 'string') {
    const s = val.trim();
    const matchYm = s.match(/^(\d{4})-(\d{2})(?:-\d{2})?$/);
    if (matchYm) return `${matchYm[1]}-${matchYm[2]}`;

    const matchMy = s.match(/^(\d{1,2})[/-](\d{4})$/);
    if (matchMy) return `${matchMy[2]}-${pad(matchMy[1])}`;

    const matchDmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (matchDmy) return `${matchDmy[3]}-${pad(matchDmy[2])}`;
  }

  return fallbackDate.slice(0, 7);
}

interface ColunaMes {
  nome: string;
  mIdx: number;
  valCol: number;
  dateCol: number;
}

const MESES_S1: ColunaMes[] = [
  { nome: 'JAN', mIdx: 0, valCol: 3, dateCol: 4 },
  { nome: 'FEV', mIdx: 1, valCol: 5, dateCol: 6 },
  { nome: 'MAR', mIdx: 2, valCol: 7, dateCol: 8 },
  { nome: 'ABR', mIdx: 3, valCol: 9, dateCol: 10 },
  { nome: 'MAI', mIdx: 4, valCol: 11, dateCol: 12 },
  { nome: 'JUN', mIdx: 5, valCol: 13, dateCol: 14 },
];

const MESES_S2: ColunaMes[] = [
  { nome: 'JUL', mIdx: 6, valCol: 3, dateCol: 4 },
  { nome: 'AGO', mIdx: 7, valCol: 5, dateCol: 6 },
  { nome: 'SET', mIdx: 8, valCol: 7, dateCol: 8 },
  { nome: 'OUT', mIdx: 9, valCol: 9, dateCol: 10 },
  { nome: 'NOV', mIdx: 10, valCol: 11, dateCol: 12 },
  { nome: 'DEZ', mIdx: 11, valCol: 13, dateCol: 14 },
];

/**
 * Processa planilha em formato Matriz Semestral (modelo TABELA DE DESPESAS.xlsx)
 */
function processarMatrizSemestral(rows: any[][]): DespesaImportadaItem[] {
  const despesas: DespesaImportadaItem[] = [];
  let monthCols = MESES_S1;
  let currentYear = 2024;
  let currentTipo = '';

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] || [];
    const fullText = row.map((cell) => String(cell ?? '')).join(' ').toUpperCase();

    // Detecção de ano no cabeçalho (ex: "DESPESAS MENSAIS 2024" ou "2025")
    const matchYear = fullText.match(/\b(202\d|203\d)\b/);
    if (matchYear) {
      currentYear = parseInt(matchYear[1], 10);
    }

    if (fullText.includes('SEGUNDO SEMESTRE')) {
      monthCols = MESES_S2;
      currentTipo = '';
      continue;
    } else if (fullText.includes('PRIMEIRO SEMESTRE')) {
      monthCols = MESES_S1;
      currentTipo = '';
      continue;
    }

    // Identificação de cabeçalho de categoria/tipo (ex: Col 1 com número e Col 2 com nome)
    if (row[1] !== '' && row[1] != null && !isNaN(Number(row[1])) && row[2]) {
      currentTipo = String(row[2]).trim().toUpperCase();

      // Verifica se a própria linha tem valores (ex: CONTADOR, SISTEMA)
      const temValoresDiretos = monthCols.some((mc) => row[mc.valCol] !== '' && row[mc.valCol] != null);
      if (temValoresDiretos) {
        monthCols.forEach((mc) => {
          const rawVal = row[mc.valCol];
          const val = parsearMoedaExcel(rawVal);
          if (val !== null && val > 0) {
            const date = formatarDataExcel(row[mc.dateCol], mc.mIdx, currentYear);
            const comp = `${currentYear}-${String(mc.mIdx + 1).padStart(2, '0')}`;
            despesas.push({
              idTemporario: `exp-${i}-${mc.mIdx}`,
              tipo: currentTipo,
              unidade: 'Matriz',
              valor: val,
              data_transacao: date,
              vencimento: date,
              data_pagamento: date,
              competencia: comp,
              descricao: `${currentTipo} - ${mc.nome}/${currentYear} (Importação Planilha)`,
            });
          }
        });
      }
      continue;
    }

    // Sublinha de unidade sob o currentTipo (ex: [ "", "", "CACIMBA DE AREIA", 300, 45672, ... ])
    const unitRaw = String(row[2] || '').trim();
    if (currentTipo && unitRaw && !unitRaw.toUpperCase().includes('TOTAL')) {
      const unidadeCanonico = obterNomeCanonicoUnidade(unitRaw) || unitRaw.toUpperCase();

      monthCols.forEach((mc) => {
        const rawVal = row[mc.valCol];
        const val = parsearMoedaExcel(rawVal);
        if (val !== null && val > 0) {
          const date = formatarDataExcel(row[mc.dateCol], mc.mIdx, currentYear);
          const comp = `${currentYear}-${String(mc.mIdx + 1).padStart(2, '0')}`;
          despesas.push({
            idTemporario: `exp-${i}-${mc.mIdx}`,
            tipo: currentTipo,
            unidade: unidadeCanonico,
            valor: val,
            data_transacao: date,
            vencimento: date,
            data_pagamento: date,
            competencia: comp,
            descricao: `${currentTipo} - ${unidadeCanonico} - ${mc.nome}/${currentYear} (Importação Planilha)`,
          });
        }
      });
    }
  }

  return despesas;
}

/**
 * Processa planilha em formato tabular padrão (linhas com colunas Data, Custo, Fonte financeira,
 * Unidade, Tipo, Descrição / Palavra Chave, Parcela, Valor, Competência, Vencimento,
 * Data de pagamento, Forma de pagamento).
 */
function processarFormatoTabular(rows: any[][]): DespesaImportadaItem[] {
  if (rows.length < 2) return [];

  // Encontra a linha de cabeçalho
  let headerIdx = -1;
  let colData = -1;
  let colCusto = -1;
  let colFonte = -1;
  let colUnidade = -1;
  let colTipo = -1;
  let colDescricao = -1;
  let colPalavraChave = -1;
  let colParcela = -1;
  let colValor = -1;
  let colCompetencia = -1;
  let colVencimento = -1;
  let colPagamento = -1;
  let colForma = -1;

  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const r = rows[i] || [];
    colData = -1;
    colCusto = -1;
    colFonte = -1;
    colUnidade = -1;
    colTipo = -1;
    colDescricao = -1;
    colPalavraChave = -1;
    colParcela = -1;
    colValor = -1;
    colCompetencia = -1;
    colVencimento = -1;
    colPagamento = -1;
    colForma = -1;

    for (let c = 0; c < r.length; c++) {
      const cellText = normalizarTexto(String(r[c] || ''));
      if (!cellText) continue;
      if (['data', 'datatransacao', 'datadatransacao', 'datadetransacao', 'dttransacao'].includes(cellText)) {
        colData = c;
      } else if (['custo', 'natureza', 'centrodecusto'].includes(cellText)) {
        colCusto = c;
      } else if (['fontefinanceira', 'fonte', 'conta', 'banco'].includes(cellText)) {
        colFonte = c;
      } else if (['unidade', 'filial'].includes(cellText)) {
        colUnidade = c;
      } else if (['tipo', 'categoria'].includes(cellText)) {
        colTipo = c;
      } else if (['descricao', 'historico', 'lancamento'].includes(cellText)) {
        colDescricao = c;
      } else if (['palavrachave', 'estabelecimento'].includes(cellText)) {
        colPalavraChave = c;
      } else if (['parcela', 'parcelas'].includes(cellText)) {
        colParcela = c;
      } else if (['valor', 'valortotal', 'valorr'].includes(cellText)) {
        colValor = c;
      } else if (['competencia', 'mescompetencia', 'referencia'].includes(cellText)) {
        colCompetencia = c;
      } else if (['vencimento', 'datavencimento', 'datadevencimento'].includes(cellText)) {
        colVencimento = c;
      } else if (['datadepagamento', 'datapagamento', 'dtpagamento', 'pagamento'].includes(cellText)) {
        colPagamento = c;
      } else if (['formadepagamento', 'formapagamento', 'meiodepagamento'].includes(cellText)) {
        colForma = c;
      }
    }
    if (colData !== -1 && colValor !== -1) {
      headerIdx = i;
      break;
    }
  }

  if (headerIdx === -1) return [];

  const despesas: DespesaImportadaItem[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const val = colValor !== -1 ? parsearMoedaExcel(row[colValor]) : null;
    if (val === null || val <= 0) continue;

    const dataRaw = colData !== -1 ? row[colData] : null;
    const date = formatarDataExcel(dataRaw, 0, new Date().getFullYear());
    const custoRaw = colCusto !== -1 ? String(row[colCusto] || '').trim() : '';
    const fonteRaw = colFonte !== -1 ? String(row[colFonte] || '').trim() : '';
    const tipoRaw = colTipo !== -1 ? String(row[colTipo] || '').trim() : '';
    const unidadeRaw = colUnidade !== -1 ? String(row[colUnidade] || '').trim() : 'Matriz';
    const unidadeCanonico = obterNomeCanonicoUnidade(unidadeRaw) || unidadeRaw;
    const descPrincipal = colDescricao !== -1 ? String(row[colDescricao] || '').trim() : '';
    const descPalavraChave = colPalavraChave !== -1 ? String(row[colPalavraChave] || '').trim() : '';
    const parcelaRaw = colParcela !== -1 ? String(row[colParcela] || '').trim() : '';
    const formaRaw = colForma !== -1 ? String(row[colForma] || '').trim() : '';

    let descricaoFinal = descPrincipal || descPalavraChave;
    if (!descricaoFinal) {
      descricaoFinal = tipoRaw ? `${tipoRaw} - ${unidadeCanonico} (Importação Planilha)` : `${unidadeCanonico} (Importação Planilha)`;
    } else if (parcelaRaw && !normalizarTexto(descricaoFinal).includes(normalizarTexto(parcelaRaw))) {
      descricaoFinal = `${descricaoFinal} (${parcelaRaw})`;
    }

    const competencia =
      colCompetencia !== -1 ? formatarCompetenciaExcel(row[colCompetencia], date) : date.slice(0, 7);
    const vencimento =
      colVencimento !== -1 ? formatarDataOpcionalExcel(row[colVencimento]) : date;
    const dataPagamento =
      colPagamento !== -1 ? formatarDataOpcionalExcel(row[colPagamento]) : date;

    despesas.push({
      idTemporario: `tab-${i}`,
      linhaPlanilha: i + 1,
      custo: custoRaw || undefined,
      fonte_financeira: fonteRaw || undefined,
      tipo: tipoRaw,
      unidade: unidadeCanonico,
      valor: val,
      data_transacao: date,
      vencimento,
      data_pagamento: dataPagamento,
      competencia,
      forma_pagamento: formaRaw || undefined,
      descricao: descricaoFinal,
    });
  }

  return despesas;
}

/**
 * Processa o arquivo Excel fornecido em buffer/ArrayBuffer
 */
export function processarPlanilhaDespesas(
  data: ArrayBuffer | Uint8Array,
  unidadesAdicionais?: string[],
): ResultadoParsePlanilhaDespesas {
  const wb = XLSX.read(data, { type: 'array', codepage: 65001 });

  // Prioriza a aba 'CONTROLE DE DESPESA' caso exista, ou usa a primeira
  const sheetName = wb.SheetNames.find((n) => n.toUpperCase().includes('CONTROLE DE DESPESA')) || wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  const rows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

  // Avalia o tipo de layout
  const textSample = rows.slice(0, 20).flat().join(' ').toUpperCase();
  const isMatrizSemestral =
    textSample.includes('SEMESTRE') || (/\bJAN\b/.test(textSample) && /\bFEV\b/.test(textSample));

  let todasDespesas: DespesaImportadaItem[] = [];
  let formatoDetectado: 'matriz_semestral' | 'tabela_padrao' = 'matriz_semestral';

  if (isMatrizSemestral) {
    todasDespesas = processarMatrizSemestral(rows);
    formatoDetectado = 'matriz_semestral';
  } else {
    todasDespesas = processarFormatoTabular(rows);
    formatoDetectado = 'tabela_padrao';
  }

  // Se por algum motivo o parser de matriz não encontrou registros, tenta o tabular como fallback
  if (todasDespesas.length === 0 && isMatrizSemestral) {
    todasDespesas = processarFormatoTabular(rows);
    if (todasDespesas.length > 0) formatoDetectado = 'tabela_padrao';
  }

  const unidadesSet = new Set<string>();
  const tiposSet = new Set<string>();
  let totalValor = 0;

  // 1. Unidades e tipos com despesas extraídas
  todasDespesas.forEach((d) => {
    if (d.unidade) unidadesSet.add(d.unidade);
    if (d.tipo) tiposSet.add(d.tipo);
    totalValor += d.valor;
  });

  // 2. No formato matriz semestral, extrai também unidades mencionadas na coluna 2 mesmo com valor zero
  if (formatoDetectado === 'matriz_semestral') {
    rows.forEach((row) => {
      const candidate = String(row[2] || '').trim();
      if (
        candidate &&
        !candidate.toUpperCase().includes('TOTAL') &&
        !candidate.toUpperCase().includes('DESPESAS') &&
        !candidate.toUpperCase().includes('SEMESTRE') &&
        isNaN(Number(candidate)) &&
        candidate.length > 2
      ) {
        const canonico = obterNomeCanonicoUnidade(candidate) || candidate;
        unidadesSet.add(canonico);
      }
    });
  }

  // 3. Mescla com unidades do sistema se fornecidas
  if (Array.isArray(unidadesAdicionais)) {
    unidadesAdicionais.forEach((u) => {
      const clean = String(u || '').trim();
      if (clean) unidadesSet.add(obterNomeCanonicoUnidade(clean) || clean);
    });
  }

  const unidadesDisponiveis = Array.from(unidadesSet).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const tiposDisponiveis = Array.from(tiposSet).sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const datasOrdenadas = todasDespesas.map((d) => d.data_transacao).filter(Boolean).sort();
  const dataMinima = datasOrdenadas[0] || '';
  const dataMaxima = datasOrdenadas[datasOrdenadas.length - 1] || '';

  return {
    todasDespesas,
    unidadesDisponiveis,
    tiposDisponiveis,
    dataMinima,
    dataMaxima,
    totalValor,
    formatoDetectado,
  };
}

/**
 * Filtra as despesas extraídas de acordo com os filtros das etapas
 */
export function filtrarDespesasImportacao(
  despesas: DespesaImportadaItem[],
  filtros: {
    dataInicio?: string;
    dataFim?: string;
    unidades?: string[];
    tipos?: string[];
  },
): DespesaImportadaItem[] {
  const { dataInicio, dataFim, unidades, tipos } = filtros;
  const unidadesNorm = unidades?.map((u) => normalizarTexto(u));
  const tiposNorm = tipos?.map((t) => normalizarTexto(t));

  return despesas.filter((item) => {
    // Filtro por Data Inicial
    if (dataInicio && item.data_transacao < dataInicio) {
      return false;
    }
    // Filtro por Data Final
    if (dataFim && item.data_transacao > dataFim) {
      return false;
    }
    // Filtro por Unidades (se informado)
    if (unidadesNorm && unidadesNorm.length > 0) {
      const itemUnidadeNorm = normalizarTexto(item.unidade);
      if (!unidadesNorm.includes(itemUnidadeNorm)) {
        return false;
      }
    }
    // Filtro por Tipos (se informado)
    if (tiposNorm && tiposNorm.length > 0) {
      const itemTipoNorm = normalizarTexto(item.tipo);
      if (!tiposNorm.includes(itemTipoNorm)) {
        return false;
      }
    }
    return true;
  });
}
