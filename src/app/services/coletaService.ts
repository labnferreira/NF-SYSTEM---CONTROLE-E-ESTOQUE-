import {
  ColetaAtendimento,
  ColetaAmostraItem,
  ConfiguracaoColetaParametros,
  DecisaoNaoColetadoRecebimento,
  FiltrosColeta,
  NovoAtendimentoColetaInput,
  RegraEtiquetaColeta,
  SituacaoColetaOrigem,
  StatusColeta,
  TipoOrigemEtiquetaColeta,
} from '../types/coleta';
import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { listarUsuariosEquipe } from '../utils/equipeApi';
import { amostrasCreateBatch, amostrasDeleteSample, amostrasListEvents, amostrasListUnits } from '../utils/amostrasApi';
import { buildAuthHeaders } from '../utils/requestAuth';
import { getSession } from '../utils/session';

export interface AnaliseEtiquetaColeta {
  codigoBarras: string;
  tipoOrigem: TipoOrigemEtiquetaColeta;
  comandaExtraida?: string;
  codigoTipoExame?: string;
  regraId?: string;
  regraNome?: string;
}

export interface AnaliseLoteEtiquetasColeta {
  itensAnalisados: AnaliseEtiquetaColeta[];
  qtdLocais: number;
  qtdTerceirizados: number;
  qtdOutros: number;
  comandasLocaisDetectadas: string[];
  comandaAutomatica?: string;
  conflitoComandasLocais: boolean;
  somenteTerceirizados: boolean;
  exigeComandaManual: boolean;
}

export const CONFIGURACAO_COLETA_PADRAO: ConfiguracaoColetaParametros = {
  versao: 1,
  regras: [
    {
      id: 'local',
      nome: 'Exame Local',
      tipoOrigem: 'local',
      ativo: true,
      quantidadeCaracteres: 8,
      prefixosPermitidos: [],
      apenasNumeros: true,
      extrairComandaAutomatica: true,
    },
    {
      id: 'terceirizado',
      nome: 'Exame Terceirizado',
      tipoOrigem: 'terceirizado',
      ativo: true,
      quantidadeCaracteres: 12,
      prefixosPermitidos: [],
      apenasNumeros: true,
      extrairComandaAutomatica: false,
    },
  ],
};

const COLETA_CONFIG_STORAGE_KEY = 'labstock.coleta.config.v1';
const SUPABASE_COLETA_CONFIG_KV_KEY = 'global:rastreabilidade:coleta_config';
const SERVER_COLETA_CONFIG_URL = `https://${projectId}.supabase.co/functions/v1/server/coleta/config`;
export const COLETA_CONFIG_UPDATED_EVENT = 'labstock:coleta:config:updated';

let memoriaConfiguracaoColeta: ConfiguracaoColetaParametros | null = null;
let syncConfiguracaoEmAndamento: Promise<ConfiguracaoColetaParametros> | null = null;

export const normalizarConfiguracaoColeta = (
  raw?: Partial<ConfiguracaoColetaParametros> | null
): ConfiguracaoColetaParametros => {
  const regrasBrutas = Array.isArray(raw?.regras) ? raw.regras : [];
  const regrasNormalizadas: RegraEtiquetaColeta[] = regrasBrutas
    .filter((r): r is RegraEtiquetaColeta => Boolean(r && typeof r === 'object'))
    .map((r, idx) => {
      const tipoOrigem: Exclude<TipoOrigemEtiquetaColeta, 'outro'> =
        r.tipoOrigem === 'terceirizado' ? 'terceirizado' : 'local';
      const qtdRaw = Number(r.quantidadeCaracteres);
      const quantidadeCaracteres = Number.isFinite(qtdRaw)
        ? Math.max(1, Math.min(64, Math.floor(qtdRaw)))
        : tipoOrigem === 'terceirizado'
        ? 12
        : 8;
      const apenasNumeros = r.apenasNumeros !== false;
      const prefixosRaw = Array.isArray(r.prefixosPermitidos) ? r.prefixosPermitidos : [];
      const vistosPrefixos = new Set<string>();
      const prefixosPermitidos: string[] = [];
      for (const p of prefixosRaw) {
        const limpo = String(p || '').trim();
        if (!limpo) continue;
        const chave = apenasNumeros ? limpo : limpo.toUpperCase();
        if (!vistosPrefixos.has(chave)) {
          vistosPrefixos.add(chave);
          prefixosPermitidos.push(apenasNumeros ? limpo : chave);
        }
      }

      return {
        id: String(r.id || `${tipoOrigem}-${idx + 1}`).trim(),
        nome:
          String(r.nome || '').trim() ||
          (tipoOrigem === 'terceirizado' ? 'Exame Terceirizado' : 'Exame Local'),
        tipoOrigem,
        ativo: r.ativo !== false,
        quantidadeCaracteres,
        prefixosPermitidos,
        apenasNumeros,
        extrairComandaAutomatica:
          typeof r.extrairComandaAutomatica === 'boolean'
            ? r.extrairComandaAutomatica
            : tipoOrigem === 'local',
      };
    });

  return {
    versao: Number(raw?.versao) || 1,
    regras:
      regrasNormalizadas.length > 0
        ? regrasNormalizadas
        : CONFIGURACAO_COLETA_PADRAO.regras.map((r) => ({
            ...r,
            prefixosPermitidos: [...r.prefixosPermitidos],
          })),
    atualizadoEm: raw?.atualizadoEm ? String(raw.atualizadoEm) : undefined,
    atualizadoPor: raw?.atualizadoPor ? String(raw.atualizadoPor) : undefined,
  };
};

export const validarConfiguracaoColeta = (
  config: ConfiguracaoColetaParametros
): string | null => {
  const norm = normalizarConfiguracaoColeta(config);
  const ativas = norm.regras.filter((r) => r.ativo);
  if (ativas.length === 0) {
    return 'Mantenha pelo menos uma regra de etiqueta ativa.';
  }
  for (const r of norm.regras) {
    if (!Number.isInteger(r.quantidadeCaracteres) || r.quantidadeCaracteres < 1 || r.quantidadeCaracteres > 64) {
      return `A regra "${r.nome}" deve ter entre 1 e 64 caracteres.`;
    }
    for (const p of r.prefixosPermitidos) {
      if (p.length > r.quantidadeCaracteres) {
        return `O prefixo "${p}" da regra "${r.nome}" não pode ser maior que ${r.quantidadeCaracteres} caracteres.`;
      }
      if (r.apenasNumeros && !/^\d+$/.test(p)) {
        return `O prefixo "${p}" da regra "${r.nome}" deve conter apenas dígitos numéricos.`;
      }
    }
  }
  return null;
};

export const obterConfiguracaoColeta = (): ConfiguracaoColetaParametros => {
  if (memoriaConfiguracaoColeta) return memoriaConfiguracaoColeta;
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(COLETA_CONFIG_STORAGE_KEY);
      if (raw) {
        const parsed = normalizarConfiguracaoColeta(JSON.parse(raw));
        memoriaConfiguracaoColeta = parsed;
        return parsed;
      }
    } catch {
      // ignora erro de parse/storage
    }
  }
  return normalizarConfiguracaoColeta(CONFIGURACAO_COLETA_PADRAO);
};

export const definirConfiguracaoColetaLocal = (
  config: ConfiguracaoColetaParametros,
  notificar = true
): ConfiguracaoColetaParametros => {
  const norm = normalizarConfiguracaoColeta(config);
  memoriaConfiguracaoColeta = norm;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(COLETA_CONFIG_STORAGE_KEY, JSON.stringify(norm));
    } catch {
      // ignora limite de storage
    }
    if (notificar) {
      window.dispatchEvent(new CustomEvent(COLETA_CONFIG_UPDATED_EVENT, { detail: norm }));
    }
  }
  return norm;
};

export const limparConfiguracaoColetaLocal = (): void => {
  memoriaConfiguracaoColeta = null;
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(COLETA_CONFIG_STORAGE_KEY);
    } catch {
      // ignora
    }
    window.dispatchEvent(
      new CustomEvent(COLETA_CONFIG_UPDATED_EVENT, {
        detail: normalizarConfiguracaoColeta(CONFIGURACAO_COLETA_PADRAO),
      })
    );
  }
};

const isConfiguracaoPadraoSemPrefixos = (config: ConfiguracaoColetaParametros): boolean => {
  const ativas = config.regras.filter((r) => r.ativo);
  if (ativas.length !== 2) return false;
  const local = ativas.find((r) => r.tipoOrigem === 'local');
  const terc = ativas.find((r) => r.tipoOrigem === 'terceirizado');
  return Boolean(
    local &&
      terc &&
      local.quantidadeCaracteres === 8 &&
      local.apenasNumeros &&
      local.prefixosPermitidos.length === 0 &&
      terc.quantidadeCaracteres === 12 &&
      terc.apenasNumeros &&
      terc.prefixosPermitidos.length === 0
  );
};

export const descreverPadraoColeta = (
  configParam?: ConfiguracaoColetaParametros
): string => {
  const cfg = configParam ? normalizarConfiguracaoColeta(configParam) : obterConfiguracaoColeta();
  if (isConfiguracaoPadraoSemPrefixos(cfg)) {
    return 'local: 8 dígitos | terceirizado: 12 dígitos';
  }
  const ativas = cfg.regras.filter((r) => r.ativo);
  return ativas
    .map((r) => {
      const unidadeLabel = r.apenasNumeros ? 'dígitos' : 'caracteres';
      const prefixosTexto =
        r.prefixosPermitidos.length > 0
          ? ` [início: ${r.prefixosPermitidos.join(', ')}]`
          : '';
      return `${r.nome}: ${r.quantidadeCaracteres} ${unidadeLabel}${prefixosTexto}`;
    })
    .join(' | ');
};

export const formatarMensagemCodigoForaPadrao = (
  codigosInvalidos: string[],
  configParam?: ConfiguracaoColetaParametros
): string => {
  const descricao = descreverPadraoColeta(configParam);
  return `Código fora do padrão (${descricao}). Bipe novamente: ${codigosInvalidos.join(', ')}`;
};

const encontrarMelhorRegraEtiqueta = (
  limpo: string,
  config: ConfiguracaoColetaParametros
): RegraEtiquetaColeta | undefined => {
  if (!limpo) return undefined;
  let melhorRegra: RegraEtiquetaColeta | undefined;
  let melhorScore = -1;

  for (const regra of config.regras) {
    if (!regra.ativo) continue;
    if (limpo.length !== regra.quantidadeCaracteres) continue;
    if (regra.apenasNumeros && !/^\d+$/.test(limpo)) continue;

    if (regra.prefixosPermitidos.length === 0) {
      if (melhorScore < 0) {
        melhorRegra = regra;
        melhorScore = 0;
      }
      continue;
    }

    let maiorPrefixoMatch = -1;
    for (const prefixo of regra.prefixosPermitidos) {
      const match = regra.apenasNumeros
        ? limpo.startsWith(prefixo)
        : limpo.toUpperCase().startsWith(prefixo.toUpperCase());
      if (match && prefixo.length > maiorPrefixoMatch) {
        maiorPrefixoMatch = prefixo.length;
      }
    }

    if (maiorPrefixoMatch >= 0) {
      const score = 1 + maiorPrefixoMatch;
      if (score > melhorScore) {
        melhorScore = score;
        melhorRegra = regra;
      }
    }
  }

  return melhorRegra;
};

/**
 * Padrão de etiquetas em /coleta e /app/amostras (configurável em /app/coleta):
 * - Padrão inicial: 8 dígitos numéricos (Exame Local -> 6 primeiros = nº da comanda, 2 últimos = tipo de exame)
 *   e 12 dígitos numéricos (Exame Terceirizado), podendo restringir prefixos iniciais por categoria.
 */
export const analisarEtiquetaColeta = (
  codigoBarras: string,
  configParam?: ConfiguracaoColetaParametros
): AnaliseEtiquetaColeta => {
  const limpo = String(codigoBarras || '').trim();
  const cfg = configParam ? normalizarConfiguracaoColeta(configParam) : obterConfiguracaoColeta();
  const regra = encontrarMelhorRegraEtiqueta(limpo, cfg);

  if (!regra) {
    return {
      codigoBarras: limpo,
      tipoOrigem: 'outro',
    };
  }

  const extrairComanda =
    Boolean(regra.extrairComandaAutomatica) &&
    regra.tipoOrigem === 'local' &&
    limpo.length >= 3;

  return {
    codigoBarras: limpo,
    tipoOrigem: regra.tipoOrigem,
    comandaExtraida: extrairComanda ? limpo.slice(0, limpo.length - 2) : undefined,
    codigoTipoExame: extrairComanda ? limpo.slice(-2) : undefined,
    regraId: regra.id,
    regraNome: regra.nome,
  };
};

