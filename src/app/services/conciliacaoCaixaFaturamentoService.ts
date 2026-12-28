import { CaixaDiarioItem } from '../utils/financeiroApi';
import {
  FaturamentoDiarioUnidadeItem,
  FaturamentoUnidadeMesItem,
  MapaConfiguracaoUnidades,
  obterEscoposMatrizFaturamento,
  obterEscoposAlvoPersistencia,
  isTestEnvSemMockFetch,
  notificarSincronizacaoFaturamento,
} from './faturamentoUnidadesService';
import { normalizarTexto, obterNomeCanonicoUnidade } from '../utils/planilhaFaturamentoParser';
import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { getSession } from '../utils/session';

export interface CaixaEnvioPendenteConciliacao {
  id: string;
  unidadeNome: string;
  unitId?: string;
  dataEnvio: string;
  refDates?: string[];
  statusEnvio: 'pendente' | 'nao_recebido' | 'recebido' | 'conferido';
}

export interface CaixaDevidoItem {
  dataFaturamento: string; // 'YYYY-MM-DD'
  unidadeNome: string;
  unidadeCanonico: string;
  divisaoId?: string;
  divisaoNome?: string;
  valorFaturadoTotal: number;
  valorDinheiro: number;
  valorPix: number;
  valorDebito: number;
  valorCredito: number;
  valorOutros: number;
  dataLimiteEnvio: string; // 'YYYY-MM-DD' (D+1 dia útil)
  diasEmAtraso: number; // 0 se no prazo, >= 1 se em atraso
  status: 'enviado' | 'no_prazo' | 'em_atraso' | 'em_conferencia' | 'nao_recebido';
  statusPendenteAmostras?: 'pendente' | 'nao_recebido' | 'recebido' | 'conferido';
  pendenteCaixaId?: string;
  caixaRegistradoId?: string;
  dataRecebimentoCaixa?: string;
  duplicidadeDispensada?: boolean;
}

export interface RegraDuplicidadeCaixa {
  unidadeNome: string;
  // 'todas' = qualquer duplicidade que faturar deve mandar caixa
  // 'apenas_divisao' = apenas a divisão/duplicidade especificada manda caixa para a matriz
  modoEnvio: 'todas' | 'apenas_divisao';
  divisaoId?: string;
  divisaoNome?: string;
}

export type MapaRegrasDuplicidadesCaixa = Record<string, RegraDuplicidadeCaixa>;

export interface DivisaoOpcaoDuplicidade {
  id: string;
  nome: string;
  faturamentoTotal?: number;
}

export interface UnidadeComDuplicidadeInfo {
  unidadeCanonico: string;
  unidadeNome: string;
  divisoes: DivisaoOpcaoDuplicidade[];
  regraAtiva?: RegraDuplicidadeCaixa;
}

export interface ResumoCaixasUnidade {
  unidadeNome: string;
  unidadeCanonico: string;
  totalDiasFaturados: number;
  totalCaixasEnviados: number;
  totalCaixasDevendo: number;
  totalCaixasNoPrazo: number;
  totalCaixasEmConferencia?: number;
  totalCaixasNaoRecebidos?: number;
  valorTotalFaturadoSemCaixa: number;
  valorTotalDinheiroSemCaixa: number;
  maiorAtrasoDias: number;
  statusGeral: 'em_dia' | 'atencao' | 'critico';
  diasDevidos: CaixaDevidoItem[];
  todosOsDias: CaixaDevidoItem[];
  temDuplicidades?: boolean;
  duplicidadesIdentificadas?: DivisaoOpcaoDuplicidade[];
  duplicidadeConfigurada?: RegraDuplicidadeCaixa;
}

export interface RelatorioCaixasDevidosGeral {
  competencia: string; // 'YYYY-MM' ou 'Todos'
  totalGeralCaixasDevendo: number;
  totalGeralCaixasEnviados: number;
  totalGeralCaixasEmConferencia?: number;
  totalUnidadesComAtraso: number;
  valorGeralRetidoSemEnvio: number;
  valorGeralDinheiroSemEnvio: number;
  unidadeMaiorAtraso: string | null;
  maiorAtrasoDiasGeral: number;
  unidades: ResumoCaixasUnidade[];
  unidadesComDuplicidades: UnidadeComDuplicidadeInfo[];
}

const SUPABASE_REST_URL = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;
export const STORAGE_KEY_REGRAS_DUPLICIDADES = 'financeiro_regras_duplicidades_caixas';

export const obterSupabaseKeyRegrasDuplicidades = (escopoCustom?: string): string => {
  const session = getSession();
  const matrizSlug = escopoCustom || String(session?.matrizSlug || session?.matrizCodigo || 'laboratorio-teste').trim();
  return `tenant:${matrizSlug}:financeiro:regras_duplicidades_caixas`;
};

/**
 * Carrega as regras de duplicidades de envio de caixas com suporte multiescopo
 */
