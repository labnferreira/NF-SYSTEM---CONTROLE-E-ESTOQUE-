import * as XLSX from 'xlsx';
import type { FaturamentoUnidadeMesItem } from '../services/faturamentoUnidadesService';

export interface LinhaPlanilhaProcessada {
  unidadeOriginal: string;
  unidadeIdentificada: string;
  unidadeReconhecida: boolean;
  valorTotal: number;
  valorDinheiro: number;
  valorPix: number;
  valorDebito: number;
  valorCredito: number;
  valorOutros: number;
  faturamentoMesAnt?: number;
  faturamentoAnoAnt?: number;
  faturamentoMes2?: number;
  faturamentoMes3?: number;
  pctAumentoMeta?: number;
  metaPlanilha?: number;
}

export interface ResultadoProcessamentoPlanilha {
  linhas: LinhaPlanilhaProcessada[];
  totalGeral: number;
  totalDinheiro: number;
  totalPix: number;
  totalDebito: number;
  totalCredito: number;
  totalOutros: number;
  qtdReconhecidas: number;
  qtdNaoReconhecidas: number;
  periodoDetectado?: string;
  mesDetectado?: number;
  anoDetectado?: number;
  tipoLayoutDetectado?: 'movimento_diario' | 'tabela_simples';
  totalBrutoNominal?: number;
  totalAPagar?: number;
}

/**
 * Subtrai N meses de uma competência (ano, mês), tratando viradas de ano
 */
export const subtrairMeses = (
  ano: number,
  mes: number,
  qtdMeses: number
): { ano: number; mes: number } => {
  let novoMes = mes - qtdMeses;
  let novoAno = ano;
  while (novoMes <= 0) {
    novoMes += 12;
    novoAno -= 1;
  }
  return { ano: novoAno, mes: novoMes };
};

/**
 * Calcula a média aritmética dos 4 faturamentos de referência conforme a regra corporativa:
 * MÉDIA([@[Faturamento Mês Anterior]];[@[Faturamento Ano Anterior]];[@[Farturamento Mês 2]];[@[Faturamento Mês 3]])
 */
export const calcularMediaReferenciaMeta = (
  vMesAnt: number = 0,
  vAnoAnt: number = 0,
  vMes2: number = 0,
  vMes3: number = 0,
  apenasPositivos: boolean = false
): { media: number; qtdUsada: number } => {
  const valores = [Number(vMesAnt) || 0, Number(vAnoAnt) || 0, Number(vMes2) || 0, Number(vMes3) || 0];
  const positivos = valores.filter((v) => v > 0);

  if (apenasPositivos && positivos.length > 0) {
    const somaPositivos = positivos.reduce((acc, v) => acc + v, 0);
    return {
      media: Math.round((somaPositivos / positivos.length) * 100) / 100,
      qtdUsada: positivos.length,
    };
  }

  // Comportamento padrão do Excel: MÉDIA de todos os 4 argumentos
  const soma = valores.reduce((acc, v) => acc + v, 0);
  const divisor = apenasPositivos && positivos.length === 0 ? 1 : 4;
  return {
    media: Math.round((soma / divisor) * 100) / 100,
    qtdUsada: 4,
  };
};

/**
 * Aplica a fórmula corporativa:
 * Meta = MÉDIA + (MÉDIA * % de Aumento da Meta)
 */
export const calcularMetaPelaFormula = (media: number, pctAumento: number = 0): number => {
  const m = Number(media) || 0;
  const p = Number(pctAumento) || 0;
  const resultado = m + m * p;
  return Math.round(resultado * 100) / 100;
};

/**
 * Converte valor em formato de porcentagem (string, número ou %) para decimal (ex: 5% -> 0.05)
 */
export const parsePercentValue = (val: any): number => {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') {
    if (isNaN(val)) return 0;
    if (val > 1 || val < -1) {
      return Math.round((val / 100) * 10000) / 10000;
    }
    return Math.round(val * 10000) / 10000;
  }
  let str = String(val).trim().replace(',', '.');
  const isPercentString = str.includes('%');
  str = str.replace(/%/g, '').trim();
  const num = parseFloat(str);
  if (isNaN(num)) return 0;
  if (isPercentString || num > 1 || num < -1) {
    return Math.round((num / 100) * 10000) / 10000;
  }
  return Math.round(num * 10000) / 10000;
};

/**
 * Converte valor em formato string, número ou moeda BR para number
 */
export const parseNumericValue = (val: any): number => {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  let str = String(val).trim();
  // Remove prefixos como R$, espaços e caracteres não numéricos exceto . e ,
  str = str.replace(/R\$\s*/gi, '').replace(/\s/g, '');
  if (!str) return 0;

  if (str.includes(',') && str.includes('.')) {
    // Formato brasileiro padrão: 1.250,50
    str = str.replace(/\./g, '').replace(',', '.');
  } else if (str.includes(',')) {
    str = str.replace(',', '.');
  }

  const num = parseFloat(str);
  return isNaN(num) ? 0 : Math.round(num * 100) / 100;
};

const normalizarTexto = (texto: string): string =>
  String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();

/**
 * Dicionário inteligente de siglas e apelidos comuns das unidades da rede
 */