export const validarCodigoEtiquetaColeta = (
  codigoBarras: string,
  configParam?: ConfiguracaoColetaParametros
): { valido: boolean; analise: AnaliseEtiquetaColeta } => {
  const analise = analisarEtiquetaColeta(codigoBarras, configParam);
  return {
    valido: analise.tipoOrigem !== 'outro',
    analise,
  };
};

export const obterInfoEtiquetaAmostra = (
  amostra: Pick<ColetaAmostraItem, 'codigoBarrasEtiqueta' | 'tipoOrigem' | 'codigoTipoExame'>,
  configParam?: ConfiguracaoColetaParametros
): AnaliseEtiquetaColeta => {
  const analise = analisarEtiquetaColeta(amostra.codigoBarrasEtiqueta, configParam);
  return {
    codigoBarras: analise.codigoBarras,
    tipoOrigem: amostra.tipoOrigem || analise.tipoOrigem,
    comandaExtraida: analise.comandaExtraida,
    codigoTipoExame: amostra.codigoTipoExame || analise.codigoTipoExame,
    regraId: analise.regraId,
    regraNome: analise.regraNome,
  };
};

export const analisarLoteEtiquetasColeta = (
  codigosBarras: string[],
  configParam?: ConfiguracaoColetaParametros
): AnaliseLoteEtiquetasColeta => {
  const unicos = Array.from(
    new Set((codigosBarras || []).map((c) => String(c || '').trim()).filter(Boolean))
  );
  const cfg = configParam ? normalizarConfiguracaoColeta(configParam) : obterConfiguracaoColeta();
  const itensAnalisados = unicos.map((c) => analisarEtiquetaColeta(c, cfg));
  const qtdLocais = itensAnalisados.filter((i) => i.tipoOrigem === 'local').length;
  const qtdTerceirizados = itensAnalisados.filter((i) => i.tipoOrigem === 'terceirizado').length;
  const qtdOutros = itensAnalisados.filter((i) => i.tipoOrigem === 'outro').length;

  const comandasLocaisDetectadas = Array.from(
    new Set(
      itensAnalisados
        .filter((i) => i.tipoOrigem === 'local' && i.comandaExtraida)
        .map((i) => i.comandaExtraida as string)
    )
  );

  const conflitoComandasLocais = comandasLocaisDetectadas.length > 1;
  const comandaAutomatica =
    comandasLocaisDetectadas.length === 1 ? comandasLocaisDetectadas[0] : undefined;
  const somenteTerceirizados = qtdTerceirizados > 0 && qtdLocais === 0 && qtdOutros === 0;
  const exigeComandaManual = comandasLocaisDetectadas.length === 0;

  return {
    itensAnalisados,
    qtdLocais,
    qtdTerceirizados,
    qtdOutros,
    comandasLocaisDetectadas,
    comandaAutomatica,
    conflitoComandasLocais,
    somenteTerceirizados,
    exigeComandaManual,
  };
};

const STORAGE_KEY = 'labstock.coletas.v2';
const EQUIPE_CACHE_KEY = 'labstock.equipe.usuarios.cache';
const SUPABASE_KV_URL = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;
const SUPABASE_COLETAS_KEY = 'global:rastreabilidade:coletas_v2';
const SUPABASE_COLETAS_EXCLUIDAS_KEY = 'global:rastreabilidade:coletas_excluidas_v1';
const SUPABASE_COLETA_ITEM_PREFIX = 'coleta:item:';
const EXCLUIDAS_STORAGE_KEY = 'labstock.coletas.excluidas.v1';

const isTestEnv = () => {
  try {
    return Boolean((import.meta as any)?.env?.VITEST || (globalThis as any)?.process?.env?.VITEST);
  } catch {
    return false;
  }
};

export const isAmostraMarcadaNaoColetada = (
  amostra: Pick<ColetaAmostraItem, 'situacaoColeta' | 'statusItem'>
): boolean => {
  return amostra.situacaoColeta === 'nao_coletado' || amostra.statusItem === 'nao_coletado';
};

export const extrairCodigosBarrasTexto = (entrada: string | string[]): string[] => {
  const brutos = Array.isArray(entrada)
    ? entrada
    : String(entrada || '').split(/[\r\n,;\s]+/g);
  const vistos = new Set<string>();
  const resultado: string[] = [];
  for (const item of brutos) {
    const limpo = String(item || '').trim();
    if (!limpo) continue;
    const chave = limpo.toLowerCase();
    if (!vistos.has(chave)) {
      vistos.add(chave);
      resultado.push(limpo);
    }
  }
  return resultado;
};

export const extrairSequenciaCodigosBarrasTexto = (entrada: string | string[]): string[] => {
  const brutos = Array.isArray(entrada)
    ? entrada
    : String(entrada || '').split(/[\r\n,;\s]+/g);
  const resultado: string[] = [];
  for (const item of brutos) {
    const limpo = String(item || '').trim();
    if (limpo) resultado.push(limpo);
  }
  return resultado;
};

export const recalcularStatusColeta = (amostras: ColetaAmostraItem[]): {
  status: StatusColeta;
  totalAmostras: number;
  amostrasConfirmadas: number;
} => {
  const total = amostras.reduce(
    (acc, a) => acc + Math.max(1, Number(a.quantidadeTubos || 1)),
    0
  );
  const confirmadas = amostras.reduce((acc, a) => {
    const qtd = Math.max(1, Number(a.quantidadeTubos || 1));
    if (a.bipadoConfirmacao) return acc + qtd;
    return acc + Math.min(qtd, Math.max(0, Number(a.bipsConfirmados || 0)));
  }, 0);
  const amostrasExigemConfirmacao = amostras.filter(
    (a) => !isAmostraMarcadaNaoColetada(a) || a.decisaoNaoColetado === 'alicotar'
  );
  const confirmadasDaOrigem = amostrasExigemConfirmacao.filter((a) => a.bipadoConfirmacao).length;
  const todasNaoColetadasDecididas =
    amostras.length > 0 &&
    amostrasExigemConfirmacao.length === 0 &&
    amostras.every((a) => isAmostraMarcadaNaoColetada(a) && Boolean(a.decisaoNaoColetado));

  if (
    (amostrasExigemConfirmacao.length > 0 &&
      confirmadasDaOrigem === amostrasExigemConfirmacao.length) ||
    todasNaoColetadasDecididas
  ) {
    return {
      status: 'confirmado',
      totalAmostras: total,
      amostrasConfirmadas: confirmadas,
    };
  }

  if (total > 0 && confirmadas === total) {
    return {
      status: 'confirmado',
      totalAmostras: total,
      amostrasConfirmadas: confirmadas,
    };
  }

  return {
    status: 'pendente',
    totalAmostras: total,
    amostrasConfirmadas: confirmadas,
  };
};

let memoriaColetas: ColetaAtendimento[] | null = null;
let usandoFallbackMemoriaQuota = false;

export const normalizarColetaAtendimento = (item: ColetaAtendimento): ColetaAtendimento => {
  if (!item || !Array.isArray(item.amostras)) return item;
  const { status, totalAmostras, amostrasConfirmadas } = recalcularStatusColeta(item.amostras);
  if (
    item.status === status &&
    item.totalAmostras === totalAmostras &&
    item.amostrasConfirmadas === amostrasConfirmadas
  ) {
    return item;
  }
  return {
    ...item,
    status,
    totalAmostras,
    amostrasConfirmadas,
  };
};

const gerarIdLoteUnidade = (codigoLote: string, dataBr: string): string => {
  const codNorm = String(codigoLote || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const dataDigits = String(dataBr || '').replace(/\D/g, '');
  return `lote-${codNorm}-${dataDigits || 'semdata'}`;
};

const isLoteUnidadeAtendimento = (
  item: Pick<ColetaAtendimento, 'id' | 'codigo' | 'pacienteNome'>
): boolean => {
  const id = String(item?.id || '').trim().toLowerCase();
  const pac = String(item?.pacienteNome || '').trim();
  return id.startsWith('lote-') || /^lote\s+/i.test(pac);
};

const chaveUnicaLoteUnidade = (
  item: Pick<ColetaAtendimento, 'codigo' | 'data'>
): string => {
  const cod = String(item?.codigo || '').trim().toLowerCase();
  const dataDigits = String(item?.data || '').replace(/\D/g, '');
  return `${cod}__${dataDigits}`;
};

const mesclarAmostrasAtendimentos = (
  base: ColetaAmostraItem[],
  extra: ColetaAmostraItem[],
  coletaIdFinal: string
): ColetaAmostraItem[] => {
  const mapa = new Map<string, ColetaAmostraItem>();

  const aplicar = (am: ColetaAmostraItem) => {
    const codLimpo = String(am?.codigoBarrasEtiqueta || '').trim();
    if (!codLimpo) return;
    const chave = codLimpo.toLowerCase();
    const existente = mapa.get(chave);
    if (!existente) {
      mapa.set(chave, { ...am, coletaId: coletaIdFinal });
      return;
    }

    const qtdMax = Math.max(
      1,
      Number(existente.quantidadeTubos || 1),
      Number(am.quantidadeTubos || 1)
    );
    const bipsConfirmados = Math.max(
      existente.bipadoConfirmacao ? Math.max(1, Number(existente.quantidadeTubos || 1)) : 0,
      am.bipadoConfirmacao ? Math.max(1, Number(am.quantidadeTubos || 1)) : 0,
      Number(existente.bipsConfirmados || 0),
      Number(am.bipsConfirmados || 0)
    );
    const bipadoConfirmacao =
      Boolean(existente.bipadoConfirmacao || am.bipadoConfirmacao) ||
      bipsConfirmados >= qtdMax;
    const decisaoNaoColetado = existente.decisaoNaoColetado || am.decisaoNaoColetado;

    mapa.set(chave, {
      ...existente,
      coletaId: coletaIdFinal,
      tipoOrigem: existente.tipoOrigem || am.tipoOrigem,
      codigoTipoExame: existente.codigoTipoExame || am.codigoTipoExame,
      quantidadeTubos: qtdMax,
      bipsConfirmados: Math.min(qtdMax, bipsConfirmados),
      bipadoConfirmacao,
      dataHoraConfirmacao: existente.dataHoraConfirmacao || am.dataHoraConfirmacao,
      conferenteNome: existente.conferenteNome || am.conferenteNome,
      decisaoNaoColetado,
      dataHoraDecisaoNaoColetado:
        existente.dataHoraDecisaoNaoColetado || am.dataHoraDecisaoNaoColetado,
      statusItem: bipadoConfirmacao
        ? 'coletado'
        : existente.statusItem === 'nao_coletado' || am.statusItem === 'nao_coletado'
        ? 'nao_coletado'
        : 'pendente',
    });
  };

  for (const a of base || []) aplicar(a);
  for (const b of extra || []) aplicar(b);

  return Array.from(mapa.values());
};

const mesclarRegistrosLoteDuplicados = (
  atual: ColetaAtendimento,
  incoming: ColetaAtendimento
): ColetaAtendimento => {
  const idCanonico = gerarIdLoteUnidade(atual.codigo || incoming.codigo, atual.data || incoming.data);
  const amostras = mesclarAmostrasAtendimentos(atual.amostras, incoming.amostras, idCanonico);
  const { status, totalAmostras, amostrasConfirmadas } = recalcularStatusColeta(amostras);

  const coletadoraAtual = String(atual.coletadora || '').trim();
  const coletadoraIncoming = String(incoming.coletadora || '').trim();
  const coletadora =
    coletadoraAtual && coletadoraAtual.toLowerCase() !== 'unidade'
      ? coletadoraAtual
      : coletadoraIncoming && coletadoraIncoming.toLowerCase() !== 'unidade'
      ? coletadoraIncoming
      : coletadoraAtual || coletadoraIncoming || 'Unidade';

  const criadoEm =
    atual.criadoEm && incoming.criadoEm
      ? String(atual.criadoEm) <= String(incoming.criadoEm)
        ? atual.criadoEm
        : incoming.criadoEm
      : atual.criadoEm || incoming.criadoEm;
  const atualizadoEm =
    atual.atualizadoEm && incoming.atualizadoEm
      ? String(atual.atualizadoEm) >= String(incoming.atualizadoEm)
        ? atual.atualizadoEm
        : incoming.atualizadoEm
      : atual.atualizadoEm || incoming.atualizadoEm;

  return {
    ...atual,
    ...incoming,
    id: idCanonico,
    unidade: atual.unidade || incoming.unidade,
    coletadora,
    conferente: atual.conferente || incoming.conferente,
    amostras,
    status,
    totalAmostras,
    amostrasConfirmadas,
    criadoEm,
    atualizadoEm,
  };
};

const idsLotesDuplicadosPendentesExclusao = new Set<string>();
const idsComandasExcluidasSessao = new Set<string>();

const carregarIdsExcluidosLocal = (): void => {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(EXCLUIDAS_STORAGE_KEY);
    if (!raw) return;
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      for (const id of arr) {
        const limpo = String(id || '').trim();
        if (limpo) idsComandasExcluidasSessao.add(limpo);
      }
    }
  } catch {
    // ignora
  }
};

