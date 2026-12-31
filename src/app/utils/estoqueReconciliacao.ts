import type { EstoqueHistoricoEvento, EstoqueHistoricoItem } from './estoqueHistoricoApi';
import { normalizarItensHistorico } from './estoqueHistoricoApi';
import { normalizarValidade } from './validade';

export type ProdutoReconciliacaoRef = {
  id: string;
  codigo: string;
  nome: string;
  categoria?: string;
  classificacao?: string;
  grupoId?: string;
  lote?: string;
  localizacao?: string;
  qtdDisponivel: number;
  qtdReservada?: number;
  validade?: string;
  fornecedor?: string;
  unidade?: string;
};

export type StatusReconciliacaoItem = 'ok' | 'divergente' | 'atencao' | 'reconciliado';

export type DiagnosticoItemHistorico = {
  item: EstoqueHistoricoItem;
  itemKey: string;
  tipoEvento: 'entrada' | 'saida' | 'outro';
  produtoAtual: ProdutoReconciliacaoRef | null;
  saldoAtual: number;
  quantidadeEvento: number;
  status: StatusReconciliacaoItem;
  motivo: string;
  jaReconciliado: boolean;
  acaoSugerida?: {
    operacao: 'entrada' | 'saida' | 'ajuste';
    quantidade: number;
    label: string;
  };
};

const norm = (v: unknown) => String(v ?? '').trim().toLowerCase();

export const construirChaveItemReconciliacao = (item: EstoqueHistoricoItem, index: number): string => {
  const base = [
    norm(item.id),
    norm(item.codigo),
    norm(item.lote),
    norm(normalizarValidade(item.validade) || item.validade),
    norm(item.nome),
  ]
    .filter(Boolean)
    .join('|')
    .replace(/[^a-z0-9|_-]/g, '_');
  return base || `idx_${index}`;
};

export const construirMarcadorReconciliacao = (eventoId: string, itemKey: string) =>
  `[RECONCILIACAO:${String(eventoId || '').trim()}:${String(itemKey || '').trim()}]`;

export const localizarProdutoNoEstoquePorItem = <T extends ProdutoReconciliacaoRef>(
  item: EstoqueHistoricoItem,
  produtos: T[],
): T | null => {
  const idIt = String(item.id || '').trim();
  if (idIt) {
    const porId = produtos.find((p) => p.id === idIt);
    if (porId) return porId;
  }

  const codIt = norm(item.codigo);
  const loteIt = norm(item.lote);
  const valIt = norm(normalizarValidade(item.validade) || item.validade);

  if (codIt) {
    const porCodigo = produtos.filter((p) => norm(p.codigo) === codIt);
    if (porCodigo.length > 0) {
      if (loteIt) {
        const porLote = porCodigo.filter((p) => norm(p.lote) === loteIt);
        if (porLote.length > 0) {
          if (valIt) {
            const porVal = porLote.find((p) => norm(normalizarValidade(p.validade) || p.validade) === valIt);
            if (porVal) return porVal;
          }
          return porLote[0];
        }
      }
      if (!loteIt) return porCodigo[0];
    }
  }

  const nomeIt = norm(item.nome);
  if (nomeIt) {
    const porNome = produtos.filter((p) => {
      const nomeP = norm(p.nome);
      if (!nomeP) return false;
      if (nomeP === nomeIt) return true;
      if (Math.min(nomeP.length, nomeIt.length) < 4) return false;
      return nomeP.includes(nomeIt) || nomeIt.includes(nomeP);
    });
    if (porNome.length > 0) {
      if (loteIt) {
        const porLote = porNome.find((p) => norm(p.lote) === loteIt);
        if (porLote) return porLote;
      }
      return porNome[0];
    }
  }

  return null;
};