export const ALIASES_UNIDADES: Record<string, string> = {
  mtz: 'Matriz',
  matriz: 'Matriz',
  sede: 'Matriz',
  nfe: 'Matriz',
  cba: 'Cacimba de Areia',
  cac: 'Cacimba de Areia',
  cacimba: 'Cacimba de Areia',
  cacimbadeareia: 'Cacimba de Areia',
  cacimbadeareia2: 'Cacimba de Areia',
  teix: 'Teixeira',
  pte: 'Teixeira',
  teixeira: 'Teixeira',
  detran: 'DETRAN',
  det: 'DETRAN',
  jatoba: 'Jatobá',
  jat: 'Jatobá',
  jtb: 'Jatobá',
  condado: 'Condado',
  cond: 'Condado',
  con: 'Condado',
  vistaserrana: 'Vista Serrana',
  vs: 'Vista Serrana',
  vis: 'Vista Serrana',
  tuparetama: 'Tuparetama',
  tupa: 'Tuparetama',
  tup: 'Tuparetama',
  tap: 'Tuparetama',
  brejinho: 'Brejinho',
  brej: 'Brejinho',
  bre: 'Brejinho',
  catingueira: 'Catingueira',
  cat: 'Catingueira',
  conceicao: 'Conceição',
  conc: 'Conceição',
  rodoshoping: 'Rodoshoping',
  rodo: 'Rodoshoping',
  serranegra: 'Serra Negra',
  sn: 'Serra Negra',
  sne: 'Serra Negra',
  santaterezinha: 'Santa Terezinha',
  st: 'Santa Terezinha',
  pst: 'Santa Terezinha',
  saojosedoegito: 'São José do Egito',
  sjdoegito: 'São José do Egito',
  sje: 'São José do Egito',
  saojosedeespinharas: 'SJ Espinharas',
  sjdespinharas: 'SJ Espinharas',
  sjosespinharas: 'SJ Espinharas',
  sjespinharas: 'SJ Espinharas',
  psj: 'SJ Espinharas',
  saojosedosabugi: 'SJ Sabugi',
  sjdosabugi: 'SJ Sabugi',
  sjossabugi: 'SJ Sabugi',
  sjsabugi: 'SJ Sabugi',
  sbg: 'SJ Sabugi',
};

/**
 * Realiza correspondência inteligente entre o nome da unidade da planilha e as unidades cadastradas
 */
export const encontrarUnidadeCorrespondente = (
  nomeNaPlanilha: string,
  unidadesDisponiveis: string[]
): { unidade: string; reconhecida: boolean } => {
  const normPlanilha = normalizarTexto(nomeNaPlanilha);
  if (!normPlanilha) {
    return { unidade: nomeNaPlanilha || 'Unidade Desconhecida', reconhecida: false };
  }

  // 1. Correspondência exata normalizada
  for (const u of unidadesDisponiveis) {
    if (normalizarTexto(u) === normPlanilha) {
      return { unidade: u, reconhecida: true };
    }
  }

  // 2. Consulta pelo dicionário de siglas e aliases (ex: MTZ -> Matriz)
  if (ALIASES_UNIDADES[normPlanilha]) {
    const alvoAlias = ALIASES_UNIDADES[normPlanilha];
    const normAlvo = normalizarTexto(alvoAlias);
    const uMatch = unidadesDisponiveis.find((u) => {
      const nu = normalizarTexto(u);
      return nu === normAlvo || nu.includes(normAlvo) || normAlvo.includes(nu);
    });
    if (uMatch) return { unidade: uMatch, reconhecida: true };
    return { unidade: alvoAlias, reconhecida: true };
  }

  // 3. Correspondência parcial (ex: "Patos" bate com "UNIDADE PATOS" ou vice-versa)
  for (const u of unidadesDisponiveis) {
    const normU = normalizarTexto(u);
    if (normU.includes(normPlanilha) || normPlanilha.includes(normU)) {
      return { unidade: u, reconhecida: true };
    }
  }

  // 4. Casos especiais comuns (ex: "matriz" / "mtz" -> "Matriz")
  if (normPlanilha.includes('matriz') || normPlanilha === 'mtz') {
    const uMatriz = unidadesDisponiveis.find((u) => normalizarTexto(u).includes('matriz'));
    if (uMatriz) return { unidade: uMatriz, reconhecida: true };
    return { unidade: 'Matriz', reconhecida: true };
  }

  // Se não encontrou correspondência nas cadastradas, preserva o nome digitado na planilha
  return { unidade: nomeNaPlanilha.trim(), reconhecida: false };
};

const extrairUltimoValorNumerico = (row: any[]): number => {
  if (!row || !Array.isArray(row)) return 0;
  for (let c = row.length - 1; c >= 0; c--) {
    const val = parseNumericValue(row[c]);
    if (val > 0) return val;
  }
  return 0;
};

const isLayoutMovimentoDiario = (grid: any[][]): boolean => {
  for (let r = 0; r < Math.min(20, grid.length); r++) {
    const row = grid[r] || [];
    const rowStr = row.map((c) => String(c || '').toLowerCase()).join(' ');
    if (
      rowStr.includes('movimento diario') ||
      rowStr.includes('movimento diário') ||
      rowStr.includes('relatorio movimento') ||
      rowStr.includes('relatório movimento') ||
      (rowStr.includes('cadastro') && rowStr.includes('convenio') && rowStr.includes('pago'))
    ) {
      return true;
    }
  }
  return false;
};

export const isFormaCredito = (texto: string): boolean => {
  const norm = normalizarTexto(texto);
  return (
    norm.includes('credito') ||
    norm.includes('crdito') ||
    norm.includes('cradito') ||
    norm.includes('credit') ||
    /cr[eai]?dit/i.test(norm) ||
    norm === 'cc' ||
    norm === 'cred'
  );
};

export const isFormaDebito = (texto: string): boolean => {
  const norm = normalizarTexto(texto);
  return (
    norm.includes('debito') ||
    norm.includes('dbito') ||
    norm.includes('dabito') ||
    norm.includes('debit') ||
    /d[eai]?bit/i.test(norm) ||
    norm === 'cd' ||
    norm === 'deb'
  );
};

export const isDataTransacao = (val: any): boolean => {
  if (val === undefined || val === null || val === '') return false;
  if (typeof val === 'number' && val > 30000 && val < 60000) return true;
  const str = String(val).trim();
  return /\d{2}\/\d{2}\/\d{4}/.test(str) || /\d{2}\/\d{2}/.test(str);
};