export const obterRegrasDuplicidadesCaixas = async (): Promise<MapaRegrasDuplicidadesCaixa> => {
  const localStr = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY_REGRAS_DUPLICIDADES) : null;
  let cacheLocal: MapaRegrasDuplicidadesCaixa = {};
  if (localStr) {
    try {
      cacheLocal = JSON.parse(localStr);
    } catch {
      cacheLocal = {};
    }
  }

  if (isTestEnvSemMockFetch()) {
    return cacheLocal;
  }

  const escopos = obterEscoposMatrizFaturamento();
  const resultados = await Promise.all(
    escopos.map(async (escopo, ordem) => {
      try {
        const supabaseKey = obterSupabaseKeyRegrasDuplicidades(escopo);
        const url = `${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(supabaseKey)}&select=value`;
        const res = await fetch(url, {
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${publicAnonKey}`,
            apikey: publicAnonKey,
            'Cache-Control': 'no-cache, no-store, must-revalidate',
          },
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0 && data[0]?.value) {
          const rawRemoto = typeof data[0].value === 'string' ? JSON.parse(data[0].value) : data[0].value;
          if (rawRemoto && typeof rawRemoto === 'object') {
            const ts = Number((rawRemoto as any)._atualizadoEm || 0);
            const limpo: MapaRegrasDuplicidadesCaixa = {};
            for (const [k, v] of Object.entries(rawRemoto)) {
              if (!k.startsWith('_') && v && typeof v === 'object') {
                limpo[k] = v as any;
              }
            }
            return { limpo, ts, qtd: Object.keys(limpo).length, ordem };
          }
        }
      } catch {
        // continua nos demais escopos
      }
      return null;
    })
  );

  const candidatos = resultados.filter((r): r is NonNullable<typeof r> => r !== null);
  if (candidatos.length > 0) {
    candidatos.sort((a, b) => {
      if (b.ts !== a.ts) return b.ts - a.ts;
      if (b.qtd !== a.qtd) return b.qtd - a.qtd;
      return a.ordem - b.ordem;
    });
    const vencedor = candidatos[0].limpo;
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_REGRAS_DUPLICIDADES, JSON.stringify(vencedor));
    }
    return vencedor;
  }

  return cacheLocal;
};

/**
 * Salva as regras de duplicidades de envio de caixas persistindo em nuvem e cache local
 */
export const salvarRegrasDuplicidadesCaixas = async (
  regras: MapaRegrasDuplicidadesCaixa
): Promise<MapaRegrasDuplicidadesCaixa> => {
  const regrasLimpas: MapaRegrasDuplicidadesCaixa = {};
  for (const [k, v] of Object.entries(regras || {})) {
    if (!k.startsWith('_') && v && typeof v === 'object') {
      regrasLimpas[k] = v;
    }
  }

  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY_REGRAS_DUPLICIDADES, JSON.stringify(regrasLimpas));
  }

  if (isTestEnvSemMockFetch()) {
    return regrasLimpas;
  }

  const payloadNuvem = {
    ...regrasLimpas,
    _atualizadoEm: Date.now(),
  };

  const escopos = obterEscoposAlvoPersistencia();
  await Promise.allSettled(
    escopos.map(async (escopo) => {
      try {
        const supabaseKey = obterSupabaseKeyRegrasDuplicidades(escopo);
        await fetch(SUPABASE_REST_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${publicAnonKey}`,
            apikey: publicAnonKey,
            Prefer: 'resolution=merge-duplicates',
          },
          body: JSON.stringify({
            key: supabaseKey,
            value: payloadNuvem,
          }),
        });
      } catch (err) {
        console.warn(`[Conciliacao] Erro ao salvar regras de duplicidades no Supabase (${escopo}):`, err);
      }
    })
  );

  notificarSincronizacaoFaturamento(true);
  return regrasLimpas;
};

/**
 * Localiza a regra de duplicidade de forma resiliente a variações de espaços ou maiúsculas
 */
export function encontrarRegraDuplicidade(
  regrasDuplicidades: MapaRegrasDuplicidadesCaixa | undefined,
  unidadeNome: string,
  canonico?: string
): RegraDuplicidadeCaixa | undefined {
  if (!regrasDuplicidades) return undefined;
  const n1 = normalizarTexto(canonico || '');
  const n2 = normalizarTexto(unidadeNome || '');

  if (n1 && regrasDuplicidades[n1]) return regrasDuplicidades[n1];
  if (n2 && regrasDuplicidades[n2]) return regrasDuplicidades[n2];

  for (const [k, v] of Object.entries(regrasDuplicidades)) {
    const kNorm = normalizarTexto(k);
    if ((n1 && kNorm === n1) || (n2 && kNorm === n2)) {
      return v;
    }
  }
  return undefined;
}

/**
 * Detecta quais unidades possuem duplicidades / divisões de atendentes
 */