const itemBateComOutroItem = (
  alvo: EstoqueHistoricoItem,
  candidato: EstoqueHistoricoItem,
  produtoAlvo: ProdutoReconciliacaoRef | null,
): boolean => {
  const candIds = [candidato.id, candidato.idAnterior].map((v) => String(v || '').trim()).filter(Boolean);
  if (produtoAlvo?.id && candIds.includes(produtoAlvo.id)) return true;
  if (alvo.id && candIds.includes(String(alvo.id).trim())) return true;

  const codAlvo = norm(alvo.codigo || produtoAlvo?.codigo);
  const candCods = [candidato.codigo, candidato.codigoAnterior].map(norm).filter(Boolean);
  const loteAlvo = norm(alvo.lote || produtoAlvo?.lote);
  const candLotes = [candidato.lote, candidato.loteAnterior].map(norm).filter(Boolean);

  if (codAlvo && candCods.includes(codAlvo)) {
    if (loteAlvo && candLotes.length > 0) return candLotes.includes(loteAlvo);
    return true;
  }

  const nomeAlvo = norm(alvo.nome || produtoAlvo?.nome);
  const nomeCand = norm(candidato.nome);
  if (nomeAlvo && nomeCand && Math.min(nomeAlvo.length, nomeCand.length) >= 4) {
    if (nomeAlvo === nomeCand || nomeAlvo.includes(nomeCand) || nomeCand.includes(nomeAlvo)) {
      if (loteAlvo && candLotes.length > 0) return candLotes.includes(loteAlvo);
      return true;
    }
  }

  return false;
};

export const classificarTipoEventoReconciliacao = (
  evento: EstoqueHistoricoEvento,
): 'entrada' | 'saida' | 'outro' => {
  if (String(evento.justificativa || '').includes('[RECONCILIACAO:')) return 'outro';
  if (evento.type === 'estoque_entrada_registrada' || evento.movimento === 'entrada') return 'entrada';
  if (evento.movimento === 'saida') return 'saida';
  return 'outro';
};