const identificarTipoLinhaRodape = (
  row: any[]
): 'total' | 'credito' | 'debito' | 'dinheiro' | 'pix' | null => {
  if (!row || row.length === 0) return null;
  if (isDataTransacao(row[0])) return null;

  for (let i = 0; i < Math.min(row.length, 6); i++) {
    const val = row[i];
    if (val === undefined || val === null || val === '') continue;
    const str = String(val).trim().toLowerCase();
    const norm = normalizarTexto(str);

    if (norm === 'total' || norm.startsWith('total') || norm.startsWith('totais')) {
      return 'total';
    }
    if (isFormaCredito(str)) {
      return 'credito';
    }
    if (isFormaDebito(str)) {
      return 'debito';
    }
    if (norm === 'dinheiro' || norm.startsWith('dinheiro') || norm.includes('especie')) {
      return 'dinheiro';
    }
    if (norm === 'pix' || norm.startsWith('pix')) {
      return 'pix';
    }
  }

  return null;
};

/**
 * Processador especializado para o Relatório de Movimento Diário Detalhado (ERP Laboratorial)
 */
const processarRelatorioMovimentoDiario = (
  grid: any[][],
  unidadesDisponiveis: string[]
): ResultadoProcessamentoPlanilha => {
  let periodoDetectado: string | undefined;
  let mesDetectado: number | undefined;
  let anoDetectado: number | undefined;
  let unidadeNoCabecalho: string | undefined;

  // 1. Metadados do topo
  for (let r = 0; r < Math.min(20, grid.length); r++) {
    const row = grid[r] || [];
    const rowStr = row.map((c) => String(c || '').trim()).join(' ');

    const matchPeriodo = rowStr.match(/periodo de (\d{2})\/(\d{2})\/(\d{4}) a (\d{2})\/(\d{2})\/(\d{4})/i);
    if (matchPeriodo) {
      periodoDetectado = `${matchPeriodo[1]}/${matchPeriodo[2]}/${matchPeriodo[3]} a ${matchPeriodo[4]}/${matchPeriodo[5]}/${matchPeriodo[6]}`;
      mesDetectado = parseInt(matchPeriodo[2], 10);
      anoDetectado = parseInt(matchPeriodo[3], 10);
    }

    const matchUnidade = rowStr.match(/Unidade:\s*([A-Za-z0-9\s\-]+)/i);
    if (matchUnidade && matchUnidade[1]?.trim() && !matchUnidade[1].toLowerCase().includes('todos')) {
      unidadeNoCabecalho = matchUnidade[1].trim();
    }
  }

  // 2. Identifica a linha do cabeçalho da tabela de atendimentos
  let headerRowIdx = -1;
  for (let r = 0; r < Math.min(30, grid.length); r++) {
    const row = grid[r] || [];
    const rowNorm = row.map((c) => normalizarTexto(String(c || ''))).join(' ');
    if (
      (rowNorm.includes('cadastro') || rowNorm.includes('data')) &&
      rowNorm.includes('unidade') &&
      (rowNorm.includes('pago') || rowNorm.includes('form'))
    ) {
      headerRowIdx = r;
      break;
    }
  }

  if (headerRowIdx === -1) {
    throw new Error('Não foi possível identificar o cabeçalho das colunas do Relatório de Movimento Diário.');
  }

  const headerRow = grid[headerRowIdx] || [];
  let colUnidade = -1;
  let colTotal = -1;
  let colPago = -1;
  let colFormPag = -1;
  let colAPag = -1;

  for (let c = 0; c < headerRow.length; c++) {
    const val = normalizarTexto(String(headerRow[c] || ''));
    if (colUnidade === -1 && (val.includes('unidade') || val.includes('filial'))) {
      colUnidade = c;
    } else if (colPago === -1 && val.includes('pago')) {
      colPago = c;
    } else if (colTotal === -1 && val.includes('total')) {
      colTotal = c;
    } else if (colFormPag === -1 && (val.includes('form') || val.includes('pagamento'))) {
      colFormPag = c;
    } else if (colAPag === -1 && (val.includes('apag') || val.includes('apagar'))) {
      colAPag = c;
    }
  }

  // 3. Varredura do resumo no rodapé da planilha (ex: Cartão de crédito, Cartão de débito, Dinheiro, PIX, Total)
  let resumoCredito = 0;
  let resumoDebito = 0;
  let resumoDinheiro = 0;
  let resumoPix = 0;
  let resumoTotalPago = 0;
  let resumoTotalFaturado = 0;
  let resumoAPagar = 0;
  let temResumoRodape = false;

  for (let r = headerRowIdx + 1; r < grid.length; r++) {
    const row = grid[r] || [];
    if (!row || row.length === 0) continue;

    const tipoRodape = identificarTipoLinhaRodape(row);
    if (!tipoRodape) continue;

    if (tipoRodape === 'total') {
      if (colPago !== -1 && row[colPago] !== undefined) {
        const valPago = parseNumericValue(row[colPago]);
        if (valPago > 0) resumoTotalPago = valPago;
      }
      if (colTotal !== -1 && row[colTotal] !== undefined) {
        const valTot = parseNumericValue(row[colTotal]);
        if (valTot > 0) resumoTotalFaturado = valTot;
      }
      if (colAPag !== -1 && row[colAPag] !== undefined) {
        const valAPag = parseNumericValue(row[colAPag]);
        if (valAPag > 0) resumoAPagar = valAPag;
      }
    } else if (tipoRodape === 'credito') {
      const val = extrairUltimoValorNumerico(row);
      if (val > 0) {
        resumoCredito = val;
        temResumoRodape = true;
      }
    } else if (tipoRodape === 'debito') {
      const val = extrairUltimoValorNumerico(row);
      if (val > 0) {
        resumoDebito = val;
        temResumoRodape = true;
      }
    } else if (tipoRodape === 'dinheiro') {
      const val = extrairUltimoValorNumerico(row);
      if (val > 0) {
        resumoDinheiro = val;
        temResumoRodape = true;
      }
    } else if (tipoRodape === 'pix') {
      const val = extrairUltimoValorNumerico(row);
      if (val > 0) {
        resumoPix = val;
        temResumoRodape = true;
      }
    }
  }

  // 4. Agrupamento linha a linha das transações
  interface AcumuladorUnidade {
    rawUnidade: string;
    totalPago: number;
    totalNominal: number;
    aPagar: number;
    dinheiro: number;
    pix: number;
    debito: number;
    credito: number;
    outros: number;
    qtdLinhas: number;
  }

  const unidadesMap = new Map<string, AcumuladorUnidade>();

  for (let r = headerRowIdx + 1; r < grid.length; r++) {
    const row = grid[r] || [];
    if (!row || row.length === 0) continue;

    // Se alcançou o rodapé de totais, encerra a leitura das transações
    const tipoRodape = identificarTipoLinhaRodape(row);
    if (tipoRodape) {
      break;
    }

    let rawUnidade = colUnidade !== -1 ? String(row[colUnidade] || '').trim() : '';
    if (!rawUnidade && unidadeNoCabecalho) {
      rawUnidade = unidadeNoCabecalho;
    }
    if (!rawUnidade) {
      rawUnidade = 'Matriz';
    }

    const pago = colPago !== -1 ? parseNumericValue(row[colPago]) : 0;
    const total = colTotal !== -1 ? parseNumericValue(row[colTotal]) : 0;
    const aPag = colAPag !== -1 ? parseNumericValue(row[colAPag]) : 0;
    const formPag = colFormPag !== -1 ? normalizarTexto(String(row[colFormPag] || '')) : '';

    const key = normalizarTexto(rawUnidade) || 'matriz';
    if (!unidadesMap.has(key)) {
      unidadesMap.set(key, {
        rawUnidade,
        totalPago: 0,
        totalNominal: 0,
        aPagar: 0,
        dinheiro: 0,
        pix: 0,
        debito: 0,
        credito: 0,
        outros: 0,
        qtdLinhas: 0,
      });
    }

    const acc = unidadesMap.get(key)!;
    acc.totalPago += pago;
    acc.totalNominal += total;
    acc.aPagar += aPag;
    acc.qtdLinhas++;

    if (formPag.includes('pix')) {
      acc.pix += pago;
    } else if (formPag.includes('dinheiro') || formPag.includes('especie')) {
      acc.dinheiro += pago;
    } else if (isFormaDebito(formPag)) {
      acc.debito += pago;
    } else if (isFormaCredito(formPag)) {
      acc.credito += pago;
    } else if (pago > 0) {
      acc.outros += pago;
    }
  }

  // 5. Se o relatório contiver apenas 1 unidade e houver resumo no rodapé, concilia com o rodapé
  if (unidadesMap.size <= 1 && temResumoRodape) {
    const key = unidadesMap.keys().next().value || 'matriz';
    const acc = unidadesMap.get(key) || {
      rawUnidade: unidadeNoCabecalho || 'MTZ',
      totalPago: 0,
      totalNominal: 0,
      aPagar: 0,
      dinheiro: 0,
      pix: 0,
      debito: 0,
      credito: 0,
      outros: 0,
      qtdLinhas: 0,
    };

    if (resumoDinheiro > 0) acc.dinheiro = resumoDinheiro;
    if (resumoPix > 0) acc.pix = resumoPix;
    if (resumoDebito > 0) acc.debito = resumoDebito;
    if (resumoCredito > 0) acc.credito = resumoCredito;
    if (resumoAPagar > 0) acc.aPagar = resumoAPagar;
    if (resumoTotalFaturado > 0) acc.totalNominal = resumoTotalFaturado;

    const somaResumoFormas = acc.dinheiro + acc.pix + acc.debito + acc.credito;
    acc.totalPago = resumoTotalPago > 0 ? resumoTotalPago : somaResumoFormas;

    unidadesMap.set(key, acc);
  }

  if (unidadesMap.size === 0) {
    throw new Error('Nenhum faturamento ou movimento válido pôde ser extraído do relatório.');
  }

  const linhasProcessadas: LinhaPlanilhaProcessada[] = [];

  for (const acc of unidadesMap.values()) {
    const { unidade: unidadeIdentificada, reconhecida } = encontrarUnidadeCorrespondente(
      acc.rawUnidade,
      unidadesDisponiveis
    );

    const vDin = Math.round(acc.dinheiro * 100) / 100;
    const vPix = Math.round(acc.pix * 100) / 100;
    const vDeb = Math.round(acc.debito * 100) / 100;
    const vCred = Math.round(acc.credito * 100) / 100;
    const vOut = Math.round(acc.outros * 100) / 100;

    // Faturamento Total realizado (soma dos pagamentos em espécie, pix e cartões)
    let valorTotal = Math.round(acc.totalPago * 100) / 100;
    if (valorTotal === 0 && (vDin + vPix + vDeb + vCred + vOut) > 0) {
      valorTotal = Math.round((vDin + vPix + vDeb + vCred + vOut) * 100) / 100;
    }

    linhasProcessadas.push({
      unidadeOriginal: acc.rawUnidade,
      unidadeIdentificada,
      unidadeReconhecida: reconhecida,
      valorTotal,
      valorDinheiro: vDin,
      valorPix: vPix,
      valorDebito: vDeb,
      valorCredito: vCred,
      valorOutros: vOut,
    });
  }

  const totalGeral = Math.round(linhasProcessadas.reduce((acc, l) => acc + l.valorTotal, 0) * 100) / 100;
  const totalDinheiro = Math.round(linhasProcessadas.reduce((acc, l) => acc + l.valorDinheiro, 0) * 100) / 100;
  const totalPix = Math.round(linhasProcessadas.reduce((acc, l) => acc + l.valorPix, 0) * 100) / 100;
  const totalDebito = Math.round(linhasProcessadas.reduce((acc, l) => acc + l.valorDebito, 0) * 100) / 100;
  const totalCredito = Math.round(linhasProcessadas.reduce((acc, l) => acc + l.valorCredito, 0) * 100) / 100;
  const totalOutros = Math.round(linhasProcessadas.reduce((acc, l) => acc + l.valorOutros, 0) * 100) / 100;
  const qtdReconhecidas = linhasProcessadas.filter((l) => l.unidadeReconhecida).length;
  const qtdNaoReconhecidas = linhasProcessadas.length - qtdReconhecidas;

  return {
    linhas: linhasProcessadas,
    totalGeral,
    totalDinheiro,
    totalPix,
    totalDebito,
    totalCredito,
    totalOutros,
    qtdReconhecidas,
    qtdNaoReconhecidas,
    periodoDetectado,
    mesDetectado,
    anoDetectado,
    tipoLayoutDetectado: 'movimento_diario',
    totalBrutoNominal: resumoTotalFaturado > 0 ? resumoTotalFaturado : totalGeral,
    totalAPagar: resumoAPagar,
  };
};

