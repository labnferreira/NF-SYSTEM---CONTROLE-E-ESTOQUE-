import { EstoqueHistoricoEvento, normalizarItensHistorico } from './estoqueHistoricoApi';

export interface EntradaItemHistorico {
  id?: string;
  data: string;
  quantidade: number;
  responsavel: string;
  fornecedor?: string;
  lote?: string;
}

export interface SaidaUnidadeMovimentacao {
  id?: string;
  data: string;
  quantidade: number;
  responsavel: string;
  origem?: string;
  justificativa?: string;
  lote?: string;
}

export interface SaidaPorUnidade {
  unidadeKey: string;
  unidadeNome: string;
  totalQuantidade: number;
  numeroEnvios: number;
  ultimaSaida: string;
  movimentacoes: SaidaUnidadeMovimentacao[];
}

export interface ResumoItemHistorico {
  termoBuscado: string;
  totalEntradas: number;
  quantidadeRegistrosEntrada: number;
  ultimaEntrada: string | null;
  entradas: EntradaItemHistorico[];
  totalSaidas: number;
  quantidadeRegistrosSaida: number;
  ultimaSaida: string | null;
  saidasPorUnidade: SaidaPorUnidade[];
}

function formatarNomeUnidade(slugOuNome?: string): string {
  const raw = String(slugOuNome || '').trim();
  if (!raw) return 'Unidade não informada';
  if (raw.includes(' ') && !raw.includes('-')) return raw;
  return raw
    .split(/[-_]+/)
    .filter(Boolean)
    .map((parte) => parte.charAt(0).toUpperCase() + parte.slice(1).toLowerCase())
    .join(' ');
}

function extrairUnidadeDestinoEvento(ev: EstoqueHistoricoEvento): string | null {
  const slug = String(ev.unidadeSlug || '').trim();
  if (slug && slug.toLowerCase() !== 'matriz') {
    return slug;
  }

  const destinoDireto = String((ev as any).unidadeDestino || '').trim();
  if (destinoDireto && destinoDireto.toLowerCase() !== 'matriz') {
    return destinoDireto;
  }

  const justificativa = String(ev.justificativa || '').trim();
  if (justificativa) {
    const matchDestino = justificativa.match(/destino\s*:\s*([^|]+)/i);
    if (matchDestino && matchDestino[1]) {
      const nome = matchDestino[1].trim();
      if (nome && nome.toLowerCase() !== 'matriz') {
        return nome;
      }
    }
  }

  return null;
}

function obterResponsavelEvento(ev: EstoqueHistoricoEvento): string {
  const nome = ev.actor?.name?.trim();
  if (nome) return nome;
  const email = ev.actor?.email?.trim();
  if (email) return email;
  return 'Sistema';
}

