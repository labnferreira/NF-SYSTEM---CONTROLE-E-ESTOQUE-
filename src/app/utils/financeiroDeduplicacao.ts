import type { FinanceiroDespesa } from './financeiroApi';
import { normalizarNomeUnidade } from './unidadesOficiais';

export interface DespesaUnificada extends FinanceiroDespesa {
  idsAgrupados: number[];
  quantidadeIguais: number;
}

/**
 * Extrai a data representativa da despesa, priorizando data_transacao,
 * vencimento e data_pagamento.
 */
export function extrairDataDespesa(item?: Partial<FinanceiroDespesa> | null): string {
  if (!item) return '';
  const d = String(item.data_transacao || item.vencimento || item.data_pagamento || '').trim();
  return d.slice(0, 10);
}

/**
 * Gera a chave única de deduplicação para agrupar despesas repetidas.
 * Despesas com mesma data, mesma descrição, mesmo valor e mesma unidade
 * representam a mesma conta física/bancária e devem ser contabilizadas apenas como uma conta.
 */
export function gerarChaveDeduplicacao(item: FinanceiroDespesa): string {
  const data = extrairDataDespesa(item);
  const desc = String(item.descricao || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  const valorNum = Number(item.valor || 0);
  const valor = Number.isFinite(valorNum) ? valorNum.toFixed(2) : '0.00';
  const unidade = normalizarNomeUnidade(item.unidade, item.descricao).trim().toUpperCase();

  return `${data}___${desc}___${valor}___${unidade}`;
}

/**
 * Unifica despesas repetidas em uma única conta.
 * Cada despesa repetida terá seu valor computado apenas UMA vez,
 * agrupando seus IDs e registrando a quantidade de repetições unificadas.
 */
export function unificarDespesasRepetidas<T extends FinanceiroDespesa>(
  lista: T[],
): Array<T & { idsAgrupados: number[]; quantidadeIguais: number }> {
  if (!Array.isArray(lista) || lista.length === 0) {
    return [];
  }

  const mapa = new Map<string, T & { idsAgrupados: number[]; quantidadeIguais: number }>();

  for (const item of lista) {
    const chave = gerarChaveDeduplicacao(item);
    const existente = mapa.get(chave);

    if (!existente) {
      mapa.set(chave, {
        ...item,
        idsAgrupados: item.id != null ? [item.id] : [],
        quantidadeIguais: 1,
      });
    } else {
      if (item.id != null && !existente.idsAgrupados.includes(item.id)) {
        existente.idsAgrupados.push(item.id);
      }
      existente.quantidadeIguais += 1;

      // Preserva metadados caso o primeiro item estivesse incompleto
      if (!existente.unidade && item.unidade) existente.unidade = item.unidade;
      if (!existente.tipo && item.tipo) existente.tipo = item.tipo;
      if (!existente.custo && item.custo) existente.custo = item.custo;
      if (!existente.fonte_financeira && item.fonte_financeira) {
        existente.fonte_financeira = item.fonte_financeira;
      }
      if (!existente.forma_pagamento && item.forma_pagamento) {
        existente.forma_pagamento = item.forma_pagamento;
      }
      if (!existente.competencia && item.competencia) {
        existente.competencia = item.competencia;
      }
      if (!existente.vencimento && item.vencimento) {
        existente.vencimento = item.vencimento;
      }
      if (!existente.data_pagamento && item.data_pagamento) {
        existente.data_pagamento = item.data_pagamento;
      }
    }
  }

  return Array.from(mapa.values());
}