/**
 * Processador para planilhas em formato de tabela simples por unidade
 */
const processarPlanilhaSimples = (
  sheet: XLSX.WorkSheet,
  unidadesDisponiveis: string[]
): ResultadoProcessamentoPlanilha => {
  const grid = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: '' });

  if (!grid || grid.length === 0) {
    throw new Error('Nenhuma linha de dados encontrada na planilha informada.');
  }

  // Localiza a linha do cabeçalho varrendo as primeiras 15 linhas
  let headerRowIndex = -1;
  for (let r = 0; r < Math.min(grid.length, 15); r++) {
    const rowStr = grid[r]
      .map((c: any) => normalizarTexto(String(c || '')))
      .join(' ');
    if (
      rowStr.includes('unidade') ||
      rowStr.includes('filial') ||
      rowStr.includes('posto') ||
      (rowStr.includes('total') && (rowStr.includes('meta') || rowStr.includes('faturamento')))
    ) {
      headerRowIndex = r;
      break;
    }
  }

  if (headerRowIndex === -1) {
    headerRowIndex = 0;
  }

  const header = grid[headerRowIndex] || [];
  let colUnidade = -1;
  let colTotal = -1;
  let colDinheiro = -1;
  let colPix = -1;
  let colDebito = -1;
  let colCredito = -1;
  let colOutros = -1;
  let colFaturamentoMesAnt = -1;
  let colFaturamentoAnoAnt = -1;
  let colFaturamentoMes2 = -1;
  let colFaturamentoMes3 = -1;
  let colPctAumento = -1;
  let colMeta = -1;

  header.forEach((val: any, idx: number) => {
    const n = normalizarTexto(String(val || ''));
    if (!n) return;

    if (
      colUnidade === -1 &&
      (n.includes('unidade') || n.includes('filial') || n.includes('estabelecimento') || n.includes('posto') || n === 'nome')
    ) {
      colUnidade = idx;
    } else if (
      colFaturamentoMesAnt === -1 &&
      (n.includes('mesanterior') || (n.includes('mes') && n.includes('anterior')) || n.includes('mesant') || n.includes('fatmes1')) &&
      !n.includes('ano') && !n.includes('mes2') && !n.includes('mes3')
    ) {
      colFaturamentoMesAnt = idx;
    } else if (
      colFaturamentoAnoAnt === -1 &&
      (n.includes('anoanterior') || (n.includes('ano') && n.includes('anterior')) || n.includes('anoant'))
    ) {
      colFaturamentoAnoAnt = idx;
    } else if (
      colFaturamentoMes2 === -1 &&
      (n.includes('mes2') || n.includes('mesdois') || n.includes('farturamentomes2') || n.includes('faturamentomes2'))
    ) {
      colFaturamentoMes2 = idx;
    } else if (
      colFaturamentoMes3 === -1 &&
      (n.includes('mes3') || n.includes('mestres') || n.includes('farturamentomes3') || n.includes('faturamentomes3'))
    ) {
      colFaturamentoMes3 = idx;
    } else if (
      colPctAumento === -1 &&
      (n.includes('deaumentodameta') || n.includes('aumentodameta') || n.includes('pctaumento') || (n.includes('aumento') && n.includes('meta') && !n.includes('aumentodofaturamento')))
    ) {
      colPctAumento = idx;
    } else if (
      colMeta === -1 &&
      (n === 'meta' || n === 'metamensal' || (n.includes('meta') && !n.includes('aumento') && !n.includes('batida') && !n.includes('anterior') && !n.includes('completa')))
    ) {
      colMeta = idx;
    } else if (
      colTotal === -1 &&
      (n === 'faturamento' || n.includes('faturamentototal') || n.includes('totalfaturado') || n.includes('faturamentoatual') || n === 'total' || n === 'faturamentorealizado' || n === 'totalrealizado')
    ) {
      colTotal = idx;
    } else if (colDinheiro === -1 && (n.includes('dinheiro') || n.includes('especie'))) {
      colDinheiro = idx;
    } else if (colPix === -1 && n.includes('pix')) {
      colPix = idx;
    } else if (colDebito === -1 && (n.includes('debito') || n.includes('cartaodebito'))) {
      colDebito = idx;
    } else if (colCredito === -1 && (n.includes('credito') || n.includes('cartaocredito'))) {
      colCredito = idx;
    } else if (colOutros === -1 && (n.includes('outro') || n.includes('convenio') || n.includes('boleto'))) {
      colOutros = idx;
    }
  });

  // Fallback caso colTotal ainda não tenha sido mapeada
  if (colTotal === -1) {
    header.forEach((val: any, idx: number) => {
      if (
        idx !== colUnidade &&
        idx !== colFaturamentoMesAnt &&
        idx !== colFaturamentoAnoAnt &&
        idx !== colFaturamentoMes2 &&
        idx !== colFaturamentoMes3 &&
        idx !== colPctAumento &&
        idx !== colMeta &&
        idx !== colDinheiro &&
        idx !== colPix &&
        idx !== colDebito &&
        idx !== colCredito &&
        idx !== colOutros
      ) {
        const n = normalizarTexto(String(val || ''));
        if (colTotal === -1 && (n.includes('total') || n.includes('faturamento') || n.includes('bruto') || n === 'valor')) {
          colTotal = idx;
        }
      }
    });
  }

  if (colUnidade === -1 && header.length > 0) colUnidade = 0;
  if (colTotal === -1 && header.length > 1) colTotal = 1;

  // Mapa para consolidar linhas da mesma unidade (ex: duas linhas de Serra Negra)
  const mapaLinhasUnidade = new Map<string, LinhaPlanilhaProcessada>();

  for (let r = headerRowIndex + 1; r < grid.length; r++) {
    const row = grid[r];
    if (!row || !Array.isArray(row)) continue;

    const rawUnidade = String(row[colUnidade] || '').trim();
    if (!rawUnidade) continue;

    const norm = normalizarTexto(rawUnidade);
    // Para o processamento se atingir o resumo de totais da tabela
    if (
      norm.includes('total') ||
      norm.includes('resumo') ||
      norm.includes('media') ||
      norm === 'totais' ||
      norm === 'unidade'
    ) {
      break;
    }

    const { unidade: unidadeIdentificada, reconhecida } = encontrarUnidadeCorrespondente(
      rawUnidade,
      unidadesDisponiveis
    );

    const valorDinheiro = colDinheiro !== -1 ? parseNumericValue(row[colDinheiro]) : 0;
    const valorPix = colPix !== -1 ? parseNumericValue(row[colPix]) : 0;
    const valorDebito = colDebito !== -1 ? parseNumericValue(row[colDebito]) : 0;
    const valorCredito = colCredito !== -1 ? parseNumericValue(row[colCredito]) : 0;
    const valorOutros = colOutros !== -1 ? parseNumericValue(row[colOutros]) : 0;

    let valorTotal = colTotal !== -1 ? parseNumericValue(row[colTotal]) : 0;
    const somaFormas = valorDinheiro + valorPix + valorDebito + valorCredito + valorOutros;

    if (valorTotal === 0 && somaFormas > 0) {
      valorTotal = somaFormas;
    }

    const faturamentoMesAnt = colFaturamentoMesAnt !== -1 ? parseNumericValue(row[colFaturamentoMesAnt]) : undefined;
    const faturamentoAnoAnt = colFaturamentoAnoAnt !== -1 ? parseNumericValue(row[colFaturamentoAnoAnt]) : undefined;
    const faturamentoMes2 = colFaturamentoMes2 !== -1 ? parseNumericValue(row[colFaturamentoMes2]) : undefined;
    const faturamentoMes3 = colFaturamentoMes3 !== -1 ? parseNumericValue(row[colFaturamentoMes3]) : undefined;
    const pctAumentoMeta = colPctAumento !== -1 ? parsePercentValue(row[colPctAumento]) : undefined;
    const metaPlanilha = colMeta !== -1 ? parseNumericValue(row[colMeta]) : undefined;

    const chaveUnidade = normalizarTexto(unidadeIdentificada);

    if (mapaLinhasUnidade.has(chaveUnidade)) {
      // Já existe uma linha desta unidade: consolida somando valores
      const ant = mapaLinhasUnidade.get(chaveUnidade)!;
      mapaLinhasUnidade.set(chaveUnidade, {
        ...ant,
        valorTotal: Math.round((ant.valorTotal + valorTotal) * 100) / 100,
        valorDinheiro: Math.round((ant.valorDinheiro + valorDinheiro) * 100) / 100,
        valorPix: Math.round((ant.valorPix + valorPix) * 100) / 100,
        valorDebito: Math.round((ant.valorDebito + valorDebito) * 100) / 100,
        valorCredito: Math.round((ant.valorCredito + valorCredito) * 100) / 100,
        valorOutros: Math.round((ant.valorOutros + valorOutros) * 100) / 100,
        metaPlanilha:
          ant.metaPlanilha !== undefined || metaPlanilha !== undefined
            ? Math.round(((ant.metaPlanilha || 0) + (metaPlanilha || 0)) * 100) / 100
            : undefined,
        faturamentoMesAnt:
          ant.faturamentoMesAnt !== undefined || faturamentoMesAnt !== undefined
            ? Math.round(((ant.faturamentoMesAnt || 0) + (faturamentoMesAnt || 0)) * 100) / 100
            : undefined,
        faturamentoAnoAnt:
          ant.faturamentoAnoAnt !== undefined || faturamentoAnoAnt !== undefined
            ? Math.round(((ant.faturamentoAnoAnt || 0) + (faturamentoAnoAnt || 0)) * 100) / 100
            : undefined,
        faturamentoMes2:
          ant.faturamentoMes2 !== undefined || faturamentoMes2 !== undefined
            ? Math.round(((ant.faturamentoMes2 || 0) + (faturamentoMes2 || 0)) * 100) / 100
            : undefined,
        faturamentoMes3:
          ant.faturamentoMes3 !== undefined || faturamentoMes3 !== undefined
            ? Math.round(((ant.faturamentoMes3 || 0) + (faturamentoMes3 || 0)) * 100) / 100
            : undefined,
        pctAumentoMeta: ant.pctAumentoMeta || pctAumentoMeta,
      });
    } else {
      mapaLinhasUnidade.set(chaveUnidade, {
        unidadeOriginal: rawUnidade,
        unidadeIdentificada,
        unidadeReconhecida: reconhecida,
        valorTotal,
        valorDinheiro,
        valorPix,
        valorDebito,
        valorCredito,
        valorOutros,
        faturamentoMesAnt,
        faturamentoAnoAnt,
        faturamentoMes2,
        faturamentoMes3,
        pctAumentoMeta,
        metaPlanilha,
      });
    }
  }

  const linhasProcessadas = Array.from(mapaLinhasUnidade.values());

  if (linhasProcessadas.length === 0) {
    throw new Error('Nenhuma unidade com faturamento válido pôde ser extraída da planilha.');
  }

  const totalGeral = Math.round(linhasProcessadas.reduce((acc, l) => acc + l.valorTotal, 0) * 100) / 100;
  const totalDinheiro = Math.round(linhasProcessadas.reduce((acc, l) => acc + l.valorDinheiro, 0) * 100) / 100;
  const totalPix = Math.round(linhasProcessadas.reduce((acc, l) => acc + l.valorPix, 0) * 100) / 100;
  const totalDebito = Math.round(linhasProcessadas.reduce((acc, l) => acc + l.valorDebito, 0) * 100) / 100;
  const totalCredito = Math.round(linhasProcessadas.reduce((acc, l) => acc + l.valorCredito, 0) * 100) / 100;
  const totalOutros = Math.round(linhasProcessadas.reduce((acc, l) => acc + l.valorOutros, 0) * 100) / 100;
  const qtdReconhecidas = linhasProcessadas.filter((l) => l.unidadeReconhecida).length;
  const qtdNaoReconhecidas = linhasProcessadas.length - qtdReconhecidas;

  return {
    linhas: linhasProcessadas,
    totalGeral,
    totalDinheiro,
    totalPix,
    totalDebito,
    totalCredito,
    totalOutros,
    qtdReconhecidas,
    qtdNaoReconhecidas,
    tipoLayoutDetectado: 'tabela_simples',
  };
};