export const diagnosticarItensEventoHistorico = <T extends ProdutoReconciliacaoRef>(
  evento: EstoqueHistoricoEvento,
  produtos: T[],
  todosEventosHistorico: EstoqueHistoricoEvento[],
): DiagnosticoItemHistorico[] => {
  const itens = normalizarItensHistorico(evento.itens);
  const tipoEvento = classificarTipoEventoReconciliacao(evento);
  const eventoId = String(evento.id || `${evento.type}-${evento.at}`);
  const eventoTs = Date.parse(String(evento.at || '')) || 0;

  return itens.map((item, index) => {
    const itemKey = construirChaveItemReconciliacao(item, index);
    const marcador = construirMarcadorReconciliacao(eventoId, itemKey);
    const produtoAtual = localizarProdutoNoEstoquePorItem(item, produtos);
    const saldoAtual = produtoAtual ? Number(produtoAtual.qtdDisponivel ?? 0) || 0 : 0;
    const quantidadeEvento = Number(item.quantidade ?? 0) || 0;
    const unidadeLabel = item.unidade || produtoAtual?.unidade || 'UN';

    const jaReconciliado = todosEventosHistorico.some((ev) =>
      String(ev.justificativa || '').includes(marcador),
    );

    if (jaReconciliado) {
      return {
        item,
        itemKey,
        tipoEvento,
        produtoAtual,
        saldoAtual,
        quantidadeEvento,
        status: 'reconciliado',
        motivo: 'Saldo já reconciliado a partir deste registro do histórico.',
        jaReconciliado: true,
      };
    }

    if (tipoEvento === 'outro' || quantidadeEvento <= 0) {
      return {
        item,
        itemKey,
        tipoEvento,
        produtoAtual,
        saldoAtual,
        quantidadeEvento,
        status: 'ok',
        motivo: produtoAtual ? `Saldo atual: ${saldoAtual} ${unidadeLabel}.` : 'Item não localizado no estoque atual.',
        jaReconciliado: false,
      };
    }

    if (Boolean(evento.verificadoServidor) || Boolean(item.verificadoServidor)) {
      return {
        item,
        itemKey,
        tipoEvento,
        produtoAtual,
        saldoAtual,
        quantidadeEvento,
        status: 'ok',
        motivo: 'Movimentação absoluta confirmada e reafirmada no servidor.',
        jaReconciliado: false,
      };
    }

    // Verifica movimentações posteriores para o mesmo item para evitar falsos positivos
    const eventosPosteriores = todosEventosHistorico.filter((ev) => {
      if ((ev.id || `${ev.type}-${ev.at}`) === eventoId) return false;
      const evTs = Date.parse(String(ev.at || '')) || 0;
      return evTs > eventoTs;
    });

    const teveSaidaPosterior = eventosPosteriores.some((ev) => {
      const isSaidaEvento =
        ev.movimento === 'saida' ||
        ev.movimento === 'transferencia' ||
        ev.movimento === 'ajuste' ||
        ev.type === 'estoque_produto_excluido' ||
        ev.type === 'estoque_lote_atualizado' ||
        ev.type === 'solicitacao_enviada';
      if (!isSaidaEvento) return false;
      const evItens = normalizarItensHistorico(ev.itens);
      if (evItens.length === 0 && (ev.type === 'estoque_produto_excluido' || ev.type === 'estoque_lote_atualizado') && !ev.produtoId) {
        return true;
      }
      if (evItens.length === 0 && produtoAtual && ev.produtoId === produtoAtual.id) return true;
      return evItens.some((cand) => itemBateComOutroItem(item, cand, produtoAtual));
    });

    const teveEntradaPosterior = eventosPosteriores.some((ev) => {
      const isEntradaEvento =
        ev.type === 'estoque_entrada_registrada' ||
        ev.movimento === 'entrada' ||
        ev.movimento === 'ajuste' ||
        ev.type === 'estoque_lote_atualizado';
      if (!isEntradaEvento) return false;
      const evItens = normalizarItensHistorico(ev.itens);
      if (evItens.length === 0 && (ev.type === 'estoque_produto_excluido' || ev.type === 'estoque_lote_atualizado') && !ev.produtoId) {
        return true;
      }
      if (evItens.length === 0 && produtoAtual && ev.produtoId === produtoAtual.id) return true;
      return evItens.some((cand) => itemBateComOutroItem(item, cand, produtoAtual));
    });

    if (tipoEvento === 'entrada') {
      const saldoAnteriorEntrada = item.quantidadeAnterior !== undefined ? Number(item.quantidadeAnterior) : undefined;
      const saldoAtualEntrada = item.quantidadeAtual !== undefined ? Number(item.quantidadeAtual) : undefined;
      const entradaComDeltaGravado =
        saldoAnteriorEntrada !== undefined &&
        saldoAtualEntrada !== undefined &&
        Number.isFinite(saldoAnteriorEntrada) &&
        Number.isFinite(saldoAtualEntrada) &&
        saldoAtualEntrada >= saldoAnteriorEntrada + quantidadeEvento - 0.0001;

      if (entradaComDeltaGravado) {
        return {
          item,
          itemKey,
          tipoEvento,
          produtoAtual,
          saldoAtual,
          quantidadeEvento,
          status: 'ok',
          motivo: `Entrada confirmada (${saldoAnteriorEntrada} → ${saldoAtualEntrada} ${unidadeLabel}).`,
          jaReconciliado: false,
        };
      }

      if (!produtoAtual) {
        if (teveSaidaPosterior) {
          return {
            item,
            itemKey,
            tipoEvento,
            produtoAtual: null,
            saldoAtual: 0,
            quantidadeEvento,
            status: 'ok',
            motivo: 'Item zerado ou removido após movimentação/saída posterior registrada.',
            jaReconciliado: false,
          };
        }
        return {
          item,
          itemKey,
          tipoEvento,
          produtoAtual: null,
          saldoAtual: 0,
          quantidadeEvento,
          status: 'divergente',
          motivo: `Entrada de ${quantidadeEvento} ${unidadeLabel} não consta no estoque atual.`,
          jaReconciliado: false,
          acaoSugerida: {
            operacao: 'entrada',
            quantidade: quantidadeEvento,
            label: `Reaplicar (+${quantidadeEvento})`,
          },
        };
      }

      if (saldoAtual < quantidadeEvento && !teveSaidaPosterior) {
        return {
          item,
          itemKey,
          tipoEvento,
          produtoAtual,
          saldoAtual,
          quantidadeEvento,
          status: 'divergente',
          motivo: `Entrada de ${quantidadeEvento} ${unidadeLabel}, mas saldo atual é ${saldoAtual} ${unidadeLabel} sem baixa posterior registrada.`,
          jaReconciliado: false,
          acaoSugerida: {
            operacao: 'entrada',
            quantidade: quantidadeEvento,
            label: `Reaplicar (+${quantidadeEvento})`,
          },
        };
      }

      return {
        item,
        itemKey,
        tipoEvento,
        produtoAtual,
        saldoAtual,
        quantidadeEvento,
        status: 'ok',
        motivo: teveSaidaPosterior && saldoAtual < quantidadeEvento
          ? `Saldo atual (${saldoAtual} ${unidadeLabel}) reflete movimentação posterior.`
          : `Saldo atual compatível (${saldoAtual} ${unidadeLabel}).`,
        jaReconciliado: false,
      };
    }

    // tipoEvento === 'saida'
    const saldoAnterior = item.quantidadeAnterior !== undefined ? Number(item.quantidadeAnterior) : undefined;
    const saldoEsperado = item.quantidadeAtual !== undefined ? Number(item.quantidadeAtual) : undefined;
    const quantidadeBaixaRef =
      item.quantidadeEstoque !== undefined && Number.isFinite(Number(item.quantidadeEstoque)) && Number(item.quantidadeEstoque) > 0
        ? Number(item.quantidadeEstoque)
        : quantidadeEvento;

    if (
      produtoAtual &&
      saldoAnterior !== undefined &&
      saldoEsperado !== undefined &&
      Number.isFinite(saldoAnterior) &&
      Number.isFinite(saldoEsperado) &&
      Math.abs(saldoAtual - saldoAnterior) < 0.0001 &&
      saldoAtual > saldoEsperado &&
      !teveEntradaPosterior
    ) {
      return {
        item,
        itemKey,
        tipoEvento,
        produtoAtual,
        saldoAtual,
        quantidadeEvento,
        status: 'divergente',
        motivo: `Baixa de ${quantidadeEvento} ${unidadeLabel} não abateu o saldo (ainda em ${saldoAtual}, esperado ${saldoEsperado}).`,
        jaReconciliado: false,
        acaoSugerida:
          saldoAtual >= quantidadeBaixaRef
            ? {
                operacao: 'saida',
                quantidade: quantidadeBaixaRef,
                label: `Reaplicar (-${quantidadeBaixaRef})`,
              }
            : undefined,
      };
    }

    if (
      produtoAtual &&
      saldoEsperado !== undefined &&
      Number.isFinite(saldoEsperado) &&
      saldoAtual > saldoEsperado &&
      !teveEntradaPosterior
    ) {
      return {
        item,
        itemKey,
        tipoEvento,
        produtoAtual,
        saldoAtual,
        quantidadeEvento,
        status: 'atencao',
        motivo: `Saldo atual (${saldoAtual} ${unidadeLabel}) está acima do esperado após a baixa (${saldoEsperado} ${unidadeLabel}).`,
        jaReconciliado: false,
        acaoSugerida:
          saldoAtual >= quantidadeBaixaRef
            ? {
                operacao: 'saida',
                quantidade: quantidadeBaixaRef,
                label: `Reaplicar (-${quantidadeBaixaRef})`,
              }
            : undefined,
      };
    }

    return {
      item,
      itemKey,
      tipoEvento,
      produtoAtual,
      saldoAtual,
      quantidadeEvento,
      status: 'ok',
      motivo: produtoAtual ? `Saldo atual compatível (${saldoAtual} ${unidadeLabel}).` : 'Item não localizado no estoque atual.',
      jaReconciliado: false,
    };
  });
};