export const detectarUnidadesComDuplicidades = (
  faturamentoItens: FaturamentoDiarioUnidadeItem[],
  configUnidades?: MapaConfiguracaoUnidades,
  regrasAtuais?: MapaRegrasDuplicidadesCaixa,
  faturamentoMensalItens?: FaturamentoUnidadeMesItem[]
): UnidadeComDuplicidadeInfo[] => {
  const mapaUnidades = new Map<
    string,
    {
      canonico: string;
      nomeExibicao: string;
      divisoesMap: Map<string, { id: string; nome: string; total: number }>;
    }
  >();

  // 1. Unidades com divisões configuradas em configUnidades
  if (configUnidades) {
    for (const [normChave, cfg] of Object.entries(configUnidades)) {
      if (
        cfg &&
        cfg.qtdDivisoes &&
        cfg.qtdDivisoes > 1 &&
        Array.isArray(cfg.divisoes) &&
        cfg.divisoes.length > 1
      ) {
        const canon = obterNomeCanonicoUnidade(cfg.unidadeNome || normChave);
        const norm = normalizarTexto(canon);
        let entry = mapaUnidades.get(norm);
        if (!entry) {
          entry = {
            canonico: canon,
            nomeExibicao: cfg.unidadeNome || canon,
            divisoesMap: new Map(),
          };
          mapaUnidades.set(norm, entry);
        }
        cfg.divisoes.forEach((d, idx) => {
          const divId = d.id || `div_${idx + 1}`;
          const divNome = d.nome || (idx === 0 ? 'Geral / Base' : `Atendente ${idx}`);
          if (!entry!.divisoesMap.has(divId)) {
            entry!.divisoesMap.set(divId, { id: divId, nome: divNome, total: 0 });
          }
        });
      }
    }
  }

  // 2. Unidades com divisões/atendentes encontradas nos faturamentoItens diários
  for (const it of faturamentoItens || []) {
    if (!it?.unidadeNome) continue;
    const canon = obterNomeCanonicoUnidade(it.unidadeNome);
    const norm = normalizarTexto(canon);
    const divId = (it.divisaoId || '').trim();
    const divNome = (it.divisaoNome || '').trim();

    if (divId || divNome) {
      let entry = mapaUnidades.get(norm);
      if (!entry) {
        entry = {
          canonico: canon,
          nomeExibicao: canon,
          divisoesMap: new Map(),
        };
        mapaUnidades.set(norm, entry);
      }
      const chaveDiv = divId || normalizarTexto(divNome);
      const existente = entry.divisoesMap.get(chaveDiv);
      if (existente) {
        existente.total += Number(it.valorTotal) || 0;
      } else {
        entry.divisoesMap.set(chaveDiv, {
          id: divId || chaveDiv,
          nome: divNome || (chaveDiv === 'geral' ? 'Geral / Base' : divId),
          total: Number(it.valorTotal) || 0,
        });
      }
    }
  }

  // 3. Unidades com divisões encontradas no faturamentoMensalItens
  for (const it of faturamentoMensalItens || []) {
    if (!it?.unidadeNome) continue;
    const canon = obterNomeCanonicoUnidade(it.unidadeNome);
    const norm = normalizarTexto(canon);
    const divId = (it.divisaoId || '').trim();
    const divNome = (it.divisaoNome || '').trim();

    if (divId || divNome) {
      let entry = mapaUnidades.get(norm);
      if (!entry) {
        entry = {
          canonico: canon,
          nomeExibicao: canon,
          divisoesMap: new Map(),
        };
        mapaUnidades.set(norm, entry);
      }
      const chaveDiv = divId || normalizarTexto(divNome);
      const existente = entry.divisoesMap.get(chaveDiv);
      if (existente) {
        existente.total += Number(it.valorTotal) || 0;
      } else {
        entry.divisoesMap.set(chaveDiv, {
          id: divId || chaveDiv,
          nome: divNome || (chaveDiv === 'geral' ? 'Geral / Base' : divId),
          total: Number(it.valorTotal) || 0,
        });
      }
    }
  }

  // 4. Monta lista final filtrando quem tem 2 ou mais divisões
  const resultado: UnidadeComDuplicidadeInfo[] = [];
  for (const [, data] of mapaUnidades.entries()) {
    if (data.divisoesMap.size > 1) {
      const divisoes = Array.from(data.divisoesMap.values()).map((d) => ({
        id: d.id,
        nome: d.nome,
        faturamentoTotal: Math.round(d.total * 100) / 100,
      }));

      resultado.push({
        unidadeCanonico: data.canonico,
        unidadeNome: data.nomeExibicao,
        divisoes,
        regraAtiva: encontrarRegraDuplicidade(regrasAtuais, data.nomeExibicao, data.canonico),
      });
    }
  }

  return resultado.sort((a, b) => a.unidadeNome.localeCompare(b.unidadeNome, 'pt-BR'));
};

/**
 * Calcula a data limite de envio considerando o prazo D+1 útil:
 * - Segunda a Quinta -> Dia seguinte (D+1)
 * - Sexta -> Segunda-feira seguinte (D+3)
 * - Sábado -> Segunda-feira seguinte (D+2)
 * - Domingo -> Segunda-feira seguinte (D+1)
 */