export interface ProcessarPlanilhaOptions {
  ano?: number;
  mes?: number;
  abaNome?: string;
}

/**
 * Encontra no workbook a aba correspondente ao mês e ano especificados
 */
export const encontrarAbaParaMesAno = (
  workbook: XLSX.WorkBook,
  ano: number,
  mes: number
): string | null => {
  const mesesSiglasPt = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  const mesesSiglasEn = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const siglaPt = mesesSiglasPt[mes - 1] || '';
  const siglaEn = mesesSiglasEn[mes - 1] || '';
  const ano2 = String(ano).slice(-2);
  const ano4 = String(ano);
  const mes2 = String(mes).padStart(2, '0');

  const candidatos = [
    `${siglaPt}${ano2}`,
    `${siglaEn}${ano2}`,
    `${siglaPt}/${ano2}`,
    `${siglaPt} ${ano2}`,
    `${siglaPt}-${ano2}`,
    `${siglaPt}${ano4}`,
    `${siglaPt}/${ano4}`,
    `${mes2}${ano2}`,
    `${mes2}/${ano4}`,
    `${ano4}-${mes2}`,
    siglaPt,
    siglaEn,
  ];

  for (const c of candidatos) {
    const achado = workbook.SheetNames.find((s) => s.trim().toUpperCase() === c.toUpperCase());
    if (achado) return achado;
  }

  for (const s of workbook.SheetNames) {
    const norm = s.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (norm.includes(`${siglaPt}${ano2}`) || norm.includes(`${siglaEn}${ano2}`) || norm.includes(`${siglaPt}${ano4}`)) {
      return s;
    }
  }

  return null;
};

