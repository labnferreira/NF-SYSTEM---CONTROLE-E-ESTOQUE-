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
  if (produtoAlvo?.id && candidato.id && String(candidato.id).trim() === produtoAlvo.id) return true;
  if (alvo.id && candidato.id && String(alvo.id).trim() === String(candidato.id).trim()) return true;

  const codAlvo = norm(alvo.codigo || produtoAlvo?.codigo);
  const codCand = norm(candidato.codigo);
  const loteAlvo = norm(alvo.lote || produtoAlvo?.lote);
  const loteCand = norm(candidato.lote);

  if (codAlvo && codCand && codAlvo === codCand) {
    if (loteAlvo && loteCand) return loteAlvo === loteCand;
    return true;
  }

  const nomeAlvo = norm(alvo.nome || produtoAlvo?.nome);
  const nomeCand = norm(candidato.nome);
  if (nomeAlvo && nomeCand && Math.min(nomeAlvo.length, nomeCand.length) >= 4) {
    if (nomeAlvo === nomeCand || nomeAlvo.includes(nomeCand) || nomeCand.includes(nomeAlvo)) {
      if (loteAlvo && loteCand) return loteAlvo === loteCand;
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

    // Verifica movimentações posteriores para o mesmo item para evitar falsos positivos
    const eventosPosteriores = todosEventosHistorico.filter((ev) => {
      if ((ev.id || `${ev.type}-${ev.at}`) === eventoId) return false;
      const evTs = Date.parse(String(ev.at || '')) || 0;
      return evTs > eventoTs;
    });

    const teveSaidaPosterior = eventosPosteriores.some((ev) => {
      if (ev.movimento !== 'saida' && ev.movimento !== 'transferencia' && ev.movimento !== 'ajuste') return false;
      const evItens = normalizarItensHistorico(ev.itens);
      if (evItens.length === 0 && produtoAtual && ev.produtoId === produtoAtual.id) return true;
      return evItens.some((cand) => itemBateComOutroItem(item, cand, produtoAtual));
    });

    const teveEntradaPosterior = eventosPosteriores.some((ev) => {
      if (ev.type !== 'estoque_entrada_registrada' && ev.movimento !== 'entrada' && ev.movimento !== 'ajuste') return false;
      const evItens = normalizarItensHistorico(ev.itens);
      if (evItens.length === 0 && produtoAtual && ev.produtoId === produtoAtual.id) return true;
      return evItens.some((cand) => itemBateComOutroItem(item, cand, produtoAtual));
    });

    if (tipoEvento === 'entrada') {
      if (!produtoAtual) {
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
          saldoAtual >= quantidadeEvento
            ? {
                operacao: 'saida',
                quantidade: quantidadeEvento,
                label: `Reaplicar (-${quantidadeEvento})`,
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
          saldoAtual >= quantidadeEvento
            ? {
                operacao: 'saida',
                quantidade: quantidadeEvento,
                label: `Reaplicar (-${quantidadeEvento})`,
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