export const contarDivergenciasEventoHistorico = <T extends ProdutoReconciliacaoRef>(
  evento: EstoqueHistoricoEvento,
  produtos: T[],
  todosEventosHistorico: EstoqueHistoricoEvento[],
): number => {
  const tipo = classificarTipoEventoReconciliacao(evento);
  if (tipo === 'outro') return 0;
  return diagnosticarItensEventoHistorico(evento, produtos, todosEventosHistorico).filter(
    (d) => d.status === 'divergente',
  ).length;
};

/**
 * Versão otimizada em lote (indexada por Map) para calcular o número de divergências
 * de todos os eventos da aba Histórico em uma única passagem sem travar a UI.
 */
export const mapearDivergenciasPorEvento = <T extends ProdutoReconciliacaoRef>(
  eventos: EstoqueHistoricoEvento[],
  produtos: T[],
): Map<string, number> => {
  const resultado = new Map<string, number>();
  if (!eventos.length) return resultado;

  // 1. Indexa produtos em O(P)
  const porId = new Map<string, T>();
  const porCod = new Map<string, T[]>();
  const porCodLote = new Map<string, T[]>();
  for (const p of produtos) {
    if (p.id) porId.set(p.id, p);
    const cod = norm(p.codigo);
    if (cod) {
      const arr = porCod.get(cod);
      if (arr) arr.push(p);
      else porCod.set(cod, [p]);
      const lote = norm(p.lote);
      if (lote) {
        const key = `${cod}|${lote}`;
        const arrL = porCodLote.get(key);
        if (arrL) arrL.push(p);
        else porCodLote.set(key, [p]);
      }
    }
  }

  const localizarRapido = (item: EstoqueHistoricoItem): T | null => {
    const idIt = String(item.id || '').trim();
    if (idIt && porId.has(idIt)) return porId.get(idIt) || null;
    const codIt = norm(item.codigo);
    const loteIt = norm(item.lote);
    if (codIt) {
      if (loteIt) {
        const listL = porCodLote.get(`${codIt}|${loteIt}`);
        if (listL && listL.length > 0) return listL[0];
      } else {
        const listC = porCod.get(codIt);
        if (listC && listC.length > 0) return listC[0];
      }
    }
    return localizarProdutoNoEstoquePorItem(item, produtos);
  };

  // 2. Coleta todos os marcadores [RECONCILIACAO:...] e timestamps máximos de saída/entrada por chave
  const marcadoresPresentes = new Set<string>();
  const maxTsSaidaPorChave = new Map<string, number>();
  const maxTsEntradaPorChave = new Map<string, number>();

  const registrarChavesTs = (mapa: Map<string, number>, item: EstoqueHistoricoItem, prod: T | null, ts: number) => {
    const chaves: string[] = [];
    if (prod?.id) chaves.push(`id:${prod.id}`);
    if (item.id) chaves.push(`id:${String(item.id).trim()}`);
    if (item.idAnterior) chaves.push(`id:${String(item.idAnterior).trim()}`);
    const codigos = Array.from(new Set([norm(item.codigo), norm(item.codigoAnterior), norm(prod?.codigo)].filter(Boolean)));
    const lotes = Array.from(new Set([norm(item.lote), norm(item.loteAnterior), norm(prod?.lote)].filter(Boolean)));
    const nome = norm(item.nome || prod?.nome);
    for (const cod of codigos) {
      if (lotes.length > 0) {
        for (const lote of lotes) chaves.push(`cl:${cod}|${lote}`);
      } else {
        chaves.push(`c_nolote:${cod}`);
      }
      chaves.push(`c_any:${cod}`);
    }
    if (nome && nome.length >= 4) {
      if (lotes.length > 0) {
        for (const lote of lotes) chaves.push(`nl:${nome}|${lote}`);
      } else {
        chaves.push(`n_nolote:${nome}`);
      }
    }
    for (const k of chaves) {
      const prev = mapa.get(k) || 0;
      if (ts > prev) mapa.set(k, ts);
    }
  };

  const temTsPosterior = (mapa: Map<string, number>, item: EstoqueHistoricoItem, prod: T | null, ts: number) => {
    if (prod?.id && (mapa.get(`id:${prod.id}`) || 0) > ts) return true;
    if (item.id && (mapa.get(`id:${String(item.id).trim()}`) || 0) > ts) return true;
    const cod = norm(item.codigo || prod?.codigo);
    const lote = norm(item.lote || prod?.lote);
    const nome = norm(item.nome || prod?.nome);
    if (cod && lote) {
      if ((mapa.get(`cl:${cod}|${lote}`) || 0) > ts) return true;
      if ((mapa.get(`c_nolote:${cod}`) || 0) > ts) return true;
    } else if (cod) {
      if ((mapa.get(`c_any:${cod}`) || 0) > ts) return true;
    }
    if (nome && nome.length >= 4) {
      if (lote && (mapa.get(`nl:${nome}|${lote}`) || 0) > ts) return true;
      if (!lote && ((mapa.get(`n_nolote:${nome}`) || 0) > ts)) return true;
    }
    return false;
  };

  const regexMarcador = /\[RECONCILIACAO:[^\]]+\]/g;
  const itensNormalizadosPorEvento = new Map<string, EstoqueHistoricoItem[]>();

  for (const ev of eventos) {
    const evId = String(ev.id || `${ev.type}-${ev.at}`);
    const just = String(ev.justificativa || '');
    if (just.includes('[RECONCILIACAO:')) {
      const matches = just.match(regexMarcador);
      if (matches) {
        for (const m of matches) marcadoresPresentes.add(m);
      }
    }

    const itens = normalizarItensHistorico(ev.itens);
    itensNormalizadosPorEvento.set(evId, itens);
    const ts = Date.parse(String(ev.at || '')) || 0;
    const isSaidaLike =
      ev.movimento === 'saida' ||
      ev.movimento === 'transferencia' ||
      ev.movimento === 'ajuste' ||
      ev.type === 'estoque_produto_excluido' ||
      ev.type === 'estoque_lote_atualizado' ||
      ev.type === 'solicitacao_enviada';
    const isEntradaLike =
      ev.type === 'estoque_entrada_registrada' ||
      ev.movimento === 'entrada' ||
      ev.movimento === 'ajuste' ||
      ev.type === 'estoque_lote_atualizado';

    if (isSaidaLike) {
      if (itens.length === 0 && ev.produtoId) {
        const prev = maxTsSaidaPorChave.get(`id:${ev.produtoId}`) || 0;
        if (ts > prev) maxTsSaidaPorChave.set(`id:${ev.produtoId}`, ts);
      } else if (itens.length === 0 && (ev.type === 'estoque_produto_excluido' || ev.type === 'estoque_lote_atualizado')) {
        const prev = maxTsSaidaPorChave.get('global:all') || 0;
        if (ts > prev) maxTsSaidaPorChave.set('global:all', ts);
      } else {
        for (const it of itens) {
          registrarChavesTs(maxTsSaidaPorChave, it, localizarRapido(it), ts);
        }
      }
    }
    if (isEntradaLike) {
      if (itens.length === 0 && ev.produtoId) {
        const prev = maxTsEntradaPorChave.get(`id:${ev.produtoId}`) || 0;
        if (ts > prev) maxTsEntradaPorChave.set(`id:${ev.produtoId}`, ts);
      } else {
        for (const it of itens) {
          registrarChavesTs(maxTsEntradaPorChave, it, localizarRapido(it), ts);
        }
      }
    }
  }

  // 3. Conta divergências por evento em O(H)
  for (const ev of eventos) {
    if (ev.verificadoServidor) continue;
    const tipo = classificarTipoEventoReconciliacao(ev);
    if (tipo === 'outro') continue;
    const evId = String(ev.id || `${ev.type}-${ev.at}`);
    const itens = itensNormalizadosPorEvento.get(evId) || [];
    const ts = Date.parse(String(ev.at || '')) || 0;
    let count = 0;

    for (let i = 0; i < itens.length; i++) {
      const item = itens[i];
      if (item.verificadoServidor) continue;
      const qtd = Number(item.quantidade ?? 0) || 0;
      if (qtd <= 0) continue;
      const itemKey = construirChaveItemReconciliacao(item, i);
      if (marcadoresPresentes.has(construirMarcadorReconciliacao(evId, itemKey))) continue;

      const prod = localizarRapido(item);
      const saldoAtual = prod ? Number(prod.qtdDisponivel ?? 0) || 0 : 0;

      if (tipo === 'entrada') {
        const saldoAntEntrada = item.quantidadeAnterior !== undefined ? Number(item.quantidadeAnterior) : undefined;
        const saldoAtualEntrada = item.quantidadeAtual !== undefined ? Number(item.quantidadeAtual) : undefined;
        if (
          saldoAntEntrada !== undefined &&
          saldoAtualEntrada !== undefined &&
          Number.isFinite(saldoAntEntrada) &&
          Number.isFinite(saldoAtualEntrada) &&
          saldoAtualEntrada >= saldoAntEntrada + qtd - 0.0001
        ) {
          continue;
        }
        const teveBaixaGlobal = (maxTsSaidaPorChave.get('global:all') || 0) > ts;
        if (!prod) {
          if (!teveBaixaGlobal && !temTsPosterior(maxTsSaidaPorChave, item, prod, ts)) {
            count += 1;
          }
        } else if (saldoAtual < qtd && !teveBaixaGlobal && !temTsPosterior(maxTsSaidaPorChave, item, prod, ts)) {
          count += 1;
        }
      } else {
        const saldoAnt = item.quantidadeAnterior !== undefined ? Number(item.quantidadeAnterior) : undefined;
        const saldoEsp = item.quantidadeAtual !== undefined ? Number(item.quantidadeAtual) : undefined;
        if (
          prod &&
          saldoAnt !== undefined &&
          saldoEsp !== undefined &&
          Number.isFinite(saldoAnt) &&
          Number.isFinite(saldoEsp) &&
          Math.abs(saldoAtual - saldoAnt) < 0.0001 &&
          saldoAtual > saldoEsp &&
          !temTsPosterior(maxTsEntradaPorChave, item, prod, ts)
        ) {
          count += 1;
        }
      }
    }

    if (count > 0) resultado.set(evId, count);
  }

  return resultado;
};