/**
 * Processa o arquivo de planilha (XLSX, XLS ou CSV) com detecção inteligente de layout
 */
export const processarPlanilhaFaturamento = async (
  file: File | ArrayBuffer,
  unidadesDisponiveis: string[],
  options?: ProcessarPlanilhaOptions
): Promise<ResultadoProcessamentoPlanilha> => {
  let dataBuffer: ArrayBuffer;
  if (file instanceof File) {
    dataBuffer = await file.arrayBuffer();
  } else {
    dataBuffer = file;
  }

  let workbook: XLSX.WorkBook;

  // Detecta se o arquivo é uma tabela HTML exportada com extensão .xls (padrão de ERPs laboratoriais em Windows-1252 / ANSI)
  const bytes = new Uint8Array(dataBuffer);
  let isHtml = false;
  for (let i = 0; i < Math.min(bytes.length, 30); i++) {
    const b = bytes[i];
    if (b === 0x20 || b === 0x09 || b === 0x0a || b === 0x0d) continue; // ignora whitespace inicial
    if (b === 0x3c) { // '<'
      isHtml = true;
    }
    break;
  }

  if (isHtml) {
    let htmlStr = new TextDecoder('utf-8').decode(dataBuffer);
    if (htmlStr.includes('\uFFFD')) {
      // Se UTF-8 produziu caracteres corrompidos, decodifica com Windows-1252 (ANSI)
      try {
        htmlStr = new TextDecoder('windows-1252').decode(dataBuffer);
      } catch {
        // Mantém htmlStr original em caso de exceção
      }
    }
    workbook = XLSX.read(htmlStr, { type: 'string' });
  } else {
    workbook = XLSX.read(dataBuffer, { type: 'array' });
  }

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('A planilha selecionada não possui abas válidas.');
  }

  let sheetName = workbook.SheetNames[0];

  // 1. Se foi especificado o nome exato da aba
  if (options?.abaNome && workbook.SheetNames.includes(options.abaNome)) {
    sheetName = options.abaNome;
  }
  // 2. Se foram passados ano e mês, procura a aba correspondente
  else if (options?.ano && options?.mes) {
    const abaCorrespondente = encontrarAbaParaMesAno(workbook, options.ano, options.mes);
    if (abaCorrespondente) {
      sheetName = abaCorrespondente;
    }
  }
  // 3. Se a primeira aba for um nome como 'MTZ 2021' ou de teste, mas existirem abas como 'AGO26', tenta inferir
  else if (workbook.SheetNames.length > 1) {
    const agora = new Date();
    const abaAtual = encontrarAbaParaMesAno(workbook, agora.getFullYear(), agora.getMonth() + 1);
    if (abaAtual) {
      sheetName = abaAtual;
    }
  }

  const sheet = workbook.Sheets[sheetName];
  const grid = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: '' });

  if (!grid || grid.length === 0) {
    throw new Error('Nenhuma linha de dados encontrada na planilha informada.');
  }

  if (isLayoutMovimentoDiario(grid)) {
    return processarRelatorioMovimentoDiario(grid, unidadesDisponiveis);
  }

  const res = processarPlanilhaSimples(sheet, unidadesDisponiveis);
  // Anexa o nome da aba processada ao resultado
  return {
    ...res,
    nomeArquivoProcessado: sheetName,
  };
};

