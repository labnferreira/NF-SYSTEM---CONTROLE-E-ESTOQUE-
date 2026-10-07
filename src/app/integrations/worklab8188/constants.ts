import type { Session } from '../../utils/session';
import type { UnidadeWorklabConfig } from './types';
import type { MapaConfiguracaoUnidades } from '../../services/faturamentoUnidadesService';
import { normalizarTexto } from '../../utils/planilhaFaturamentoParser';

export const MATRIZ_8188_ID = '8188';

/**
 * Validação rigorosa de multi-tenant: garante que apenas a Matriz ID 8188
 * tenha acesso às interfaces e rotinas do Worklab.
 */
export const isMatriz8188 = (session: Session | null | undefined): boolean => {
  if (!session) return false;
  const codigo = String(session.matrizCodigo || '').trim();
  const slug = String(session.matrizSlug || '').trim();
  return codigo === MATRIZ_8188_ID || slug === MATRIZ_8188_ID;
};

/**
 * As 10 unidades estritas da Matriz 8188 com regras operacionais de sábados
 * e tratamento automático da divisão Cartão Fidelidade de Serra Negra (CFS).
 */
export const UNIDADES_WORKLAB_8188: UnidadeWorklabConfig[] = [
  {
    codigo: 'CAC',
    nomeWorklab: 'Cacimba de Areia',
    nomeNFSystem: 'Cacimba de Areia',
    abreAosSabados: false,
    termoBusca: 'Cacimba de Areia',
  },
  {
    codigo: 'DET',
    nomeWorklab: 'DETRAN',
    nomeNFSystem: 'DETRAN',
    abreAosSabados: true,
    termoBusca: 'DETRAN',
  },
  {
    codigo: 'JTB',
    nomeWorklab: 'Jatobá',
    nomeNFSystem: 'Jatobá',
    abreAosSabados: false,
    termoBusca: 'Jatobá',
  },
  {
    codigo: 'SBG',
    nomeWorklab: 'São José do Sabugi',
    nomeNFSystem: 'SJ Sabugi',
    abreAosSabados: false,
    termoBusca: 'Sabugi',
  },
  {
    codigo: 'VIS',
    nomeWorklab: 'Vista Serrana',
    nomeNFSystem: 'Vista Serrana',
    abreAosSabados: false,
    termoBusca: 'Vista Serrana',
  },
  {
    codigo: 'SJE',
    nomeWorklab: 'São José de Espinharas',
    nomeNFSystem: 'SJ Espinharas',
    abreAosSabados: false,
    termoBusca: 'Espinharas',
  },
  {
    codigo: 'CON',
    nomeWorklab: 'Condado',
    nomeNFSystem: 'Condado',
    abreAosSabados: false,
    termoBusca: 'Condado',
  },
  {
    codigo: 'SNE',
    nomeWorklab: 'Serra Negra',
    nomeNFSystem: 'Serra Negra',
    abreAosSabados: true,
    termoBusca: 'Serra Negra',
  },
  {
    codigo: 'SNE_CFS',
    nomeWorklab: 'Serra Negra (CFS)',
    nomeNFSystem: 'Serra Negra',
    divisaoId: 'div_2',
    divisaoNome: 'CARTÃO FIDELIDADE - SN',
    abreAosSabados: true,
    termoBusca: 'CARTÃO FIDELIDADE - SN',
  },
  {
    codigo: 'MTZ',
    nomeWorklab: 'Matriz',
    nomeNFSystem: 'Matriz',
    abreAosSabados: true,
    termoBusca: 'Matriz',
  },
];

export const CODIGOS_SABADO_8188 = new Set(['DET', 'SNE', 'SNE_CFS', 'MTZ']);

/**
 * Calcula a data alvo para busca no Worklab baseado no dia da semana e unidades com sábado
 */
export const calcularDataAlvoWorklab = (
  codigoUnidade: string,
  dataBase: Date = new Date()
): { dataAlvo: Date; dataIso: string; dataFormatadaBR: string; ehSabado: boolean } => {
  const diaSemana = dataBase.getDay(); // 0 = Dom, 1 = Seg, ..., 6 = Sáb
  const abreSabado = CODIGOS_SABADO_8188.has(codigoUnidade);
  const dataAlvo = new Date(dataBase);

  let ehSabado = false;
  if (diaSemana === 1) {
    // Segunda-feira
    if (abreSabado) {
      dataAlvo.setDate(dataBase.getDate() - 2); // Sábado
      ehSabado = true;
    } else {
      dataAlvo.setDate(dataBase.getDate() - 3); // Sexta-feira
    }
  } else if (diaSemana === 0) {
    // Domingo
    if (abreSabado) {
      dataAlvo.setDate(dataBase.getDate() - 1); // Sábado
      ehSabado = true;
    } else {
      dataAlvo.setDate(dataBase.getDate() - 2); // Sexta-feira
    }
  } else {
    // Terça a Sábado: busca o dia anterior
    dataAlvo.setDate(dataBase.getDate() - 1);
  }

  const ano = dataAlvo.getFullYear();
  const mes = String(dataAlvo.getMonth() + 1).padStart(2, '0');
  const dia = String(dataAlvo.getDate()).padStart(2, '0');

  return {
    dataAlvo,
    dataIso: `${ano}-${mes}-${dia}`,
    dataFormatadaBR: `${dia}/${mes}/${ano}`,
    ehSabado,
  };
};