export function extrairNomesItensHistorico(eventos: EstoqueHistoricoEvento[]): string[] {
  const mapa = new Map<string, string>();
  for (const ev of eventos) {
    const itens = normalizarItensHistorico(ev.itens);
    for (const item of itens) {
      const nome = String(item?.nome || '').trim();
      if (!nome) continue;
      const chave = nome.toLowerCase();
      if (!mapa.has(chave)) {
        mapa.set(chave, nome);
      }
    }
  }
  return Array.from(mapa.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function calcularResumoItemHistorico(
  eventos: EstoqueHistoricoEvento[],
  termoItem: string
): ResumoItemHistorico {
  const termo = termoItem.trim().toLowerCase();
  const entradas: EntradaItemHistorico[] = [];
  const mapaUnidades = new Map<string, SaidaPorUnidade>();

  let totalEntradas = 0;
  let totalSaidas = 0;
  let quantidadeRegistrosSaida = 0;

  if (!termo) {
    return {
      termoBuscado: termoItem,
      totalEntradas: 0,
      quantidadeRegistrosEntrada: 0,
      ultimaEntrada: null,
      entradas: [],
      totalSaidas: 0,
      quantidadeRegistrosSaida: 0,
      ultimaSaida: null,
      saidasPorUnidade: [],
    };
  }

  for (const ev of eventos) {
    const itens = normalizarItensHistorico(ev.itens);
    const itensCorrespondentes = itens.filter((item) => {
      const nome = String(item?.nome || '').toLowerCase();
      const codigo = String(item?.codigo || '').toLowerCase();
      return nome.includes(termo) || codigo.includes(termo);
    });

    if (itensCorrespondentes.length === 0) continue;

    const isEntrada = ev.type === 'estoque_entrada_registrada' || ev.movimento === 'entrada';
    const isSaida = ev.movimento === 'saida' || ev.movimento === 'transferencia';

    if (!isEntrada && !isSaida) continue;

    const quantidadeEvento = itensCorrespondentes.reduce((acc, item) => {
      const qtd = Number(item?.quantidade);
      if (Number.isFinite(qtd) && qtd > 0) return acc + qtd;
      return acc;
    }, 0);

    const qtdFinal =
      quantidadeEvento > 0
        ? quantidadeEvento
        : Number(ev.quantidade) > 0
          ? Number(ev.quantidade)
          : 0;

    const responsavel = obterResponsavelEvento(ev);
    const primeiroLote = itensCorrespondentes.find((i) => i.lote)?.lote;

    if (isEntrada) {
      totalEntradas += qtdFinal;
      entradas.push({
        id: ev.id,
        data: ev.at,
        quantidade: qtdFinal,
        responsavel,
        fornecedor: ev.fornecedor,
        lote: primeiroLote,
      });
    } else if (isSaida) {
      totalSaidas += qtdFinal;
      quantidadeRegistrosSaida += 1;

      const unidadeRaw = extrairUnidadeDestinoEvento(ev) || '';
      const unidadeKey = unidadeRaw.trim().toLowerCase() || 'matriz';
      const unidadeNome = unidadeRaw ? formatarNomeUnidade(unidadeRaw) : 'Matriz (uso interno)';

      if (!mapaUnidades.has(unidadeKey)) {
        mapaUnidades.set(unidadeKey, {
          unidadeKey,
          unidadeNome,
          totalQuantidade: 0,
          numeroEnvios: 0,
          ultimaSaida: ev.at,
          movimentacoes: [],
        });
      }

      const grupo = mapaUnidades.get(unidadeKey)!;
      grupo.totalQuantidade += qtdFinal;
      grupo.numeroEnvios += 1;
      if (ev.at && (!grupo.ultimaSaida || ev.at > grupo.ultimaSaida)) {
        grupo.ultimaSaida = ev.at;
      }
      grupo.movimentacoes.push({
        id: ev.id,
        data: ev.at,
        quantidade: qtdFinal,
        responsavel,
        origem: ev.scope === 'matriz' ? 'Matriz' : unidadeNome,
        justificativa: ev.justificativa,
        lote: primeiroLote,
      });
    }
  }

  entradas.sort((a, b) => (b.data || '').localeCompare(a.data || ''));

  const saidasPorUnidade = Array.from(mapaUnidades.values())
    .map((u) => ({
      ...u,
      movimentacoes: [...u.movimentacoes].sort((a, b) => (b.data || '').localeCompare(a.data || '')),
    }))
    .sort((a, b) => b.totalQuantidade - a.totalQuantidade || a.unidadeNome.localeCompare(b.unidadeNome, 'pt-BR'));

  let ultimaSaida: string | null = null;
  for (const u of saidasPorUnidade) {
    if (u.ultimaSaida && (!ultimaSaida || u.ultimaSaida > ultimaSaida)) {
      ultimaSaida = u.ultimaSaida;
    }
  }

  return {
    termoBuscado: termoItem.trim(),
    totalEntradas,
    quantidadeRegistrosEntrada: entradas.length,
    ultimaEntrada: entradas.length > 0 ? entradas[0].data : null,
    entradas,
    totalSaidas,
    quantidadeRegistrosSaida,
    ultimaSaida,
    saidasPorUnidade,
  };
}

export interface ItemResumoMensal {
  nome: string;
  quantidade: number;
  registros: number;
}

export interface UnidadeResumoMensal {
  unidadeKey: string;
  unidadeNome: string;
  totalQuantidade: number;
  numeroEnvios: number;
  itens: ItemResumoMensal[];
}

export interface ResumoMensalUnidadesEMatriz {
  totalGastoMatriz: number;
  registrosMatriz: number;
  itensGastosMatriz: ItemResumoMensal[];
  totalEnviadoUnidades: number;
  unidades: UnidadeResumoMensal[];
}

export function calcularResumoMensalUnidadesEMatriz(
  eventos: EstoqueHistoricoEvento[]
): ResumoMensalUnidadesEMatriz {
  const mapaMatrizItens = new Map<string, ItemResumoMensal>();
  const mapaUnidades = new Map<
    string,
    {
      unidadeKey: string;
      unidadeNome: string;
      totalQuantidade: number;
      numeroEnvios: number;
      itensMap: Map<string, ItemResumoMensal>;
    }
  >();

  let totalGastoMatriz = 0;
  let registrosMatriz = 0;
  let totalEnviadoUnidades = 0;

  for (const ev of eventos) {
    const isSaida = ev.movimento === 'saida' || ev.movimento === 'transferencia';
    if (!isSaida) continue;

    const itens = normalizarItensHistorico(ev.itens);
    if (itens.length === 0) continue;

    const unidadeRaw = extrairUnidadeDestinoEvento(ev);
    const isEnvioUnidade = Boolean(unidadeRaw);

    if (isEnvioUnidade && unidadeRaw) {
      const unidadeKey = unidadeRaw.toLowerCase();
      const unidadeNome = formatarNomeUnidade(unidadeRaw);

      if (!mapaUnidades.has(unidadeKey)) {
        mapaUnidades.set(unidadeKey, {
          unidadeKey,
          unidadeNome,
          totalQuantidade: 0,
          numeroEnvios: 0,
          itensMap: new Map(),
        });
      }

      const grupo = mapaUnidades.get(unidadeKey)!;
      grupo.numeroEnvios += 1;

      for (const item of itens) {
        const nomeItem = String(item?.nome || 'Item sem nome').trim();
        const qtd = Number(item?.quantidade);
        const qtdFinal = Number.isFinite(qtd) && qtd > 0 ? qtd : Number(ev.quantidade) > 0 ? Number(ev.quantidade) : 0;
        if (qtdFinal <= 0) continue;

        grupo.totalQuantidade += qtdFinal;
        totalEnviadoUnidades += qtdFinal;

        const itemKey = nomeItem.toLowerCase();
        const existente = grupo.itensMap.get(itemKey);
        if (existente) {
          existente.quantidade += qtdFinal;
          existente.registros += 1;
        } else {
          grupo.itensMap.set(itemKey, { nome: nomeItem, quantidade: qtdFinal, registros: 1 });
        }
      }
    } else {
      registrosMatriz += 1;
      for (const item of itens) {
        const nomeItem = String(item?.nome || 'Item sem nome').trim();
        const qtd = Number(item?.quantidade);
        const qtdFinal = Number(item?.quantidade) > 0 ? qtd : Number(ev.quantidade) > 0 ? Number(ev.quantidade) : 0;
        if (qtdFinal <= 0) continue;

        totalGastoMatriz += qtdFinal;
        const itemKey = nomeItem.toLowerCase();
        const existente = mapaMatrizItens.get(itemKey);
        if (existente) {
          existente.quantidade += qtdFinal;
          existente.registros += 1;
        } else {
          mapaMatrizItens.set(itemKey, { nome: nomeItem, quantidade: qtdFinal, registros: 1 });
        }
      }
    }
  }

  const itensGastosMatriz = Array.from(mapaMatrizItens.values()).sort(
    (a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome, 'pt-BR')
  );

  const unidades: UnidadeResumoMensal[] = Array.from(mapaUnidades.values())
    .map((u) => ({
      unidadeKey: u.unidadeKey,
      unidadeNome: u.unidadeNome,
      totalQuantidade: u.totalQuantidade,
      numeroEnvios: u.numeroEnvios,
      itens: Array.from(u.itensMap.values()).sort(
        (a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome, 'pt-BR')
      ),
    }))
    .sort((a, b) => b.totalQuantidade - a.totalQuantidade || a.unidadeNome.localeCompare(b.unidadeNome, 'pt-BR'));

  return {
    totalGastoMatriz,
    registrosMatriz,
    itensGastosMatriz,
    totalEnviadoUnidades,
    unidades,
  };
}