/**
 * Converte as linhas processadas no formato de itens para persistência
 */
export const converterLinhasParaItensFaturamento = (
  linhas: LinhaPlanilhaProcessada[],
  ano: number,
  mes: number,
  nomeArquivo?: string
): FaturamentoUnidadeMesItem[] => {
  return linhas.map((linha) => ({
    id: `fat_${ano}_${String(mes).padStart(2, '0')}_${normalizarTexto(linha.unidadeIdentificada)}`,
    ano,
    mes,
    unidadeNome: linha.unidadeIdentificada,
    valorTotal: linha.valorTotal,
    valorDinheiro: linha.valorDinheiro,
    valorPix: linha.valorPix,
    valorDebito: linha.valorDebito,
    valorCredito: linha.valorCredito,
    valorOutros: linha.valorOutros,
    nomeArquivoOrigem: nomeArquivo,
    faturamentoMesAnt: linha.faturamentoMesAnt,
    faturamentoAnoAnt: linha.faturamentoAnoAnt,
    faturamentoMes2: linha.faturamentoMes2,
    faturamentoMes3: linha.faturamentoMes3,
    pctAumentoMeta: linha.pctAumentoMeta,
    metaPlanilha: linha.metaPlanilha,
  }));
};

/**
 * Gera e dispara o download de uma planilha modelo Excel (.xlsx) com as unidades cadastradas
 * e fórmula corporativa de meta configurada
 */