const salvarIdsExcluidosLocal = (): void => {
  if (typeof window === 'undefined') return;
  try {
    const arr = Array.from(idsComandasExcluidasSessao).slice(-1000);
    localStorage.setItem(EXCLUIDAS_STORAGE_KEY, JSON.stringify(arr));
  } catch {
    // ignora
  }
};

const registrarIdsExcluidos = (ids: string[]): void => {
  let alterou = false;
  for (const id of ids) {
    const limpo = String(id || '').trim();
    if (limpo && !idsComandasExcluidasSessao.has(limpo)) {
      idsComandasExcluidasSessao.add(limpo);
      alterou = true;
    }
  }
  if (alterou) salvarIdsExcluidosLocal();
};

carregarIdsExcluidosLocal();

const isComandaExcluidaNaSessao = (c?: Pick<ColetaAtendimento, 'id' | 'codigo' | 'data'> | null): boolean => {
  if (!c) return false;
  if (c.id && idsComandasExcluidasSessao.has(c.id)) return true;
  return false;
};

export const mesclarListasColetas = (
  remota: ColetaAtendimento[],
  local: ColetaAtendimento[]
): ColetaAtendimento[] => {
  const mapaPorId = new Map<string, ColetaAtendimento>();
  for (const item of remota) {
    if (!item?.id || isComandaExcluidaNaSessao(item)) continue;
    mapaPorId.set(item.id, normalizarColetaAtendimento(item));
  }
  for (const item of local) {
    if (!item?.id || isComandaExcluidaNaSessao(item)) continue;
    const norm = normalizarColetaAtendimento(item);
    const existente = mapaPorId.get(norm.id);
    if (!existente || String(norm.atualizadoEm || '') >= String(existente.atualizadoEm || '')) {
      mapaPorId.set(norm.id, norm);
    }
  }

  // Deduplica lotes de unidade repetidos (mesmo código + data) gerados por concorrência
  const resultado: ColetaAtendimento[] = [];
  const lotesPorChave = new Map<string, number>();

  for (const item of mapaPorId.values()) {
    if (!isLoteUnidadeAtendimento(item)) {
      resultado.push(item);
      continue;
    }

    const chave = chaveUnicaLoteUnidade(item);
    const idxExistente = lotesPorChave.get(chave);
    if (idxExistente === undefined) {
      const idCanonico = gerarIdLoteUnidade(item.codigo, item.data);
      if (item.id !== idCanonico) {
        idsLotesDuplicadosPendentesExclusao.add(item.id);
      }
      const normalizado =
        item.id === idCanonico
          ? item
          : {
              ...item,
              id: idCanonico,
              amostras: item.amostras.map((a) => ({ ...a, coletaId: idCanonico })),
            };
      lotesPorChave.set(chave, resultado.length);
      resultado.push(normalizado);
    } else {
      const anterior = resultado[idxExistente];
      const mesclado = mesclarRegistrosLoteDuplicados(anterior, item);
      if (anterior.id !== mesclado.id) idsLotesDuplicadosPendentesExclusao.add(anterior.id);
      if (item.id !== mesclado.id) idsLotesDuplicadosPendentesExclusao.add(item.id);
      resultado[idxExistente] = mesclado;
    }
  }

  return resultado.sort((a, b) =>
    String(b.criadoEm || '').localeCompare(String(a.criadoEm || ''))
  );
};

const lerListaJsonSegura = (raw: string | null): ColetaAtendimento[] => {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? mesclarListasColetas(parsed, []) : [];
  } catch {
    return [];
  }
};

const salvarNoStorageLocalSeguro = (lista: ColetaAtendimento[]): void => {
  memoriaColetas = lista;
  if (typeof window === 'undefined') return;
  const serializado = JSON.stringify(lista);

  try {
    sessionStorage.setItem(STORAGE_KEY, serializado);
  } catch {
    // ignora limite de sessionStorage
  }

  try {
    localStorage.setItem(STORAGE_KEY, serializado);
    usandoFallbackMemoriaQuota = false;
    return;
  } catch (err) {
    // Se o localStorage estiver cheio (QuotaExceededError por outros módulos),
    // limpa apenas o cache temporário de equipe e tenta novamente sem interromper o envio ao Supabase.
    try {
      localStorage.removeItem(EQUIPE_CACHE_KEY);
      localStorage.removeItem(STORAGE_KEY);
      localStorage.setItem(STORAGE_KEY, serializado);
      usandoFallbackMemoriaQuota = false;
    } catch {
      usandoFallbackMemoriaQuota = true;
      console.warn(
        'localStorage sem espaço disponível (QuotaExceededError); mantendo coletas em memória/sessionStorage e sincronizando via Supabase.',
        err
      );
    }
  }
};

export const obterColetas = (): ColetaAtendimento[] => {
  if (typeof window === 'undefined') return memoriaColetas || [];
  let doLocal: ColetaAtendimento[] = [];
  try {
    doLocal = lerListaJsonSegura(localStorage.getItem(STORAGE_KEY));
  } catch {
    doLocal = [];
  }

  if (!usandoFallbackMemoriaQuota) {
    return doLocal.filter((c) => !isComandaExcluidaNaSessao(c));
  }

  let daSessao: ColetaAtendimento[] = [];
  try {
    daSessao = lerListaJsonSegura(sessionStorage.getItem(STORAGE_KEY));
  } catch {
    daSessao = [];
  }

  return mesclarListasColetas(
    doLocal,
    mesclarListasColetas(daSessao, memoriaColetas || [])
  );
};

export const excluirColetaComandaAsync = async (
  coletaOuId: string | ColetaAtendimento
): Promise<{ sucesso: boolean; mensagem: string; coletaRemovida?: ColetaAtendimento }> => {
  const idLimpo =
    typeof coletaOuId === 'string'
      ? String(coletaOuId || '').trim()
      : String(coletaOuId?.id || '').trim();
  if (!idLimpo) {
    return { sucesso: false, mensagem: 'Identificador da comanda inválido.' };
  }

  const atuais = obterColetas();
  const alvo =
    atuais.find((c) => c.id === idLimpo) ||
    (typeof coletaOuId === 'object' && coletaOuId ? coletaOuId : undefined);
  if (!alvo) {
    return { sucesso: false, mensagem: 'Comanda não encontrada.' };
  }

  // Registra tombstone local + memória imediatamente
  registrarIdsExcluidos([idLimpo]);

  const restantes = atuais.filter((c) => c.id !== idLimpo);
  salvarNoStorageLocalSeguro(restantes);
  notificarAbasColetas(restantes);

  if (!isTestEnv() && typeof fetch === 'function') {
    const codigosBarras = Array.from(
      new Set(
        (alvo.amostras || [])
          .map((a) => String(a?.codigoBarrasEtiqueta || '').trim())
          .filter(Boolean)
      )
    );

    const tarefaExclusao = filaEscritaRemota
      .catch(() => [] as ColetaAtendimento[])
      .then(async () => {
        // 1. Executa exclusão definitiva no backend via service_role (apaga coleta:item:*, atualiza global e remove eventos de /amostras)
        let excluiuNoServidor = false;
        try {
          const resServer = await fetch(
            `https://${projectId}.supabase.co/functions/v1/server/coleta/excluir-comanda`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${publicAnonKey}`,
                ...buildAuthHeaders(),
              },
              body: JSON.stringify({
                id: idLimpo,
                codigo: alvo.codigo,
                data: alvo.data,
                unidade: alvo.unidade,
                codigosBarras,
              }),
            }
          );
          if (resServer.ok) {
            const payload = await resServer.json().catch(() => ({}));
            excluiuNoServidor = Boolean(payload?.ok);
          }
        } catch (err) {
          console.warn('Falha ao chamar endpoint de exclusão no servidor:', err);
        }

        // 2. Fallback REST direto caso o endpoint do servidor não responda
        if (!excluiuNoServidor) {
          const idsParaDeletar = new Set<string>([idLimpo]);
          let listaRemotaFiltrada = restantes;
          try {
            const busca = await buscarColetasRemotasPuras();
            if (busca.ok) {
              for (const item of busca.itens) {
                if (item.id === idLimpo) {
                  idsParaDeletar.add(item.id);
                }
              }
              listaRemotaFiltrada = mesclarListasColetas(
                busca.itens.filter((item) => !idsParaDeletar.has(item.id) && !isComandaExcluidaNaSessao(item)),
                restantes
              );
            }
          } catch {
            // segue com restantes locais
          }

          await Promise.allSettled(
            Array.from(idsParaDeletar).map((idDel) => {
              const key = `${SUPABASE_COLETA_ITEM_PREFIX}${idDel}`;
              return fetch(`${SUPABASE_KV_URL}?key=eq.${encodeURIComponent(key)}`, {
                method: 'DELETE',
                headers: {
                  Authorization: `Bearer ${publicAnonKey}`,
                  apikey: publicAnonKey,
                },
              });
            })
          );

          salvarNoStorageLocalSeguro(listaRemotaFiltrada);
          await enviarListaParaSupabase(listaRemotaFiltrada);
        }

        notificarAbasColetas(restantes);
        return restantes;
      });

    filaEscritaRemota = tarefaExclusao;
    await tarefaExclusao;
  }

  return {
    sucesso: true,
    mensagem: `Comanda #${alvo.codigo} (${alvo.totalAmostras} etiqueta(s)) excluída com sucesso.`,
    coletaRemovida: alvo,
  };
};

export const registrarColetasRecebidas = (recebidas: ColetaAtendimento[]): ColetaAtendimento[] => {
  if (!Array.isArray(recebidas)) return obterColetas();
  const atual = obterColetas();
  const consolidada = mesclarListasColetas(atual, recebidas);
  salvarNoStorageLocalSeguro(consolidada);
  return consolidada;
};

interface ResultadoBuscaRemotaColetas {
  ok: boolean;
  itens: ColetaAtendimento[];
}

export const excluirItensDuplicadosSupabase = async (): Promise<void> => {
  if (
    isTestEnv() ||
    typeof fetch !== 'function' ||
    idsLotesDuplicadosPendentesExclusao.size === 0
  ) {
    return;
  }

  const ids = Array.from(idsLotesDuplicadosPendentesExclusao);
  idsLotesDuplicadosPendentesExclusao.clear();

  for (const id of ids) {
    try {
      const key = `${SUPABASE_COLETA_ITEM_PREFIX}${id}`;
      await fetch(`${SUPABASE_KV_URL}?key=eq.${encodeURIComponent(key)}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${publicAnonKey}`,
          apikey: publicAnonKey,
        },
      });
    } catch {
      // ignora falha pontual na limpeza de duplicado
    }
  }
};

export const salvarItensIndividuaisSupabase = async (
  itens: ColetaAtendimento[]
): Promise<boolean> => {
  if (isTestEnv() || typeof fetch !== 'function' || !Array.isArray(itens) || itens.length === 0) {
    return true;
  }
  const rows = itens
    .filter((i) => Boolean(i?.id))
    .map((item) => ({
      key: `${SUPABASE_COLETA_ITEM_PREFIX}${item.id}`,
      value: normalizarColetaAtendimento(item),
    }));
  if (rows.length === 0) return true;

  try {
    const res = await fetch(`${SUPABASE_KV_URL}?on_conflict=key`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(rows),
    });
    if (res.ok) return true;
  } catch (err) {
    console.warn('Falha ao salvar itens individuais de coleta no Supabase (on_conflict):', err);
  }

  try {
    const resBase = await fetch(SUPABASE_KV_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify(rows),
    });
    if (resBase.ok) return true;
  } catch (err) {
    console.warn('Falha ao salvar itens individuais de coleta no Supabase (base):', err);
  }

  return false;
};

