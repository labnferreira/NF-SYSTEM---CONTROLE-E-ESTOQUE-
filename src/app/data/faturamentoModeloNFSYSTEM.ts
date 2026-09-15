import dadosJson from './faturamentoModeloNFSYSTEM.json';
import { FaturamentoMensalEnvelope, FaturamentoUnidadeMesItem } from '../services/faturamentoUnidadesService';
import { obterNomeCanonicoUnidade, normalizarTexto } from '../utils/planilhaFaturamentoParser';

export interface ItemModeloFaturamento {
  unidadeNome: string;
  faturamento: number;
  meta: number;
  pctAumento: number;
  m1: number;
  anoAnt: number;
  m2: number;
  m3: number;
}

export interface MesModeloFaturamento {
  ano: number;
  mes: number;
  sheetName: string;
  itens: ItemModeloFaturamento[];
}

export const DADOS_FATURAMENTO_MODELO_NFSYSTEM: MesModeloFaturamento[] = dadosJson as MesModeloFaturamento[];

/**
 * Obtém os dados de faturamento e metas da planilha modelo para um mês/ano específico
 */
export const obterDadosModeloParaMes = (ano: number, mes: number): MesModeloFaturamento | null => {
  return DADOS_FATURAMENTO_MODELO_NFSYSTEM.find((d) => d.ano === ano && d.mes === mes) || null;
};

/**
 * Converte os itens do modelo para o envelope do sistema com nomes padronizados e sem duplicidades
 */
export const converterModeloParaEnvelope = (modelo: MesModeloFaturamento): FaturamentoMensalEnvelope => {
  const mapa = new Map<string, FaturamentoUnidadeMesItem>();

  modelo.itens.forEach((it) => {
    const nomeCanonico = obterNomeCanonicoUnidade(it.unidadeNome);
    const chave = normalizarTexto(nomeCanonico);
    const existente = mapa.get(chave);

    if (existente) {
      existente.valorTotal = Math.round((existente.valorTotal + (it.faturamento || 0)) * 100) / 100;
      if (!existente.metaPlanilha && it.meta) existente.metaPlanilha = it.meta;
      if (!existente.faturamentoMesAnt && it.m1) existente.faturamentoMesAnt = it.m1;
      if (!existente.faturamentoAnoAnt && it.anoAnt) existente.faturamentoAnoAnt = it.anoAnt;
      if (!existente.faturamentoMes2 && it.m2) existente.faturamentoMes2 = it.m2;
      if (!existente.faturamentoMes3 && it.m3) existente.faturamentoMes3 = it.m3;
      if (!existente.pctAumentoMeta && it.pctAumento) existente.pctAumentoMeta = it.pctAumento;
    } else {
      mapa.set(chave, {
        id: `fat_${modelo.ano}_${String(modelo.mes).padStart(2, '0')}_${chave}`,
        ano: modelo.ano,
        mes: modelo.mes,
        unidadeNome: nomeCanonico,
        valorTotal: it.faturamento,
        valorDinheiro: 0,
        valorPix: 0,
        valorDebito: 0,
        valorCredito: 0,
        valorOutros: 0,
        nomeArquivoOrigem: 'Planilha Modelo NFSYSTEM (' + modelo.sheetName + ')',
        faturamentoMesAnt: it.m1,
        faturamentoAnoAnt: it.anoAnt,
        faturamentoMes2: it.m2,
        faturamentoMes3: it.m3,
        pctAumentoMeta: it.pctAumento,
        metaPlanilha: it.meta,
      });
    }
  });

  return {
    ano: modelo.ano,
    mes: modelo.mes,
    itens: Array.from(mapa.values()),
    importadoEm: new Date().toISOString(),
    importadoPor: 'Sincronização Planilha Modelo NFSYSTEM',
    nomeArquivoOrigem: 'Faturamento Mensal das Unidades 1.xlsx',
  };
};

/**
 * Sincroniza todos os 20 meses da planilha modelo diretamente no localStorage e nas configurações de metas
 */
export const sincronizarTodosMesesComPlanilhaModelo = (): {
  totalMesesSincronizados: number;
  meses: string[];
} => {
  if (typeof window === 'undefined') {
    return { totalMesesSincronizados: 0, meses: [] };
  }

  let metasCustomizadasSalvas: Record<string, any> = {};
  try {
    const raw = localStorage.getItem('financeiro_faturamento_metas_config');
    if (raw) metasCustomizadasSalvas = JSON.parse(raw);
  } catch {
    metasCustomizadasSalvas = {};
  }

  const mesesSincronizados: string[] = [];

  for (const modelo of DADOS_FATURAMENTO_MODELO_NFSYSTEM) {
    const mesStr = String(modelo.mes).padStart(2, '0');
    const storageKey = `financeiro_faturamento_unidades_${modelo.ano}_${mesStr}`;
    const envelope = converterModeloParaEnvelope(modelo);

    localStorage.setItem(storageKey, JSON.stringify(envelope));
    mesesSincronizados.push(`${modelo.sheetName} (${mesStr}/${modelo.ano})`);

    // Atualiza metasCustomizadas com as referências e metas da planilha
    for (const it of modelo.itens) {
      const chave = `${it.unidadeNome}_${modelo.ano}_${modelo.mes}`;
      metasCustomizadasSalvas[chave] = {
        unidadeNome: it.unidadeNome,
        ano: modelo.ano,
        mes: modelo.mes,
        metaManual: it.meta,
        pctAumentoManual: it.pctAumento,
        faturamentoMesAntManual: it.m1,
        faturamentoAnoAntManual: it.anoAnt,
        faturamentoMes2Manual: it.m2,
        faturamentoMes3Manual: it.m3,
      };
    }
  }

  localStorage.setItem('financeiro_faturamento_metas_config', JSON.stringify(metasCustomizadasSalvas));

  return {
    totalMesesSincronizados: DADOS_FATURAMENTO_MODELO_NFSYSTEM.length,
    meses: mesesSincronizados,
  };
};
