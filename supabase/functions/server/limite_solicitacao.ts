export const normalizeKey = (v: string) =>
  String(v || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

export const criarMapaEstoqueDisponivel = (
  produtos: Array<{ codigo?: string; nome?: string; qtdDisponivel?: number }>,
) => {
  const map = new Map<string, number>();
  for (const p of produtos) {
    const codigo = String((p as any)?.codigo ?? "").trim();
    const nome = String((p as any)?.nome ?? "").trim();
    const k = normalizeKey(codigo || nome);
    if (!k) continue;
    const qtd = Number((p as any)?.qtdDisponivel ?? 0) || 0;
    map.set(k, (map.get(k) || 0) + qtd);
  }
  return map;
};

export const validarLimiteSolicitacao = (
  itens: any[],
  estoqueDisponivel: Map<string, number>,
) => {
  for (const item of itens) {
    const codigo = String(item?.codigo ?? "").trim();
    const produto = String(item?.produto ?? "").trim();
    const quantidade = Number(item?.quantidade ?? 0) || 0;
    const key = normalizeKey(codigo || produto);
    const disponivel = estoqueDisponivel.get(key) ?? 0;
    if (quantidade > disponivel) {
      return {
        ok: false as const,
        message: `Quantidade solicitada excede o disponível para "${produto || codigo}". Disponível: ${disponivel}.`,
        disponivel,
        key,
      };
    }
  }
  return { ok: true as const };
};