export const baixarPlanilhaModeloFaturamento = (
  unidades: string[],
  mesNome: string,
  ano: number
): void => {
  const dadosModelo = unidades.map((u, idx) => {
    const rowNum = idx + 2; // Linha no Excel (1 é cabeçalho)
    return {
      Unidade: u,
      'Faturamento Total (R$)': '',
      'Dinheiro (R$)': '',
      'Pix (R$)': '',
      'Cartão Débito (R$)': '',
      'Cartão Crédito (R$)': '',
      'Outros / Convênio (R$)': '',
      'Faturamento Mês Anterior': '',
      'Faturamento Ano Anterior': '',
      'Farturamento Mês 2': '',
      'Faturamento Mês 3': '',
      '% de Aumento da Meta': '0%',
      // Fórmula da Meta corporativa:
      // =MÉDIA(Mês Anterior; Ano Anterior; Mês 2; Mês 3) + (MÉDIA(...) * % de Aumento da Meta)
      // No Excel: AVERAGE(H2:K2)+(AVERAGE(H2:K2)*L2)
      Meta: { f: `AVERAGE(H${rowNum}:K${rowNum})+(AVERAGE(H${rowNum}:K${rowNum})*L${rowNum})` },
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(dadosModelo);

  worksheet['!cols'] = [
    { wch: 28 }, // Unidade (A)
    { wch: 22 }, // Faturamento Total (B)
    { wch: 16 }, // Dinheiro (C)
    { wch: 16 }, // Pix (D)
    { wch: 18 }, // Débito (E)
    { wch: 18 }, // Crédito (F)
    { wch: 22 }, // Outros (G)
    { wch: 24 }, // Faturamento Mês Anterior (H)
    { wch: 24 }, // Faturamento Ano Anterior (I)
    { wch: 22 }, // Farturamento Mês 2 (J)
    { wch: 22 }, // Faturamento Mês 3 (K)
    { wch: 22 }, // % de Aumento da Meta (L)
    { wch: 20 }, // Meta (M)
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, `Faturamento_${mesNome}`);

  XLSX.writeFile(workbook, `modelo_faturamento_unidades_${normalizarTexto(mesNome)}_${ano}.xlsx`);
};

export interface MesPlanilhaLoteItem {
  ano: number;
  mes: number;
  sheetName: string;
  resultado: ResultadoProcessamentoPlanilha;
}

/**
 * Processa todas as abas de meses encontradas na pasta de trabalho Excel
 */
export const processarTodasAbasPlanilhaModelo = async (
  file: File | ArrayBuffer,
  unidadesDisponiveis: string[]
): Promise<MesPlanilhaLoteItem[]> => {
  let dataBuffer: ArrayBuffer;
  if (file instanceof File) {
    dataBuffer = await file.arrayBuffer();
  } else {
    dataBuffer = file;
  }

  const workbook = XLSX.read(dataBuffer, { type: 'array' });
  const mesesMap: Record<string, number> = {
    JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6,
    JUL: 7, AGO: 8, SET: 9, OUT: 10, NOV: 11, DEZ: 12,
  };

  const listaLote: MesPlanilhaLoteItem[] = [];

  for (const sheetName of workbook.SheetNames) {
    const match = sheetName.trim().match(/^([A-Za-z]{3})[\/\s\-_]?(\d{2,4})$/);
    if (!match) continue;

    const sigla = match[1].toUpperCase();
    const anoStr = match[2];
    const mes = mesesMap[sigla];
    if (!mes) continue;

    const ano = anoStr.length === 2 ? 2000 + parseInt(anoStr, 10) : parseInt(anoStr, 10);
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    try {
      const res = processarPlanilhaSimples(sheet, unidadesDisponiveis);
      if (res.linhas && res.linhas.length > 0) {
        listaLote.push({
          ano,
          mes,
          sheetName,
          resultado: {
            ...res,
            nomeArquivoProcessado: sheetName,
            mesDetectado: mes,
            anoDetectado: ano,
          },
        });
      }
    } catch {
      // Ignora abas que não contenham o formato de tabela de unidades
    }
  }

  return listaLote;
};