const buscarColetasRemotasPuras = async (): Promise<ResultadoBuscaRemotaColetas> => {
  if (isTestEnv() || typeof fetch !== 'function') return { ok: true, itens: [] };
  try {
    const urlGlobal = `${SUPABASE_KV_URL}?key=eq.${encodeURIComponent(SUPABASE_COLETAS_KEY)}&select=value`;
    const urlIndividuais = `${SUPABASE_KV_URL}?key=like.${encodeURIComponent(SUPABASE_COLETA_ITEM_PREFIX)}%25&select=value`;
    const urlExcluidas = `${SUPABASE_KV_URL}?key=eq.${encodeURIComponent(SUPABASE_COLETAS_EXCLUIDAS_KEY)}&select=value`;

    const [resGlobal, resInd, resExcluidas] = await Promise.all([
      fetch(urlGlobal, {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${publicAnonKey}`,
          apikey: publicAnonKey,
        },
      }).catch(() => null),
      fetch(urlIndividuais, {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${publicAnonKey}`,
          apikey: publicAnonKey,
        },
      }).catch(() => null),
      fetch(urlExcluidas, {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${publicAnonKey}`,
          apikey: publicAnonKey,
        },
      }).catch(() => null),
    ]);

    if (resExcluidas && resExcluidas.ok) {
      const dataExc = await resExcluidas.json().catch(() => []);
      if (Array.isArray(dataExc) && dataExc.length > 0 && dataExc[0]?.value) {
        const rawExc =
          typeof dataExc[0].value === 'string' ? JSON.parse(dataExc[0].value) : dataExc[0].value;
        const idsRemotosExcluidos: string[] = Array.isArray(rawExc)
          ? rawExc
          : Array.isArray(rawExc?.ids)
            ? rawExc.ids
            : [];
        if (idsRemotosExcluidos.length > 0) {
          registrarIdsExcluidos(idsRemotosExcluidos);
        }
      }
    }

    const globalOk = Boolean(resGlobal?.ok);
    const indOk = Boolean(resInd?.ok);
    if (!globalOk && !indOk) return { ok: false, itens: [] };

    let itensGlobal: ColetaAtendimento[] = [];
    if (resGlobal && resGlobal.ok) {
      const data = await resGlobal.json().catch(() => []);
      if (Array.isArray(data) && data.length > 0 && data[0]?.value) {
        const rawVal =
          typeof data[0].value === 'string' ? JSON.parse(data[0].value) : data[0].value;
        itensGlobal = Array.isArray(rawVal?.itens)
          ? rawVal.itens
          : Array.isArray(rawVal)
          ? rawVal
          : [];
      }
    }

    let itensIndividuais: ColetaAtendimento[] = [];
    if (resInd && resInd.ok) {
      const rows = await resInd.json().catch(() => []);
      if (Array.isArray(rows)) {
        itensIndividuais = rows
          .map((r: any) => {
            try {
              return typeof r?.value === 'string' ? JSON.parse(r.value) : r?.value;
            } catch {
              return null;
            }
          })
          .filter((item: any): item is ColetaAtendimento => Boolean(item?.id && Array.isArray(item?.amostras)));
      }
    }

    const mesclados = mesclarListasColetas(itensGlobal, itensIndividuais);
    return { ok: true, itens: mesclados };
  } catch {
    return { ok: false, itens: [] };
  }
};

const precisaSubirParaRemoto = (
  remota: ColetaAtendimento[],
  consolidada: ColetaAtendimento[]
): boolean => {
  if (consolidada.length !== remota.length) return true;
  const mapaRemoto = new Map<string, string>();
  for (const item of remota) {
    if (item?.id) mapaRemoto.set(item.id, String(item.atualizadoEm || ''));
  }
  for (const item of consolidada) {
    if (!item?.id) continue;
    const atualizadoRemoto = mapaRemoto.get(item.id);
    if (atualizadoRemoto === undefined || String(item.atualizadoEm || '') > atualizadoRemoto) {
      return true;
    }
  }
  return false;
};

const notificarAbasColetas = (lista: ColetaAtendimento[]): void => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('labstock:coletas-atualizadas', { detail: lista }));
  if ('BroadcastChannel' in window) {
    try {
      const bc = new BroadcastChannel('labstock_coletas_sync');
      bc.postMessage({
        type: 'coletas-atualizadas',
        itens: lista,
        timestamp: Date.now(),
      });
      bc.close();
    } catch {
      // ignora falha de BroadcastChannel
    }
  }
};

const enviarListaParaSupabase = async (consolidada: ColetaAtendimento[]): Promise<boolean> => {
  if (isTestEnv() || typeof fetch !== 'function') return true;
  const envelope = {
    _atualizadoEm: Date.now(),
    itens: consolidada,
  };
  const bodyPost = JSON.stringify({
    key: SUPABASE_COLETAS_KEY,
    value: envelope,
  });

  // Tentativa 1: POST upsert com on_conflict=key
  try {
    const resPost = await fetch(`${SUPABASE_KV_URL}?on_conflict=key`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: bodyPost,
    });
    if (resPost.ok) return true;
  } catch (err) {
    console.warn('Falha na tentativa 1 (POST on_conflict) ao salvar coletas no Supabase:', err);
  }

  // Tentativa 2: POST upsert na URL base
  try {
    const resPostBase = await fetch(SUPABASE_KV_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: bodyPost,
    });
    if (resPostBase.ok) return true;
  } catch (err) {
    console.warn('Falha na tentativa 2 (POST base) ao salvar coletas no Supabase:', err);
  }

  // Tentativa 3: PATCH direto na chave existente
  try {
    const bodyPatch = JSON.stringify({ value: envelope });
    const resPatch = await fetch(
      `${SUPABASE_KV_URL}?key=eq.${encodeURIComponent(SUPABASE_COLETAS_KEY)}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${publicAnonKey}`,
          apikey: publicAnonKey,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: bodyPatch,
      }
    );
    if (resPatch.ok) return true;
  } catch (err) {
    console.warn('Falha na tentativa 3 (PATCH) ao salvar coletas no Supabase:', err);
  }

  return false;
};

let filaEscritaRemota: Promise<ColetaAtendimento[]> = Promise.resolve([]);

export const persistirColetasRemotas = (
  listaBase: ColetaAtendimento[],
  substituirRemoto = false
): Promise<ColetaAtendimento[]> => {
  if (isTestEnv() || typeof fetch !== 'function') {
    return Promise.resolve(listaBase);
  }

  const tarefa = filaEscritaRemota
    .catch(() => [] as ColetaAtendimento[])
    .then(async () => {
      try {
        let consolidada: ColetaAtendimento[];
        if (substituirRemoto) {
          consolidada = listaBase;
        } else {
          let busca = await buscarColetasRemotasPuras();
          if (!busca.ok) {
            await new Promise((r) => setTimeout(r, 350));
            busca = await buscarColetasRemotasPuras();
          }
          const localAgora = obterColetas();
          const localMesclado = mesclarListasColetas(listaBase, localAgora);
          if (!busca.ok) {
            // Não sobrescreve o banco remoto se a leitura falhou; mantém salvo localmente/memória para sincronizar depois
            salvarNoStorageLocalSeguro(localMesclado);
            notificarAbasColetas(localMesclado);
            return localMesclado;
          }
          consolidada = mesclarListasColetas(busca.itens, localMesclado);
        }

        salvarNoStorageLocalSeguro(consolidada);
        await Promise.all([
          enviarListaParaSupabase(consolidada),
          salvarItensIndividuaisSupabase(consolidada.slice(0, 150)),
          excluirItensDuplicadosSupabase(),
        ]);
        notificarAbasColetas(consolidada);
        return consolidada;
      } catch (err) {
        console.error('Erro ao sincronizar coletas com o Supabase:', err);
        return obterColetas();
      }
    });

  filaEscritaRemota = tarefa;
  return tarefa;
};

export const salvarColetas = (
  lista: ColetaAtendimento[],
  opcoes?: { pularRemoto?: boolean; substituirRemoto?: boolean }
): void => {
  if (typeof window === 'undefined') return;
  salvarNoStorageLocalSeguro(lista);
  notificarAbasColetas(lista);
  if (!opcoes?.pularRemoto && !isTestEnv() && typeof fetch === 'function') {
    void persistirColetasRemotas(lista, Boolean(opcoes?.substituirRemoto));
  }
};

export const sincronizarColetasRemotas = async (): Promise<ColetaAtendimento[]> => {
  if (isTestEnv() || typeof fetch !== 'function') {
    return obterColetas();
  }
  try {
    await filaEscritaRemota.catch(() => {});
    const busca = await buscarColetasRemotasPuras();
    if (!busca.ok) {
      return obterColetas();
    }
    const itensRemotos = busca.itens;
    const localAtual = obterColetas();
    if (itensRemotos.length === 0 && localAtual.length === 0) return [];

    const mesclados = mesclarListasColetas(itensRemotos, localAtual);
    salvarNoStorageLocalSeguro(mesclados);
    window.dispatchEvent(new CustomEvent('labstock:coletas-atualizadas', { detail: mesclados }));

    // Se houver itens locais/memória mais novos, pendentes ou duplicados consolidados que precisam limpar chaves antigas no banco remoto
    if (
      idsLotesDuplicadosPendentesExclusao.size > 0 ||
      precisaSubirParaRemoto(itensRemotos, mesclados)
    ) {
      void persistirColetasRemotas(mesclados);
    }

    return mesclados;
  } catch {
    return obterColetas();
  }
};

export const limparTodasColetas = (): ColetaAtendimento[] => {
  memoriaColetas = [];
  usandoFallbackMemoriaQuota = false;
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignora
    }
  }
  salvarColetas([], { substituirRemoto: true });
  return [];
};

export const obterColetaPorId = (id: string): ColetaAtendimento | undefined => {
  const todas = obterColetas();
  return todas.find((c) => c.id === id);
};

export const obterColetaPorCodigo = (codigo: string): ColetaAtendimento | undefined => {
  const todas = obterColetas();
  const cNorm = String(codigo || '').trim().toLowerCase();
  return todas.find((c) => c.codigo.toLowerCase() === cNorm);
};

export const obterColetaPorCodigoBarras = (codigoBarras: string): {
  coleta?: ColetaAtendimento;
  amostra?: ColetaAmostraItem;
} => {
  const todas = obterColetas();
  const barcodeNorm = String(codigoBarras || '').trim().toLowerCase();
  for (const c of todas) {
    const am = c.amostras.find((a) => a.codigoBarrasEtiqueta.trim().toLowerCase() === barcodeNorm);
    if (am) {
      return { coleta: c, amostra: am };
    }
  }
  return {};
};

export const salvarNovoAtendimento = (input: NovoAtendimentoColetaInput): ColetaAtendimento => {
  const todas = obterColetas();
  const agoraIso = new Date().toISOString();
  const novoId = `col-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

  // Normalizar e analisar lote de códigos de barras segundo o padrão 8 dígitos (local) e 12 dígitos (terceirizado)
  const analiseLote = analisarLoteEtiquetasColeta(input.codigosBarras);

  if (analiseLote.conflitoComandasLocais) {
    throw new Error(
      `Foram bipadas etiquetas locais (8 dígitos) de comandas diferentes na mesma coleta: ${analiseLote.comandasLocaisDetectadas.join(', ')}.`
    );
  }

  const codigoFinal = (analiseLote.comandaAutomatica || String(input.codigo || '').trim()).trim();
  if (!codigoFinal) {
    throw new Error(
      analiseLote.somenteTerceirizados
        ? 'Como há somente etiquetas de 12 dígitos (exames terceirizados), informe o número da comanda manualmente.'
        : 'Informe o número da comanda.'
    );
  }

  const amostrasItems: ColetaAmostraItem[] = analiseLote.itensAnalisados.map((item, idx) => {
    const situacaoColeta: SituacaoColetaOrigem =
      input.statusColetaPorCodigo?.[item.codigoBarras] === 'nao_coletado'
        ? 'nao_coletado'
        : 'coletado';
    const foiColetado = situacaoColeta === 'coletado';
    const qtdTubosRaw = Number(input.quantidadeTubosPorCodigo?.[item.codigoBarras]);
    const quantidadeTubos = foiColetado
      ? Number.isFinite(qtdTubosRaw) && qtdTubosRaw >= 1
        ? Math.floor(qtdTubosRaw)
        : 1
      : 0;

    return {
      id: `am-${Date.now()}-${idx}`,
      coletaId: novoId,
      codigoBarrasEtiqueta: item.codigoBarras,
      tipoOrigem: item.tipoOrigem,
      codigoTipoExame: item.codigoTipoExame,
      situacaoColeta,
      quantidadeTubos,
      bipsConfirmados: 0,
      bipadoRegistro: foiColetado,
      dataHoraRegistro: agoraIso,
      bipadoConfirmacao: false,
      statusItem: foiColetado ? 'pendente' : 'nao_coletado',
      motivoFalta: foiColetado ? undefined : 'Não coletado no atendimento',
    };
  });

  const { status, totalAmostras, amostrasConfirmadas } = recalcularStatusColeta(amostrasItems);

  const novoAtendimento: ColetaAtendimento = {
    id: novoId,
    codigo: codigoFinal,
    data: input.data.trim(),
    pacienteNome: `Comanda #${codigoFinal}`,
    unidade: (input.unidade || 'MTZ').trim().toUpperCase(),
    coletadora: input.coletadora.trim() || 'Não informado',
    conferente: undefined,
    status,
    amostras: amostrasItems,
    totalAmostras,
    amostrasConfirmadas,
    criadoEm: agoraIso,
    atualizadoEm: agoraIso,
  };

  const novaLista = [novoAtendimento, ...todas];
  if (!isTestEnv() && typeof fetch === 'function') {
    void salvarItensIndividuaisSupabase([novoAtendimento]);
  }
  salvarColetas(novaLista);
  return novoAtendimento;
};

export const salvarNovoAtendimentoAsync = async (
  input: NovoAtendimentoColetaInput
): Promise<ColetaAtendimento> => {
  const novo = salvarNovoAtendimento(input);
  if (!isTestEnv() && typeof fetch === 'function') {
    await Promise.race([
      Promise.all([
        salvarItensIndividuaisSupabase([novo]),
        filaEscritaRemota,
      ]),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]);
  }
  return novo;
};

export interface ItemNaoColetadoBipado {
  coletaId: string;
  codigoComanda: string;
  data: string;
  unidade: string;
  coletadora: string;
  amostra: ColetaAmostraItem;
}

export interface ResultadoBipagemLote {
  sucesso: boolean;
  mensagem: string;
  totalBipados: number;
  confirmadosAgora: ColetaAmostraItem[];
  parcialmenteConfirmados?: ColetaAmostraItem[];
  jaConfirmados: ColetaAmostraItem[];
  naoColetadosBipados: ItemNaoColetadoBipado[];
  naoEncontrados: string[];
  coletasAtualizadas: ColetaAtendimento[];
}

export const confirmarBipagemLote = (
  entradaCodigos: string | string[],
  conferenteNome: string
): ResultadoBipagemLote => {
  const codigos = extrairSequenciaCodigosBarrasTexto(entradaCodigos);
  if (codigos.length === 0) {
    return {
      sucesso: false,
      mensagem: 'Nenhum código de barras informado.',
      totalBipados: 0,
      confirmadosAgora: [],
      parcialmenteConfirmados: [],
      jaConfirmados: [],
      naoColetadosBipados: [],
      naoEncontrados: [],
      coletasAtualizadas: [],
    };
  }

  const todas = obterColetas().map((c) => ({
    ...c,
    amostras: [...c.amostras],
  }));

  const agoraIso = new Date().toISOString();
  const nomeConferenteEfetivo = String(conferenteNome || '').trim() || 'Conferente';

  const confirmadosAgora: ColetaAmostraItem[] = [];
  const parcialmenteConfirmados: ColetaAmostraItem[] = [];
  const jaConfirmados: ColetaAmostraItem[] = [];
  const naoColetadosBipados: ItemNaoColetadoBipado[] = [];
  const naoEncontrados: string[] = [];
  const indicesColetasAlteradas = new Set<number>();

  for (const codigoBruto of codigos) {
    const barcodeNorm = codigoBruto.toLowerCase();
    let cIdx = -1;
    let amIdx = -1;

    for (let i = 0; i < todas.length; i++) {
      const idx = todas[i].amostras.findIndex(
        (a) => a.codigoBarrasEtiqueta.trim().toLowerCase() === barcodeNorm
      );
      if (idx !== -1) {
        cIdx = i;
        amIdx = idx;
        break;
      }
    }

    if (cIdx === -1 || amIdx === -1) {
      naoEncontrados.push(codigoBruto);
      continue;
    }

    const coleta = todas[cIdx];
    const amostra = coleta.amostras[amIdx];

    // Se a amostra foi marcada como NÃO COLETADO na origem, NÃO marca como coletado:
    // separa para o modal de decisão (Alicotar / Descarte).
    if (isAmostraMarcadaNaoColetada(amostra)) {
      naoColetadosBipados.push({
        coletaId: coleta.id,
        codigoComanda: coleta.codigo,
        data: coleta.data,
        unidade: coleta.unidade,
        coletadora: coleta.coletadora,
        amostra,
      });
      continue;
    }

    const jaEstavaConfirmada = amostra.bipadoConfirmacao;
    const totalTubosNecessarios = Math.max(1, Number(amostra.quantidadeTubos || 1));

    if (jaEstavaConfirmada) {
      const amostraAtualizada: ColetaAmostraItem = {
        ...amostra,
        bipadoConfirmacao: true,
        bipsConfirmados: Math.max(totalTubosNecessarios, Number(amostra.bipsConfirmados || totalTubosNecessarios)),
        dataHoraConfirmacao: agoraIso,
        conferenteNome: nomeConferenteEfetivo,
        statusItem: 'coletado',
      };
      coleta.amostras[amIdx] = amostraAtualizada;
      indicesColetasAlteradas.add(cIdx);
      jaConfirmados.push(amostraAtualizada);
      continue;
    }

    const bipsAtuais = Math.max(0, Number(amostra.bipsConfirmados || 0)) + 1;
    const atingiuTotalTubos = bipsAtuais >= totalTubosNecessarios;

    const amostraAtualizada: ColetaAmostraItem = {
      ...amostra,
      bipsConfirmados: Math.min(bipsAtuais, totalTubosNecessarios),
      bipadoConfirmacao: atingiuTotalTubos,
      dataHoraConfirmacao: atingiuTotalTubos ? agoraIso : amostra.dataHoraConfirmacao,
      conferenteNome: nomeConferenteEfetivo,
      statusItem: atingiuTotalTubos ? 'coletado' : 'pendente',
    };

    coleta.amostras[amIdx] = amostraAtualizada;
    indicesColetasAlteradas.add(cIdx);

    if (atingiuTotalTubos) {
      confirmadosAgora.push(amostraAtualizada);
    } else {
      parcialmenteConfirmados.push(amostraAtualizada);
    }
  }

  const coletasAtualizadas: ColetaAtendimento[] = [];

  for (const cIdx of indicesColetasAlteradas) {
    const coleta = todas[cIdx];
    const { status, totalAmostras, amostrasConfirmadas } = recalcularStatusColeta(coleta.amostras);
    const atualizada: ColetaAtendimento = {
      ...coleta,
      conferente: nomeConferenteEfetivo,
      status,
      totalAmostras,
      amostrasConfirmadas,
      atualizadoEm: agoraIso,
    };
    todas[cIdx] = atualizada;
    coletasAtualizadas.push(atualizada);
  }

  if (indicesColetasAlteradas.size > 0) {
    if (!isTestEnv() && typeof fetch === 'function') {
      void salvarItensIndividuaisSupabase(coletasAtualizadas);
      void sincronizarConfirmacoesTriagemParaAmostras(coletasAtualizadas);
    }
    salvarColetas(todas);
  }

  const partes: string[] = [];
  if (confirmadosAgora.length === 1 && codigos.length === 1 && coletasAtualizadas[0]) {
    const c = coletasAtualizadas[0];
    partes.push(
      `Etiqueta "${confirmadosAgora[0].codigoBarrasEtiqueta}" da comanda ${c.codigo} confirmada com sucesso! (${c.amostrasConfirmadas}/${c.totalAmostras} amostras recebidas)`
    );
  } else if (confirmadosAgora.length > 0) {
    partes.push(
      `${confirmadosAgora.length} etiqueta(s) coletada(s) confirmada(s) com sucesso`
    );
  }

  if (parcialmenteConfirmados.length > 0) {
    if (parcialmenteConfirmados.length === 1 && confirmadosAgora.length === 0) {
      const am = parcialmenteConfirmados[0];
      const bipsFeitos = am.bipsConfirmados ?? 1;
      const totalTubos = Math.max(1, Number(am.quantidadeTubos || 1));
      partes.push(
        `Etiqueta "${am.codigoBarrasEtiqueta}" bipada (${bipsFeitos}/${totalTubos} tubos) — faltam ${totalTubos - bipsFeitos} bip(s) para confirmar.`
      );
    } else {
      partes.push(
        `${parcialmenteConfirmados.length} bip(s) parcial(is) registrado(s) aguardando os tubos restantes`
      );
    }
  }

  if (jaConfirmados.length > 0) {
    if (codigos.length === 1 && coletasAtualizadas[0]) {
      const c = coletasAtualizadas[0];
      partes.push(
        `Etiqueta "${jaConfirmados[0].codigoBarrasEtiqueta}" já havia sido confirmada anteriormente (${c.amostrasConfirmadas}/${c.totalAmostras}).`
      );
    } else {
      partes.push(`${jaConfirmados.length} já estava(m) confirmada(s)`);
    }
  }

  if (naoColetadosBipados.length > 0) {
    partes.push(
      `${naoColetadosBipados.length} etiqueta(s) marcada(s) como Não coletado aguarda(m) decisão (Alicotar ou Descarte)`
    );
  }

  if (naoEncontrados.length > 0) {
    if (codigos.length === 1) {
      partes.push(`Etiqueta "${naoEncontrados[0]}" não encontrada em nenhuma comanda.`);
    } else {
      partes.push(`${naoEncontrados.length} não encontrada(s): ${naoEncontrados.join(', ')}`);
    }
  }

  const sucesso =
    confirmadosAgora.length > 0 ||
    parcialmenteConfirmados.length > 0 ||
    jaConfirmados.length > 0 ||
    naoColetadosBipados.length > 0;

  return {
    sucesso,
    mensagem: partes.join(' • '),
    totalBipados: codigos.length,
    confirmadosAgora,
    parcialmenteConfirmados,
    jaConfirmados,
    naoColetadosBipados,
    naoEncontrados,
    coletasAtualizadas,
  };
};

export const aplicarDecisaoAmostrasNaoColetadas = (
  decisoes: Array<{
    coletaId: string;
    amostraId: string;
    decisao: DecisaoNaoColetadoRecebimento;
  }>,
  conferenteNome: string
): {
  sucesso: boolean;
  mensagem: string;
  qtdAlicotar: number;
  qtdDescarte: number;
  coletasAtualizadas: ColetaAtendimento[];
} => {
  if (!Array.isArray(decisoes) || decisoes.length === 0) {
    return {
      sucesso: false,
      mensagem: 'Nenhuma decisão informada.',
      qtdAlicotar: 0,
      qtdDescarte: 0,
      coletasAtualizadas: [],
    };
  }

  const todas = obterColetas().map((c) => ({
    ...c,
    amostras: [...c.amostras],
  }));
  const agoraIso = new Date().toISOString();
  const nomeConferenteEfetivo = String(conferenteNome || '').trim() || 'Conferente';
  const indicesAlterados = new Set<number>();

  let qtdAlicotar = 0;
  let qtdDescarte = 0;

  for (const item of decisoes) {
    const cIdx = todas.findIndex((c) => c.id === item.coletaId);
    if (cIdx === -1) continue;
    const amIdx = todas[cIdx].amostras.findIndex((a) => a.id === item.amostraId);
    if (amIdx === -1) continue;

    const amostraAtual = todas[cIdx].amostras[amIdx];
    const isAlicotar = item.decisao === 'alicotar';

    todas[cIdx].amostras[amIdx] = {
      ...amostraAtual,
      situacaoColeta: 'nao_coletado',
      decisaoNaoColetado: item.decisao,
      dataHoraDecisaoNaoColetado: agoraIso,
      bipadoConfirmacao: isAlicotar,
      dataHoraConfirmacao: agoraIso,
      conferenteNome: nomeConferenteEfetivo,
      statusItem: isAlicotar ? 'coletado' : 'nao_coletado',
      motivoFalta: isAlicotar
        ? 'Marcada como Não coletado na coleta — definida para Alicotar'
        : 'Marcada como Não coletado na coleta — enviada para Descarte',
    };

    if (isAlicotar) {
      qtdAlicotar += 1;
    } else {
      qtdDescarte += 1;
    }
    indicesAlterados.add(cIdx);
  }

  const coletasAtualizadas: ColetaAtendimento[] = [];
  for (const cIdx of indicesAlterados) {
    const coleta = todas[cIdx];
    const { status, totalAmostras, amostrasConfirmadas } = recalcularStatusColeta(coleta.amostras);
    const atualizada: ColetaAtendimento = {
      ...coleta,
      conferente: nomeConferenteEfetivo,
      status,
      totalAmostras,
      amostrasConfirmadas,
      atualizadoEm: agoraIso,
    };
    todas[cIdx] = atualizada;
    coletasAtualizadas.push(atualizada);
  }

  if (indicesAlterados.size > 0) {
    if (!isTestEnv() && typeof fetch === 'function') {
      void salvarItensIndividuaisSupabase(coletasAtualizadas);
      void sincronizarConfirmacoesTriagemParaAmostras(coletasAtualizadas);
    }
    salvarColetas(todas);
  }

  const resumos: string[] = [];
  if (qtdAlicotar > 0) resumos.push(`${qtdAlicotar} para Alicotar`);
  if (qtdDescarte > 0) resumos.push(`${qtdDescarte} para Descarte`);

  return {
    sucesso: indicesAlterados.size > 0,
    mensagem: `Decisão registrada com sucesso (${resumos.join(' e ')})!`,
    qtdAlicotar,
    qtdDescarte,
    coletasAtualizadas,
  };
};

export const confirmarBipagemAmostra = (
  codigoBarras: string,
  conferenteNome: string
): {
  sucesso: boolean;
  mensagem: string;
  coleta?: ColetaAtendimento;
  amostra?: ColetaAmostraItem;
  naoColetadoBipado?: ItemNaoColetadoBipado;
} => {
  const barcodeLimpo = String(codigoBarras || '').trim();
  if (!barcodeLimpo) {
    return { sucesso: false, mensagem: 'Código de barras vazio.' };
  }

  const lote = confirmarBipagemLote([barcodeLimpo], conferenteNome);
  if (lote.naoColetadosBipados.length > 0) {
    const item = lote.naoColetadosBipados[0];
    return {
      sucesso: false,
      mensagem: `Etiqueta "${item.amostra.codigoBarrasEtiqueta}" está marcada como Não coletado. Selecione Alicotar ou Descarte.`,
      naoColetadoBipado: item,
      amostra: item.amostra,
    };
  }

  const coleta = lote.coletasAtualizadas[0];
  const amostra = lote.confirmadosAgora[0] || lote.jaConfirmados[0];
  return {
    sucesso: lote.sucesso,
    mensagem: lote.mensagem,
    coleta,
    amostra,
  };
};

export const marcarAmostraFaltante = (
  coletaId: string,
  amostraId: string,
  motivo: string,
  conferenteNome: string
): { sucesso: boolean; mensagem: string; coleta?: ColetaAtendimento } => {
  const todas = obterColetas();
  const cIdx = todas.findIndex((c) => c.id === coletaId);
  if (cIdx === -1) {
    return { sucesso: false, mensagem: 'Atendimento de coleta não encontrado.' };
  }

  const coleta = todas[cIdx];
  const amIdx = coleta.amostras.findIndex((a) => a.id === amostraId);
  if (amIdx === -1) {
    return { sucesso: false, mensagem: 'Amostra não encontrada na comanda.' };
  }

  const agoraIso = new Date().toISOString();
  const amostrasAtualizadas = [...coleta.amostras];
  amostrasAtualizadas[amIdx] = {
    ...amostrasAtualizadas[amIdx],
    bipadoConfirmacao: false,
    statusItem: 'faltante',
    motivoFalta: motivo || 'Amostra não recebida / não coletada',
    conferenteNome: conferenteNome || coleta.conferente,
  };

  const { status, totalAmostras, amostrasConfirmadas } = recalcularStatusColeta(amostrasAtualizadas);

  const coletaAtualizada: ColetaAtendimento = {
    ...coleta,
    status,
    totalAmostras,
    amostrasConfirmadas,
    conferente: conferenteNome || coleta.conferente,
    atualizadoEm: agoraIso,
  };

  todas[cIdx] = coletaAtualizada;
  salvarColetas(todas);

  return {
    sucesso: true,
    mensagem: `Etiqueta "${amostrasAtualizadas[amIdx].codigoBarrasEtiqueta}" da comanda ${coleta.codigo} marcada como FALTANTE.`,
    coleta: coletaAtualizada,
  };
};

export const reverterParaPendente = (
  coletaId: string,
  amostraId: string
): { sucesso: boolean; mensagem: string; coleta?: ColetaAtendimento } => {
  const todas = obterColetas();
  const cIdx = todas.findIndex((c) => c.id === coletaId);
  if (cIdx === -1) {
    return { sucesso: false, mensagem: 'Atendimento de coleta não encontrado.' };
  }

  const coleta = todas[cIdx];
  const amIdx = coleta.amostras.findIndex((a) => a.id === amostraId);
  if (amIdx === -1) {
    return { sucesso: false, mensagem: 'Amostra não encontrada.' };
  }

  const agoraIso = new Date().toISOString();
  const amostrasAtualizadas = [...coleta.amostras];
  amostrasAtualizadas[amIdx] = {
    ...amostrasAtualizadas[amIdx],
    bipadoConfirmacao: false,
    statusItem: 'pendente',
    motivoFalta: undefined,
  };

  const { status, totalAmostras, amostrasConfirmadas } = recalcularStatusColeta(amostrasAtualizadas);

  const coletaAtualizada: ColetaAtendimento = {
    ...coleta,
    status,
    totalAmostras,
    amostrasConfirmadas,
    atualizadoEm: agoraIso,
  };

  todas[cIdx] = coletaAtualizada;
  salvarColetas(todas);

  return {
    sucesso: true,
    mensagem: 'Status da etiqueta retornado para pendente.',
    coleta: coletaAtualizada,
  };
};

export const filtrarColetas = (
  lista: ColetaAtendimento[],
  filtros: FiltrosColeta
): ColetaAtendimento[] => {
  const cNorm = (v: string) => String(v || '').trim().toLowerCase();

  const fCodigo = cNorm(filtros.codigo);
  const fData = cNorm(filtros.data);
  const fEtiquetas = cNorm(filtros.etiquetas);
  const fUnidade = cNorm(filtros.unidade);
  const fStatus = cNorm(filtros.status);
  const fColetadora = cNorm(filtros.coletadora);

  return lista.filter((item) => {
    if (fCodigo && !cNorm(item.codigo).includes(fCodigo)) return false;
    if (fData && !cNorm(item.data).includes(fData)) return false;
    if (fEtiquetas) {
      const resumoContagem = `${item.amostrasConfirmadas}/${item.totalAmostras}`;
      const matchContagem = resumoContagem.includes(fEtiquetas);
      const matchBarcode = item.amostras.some((a) => {
        const info = obterInfoEtiquetaAmostra(a);
        const textoOrigem =
          info.tipoOrigem === 'local'
            ? `local ex.${info.codigoTipoExame || ''} exame ${info.codigoTipoExame || ''}`
            : info.tipoOrigem === 'terceirizado'
            ? 'terceirizado'
            : '';
        const textoSituacao =
          a.decisaoNaoColetado === 'alicotar'
            ? 'não coletado nao coletado alicotar'
            : a.decisaoNaoColetado === 'descarte'
            ? 'não coletado nao coletado descarte'
            : a.situacaoColeta === 'nao_coletado' || a.statusItem === 'nao_coletado'
            ? 'não coletado nao coletado'
            : 'coletado';
        return (
          cNorm(a.codigoBarrasEtiqueta).includes(fEtiquetas) ||
          cNorm(textoOrigem).includes(fEtiquetas) ||
          cNorm(textoSituacao).includes(fEtiquetas)
        );
      });
      if (!matchContagem && !matchBarcode) return false;
    }
    if (fUnidade && !cNorm(item.unidade).includes(fUnidade)) return false;
    if (fStatus && !cNorm(item.status).includes(fStatus)) return false;
    if (fColetadora) {
      const matchColetadora = cNorm(item.coletadora).includes(fColetadora);
      const matchConferente = cNorm(item.conferente || '').includes(fColetadora);
      if (!matchColetadora && !matchConferente) return false;
    }
    return true;
  });
};

const normalizarSemAcento = (valor?: string | null) =>
  String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

export const isCargoResponsavelColeta = (organizationalLevel?: string | null): boolean => {
  const nivel = normalizarSemAcento(organizationalLevel || '');
  if (!nivel) return false;

  // Técnico de Unidade não entra na seleção de responsável pela coleta
  if (nivel.includes('tecnico de unidade')) return false;

  return (
    nivel.includes('tecnico de lab') ||
    nivel.includes('tecnico de analises clinicas') ||
    nivel.includes('aux. laboratorio') ||
    nivel.includes('aux. de laboratorio') ||
    nivel.includes('auxiliar de laboratorio') ||
    nivel.includes('coordenador do setor tecnico') ||
    nivel.includes('analista de nivel superior')
  );
};

export interface UsuarioResponsavelColeta {
  id?: string;
  nome: string;
  email?: string;
  organizationalLevel?: string;
  unidadeSlug?: string;
}

export const filtrarUsuariosResponsaveisColeta = <T extends UsuarioResponsavelColeta>(
  usuarios: T[]
): T[] => {
  if (!Array.isArray(usuarios)) return [];
  return usuarios.filter(
    (u) => Boolean(String(u?.nome || '').trim()) && isCargoResponsavelColeta(u.organizationalLevel)
  );
};

export const carregarUsuariosResponsaveisColeta = async (): Promise<UsuarioResponsavelColeta[]> => {
  try {
    const daApi = await listarUsuariosEquipe();
    if (Array.isArray(daApi) && daApi.length > 0) {
      return filtrarUsuariosResponsaveisColeta(daApi);
    }
  } catch {
    // Continua para fallback sem login (cache local ou KV store)
  }

  if (typeof window !== 'undefined') {
    try {
      const cacheStr = localStorage.getItem(EQUIPE_CACHE_KEY);
      if (cacheStr) {
        const parsed = JSON.parse(cacheStr);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const filtradosCache = filtrarUsuariosResponsaveisColeta(parsed);
          if (filtradosCache.length > 0) return filtradosCache;
        }
      }
    } catch {
      // ignora erro de leitura de cache
    }
  }

  if (!isTestEnv() && typeof fetch === 'function') {
    try {
      const url = `${SUPABASE_KV_URL}?key=like.usuario:%25&select=value`;
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${publicAnonKey}`,
          apikey: publicAnonKey,
        },
      });
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows)) {
          const listaKv: UsuarioResponsavelColeta[] = rows
            .map((r: any) => {
              try {
                return typeof r?.value === 'string' ? JSON.parse(r.value) : r?.value;
              } catch {
                return null;
              }
            })
            .filter(Boolean)
            .map((u: any) => ({
              nome: String(u?.nome || '').trim(),
              email: String(u?.email || '').trim(),
              organizationalLevel: String(
                u?.organizationalLevel || u?.nivel || u?.organizational_level || ''
              ).trim(),
              unidadeSlug: u?.unidadeSlug ? String(u.unidadeSlug) : undefined,
            }));

          if (typeof window !== 'undefined' && listaKv.length > 0) {
            try {
              localStorage.setItem(EQUIPE_CACHE_KEY, JSON.stringify(listaKv));
            } catch {}
          }
          return filtrarUsuariosResponsaveisColeta(listaKv);
        }
      }
    } catch {
      // ignora erro de rede
    }
  }

  return [];
};

export interface InputLoteAmostrasParaColeta {
  batchId?: string;
  unidadeNome?: string;
  unidadeId?: string;
  usuarioNome?: string;
  dataEnvio?: string; // YYYY-MM-DD ou DD/MM/AAAA
  codigosBarras: string[];
}

/**
 * Gera o código do lote do envio da unidade para a Triagem (/app/coleta).
 * Exemplo solicitado pelo usuário: lote de Brejinho do dia 11/11 -> código: "bre1111".
 * Regra:
 * - Prefixo da unidade: 3 primeiras letras minúsculas sem acentos (ex: "bre", "pat", "mon", "cac", "ser").
 *   Para unidades com "PM " (Prefeitura Municipal): "pm" + 1ª letra da palavra seguinte (ex: "PM Brejinho" -> "pmb").
 * - Sufixo da data: dia e mês em 4 dígitos DDMM (ex: 11/11 -> "1111", 05/08 -> "0508").
 */
export const gerarCodigoLoteColeta = (
  unidadeNome?: string,
  dataIsoOuDdMmYyyy?: string
): string => {
  let ddmm = '';
  const dStr = String(dataIsoOuDdMmYyyy || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(dStr)) {
    const parts = dStr.split('-');
    ddmm = `${parts[2].slice(0, 2)}${parts[1].slice(0, 2)}`;
  } else if (/^\d{2}\/\d{2}/.test(dStr)) {
    const parts = dStr.split('/');
    ddmm = `${parts[0].slice(0, 2)}${parts[1].slice(0, 2)}`;
  } else {
    const agora = new Date();
    const dd = String(agora.getDate()).padStart(2, '0');
    const mm = String(agora.getMonth() + 1).padStart(2, '0');
    ddmm = `${dd}${mm}`;
  }

  const nomeLimpo = String(unidadeNome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  let prefixo = '';
  if (nomeLimpo.startsWith('pm ')) {
    const partes = nomeLimpo.split(/\s+/).filter(Boolean);
    const resto = partes.slice(1).join('');
    prefixo = `pm${resto.slice(0, 1) || 'b'}`;
  } else {
    const letrasApenas = nomeLimpo.replace(/[^a-z0-9]/g, '');
    prefixo = letrasApenas.slice(0, 3) || 'lot';
  }

  return `${prefixo}${ddmm}`.toLowerCase();
};

/**
 * Integração automática Unidades -> Triagem (/app/amostras -> /app/coleta).
 * Converte o lote enviado pela unidade em lote de triagem na Matriz sob o código do lote (ex: bre1111).
 * Como as unidades enviam amostras de múltiplos pacientes por vez, todas as amostras são consolidadas no lote daquele envio.
 */
let filaRegistroLoteAmostras: Promise<ColetaAtendimento[]> = Promise.resolve([]);

export const registrarLoteAmostrasParaColeta = (
  input: InputLoteAmostrasParaColeta,
  opcoes?: { pularSyncInicial?: boolean }
): Promise<ColetaAtendimento[]> => {
  const execucao = filaRegistroLoteAmostras
    .catch(() => [] as ColetaAtendimento[])
    .then(() => executarRegistrarLoteAmostrasParaColeta(input, opcoes));
  filaRegistroLoteAmostras = execucao;
  return execucao;
};

const executarRegistrarLoteAmostrasParaColeta = async (
  input: InputLoteAmostrasParaColeta,
  opcoes?: { pularSyncInicial?: boolean }
): Promise<ColetaAtendimento[]> => {
  // Preserva a quantidade de tubos enviados por código de barras (ex: 3 tubos com mesmo código -> quantidadeTubos: 3)
  const contagemPorCodigo = new Map<string, { codigoOriginal: string; quantidadeTubos: number }>();
  for (const raw of input.codigosBarras || []) {
    const limpo = String(raw || '').trim();
    if (!limpo || limpo === '__BOX__') continue;
    const chave = limpo.toLowerCase();
    const existente = contagemPorCodigo.get(chave);
    if (existente) {
      existente.quantidadeTubos += 1;
    } else {
      contagemPorCodigo.set(chave, { codigoOriginal: limpo, quantidadeTubos: 1 });
    }
  }

  const entradasUnicas = Array.from(contagemPorCodigo.values());
  if (entradasUnicas.length === 0) {
    return [];
  }

  // Garante estado remoto mais recente antes de mesclar para não sobrescrever lotes de outras máquinas
  if (!opcoes?.pularSyncInicial && !isTestEnv() && typeof fetch === 'function') {
    try {
      await sincronizarColetasRemotas();
    } catch {
      // prossegue com cache local
    }
  }

  // Formatação de data amigável DD/MM/AAAA
  let dataFormatada = '';
  const dataRaw = String(input.dataEnvio || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(dataRaw)) {
    const [ano, mes, dia] = dataRaw.split('-');
    dataFormatada = `${dia}/${mes}/${ano}`;
  } else if (/^\d{2}\/\d{2}\/\d{4}$/.test(dataRaw)) {
    dataFormatada = dataRaw;
  } else {
    const agora = new Date();
    const d = String(agora.getDate()).padStart(2, '0');
    const m = String(agora.getMonth() + 1).padStart(2, '0');
    const y = agora.getFullYear();
    dataFormatada = `${d}/${m}/${y}`;
  }

  const unidadeFormatada = (input.unidadeNome || input.unidadeId || 'MTZ').trim();
  const coletadoraFormatada = (input.usuarioNome || 'Unidade').trim();

  // Código oficial criado para o lote do envio da unidade em /app/coleta.
  // Exemplo da regra do usuário: lote de Brejinho do dia 11/11 -> código: "bre1111".
  const codigoLote = gerarCodigoLoteColeta(unidadeFormatada, input.dataEnvio);
  const idDeterministicoLote = gerarIdLoteUnidade(codigoLote, dataFormatada);

  // Análise dos códigos de barras segundo o padrão do laboratório
  const analises = entradasUnicas.map((entry) => ({
    ...analisarEtiquetaColeta(entry.codigoOriginal),
    quantidadeTubos: entry.quantidadeTubos,
  }));

  const todas = obterColetas().map((c) => ({
    ...c,
    amostras: [...c.amostras],
  }));

  const agoraIso = new Date().toISOString();
  const atendimentosProcessados: ColetaAtendimento[] = [];

  const cIdx = todas.findIndex(
    (c) =>
      c.id === idDeterministicoLote ||
      chaveUnicaLoteUnidade(c) === `${codigoLote.toLowerCase()}__${dataFormatada.replace(/\D/g, '')}`
  );

  if (cIdx !== -1) {
    // Lote já existe (ex: remessa complementar/append da mesma unidade na mesma data): mesclar novos tubos e atualizar quantidades
    const coletaExistente = todas[cIdx];
    const amostrasAtualizadas = coletaExistente.amostras.map((a) => ({
      ...a,
      coletaId: idDeterministicoLote,
    }));
    const indicePorCodigo = new Map<string, number>();
    amostrasAtualizadas.forEach((a, idx) => {
      indicePorCodigo.set(a.codigoBarrasEtiqueta.trim().toLowerCase(), idx);
    });

    let alterouAmostras = false;
    analises.forEach((item, itemIdx) => {
      const chave = item.codigoBarras.toLowerCase();
      const idxExistente = indicePorCodigo.get(chave);
      if (idxExistente === undefined) {
        amostrasAtualizadas.push({
          id: `am-${Date.now()}-${itemIdx}`,
          coletaId: idDeterministicoLote,
          codigoBarrasEtiqueta: item.codigoBarras,
          tipoOrigem: item.tipoOrigem,
          codigoTipoExame: item.codigoTipoExame,
          situacaoColeta: 'coletado',
          quantidadeTubos: Math.max(1, item.quantidadeTubos),
          bipsConfirmados: 0,
          bipadoRegistro: true,
          dataHoraRegistro: agoraIso,
          bipadoConfirmacao: false,
          statusItem: 'pendente',
        });
        indicePorCodigo.set(chave, amostrasAtualizadas.length - 1);
        alterouAmostras = true;
      } else {
        const atual = amostrasAtualizadas[idxExistente];
        const qtdAtual = Math.max(1, Number(atual.quantidadeTubos || 1));
        const novaQtd = Math.max(qtdAtual, item.quantidadeTubos);
        if (novaQtd !== qtdAtual) {
          const bipsAtuais = atual.bipadoConfirmacao
            ? Math.max(qtdAtual, Number(atual.bipsConfirmados || qtdAtual))
            : Math.max(0, Number(atual.bipsConfirmados || 0));
          const aindaConfirmada = bipsAtuais >= novaQtd;
          amostrasAtualizadas[idxExistente] = {
            ...atual,
            quantidadeTubos: novaQtd,
            bipsConfirmados: Math.min(bipsAtuais, novaQtd),
            bipadoConfirmacao: aindaConfirmada,
            statusItem: aindaConfirmada ? 'coletado' : 'pendente',
          };
          alterouAmostras = true;
        }
      }
    });

    const coletadoraExistenteLimpa = String(coletaExistente.coletadora || '').trim();
    const deveAtualizarColetadora =
      (!coletadoraExistenteLimpa || coletadoraExistenteLimpa.toLowerCase() === 'unidade') &&
      coletadoraFormatada.toLowerCase() !== 'unidade';
    const coletadoraFinal = deveAtualizarColetadora
      ? coletadoraFormatada
      : coletadoraExistenteLimpa || coletadoraFormatada;

    if (alterouAmostras || deveAtualizarColetadora || coletaExistente.id !== idDeterministicoLote) {
      if (coletaExistente.id !== idDeterministicoLote) {
        idsLotesDuplicadosPendentesExclusao.add(coletaExistente.id);
      }
      const { status, totalAmostras, amostrasConfirmadas } = recalcularStatusColeta(amostrasAtualizadas);
      const atualizada: ColetaAtendimento = {
        ...coletaExistente,
        id: idDeterministicoLote,
        unidade: coletaExistente.unidade || unidadeFormatada,
        coletadora: coletadoraFinal,
        amostras: amostrasAtualizadas,
        status,
        totalAmostras,
        amostrasConfirmadas,
        atualizadoEm: agoraIso,
      };
      todas[cIdx] = atualizada;
      atendimentosProcessados.push(atualizada);
    } else {
      atendimentosProcessados.push(coletaExistente);
    }
  } else {
    // Novo lote de remessa recebido da unidade (ID determinístico evita duplicação em múltiplos computadores)
    const novoId = idDeterministicoLote;
    const amostrasItems: ColetaAmostraItem[] = analises.map((item, itemIdx) => ({
      id: `am-${codigoLote.toLowerCase()}-${itemIdx}`,
      coletaId: novoId,
      codigoBarrasEtiqueta: item.codigoBarras,
      tipoOrigem: item.tipoOrigem,
      codigoTipoExame: item.codigoTipoExame,
      situacaoColeta: 'coletado',
      quantidadeTubos: Math.max(1, item.quantidadeTubos),
      bipsConfirmados: 0,
      bipadoRegistro: true,
      dataHoraRegistro: agoraIso,
      bipadoConfirmacao: false,
      statusItem: 'pendente',
    }));

    const { status, totalAmostras, amostrasConfirmadas } = recalcularStatusColeta(amostrasItems);

    const novoAtendimento: ColetaAtendimento = {
      id: novoId,
      codigo: codigoLote,
      data: dataFormatada,
      pacienteNome: `Lote ${codigoLote.toUpperCase()} - ${unidadeFormatada}`,
      unidade: unidadeFormatada,
      coletadora: coletadoraFormatada,
      conferente: undefined,
      status,
      amostras: amostrasItems,
      totalAmostras,
      amostrasConfirmadas,
      criadoEm: agoraIso,
      atualizadoEm: agoraIso,
    };

    todas.unshift(novoAtendimento);
    atendimentosProcessados.push(novoAtendimento);
  }

  salvarColetas(todas);

  if (!isTestEnv() && typeof fetch === 'function' && atendimentosProcessados.length > 0) {
    try {
      await Promise.race([
        Promise.all([
          salvarItensIndividuaisSupabase(atendimentosProcessados),
          filaEscritaRemota,
        ]),
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ]);
    } catch (e) {
      console.warn('Erro ao sincronizar lote de amostras no Supabase:', e);
    }
  }

  return atendimentosProcessados;
};

let ultimaReconciliacaoAmostras: { dataIso: string; timestamp: number } | null = null;
let reconciliacaoAmostrasEmAndamento: Promise<ColetaAtendimento[]> | null = null;

const converterDataFiltroParaIntervaloIso = (
  dataFiltro?: string
): { startDate: string; endDate: string; chaveCache: string } => {
  const limpa = String(dataFiltro || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(limpa)) {
    return { startDate: limpa, endDate: limpa, chaveCache: limpa };
  }
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(limpa)) {
    const [dia, mes, ano] = limpa.split('/');
    const iso = `${ano}-${mes}-${dia}`;
    return { startDate: iso, endDate: iso, chaveCache: iso };
  }
  // Quando "Todos os dias" estiver selecionado (filtro vazio), reconcilia os últimos 7 dias
  const agora = new Date();
  const fmtIso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const inicio = new Date(agora.getTime() - 7 * 86_400_000);
  const endDate = fmtIso(agora);
  const startDate = fmtIso(inicio);
  return { startDate, endDate, chaveCache: `${startDate}..${endDate}` };
};

/**
 * Reconcilia os envios de amostras registrados no banco de Amostras (/amostras/samples/events)
 * com a Triagem de Coleta (/app/coleta), garantindo que envios feitos pelo Histórico de Envios
 * ou em outros computadores sempre apareçam automaticamente na Triagem.
 */
export const sincronizarLotesAmostrasParaTriagem = async (
  dataFiltro?: string,
  opcoes?: { forcar?: boolean }
): Promise<ColetaAtendimento[]> => {
  if (isTestEnv() || typeof fetch !== 'function') {
    return obterColetas();
  }

  const { startDate, endDate, chaveCache } = converterDataFiltroParaIntervaloIso(dataFiltro);
  const agora = Date.now();
  if (
    !opcoes?.forcar &&
    ultimaReconciliacaoAmostras &&
    ultimaReconciliacaoAmostras.dataIso === chaveCache &&
    agora - ultimaReconciliacaoAmostras.timestamp < 8_000
  ) {
    return obterColetas();
  }

  if (reconciliacaoAmostrasEmAndamento) {
    return reconciliacaoAmostrasEmAndamento;
  }

  reconciliacaoAmostrasEmAndamento = (async () => {
    try {
      const [, eventos, unidades] = await Promise.all([
        sincronizarColetasRemotas(),
        amostrasListEvents({
          event_type: 'sent',
          start_date: startDate,
          end_date: endDate,
        }),
        amostrasListUnits().catch(() => []),
      ]);

      ultimaReconciliacaoAmostras = { dataIso: chaveCache, timestamp: Date.now() };

      if (!Array.isArray(eventos) || eventos.length === 0) {
        return obterColetas();
      }

      const mapaUnidades = new Map<string, string>();
      for (const u of unidades || []) {
        if (u?.id && u?.name) mapaUnidades.set(String(u.id), String(u.name));
        if (u?.code && u?.name) mapaUnidades.set(String(u.code), String(u.name));
      }

      type GrupoLote = {
        unitId: string;
        unidadeNome: string;
        sendDate: string;
        batchId?: string;
        usuarioNome?: string;
        codigos: string[];
      };

      const grupos = new Map<string, GrupoLote>();

      for (const ev of eventos) {
        if (ev.event_type !== 'sent') continue;
        const barcode = String(ev.barcode || '').trim();
        if (!barcode || barcode === '__BOX__') continue;

        const unitId = String(ev.unit_id || '').trim();
        const unidadeNome =
          String(ev.unit_name || '').trim() ||
          (unitId ? mapaUnidades.get(unitId) : '') ||
          unitId;
        if (!unidadeNome) continue;

        const sendDate = String(ev.send_date || endDate).trim() || endDate;
        const chave = `${unitId || unidadeNome.toLowerCase()}__${sendDate}`;

        const existente = grupos.get(chave);
        const userNameLimpo = String(ev.user_name || '').trim();

        if (existente) {
          existente.codigos.push(barcode);
          if (!existente.batchId && ev.batch_id) existente.batchId = String(ev.batch_id);
          if (!existente.usuarioNome && userNameLimpo && userNameLimpo.toLowerCase() !== 'unidade') {
            existente.usuarioNome = userNameLimpo;
          }
        } else {
          grupos.set(chave, {
            unitId: unitId || unidadeNome,
            unidadeNome,
            sendDate,
            batchId: ev.batch_id ? String(ev.batch_id) : undefined,
            usuarioNome:
              userNameLimpo && userNameLimpo.toLowerCase() !== 'unidade' ? userNameLimpo : undefined,
            codigos: [barcode],
          });
        }
      }

      if (grupos.size === 0) {
        return obterColetas();
      }

      const coletasAtuais = obterColetas();
      let alterou = false;

      for (const grupo of grupos.values()) {
        const codigoLote = gerarCodigoLoteColeta(grupo.unidadeNome, grupo.sendDate);
        const coletaExistente = coletasAtuais.find(
          (c) => c.codigo.toLowerCase() === codigoLote.toLowerCase()
        );

        const contagemGrupo = new Map<string, number>();
        for (const cod of grupo.codigos) {
          const chave = cod.trim().toLowerCase();
          if (!chave) continue;
          contagemGrupo.set(chave, (contagemGrupo.get(chave) || 0) + 1);
        }

        let precisaAtualizar = !coletaExistente;

        if (coletaExistente) {
          const mapaExistente = new Map<string, number>();
          for (const a of coletaExistente.amostras) {
            mapaExistente.set(
              a.codigoBarrasEtiqueta.trim().toLowerCase(),
              Math.max(1, Number(a.quantidadeTubos || 1))
            );
          }

          let faltaCodigoOuQuantidade = false;
          for (const [chave, qtdHistorico] of contagemGrupo.entries()) {
            const qtdAtual = mapaExistente.get(chave);
            if (qtdAtual === undefined || qtdAtual < qtdHistorico) {
              faltaCodigoOuQuantidade = true;
              break;
            }
          }

          const coletadoraPrecisaCorrecao =
            (!coletaExistente.coletadora ||
              coletaExistente.coletadora.trim().toLowerCase() === 'unidade') &&
            Boolean(grupo.usuarioNome);
          precisaAtualizar = faltaCodigoOuQuantidade || coletadoraPrecisaCorrecao;
        }

        if (precisaAtualizar) {
          await registrarLoteAmostrasParaColeta(
            {
              batchId: grupo.batchId,
              unidadeNome: grupo.unidadeNome,
              unidadeId: grupo.unitId,
              usuarioNome: grupo.usuarioNome,
              dataEnvio: grupo.sendDate,
              codigosBarras: grupo.codigos,
            },
            { pularSyncInicial: true }
          );
          alterou = true;
        }
      }

      const coletasParaReconciliarAmostras: ColetaAtendimento[] = [];
      for (const c of coletasAtuais) {
        const uNorm = normalizarSemAcento(c.unidade);
        if (!uNorm || uNorm === 'mtz' || uNorm === 'matriz') continue;
        if (c.amostras.some((a) => a.bipadoConfirmacao || (Number(a.bipsConfirmados || 0) > 0))) {
          coletasParaReconciliarAmostras.push(c);
        }
      }
      if (coletasParaReconciliarAmostras.length > 0) {
        void sincronizarConfirmacoesTriagemParaAmostras(coletasParaReconciliarAmostras);
      }

      return alterou ? obterColetas() : coletasAtuais;
    } catch (err) {
      console.warn('Erro ao reconciliar lotes de amostras com Triagem de Coleta:', err);
      return obterColetas();
    } finally {
      reconciliacaoAmostrasEmAndamento = null;
    }
  })();

  return reconciliacaoAmostrasEmAndamento;
};

const syncConfirmacoesEmAndamento = new Map<string, Promise<void>>();

const converterDataBrParaIso = (dataBr?: string): string => {
  const limpa = String(dataBr || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(limpa)) return limpa;
  const match = limpa.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (match) return `${match[3]}-${match[2]}-${match[1]}`;
  return '';
};

/**
 * Sincroniza amostras confirmadas na Triagem (/app/coleta) para a tabela de eventos
 * de Amostras (/amostras/samples/batch com event_type='received'), garantindo que
 * o Histórico de Envios e as Unidades exibam exatamente o mesmo status da Triagem.
 */
export const sincronizarConfirmacoesTriagemParaAmostras = async (
  coletasAlvo: ColetaAtendimento[],
): Promise<void> => {
  if (isTestEnv() || typeof fetch !== 'function' || !Array.isArray(coletasAlvo) || coletasAlvo.length === 0) {
    return;
  }

  const sess = getSession();
  const role = String(sess?.role || '').trim().toLowerCase();
  if (role === 'unidade') return;

  const coletasElegiveis = coletasAlvo.filter((c) => {
    const u = normalizarSemAcento(c?.unidade);
    if (!u || u === 'mtz' || u === 'matriz') return false;
    return Array.isArray(c?.amostras) && c.amostras.some(
      (a) => a.bipadoConfirmacao || Number(a.bipsConfirmados || 0) > 0,
    );
  });

  if (coletasElegiveis.length === 0) return;

  try {
    const unidades = await amostrasListUnits().catch(() => []);
    if (!Array.isArray(unidades) || unidades.length === 0) return;

    for (const coleta of coletasElegiveis) {
      const sendDate = converterDataBrParaIso(coleta.data);
      if (!sendDate) continue;

      const uNorm = normalizarSemAcento(coleta.unidade);
      const unitMatch = unidades.find((u) => {
        const nameNorm = normalizarSemAcento(u.name);
        const codeNorm = normalizarSemAcento(u.code);
        const idNorm = normalizarSemAcento(u.id);
        return (
          (nameNorm && nameNorm === uNorm) ||
          (codeNorm && codeNorm === uNorm) ||
          (idNorm && idNorm === uNorm) ||
          gerarCodigoLoteColeta(u.name, sendDate).toLowerCase() === String(coleta.codigo || '').trim().toLowerCase()
        );
      });
      if (!unitMatch?.id) continue;

      const lockKey = `${unitMatch.id}::${sendDate}`;
      const emCurso = syncConfirmacoesEmAndamento.get(lockKey);
      if (emCurso) {
        await emCurso;
        continue;
      }

      const tarefa = (async () => {
        try {
          const eventos = await amostrasListEvents({
            unit_id: unitMatch.id,
            start_date: sendDate,
            end_date: sendDate,
          });
          const listaEventos = Array.isArray(eventos) ? eventos : [];
          const sentCountMap = new Map<string, number>();
          const receivedCountMap = new Map<string, number>();

          for (const ev of listaEventos) {
            const bc = String(ev?.barcode || '').trim().toLowerCase();
            if (!bc || bc === '__box__') continue;
            if (ev.event_type === 'sent') {
              sentCountMap.set(bc, (sentCountMap.get(bc) || 0) + 1);
            } else if (ev.event_type === 'received') {
              receivedCountMap.set(bc, (receivedCountMap.get(bc) || 0) + 1);
            }
          }

          const barcodesParaEmitir: string[] = [];
          for (const am of coleta.amostras) {
            const bcBruto = String(am.codigoBarrasEtiqueta || '').trim();
            const bcNorm = bcBruto.toLowerCase();
            if (!bcNorm) continue;

            const totalTubos = Math.max(1, Number(am.quantidadeTubos || 1));
            const bipsTriagem = am.bipadoConfirmacao
              ? Math.max(totalTubos, sentCountMap.get(bcNorm) || 0)
              : Math.max(0, Number(am.bipsConfirmados || 0));

            const jaRecebidos = receivedCountMap.get(bcNorm) || 0;
            const faltantes = Math.max(0, bipsTriagem - jaRecebidos);
            for (let i = 0; i < faltantes; i++) {
              barcodesParaEmitir.push(bcBruto);
            }
            if (faltantes > 0) {
              receivedCountMap.set(bcNorm, jaRecebidos + faltantes);
            }
          }

          if (barcodesParaEmitir.length > 0) {
            await amostrasCreateBatch({
              unit_id: unitMatch.id,
              send_date: sendDate,
              event_type: 'received',
              barcodes: barcodesParaEmitir,
            });
          }
        } catch (errSync) {
          console.warn('Erro ao sincronizar confirmações da Triagem para Amostras:', errSync);
        } finally {
          syncConfirmacoesEmAndamento.delete(lockKey);
        }
      })();

      syncConfirmacoesEmAndamento.set(lockKey, tarefa);
      await tarefa;
    }
  } catch (err) {
    console.warn('Erro ao sincronizar confirmações da Triagem para Amostras:', err);
  }
};

export const sincronizarConfiguracaoColeta = async (
  opcoes?: { forcar?: boolean }
): Promise<ConfiguracaoColetaParametros> => {
  if (isTestEnv() || typeof fetch !== 'function') {
    return obterConfiguracaoColeta();
  }

  if (syncConfiguracaoEmAndamento && !opcoes?.forcar) {
    return syncConfiguracaoEmAndamento;
  }

  syncConfiguracaoEmAndamento = (async () => {
    try {
      const session = getSession();
      const queryMatriz =
        session?.matrizSlug ||
        (typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('matriz') || ''
          : '');
      const url = queryMatriz
        ? `${SERVER_COLETA_CONFIG_URL}?matriz=${encodeURIComponent(queryMatriz)}`
        : SERVER_COLETA_CONFIG_URL;

      const res = await fetch(url, {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${publicAnonKey}`,
          apikey: publicAnonKey,
          ...buildAuthHeaders(),
        },
      });

      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.config) {
          return definirConfiguracaoColetaLocal(data.config, true);
        }
      }
    } catch (err) {
      console.warn('Erro ao buscar configuração de coleta no servidor:', err);
    }

    try {
      const urlKv = `${SUPABASE_KV_URL}?key=eq.${encodeURIComponent(SUPABASE_COLETA_CONFIG_KV_KEY)}&select=value`;
      const resKv = await fetch(urlKv, {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${publicAnonKey}`,
          apikey: publicAnonKey,
        },
      });
      if (resKv.ok) {
        const rows = await resKv.json().catch(() => []);
        if (Array.isArray(rows) && rows[0]?.value) {
          const parsed =
            typeof rows[0].value === 'string' ? JSON.parse(rows[0].value) : rows[0].value;
          return definirConfiguracaoColetaLocal(parsed, true);
        }
      }
    } catch (err) {
      console.warn('Erro ao buscar fallback KV da configuração de coleta:', err);
    }

    return obterConfiguracaoColeta();
  })().finally(() => {
    syncConfiguracaoEmAndamento = null;
  });

  return syncConfiguracaoEmAndamento;
};

export const salvarConfiguracaoColeta = async (
  novaConfig: ConfiguracaoColetaParametros
): Promise<ConfiguracaoColetaParametros> => {
  const erroValidacao = validarConfiguracaoColeta(novaConfig);
  if (erroValidacao) {
    throw new Error(erroValidacao);
  }

  const session = getSession();
  const payload = normalizarConfiguracaoColeta({
    ...novaConfig,
    atualizadoEm: new Date().toISOString(),
    atualizadoPor: session?.nome || session?.email || 'Gestor',
  });

  if (!isTestEnv() && typeof fetch === 'function') {
    const res = await fetch(SERVER_COLETA_CONFIG_URL, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
        'Content-Type': 'application/json',
        ...buildAuthHeaders(),
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        data?.error || 'Não foi possível salvar a configuração de coleta no servidor.'
      );
    }

    return definirConfiguracaoColetaLocal(data?.config || payload, true);
  }

  return definirConfiguracaoColetaLocal(payload, true);
};