export const calcularDataLimiteEnvio = (dataFaturamentoIso: string): string => {
  if (!dataFaturamentoIso || !/^\d{4}-\d{2}-\d{2}$/.test(dataFaturamentoIso)) {
    return dataFaturamentoIso;
  }

  const [ano, mes, dia] = dataFaturamentoIso.split('-').map(Number);
  const data = new Date(ano, mes - 1, dia, 12, 0, 0); // Meio-dia para evitar bugs de fuso horário
  const diaSemana = data.getDay(); // 0: Dom, 1: Seg, 2: Ter, 3: Qua, 4: Qui, 5: Sex, 6: Sáb

  let diasAdicionar = 1;
  if (diaSemana === 5) {
    // Sexta -> entrega na Segunda
    diasAdicionar = 3;
  } else if (diaSemana === 6) {
    // Sábado -> entrega na Segunda
    diasAdicionar = 2;
  } else if (diaSemana === 0) {
    // Domingo -> entrega na Segunda
    diasAdicionar = 1;
  }

  const limite = new Date(ano, mes - 1, dia + diasAdicionar, 12, 0, 0);
  const y = limite.getFullYear();
  const m = String(limite.getMonth() + 1).padStart(2, '0');
  const d = String(limite.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/**
 * Retorna os dias de atraso comparando com a data limite de envio.
 */
export const calcularDiasAtraso = (
  dataLimiteEnvioIso: string,
  dataHojeIso: string = new Date().toISOString().slice(0, 10)
): { diasEmAtraso: number; status: 'no_prazo' | 'em_atraso' } => {
  if (!dataLimiteEnvioIso || !dataHojeIso) {
    return { diasEmAtraso: 0, status: 'no_prazo' };
  }

  const [anoLim, mesLim, diaLim] = dataLimiteEnvioIso.split('-').map(Number);
  const [anoHoje, mesHoje, diaHoje] = dataHojeIso.split('-').map(Number);

  const dLimite = new Date(anoLim, mesLim - 1, diaLim, 12, 0, 0);
  const dHoje = new Date(anoHoje, mesHoje - 1, diaHoje, 12, 0, 0);

  const diffMs = dHoje.getTime() - dLimite.getTime();
  const diffDias = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDias > 0) {
    return { diasEmAtraso: diffDias, status: 'em_atraso' };
  }

  return { diasEmAtraso: 0, status: 'no_prazo' };
};

/**
 * Gera a chave normalizada de conciliação por dia e unidade canônica
 */
export const gerarChaveConciliacao = (dataIso: string, unidadeNome: string): string => {
  const dataLimpa = String(dataIso || '').trim().slice(0, 10);
  const canonicoNorm = normalizarTexto(obterNomeCanonicoUnidade(unidadeNome || ''));
  return `${dataLimpa}__${canonicoNorm}`;
};

/**
 * Motor central de conciliação entre o Faturamento das Unidades (/app/financeiro/faturamento/unidades)
 * e os Caixas Registrados na Matriz, com suporte a regras de duplicidades e visualização
 * de todas as unidades com faturamento (mostrando tanto as que faltam mandar quanto as que não faltam mandar).
 */
export const conciliarFaturamentoComCaixas = (
  faturamentoItens: FaturamentoDiarioUnidadeItem[],
  caixasRecebidos: CaixaDiarioItem[],
  dataHojeIso: string = new Date().toISOString().slice(0, 10),
  competenciaFiltro?: string, // 'YYYY-MM' ou undefined para tudo
  regrasDuplicidades?: MapaRegrasDuplicidadesCaixa,
  configUnidades?: MapaConfiguracaoUnidades,
  faturamentoMensalItens?: FaturamentoUnidadeMesItem[],
  _unidadesCadastradas?: { nome: string; id?: string }[],
  caixasPendentesAbertos?: CaixaEnvioPendenteConciliacao[]
): RelatorioCaixasDevidosGeral => {
  // 1. Indexa os caixas registrados na matriz por chave (dataCaixa + unidade) e agrupa por unidade no mês
  const caixasMap = new Map<string, CaixaDiarioItem>();
  const caixasPorUnidadeNoMesMap = new Map<string, CaixaDiarioItem[]>();

  for (const c of caixasRecebidos || []) {
    if (!c?.dataCaixa || !c?.unidadeNome) continue;
    const chave = gerarChaveConciliacao(c.dataCaixa, c.unidadeNome);
    if (!caixasMap.has(chave) || c.status === 'conferido') {
      caixasMap.set(chave, c);
    }

    const dataCaixaIso = c.dataCaixa.trim().slice(0, 10);
    if (!competenciaFiltro || dataCaixaIso.startsWith(competenciaFiltro)) {
      const canonU = obterNomeCanonicoUnidade(c.unidadeNome);
      const normU = normalizarTexto(canonU);
      let listaCx = caixasPorUnidadeNoMesMap.get(normU);
      if (!listaCx) {
        listaCx = [];
        caixasPorUnidadeNoMesMap.set(normU, listaCx);
      }
      listaCx.push(c);
    }
  }

  // 1.1 Indexa os caixas enviados em /app/amostras que estão na esteira de conferência ou em resolução
  const prioridadeStatusPendente = (s: CaixaEnvioPendenteConciliacao['statusEnvio']) => {
    if (s === 'conferido') return 4;
    if (s === 'recebido') return 3;
    if (s === 'pendente') return 2;
    return 1; // 'nao_recebido'
  };
  const pendentesMap = new Map<string, CaixaEnvioPendenteConciliacao>();
  const pendentesPorUnidadeNoMesMap = new Map<string, CaixaEnvioPendenteConciliacao[]>();

  for (const p of caixasPendentesAbertos || []) {
    if (!p?.unidadeNome) continue;
    const datas = p.refDates && p.refDates.length > 0 ? p.refDates : [p.dataEnvio];
    const canonU = obterNomeCanonicoUnidade(p.unidadeNome);
    const normU = normalizarTexto(canonU);

    for (const dtRaw of datas) {
      const dt = String(dtRaw || '').trim().slice(0, 10);
      if (!dt) continue;
      const chave = gerarChaveConciliacao(dt, p.unidadeNome);
      const ex = pendentesMap.get(chave);
      if (!ex || prioridadeStatusPendente(p.statusEnvio) > prioridadeStatusPendente(ex.statusEnvio)) {
        pendentesMap.set(chave, p);
      }
      if (!competenciaFiltro || dt.startsWith(competenciaFiltro)) {
        let arr = pendentesPorUnidadeNoMesMap.get(normU);
        if (!arr) {
          arr = [];
          pendentesPorUnidadeNoMesMap.set(normU, arr);
        }
        arr.push(p);
      }
    }
  }

  // 2. Filtra e agrupa faturamentos diários por unidade e dia, aplicando as regras de duplicidades
  const faturamentosPorDiaMap = new Map<
    string,
    {
      data: string;
      unidadeNome: string;
      unidadeCanonico: string;
      divisaoId?: string;
      divisaoNome?: string;
      valorTotal: number;
      valorDinheiro: number;
      valorPix: number;
      valorDebito: number;
      valorCredito: number;
      valorOutros: number;
    }
  >();

  const unidadesComDiarioSet = new Set<string>();

  // Coleta divisões observadas por unidade para alimentar os indicadores
  const divisoesObservadasPorUnidade = new Map<
    string,
    Map<string, { id: string; nome: string; total: number }>
  >();

  for (const it of faturamentoItens || []) {
    if (!it?.data || !it?.unidadeNome) continue;
    const valorTot = Number(it.valorTotal) || 0;
    if (valorTot <= 0) continue;

    const dataIso = it.data.trim().slice(0, 10);
    if (competenciaFiltro && !dataIso.startsWith(competenciaFiltro)) {
      continue;
    }

    const canonico = obterNomeCanonicoUnidade(it.unidadeNome);
    const normChave = normalizarTexto(canonico || it.unidadeNome);

    if (configUnidades?.[normChave]?.temFaturamento === false) {
      continue;
    }

    // Registra a divisão observada
    const divId = (it.divisaoId || '').trim();
    const divNome = (it.divisaoNome || '').trim();
    if (divId || divNome) {
      let divMap = divisoesObservadasPorUnidade.get(normChave);
      if (!divMap) {
        divMap = new Map();
        divisoesObservadasPorUnidade.set(normChave, divMap);
      }
      const ch = divId || normalizarTexto(divNome);
      const ex = divMap.get(ch);
      if (ex) {
        ex.total += valorTot;
      } else {
        divMap.set(ch, { id: divId || ch, nome: divNome || divId, total: valorTot });
      }
    }

    // Regra de Duplicidades: Verifica se há regra configurando quem manda caixa para a matriz
    const regra = encontrarRegraDuplicidade(regrasDuplicidades, it.unidadeNome, canonico);
    let ignorarPorDuplicidade = false;

    if (regra && regra.modoEnvio === 'apenas_divisao') {
      const itDivId = divId.toLowerCase();
      const itDivNome = normalizarTexto(divNome);
      const regraDivId = (regra.divisaoId || '').trim().toLowerCase();
      const regraDivNome = normalizarTexto(regra.divisaoNome || '');

      const ehDivisaoEscolhida =
        (regraDivId && (itDivId === regraDivId || itDivId.includes(regraDivId) || regraDivId.includes(itDivId))) ||
        (regraDivNome && (itDivNome === regraDivNome || itDivNome.includes(regraDivNome) || regraDivNome.includes(itDivNome))) ||
        (!it.divisaoId && !it.divisaoNome && (regraDivId.includes('1') || regraDivNome.includes('geral')));

      if (!ehDivisaoEscolhida) {
        ignorarPorDuplicidade = true;
      }
    }

    if (ignorarPorDuplicidade) {
      // Esta duplicidade não envia caixa para a matriz conforme configuração do usuário
      continue;
    }

    unidadesComDiarioSet.add(normChave);

    const chave = gerarChaveConciliacao(dataIso, it.unidadeNome);
    const existente = faturamentosPorDiaMap.get(chave);
    if (existente) {
      existente.valorTotal += valorTot;
      existente.valorDinheiro += Number(it.valorDinheiro) || 0;
      existente.valorPix += Number(it.valorPix) || 0;
      existente.valorDebito += Number(it.valorDebito) || 0;
      existente.valorCredito += Number(it.valorCredito) || 0;
      existente.valorOutros += Number(it.valorOutros) || 0;
      if (!existente.divisaoNome && divNome) {
        existente.divisaoNome = divNome;
        existente.divisaoId = divId;
      }
    } else {
      faturamentosPorDiaMap.set(chave, {
        data: dataIso,
        unidadeNome: canonico || it.unidadeNome,
        unidadeCanonico: canonico,
        divisaoId: divId || undefined,
        divisaoNome: divNome || undefined,
        valorTotal: valorTot,
        valorDinheiro: Number(it.valorDinheiro) || 0,
        valorPix: Number(it.valorPix) || 0,
        valorDebito: Number(it.valorDebito) || 0,
        valorCredito: Number(it.valorCredito) || 0,
        valorOutros: Number(it.valorOutros) || 0,
      });
    }
  }

  // 3. Processa e consolida faturamentos mensais para unidades de /app/financeiro/faturamento/unidades
  const faturamentoMensalPorUnidadeMap = new Map<
    string,
    {
      unidadeNome: string;
      unidadeCanonico: string;
      divisaoId?: string;
      divisaoNome?: string;
      valorTotal: number;
      valorDinheiro: number;
      valorPix: number;
      valorDebito: number;
      valorCredito: number;
      valorOutros: number;
    }
  >();

  for (const it of faturamentoMensalItens || []) {
    if (!it?.unidadeNome) continue;
    const valorTot = Number(it.valorTotal) || 0;
    if (valorTot <= 0) continue;

    if (competenciaFiltro && /^\d{4}-\d{2}$/.test(competenciaFiltro)) {
      const [aStr, mStr] = competenciaFiltro.split('-');
      const anoComp = parseInt(aStr, 10);
      const mesComp = parseInt(mStr, 10);
      if (it.ano && it.ano !== anoComp) continue;
      if (it.mes && it.mes !== mesComp) continue;
    }

    const canonico = obterNomeCanonicoUnidade(it.unidadeNome);
    const normChave = normalizarTexto(canonico || it.unidadeNome);

    if (configUnidades?.[normChave]?.temFaturamento === false) {
      continue;
    }

    // Registra a divisão observada
    const divId = (it.divisaoId || '').trim();
    const divNome = (it.divisaoNome || '').trim();
    if (divId || divNome) {
      let divMap = divisoesObservadasPorUnidade.get(normChave);
      if (!divMap) {
        divMap = new Map();
        divisoesObservadasPorUnidade.set(normChave, divMap);
      }
      const ch = divId || normalizarTexto(divNome);
      const ex = divMap.get(ch);
      if (ex) {
        ex.total += valorTot;
      } else {
        divMap.set(ch, { id: divId || ch, nome: divNome || divId, total: valorTot });
      }
    }

    // Regra de Duplicidades
    const regra = encontrarRegraDuplicidade(regrasDuplicidades, it.unidadeNome, canonico);
    let ignorarPorDuplicidade = false;

    if (regra && regra.modoEnvio === 'apenas_divisao') {
      const itDivId = divId.toLowerCase();
      const itDivNome = normalizarTexto(divNome);
      const regraDivId = (regra.divisaoId || '').trim().toLowerCase();
      const regraDivNome = normalizarTexto(regra.divisaoNome || '');

      const ehDivisaoEscolhida =
        (regraDivId && (itDivId === regraDivId || itDivId.includes(regraDivId) || regraDivId.includes(itDivId))) ||
        (regraDivNome && (itDivNome === regraDivNome || itDivNome.includes(regraDivNome) || regraDivNome.includes(itDivNome))) ||
        (!it.divisaoId && !it.divisaoNome && (regraDivId.includes('1') || regraDivNome.includes('geral')));

      if (!ehDivisaoEscolhida) {
        ignorarPorDuplicidade = true;
      }
    }

    if (ignorarPorDuplicidade) {
      continue;
    }

    const ex = faturamentoMensalPorUnidadeMap.get(normChave);
    if (ex) {
      ex.valorTotal += valorTot;
      ex.valorDinheiro += Number(it.valorDinheiro) || 0;
      ex.valorPix += Number(it.valorPix) || 0;
      ex.valorDebito += Number(it.valorDebito) || 0;
      ex.valorCredito += Number(it.valorCredito) || 0;
      ex.valorOutros += Number(it.valorOutros) || 0;
    } else {
      faturamentoMensalPorUnidadeMap.set(normChave, {
        unidadeNome: canonico || it.unidadeNome,
        unidadeCanonico: canonico,
        divisaoId: divId || undefined,
        divisaoNome: divNome || undefined,
        valorTotal: valorTot,
        valorDinheiro: Number(it.valorDinheiro) || 0,
        valorPix: Number(it.valorPix) || 0,
        valorDebito: Number(it.valorDebito) || 0,
        valorCredito: Number(it.valorCredito) || 0,
        valorOutros: Number(it.valorOutros) || 0,
      });
    }
  }

  // 4. Constrói o resumo e conciliação por unidade
  const unidadesMap = new Map<string, ResumoCaixasUnidade>();

  // 4.1 Processa unidades que possuem faturamento diário detalhado
  for (const [chave, faturamento] of faturamentosPorDiaMap.entries()) {
    const caixaExistente = caixasMap.get(chave);
    const pendenteCorrespondente = pendentesMap.get(chave);
    const dataLimite = calcularDataLimiteEnvio(faturamento.data);
    const { diasEmAtraso, status: statusCalculado } = calcularDiasAtraso(dataLimite, dataHojeIso);

    let statusFinal: CaixaDevidoItem['status'];
    if (caixaExistente) {
      statusFinal = 'enviado';
    } else if (pendenteCorrespondente) {
      statusFinal =
        pendenteCorrespondente.statusEnvio === 'nao_recebido'
          ? 'nao_recebido'
          : 'em_conferencia';
    } else {
      statusFinal = statusCalculado === 'em_atraso' ? 'em_atraso' : 'no_prazo';
    }

    const itemConciliado: CaixaDevidoItem = {
      dataFaturamento: faturamento.data,
      unidadeNome: faturamento.unidadeNome,
      unidadeCanonico: faturamento.unidadeCanonico,
      divisaoId: faturamento.divisaoId,
      divisaoNome: faturamento.divisaoNome,
      valorFaturadoTotal: faturamento.valorTotal,
      valorDinheiro: faturamento.valorDinheiro,
      valorPix: faturamento.valorPix,
      valorDebito: faturamento.valorDebito,
      valorCredito: faturamento.valorCredito,
      valorOutros: faturamento.valorOutros,
      dataLimiteEnvio: dataLimite,
      diasEmAtraso: statusFinal === 'em_atraso' ? diasEmAtraso : 0,
      status: statusFinal,
      statusPendenteAmostras: !caixaExistente ? pendenteCorrespondente?.statusEnvio : undefined,
      pendenteCaixaId: !caixaExistente ? pendenteCorrespondente?.id : undefined,
      caixaRegistradoId: caixaExistente?.id,
      dataRecebimentoCaixa: caixaExistente?.dataRecebimento,
    };

    const normUnidade = normalizarTexto(faturamento.unidadeCanonico);
    let resumoUnidade = unidadesMap.get(normUnidade);
    if (!resumoUnidade) {
      const regraAtiva = encontrarRegraDuplicidade(regrasDuplicidades, faturamento.unidadeNome, faturamento.unidadeCanonico);
      const cfgU = configUnidades?.[normUnidade];
      const divMap = divisoesObservadasPorUnidade.get(normUnidade);

      const divisoesLista: DivisaoOpcaoDuplicidade[] = [];
      if (cfgU && cfgU.qtdDivisoes && cfgU.qtdDivisoes > 1 && Array.isArray(cfgU.divisoes)) {
        cfgU.divisoes.forEach((d, idx) => {
          divisoesLista.push({
            id: d.id || `div_${idx + 1}`,
            nome: d.nome || (idx === 0 ? 'Geral / Base' : `Atendente ${idx}`),
          });
        });
      } else if (divMap && divMap.size > 1) {
        divisoesLista.push(...Array.from(divMap.values()));
      }

      resumoUnidade = {
        unidadeNome: faturamento.unidadeNome,
        unidadeCanonico: faturamento.unidadeCanonico,
        totalDiasFaturados: 0,
        totalCaixasEnviados: 0,
        totalCaixasDevendo: 0,
        totalCaixasNoPrazo: 0,
        totalCaixasEmConferencia: 0,
        totalCaixasNaoRecebidos: 0,
        valorTotalFaturadoSemCaixa: 0,
        valorTotalDinheiroSemCaixa: 0,
        maiorAtrasoDias: 0,
        statusGeral: 'em_dia',
        diasDevidos: [],
        todosOsDias: [],
        temDuplicidades: divisoesLista.length > 1,
        duplicidadesIdentificadas: divisoesLista.length > 1 ? divisoesLista : undefined,
        duplicidadeConfigurada: regraAtiva,
      };
      unidadesMap.set(normUnidade, resumoUnidade);
    }

    resumoUnidade.totalDiasFaturados += 1;
    resumoUnidade.todosOsDias.push(itemConciliado);

    if (statusFinal === 'enviado') {
      resumoUnidade.totalCaixasEnviados += 1;
    } else if (statusFinal === 'em_conferencia') {
      resumoUnidade.totalCaixasEmConferencia = (resumoUnidade.totalCaixasEmConferencia || 0) + 1;
    } else if (statusFinal === 'nao_recebido') {
      resumoUnidade.totalCaixasNaoRecebidos = (resumoUnidade.totalCaixasNaoRecebidos || 0) + 1;
    } else if (statusFinal === 'em_atraso') {
      resumoUnidade.totalCaixasDevendo += 1;
      resumoUnidade.valorTotalFaturadoSemCaixa += faturamento.valorTotal;
      resumoUnidade.valorTotalDinheiroSemCaixa += faturamento.valorDinheiro;
      resumoUnidade.diasDevidos.push(itemConciliado);
      if (itemConciliado.diasEmAtraso > resumoUnidade.maiorAtrasoDias) {
        resumoUnidade.maiorAtrasoDias = itemConciliado.diasEmAtraso;
      }
    } else {
      resumoUnidade.totalCaixasNoPrazo += 1;
    }
  }

  // 4.2 Processa unidades com faturamento em /app/financeiro/faturamento/unidades sem diário detalhado
  for (const [normUnidade, fatMensal] of faturamentoMensalPorUnidadeMap.entries()) {
    if (unidadesMap.has(normUnidade)) {
      continue;
    }

    const regraAtiva = encontrarRegraDuplicidade(regrasDuplicidades, fatMensal.unidadeNome, fatMensal.unidadeCanonico);
    const cfgU = configUnidades?.[normUnidade];
    const divMap = divisoesObservadasPorUnidade.get(normUnidade);

    const divisoesLista: DivisaoOpcaoDuplicidade[] = [];
    if (cfgU && cfgU.qtdDivisoes && cfgU.qtdDivisoes > 1 && Array.isArray(cfgU.divisoes)) {
      cfgU.divisoes.forEach((d, idx) => {
        divisoesLista.push({
          id: d.id || `div_${idx + 1}`,
          nome: d.nome || (idx === 0 ? 'Geral / Base' : `Atendente ${idx}`),
        });
      });
    } else if (divMap && divMap.size > 1) {
      divisoesLista.push(...Array.from(divMap.values()));
    }

    const caixasNoMes = caixasPorUnidadeNoMesMap.get(normUnidade) || [];
    const qtdCaixasEnviados = caixasNoMes.length;
    const pendentesNoMes = pendentesPorUnidadeNoMesMap.get(normUnidade) || [];

    let anoCompetencia = new Date().getFullYear();
    let mesCompetencia = new Date().getMonth() + 1;
    if (competenciaFiltro && /^\d{4}-\d{2}$/.test(competenciaFiltro)) {
      const [a, m] = competenciaFiltro.split('-').map(Number);
      anoCompetencia = a;
      mesCompetencia = m;
    }
    const ultimoDiaDoMes = new Date(anoCompetencia, mesCompetencia, 0).getDate();
    const dataFimMesIso = `${anoCompetencia}-${String(mesCompetencia).padStart(2, '0')}-${String(ultimoDiaDoMes).padStart(2, '0')}`;
    const dataRefFaturamento = dataFimMesIso <= dataHojeIso ? dataFimMesIso : dataHojeIso;

    const dataLimite = calcularDataLimiteEnvio(dataRefFaturamento);
    const { diasEmAtraso, status: statusCalculado } = calcularDiasAtraso(dataLimite, dataHojeIso);

    const resumoUnidade: ResumoCaixasUnidade = {
      unidadeNome: fatMensal.unidadeNome,
      unidadeCanonico: fatMensal.unidadeCanonico,
      totalDiasFaturados: qtdCaixasEnviados > 0 ? qtdCaixasEnviados : 1,
      totalCaixasEnviados: qtdCaixasEnviados,
      totalCaixasDevendo: 0,
      totalCaixasNoPrazo: 0,
      totalCaixasEmConferencia: 0,
      totalCaixasNaoRecebidos: 0,
      valorTotalFaturadoSemCaixa: 0,
      valorTotalDinheiroSemCaixa: 0,
      maiorAtrasoDias: 0,
      statusGeral: 'em_dia',
      diasDevidos: [],
      todosOsDias: [],
      temDuplicidades: divisoesLista.length > 1,
      duplicidadesIdentificadas: divisoesLista.length > 1 ? divisoesLista : undefined,
      duplicidadeConfigurada: regraAtiva,
    };

    if (qtdCaixasEnviados > 0) {
      // Unidade com faturamento no mês e caixas já entregues à matriz -> Em dia!
      resumoUnidade.statusGeral = 'em_dia';
      caixasNoMes.forEach((cx) => {
        resumoUnidade.todosOsDias.push({
          dataFaturamento: cx.dataCaixa || dataRefFaturamento,
          unidadeNome: fatMensal.unidadeNome,
          unidadeCanonico: fatMensal.unidadeCanonico,
          valorFaturadoTotal: fatMensal.valorTotal,
          valorDinheiro: Number(cx.valorDinheiro) || 0,
          valorPix: Number(cx.valorPix) || 0,
          valorDebito: Number(cx.valorDebito) || 0,
          valorCredito: Number(cx.valorCredito) || 0,
          valorOutros: Number(cx.valorOutros) || 0,
          dataLimiteEnvio: dataLimite,
          diasEmAtraso: 0,
          status: 'enviado',
          caixaRegistradoId: cx.id,
          dataRecebimentoCaixa: cx.dataRecebimento,
        });
      });
    } else if (pendentesNoMes.length > 0) {
      const melhorPendente = [...pendentesNoMes].sort(
        (a, b) => prioridadeStatusPendente(b.statusEnvio) - prioridadeStatusPendente(a.statusEnvio)
      )[0];
      const ehNaoRecebido = melhorPendente.statusEnvio === 'nao_recebido';

      resumoUnidade.statusGeral = ehNaoRecebido ? 'atencao' : 'em_dia';
      if (ehNaoRecebido) {
        resumoUnidade.totalCaixasNaoRecebidos = 1;
      } else {
        resumoUnidade.totalCaixasEmConferencia = 1;
      }

      resumoUnidade.todosOsDias.push({
        dataFaturamento: dataRefFaturamento,
        unidadeNome: fatMensal.unidadeNome,
        unidadeCanonico: fatMensal.unidadeCanonico,
        divisaoId: fatMensal.divisaoId,
        divisaoNome: fatMensal.divisaoNome,
        valorFaturadoTotal: fatMensal.valorTotal,
        valorDinheiro: fatMensal.valorDinheiro,
        valorPix: fatMensal.valorPix,
        valorDebito: fatMensal.valorDebito,
        valorCredito: fatMensal.valorCredito,
        valorOutros: fatMensal.valorOutros,
        dataLimiteEnvio: dataLimite,
        diasEmAtraso: 0,
        status: ehNaoRecebido ? 'nao_recebido' : 'em_conferencia',
        statusPendenteAmostras: melhorPendente.statusEnvio,
        pendenteCaixaId: melhorPendente.id,
      });
    } else {
      // Unidade faturou em /app/financeiro/faturamento/unidades, mas NÃO enviou caixa à matriz
      const ehAtrasado = statusCalculado === 'em_atraso';
      const statusFinal: 'enviado' | 'no_prazo' | 'em_atraso' = ehAtrasado ? 'em_atraso' : 'no_prazo';

      const itemDevido: CaixaDevidoItem = {
        dataFaturamento: dataRefFaturamento,
        unidadeNome: fatMensal.unidadeNome,
        unidadeCanonico: fatMensal.unidadeCanonico,
        divisaoId: fatMensal.divisaoId,
        divisaoNome: fatMensal.divisaoNome,
        valorFaturadoTotal: fatMensal.valorTotal,
        valorDinheiro: fatMensal.valorDinheiro,
        valorPix: fatMensal.valorPix,
        valorDebito: fatMensal.valorDebito,
        valorCredito: fatMensal.valorCredito,
        valorOutros: fatMensal.valorOutros,
        dataLimiteEnvio: dataLimite,
        diasEmAtraso: ehAtrasado ? (diasEmAtraso > 0 ? diasEmAtraso : 1) : 0,
        status: statusFinal,
      };

      resumoUnidade.todosOsDias.push(itemDevido);

      // Toda unidade com faturamento registrado no mês que não entregou caixas à matriz falta mandar seus caixas
      resumoUnidade.totalCaixasDevendo = 1;
      resumoUnidade.valorTotalFaturadoSemCaixa = fatMensal.valorTotal;
      resumoUnidade.valorTotalDinheiroSemCaixa = fatMensal.valorDinheiro;
      resumoUnidade.diasDevidos.push(itemDevido);

      if (ehAtrasado) {
        resumoUnidade.maiorAtrasoDias = itemDevido.diasEmAtraso;
        resumoUnidade.statusGeral = resumoUnidade.maiorAtrasoDias >= 3 ? 'critico' : 'atencao';
      } else {
        resumoUnidade.totalCaixasNoPrazo = 1;
        resumoUnidade.maiorAtrasoDias = 0;
        resumoUnidade.statusGeral = 'atencao';
      }
    }

    unidadesMap.set(normUnidade, resumoUnidade);
  }

  // 5. Conclui indicadores individuais por unidade
  const listaUnidades: ResumoCaixasUnidade[] = Array.from(unidadesMap.values()).map((u) => {
    u.diasDevidos.sort((a, b) => a.dataFaturamento.localeCompare(b.dataFaturamento));
    u.todosOsDias.sort((a, b) => b.dataFaturamento.localeCompare(a.dataFaturamento));

    if (u.totalCaixasDevendo === 0) {
      u.statusGeral = 'em_dia';
    } else if (u.maiorAtrasoDias >= 3 || u.totalCaixasDevendo >= 3) {
      u.statusGeral = 'critico';
    } else {
      u.statusGeral = 'atencao';
    }

    return u;
  });

  // Ordenação: unidades que faltam mandar caixas (com mais atrasos) aparecem primeiro, seguidas pelas que estão em dia
  listaUnidades.sort((a, b) => {
    if (b.totalCaixasDevendo !== a.totalCaixasDevendo) {
      return b.totalCaixasDevendo - a.totalCaixasDevendo;
    }
    if (b.maiorAtrasoDias !== a.maiorAtrasoDias) {
      return b.maiorAtrasoDias - a.maiorAtrasoDias;
    }
    return a.unidadeNome.localeCompare(b.unidadeNome, 'pt-BR');
  });

  // 6. Consolida totais gerais
  let totalGeralCaixasDevendo = 0;
  let totalGeralCaixasEnviados = 0;
  let totalGeralCaixasEmConferencia = 0;
  let totalUnidadesComAtraso = 0;
  let valorGeralRetidoSemEnvio = 0;
  let valorGeralDinheiroSemEnvio = 0;
  let maiorAtrasoDiasGeral = 0;
  let unidadeMaiorAtraso: string | null = null;

  for (const u of listaUnidades) {
    totalGeralCaixasDevendo += u.totalCaixasDevendo;
    totalGeralCaixasEnviados += u.totalCaixasEnviados;
    totalGeralCaixasEmConferencia += u.totalCaixasEmConferencia || 0;
    if (u.totalCaixasDevendo > 0) {
      totalUnidadesComAtraso += 1;
      valorGeralRetidoSemEnvio += u.valorTotalFaturadoSemCaixa;
      valorGeralDinheiroSemEnvio += u.valorTotalDinheiroSemCaixa;
      if (u.maiorAtrasoDias > maiorAtrasoDiasGeral) {
        maiorAtrasoDiasGeral = u.maiorAtrasoDias;
        unidadeMaiorAtraso = u.unidadeNome;
      }
    }
  }

  // Detecta todas as unidades com duplicidades disponíveis
  const unidadesComDuplicidades = detectarUnidadesComDuplicidades(
    faturamentoItens,
    configUnidades,
    regrasDuplicidades,
    faturamentoMensalItens
  );

  return {
    competencia: competenciaFiltro || 'Todos',
    totalGeralCaixasDevendo,
    totalGeralCaixasEnviados,
    totalGeralCaixasEmConferencia,
    totalUnidadesComAtraso,
    valorGeralRetidoSemEnvio,
    valorGeralDinheiroSemEnvio,
    unidadeMaiorAtraso,
    maiorAtrasoDiasGeral,
    unidades: listaUnidades,
    unidadesComDuplicidades,
  };
};
