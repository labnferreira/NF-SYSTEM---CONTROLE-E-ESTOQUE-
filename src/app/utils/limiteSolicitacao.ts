export interface ItemSolicitadoLimite {
  codigo: string;
  produto: string;
  quantidade: number;
}

export const normalizeKey = (v: string) =>
  String(v || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

export const criarMapaEstoqueDisponivel = (
  produtos: Array<{ codigo?: string; nome?: string; qtdDisponivel?: number }>
) => {
  const map = new Map<string, number>();
  for (const p of produtos) {
    const codigo = String(p?.codigo ?? '').trim();
    const nome = String(p?.nome ?? '').trim();
    const k = normalizeKey(codigo || nome);
    if (!k) continue;
    const qtd = Number(p?.qtdDisponivel ?? 0) || 0;
    map.set(k, (map.get(k) || 0) + qtd);
  }
  return map;
};

export const validarLimiteSolicitacao = (
  itens: ItemSolicitadoLimite[],
  estoqueDisponivel: Map<string, number>
) => {
  for (const item of itens) {
    const key = normalizeKey(item.codigo || item.produto);
    const disponivel = estoqueDisponivel.get(key) ?? 0;
    if (Number(item.quantidade || 0) > disponivel) {
      return {
        ok: false as const,
        message: `Quantidade solicitada excede o disponível para "${item.produto}". Disponível: ${disponivel}.`,
        disponivel,
        key,
      };
    }
  }
  return { ok: true as const };
};

export const calcularSaldoRestante = (
  estoqueDisponivel: Map<string, number>,
  itens: ItemSolicitadoLimite[],
) => {
  const restantes = new Map<string, number>();
  for (const [k, v] of estoqueDisponivel.entries()) restantes.set(k, v);
  for (const item of itens) {
    const key = normalizeKey(item.codigo || item.produto);
    const atual = restantes.get(key) ?? 0;
    const novo = atual - (Number(item.quantidade || 0) || 0);
    restantes.set(key, novo > 0 ? novo : 0);
  }
  return restantes;
};
