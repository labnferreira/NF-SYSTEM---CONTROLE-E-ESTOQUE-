import dadosJson from './faturamentoModeloNFSYSTEM.json';
import { FaturamentoMensalEnvelope, FaturamentoUnidadeMesItem } from '../services/faturamentoUnidadesService';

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
 * Converte os itens do modelo para o envelope do sistema
 */
export const converterModeloParaEnvelope = (modelo: MesModeloFaturamento): FaturamentoMensalEnvelope => {
  const itens: FaturamentoUnidadeMesItem[] = modelo.itens.map((it) => ({
    id: `fat_${modelo.ano}_${String(modelo.mes).padStart(2, '0')}_${it.unidadeNome.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
    ano: modelo.ano,
    mes: modelo.mes,
    unidadeNome: it.unidadeNome,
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
  }));

  return {
    ano: modelo.ano,
    mes: modelo.mes,
    itens,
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