/**
 * Gera um código/sigla seguro e único de 3-4 caracteres para uma nova unidade
 */
export const gerarCodigoUnidadeWorklab = (
  nomeUnidade: string,
  codigosExistentes: Set<string>
): string => {
  const limpo = normalizarTexto(nomeUnidade)
    .replace(/[^a-z0-9]/gi, '')
    .toUpperCase();

  // 1. Tenta pegar os primeiros 3 caracteres
  let sigla = limpo.slice(0, 3);
  if (sigla.length < 3) {
    sigla = sigla.padEnd(3, 'X');
  }
  if (!codigosExistentes.has(sigla)) {
    return sigla;
  }

  // 2. Tenta pegar os primeiros 4 caracteres
  if (limpo.length >= 4) {
    sigla = limpo.slice(0, 4);
    if (!codigosExistentes.has(sigla)) {
      return sigla;
    }
  }

  // 3. Sufixo numérico caso haja colisão (ex: NO1, NO2...)
  let idx = 1;
  const prefixo = sigla.slice(0, 2);
  while (codigosExistentes.has(`${prefixo}${idx}`)) {
    idx++;
  }
  return `${prefixo}${idx}`;
};

/**
 * Retorna a lista de unidades para o mapeamento da Central Worklab.
 * Se uma nova unidade estiver configurada como 'fatura' (temFaturamento === true / !== false)
 * em Configuração das Unidades (Faturamento e Metas), ela é incluída dinamicamente no mapeamento.
 */
export const obterUnidadesWorklabMapeamento = (
  configUnidades?: MapaConfiguracaoUnidades | null,
  nomesOuUnidades?: Array<string | { nome?: string; slug?: string }>
): UnidadeWorklabConfig[] => {
  const buscarConfigUnidade = (nome: string) => {
    if (!configUnidades) return null;
    const n = normalizarTexto(nome);
    if (configUnidades[n]) return configUnidades[n];
    for (const [chave, val] of Object.entries(configUnidades)) {
      if (normalizarTexto(chave) === n || (val?.unidadeNome && normalizarTexto(val.unidadeNome) === n)) {
        return val;
      }
    }
    return null;
  };

  // Unidades base ativas (respeitando desmarcação explícita se houver)
  const baseUnitsAtivas = UNIDADES_WORKLAB_8188.filter((u) => {
    if (!configUnidades) return true;
    if (u.codigo === 'SNE_CFS') {
      const cfgSN = buscarConfigUnidade('Serra Negra');
      return cfgSN ? cfgSN.temFaturamento !== false : true;
    }
    const cfg = buscarConfigUnidade(u.nomeNFSystem);
    return cfg ? cfg.temFaturamento !== false : true;
  });

  const lista: UnidadeWorklabConfig[] = [...baseUnitsAtivas];
  const codigosUsados = new Set(lista.map((u) => u.codigo.toUpperCase()));
  const nomesMapeadosNorm = new Set<string>();

  lista.forEach((u) => {
    nomesMapeadosNorm.add(normalizarTexto(u.nomeNFSystem));
    nomesMapeadosNorm.add(normalizarTexto(u.nomeWorklab));
    if (u.termoBusca) nomesMapeadosNorm.add(normalizarTexto(u.termoBusca));
  });

  // 1. Unidades de configUnidades com faturamento marcado ("Fatura")
  if (configUnidades) {
    Object.entries(configUnidades).forEach(([chaveNorm, cfg]) => {
      if (!cfg) return;
      // Se não fatura, não mapeia na Central Worklab
      if (cfg.temFaturamento === false) return;

      const nome = (cfg.unidadeNome || chaveNorm).trim();
      if (!nome) return;
      const norm = normalizarTexto(nome);
      if (nomesMapeadosNorm.has(norm)) return;

      const codigo = gerarCodigoUnidadeWorklab(nome, codigosUsados);
      codigosUsados.add(codigo);
      nomesMapeadosNorm.add(norm);

      lista.push({
        codigo,
        nomeWorklab: nome,
        nomeNFSystem: nome,
        abreAosSabados: false,
        termoBusca: nome,
      });
    });
  }

  // 2. Unidades registradas adicionais passadas em nomesOuUnidades (unidadesList / nomesUnidades)
  if (nomesOuUnidades && Array.isArray(nomesOuUnidades)) {
    nomesOuUnidades.forEach((item) => {
      const nome = typeof item === 'string' ? item.trim() : item?.nome?.trim();
      if (!nome) return;
      const norm = normalizarTexto(nome);
      if (nomesMapeadosNorm.has(norm)) return;

      const cfg = configUnidades ? configUnidades[norm] : null;
      // Se tiver configuração explícita e temFaturamento for falso, ignora
      if (cfg && cfg.temFaturamento === false) return;

      const slug = typeof item !== 'string' && item.slug ? item.slug.trim().toUpperCase() : '';
      let codigo = slug && slug.length >= 2 && slug.length <= 4 && !codigosUsados.has(slug)
        ? slug
        : gerarCodigoUnidadeWorklab(nome, codigosUsados);

      codigosUsados.add(codigo);
      nomesMapeadosNorm.add(norm);

      lista.push({
        codigo,
        nomeWorklab: nome,
        nomeNFSystem: nome,
        abreAosSabados: false,
        termoBusca: nome,
      });
    });
  }

  return lista;
};
