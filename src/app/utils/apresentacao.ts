const normalizeUnit = (u: string) => u.trim().toLowerCase();

export function extrairApresentacaoCompleta(descricao: string): { qtdPorApresentacao: number; unidadesPorConteudo: string } | undefined {
  const t = String(descricao || '').toUpperCase();
  if (!t.trim()) return undefined;

  const numUn = t.match(/(\d+(?:[.,]\d+)?)\s*(ML|L|MG|MCG|G|KG|UI)\b/);
  if (numUn) {
    const qtd = parseFloat(numUn[1].replace(',', '.'));
    if (Number.isFinite(qtd) && qtd > 0) return { qtdPorApresentacao: qtd, unidadesPorConteudo: numUn[2] };
  }

  const cbarra = t.match(/C\/\s*(\d+(?:[.,]\d+)?)\s*([A-Z]+)?/);
  if (cbarra) {
    const qtd = parseFloat(cbarra[1].replace(',', '.'));
    if (Number.isFinite(qtd) && qtd > 0) return { qtdPorApresentacao: qtd, unidadesPorConteudo: cbarra[2] || 'UN' };
  }

  const testes = t.match(/(\d+)\s*TESTE(S)?\b/);
  if (testes) {
    const qtd = parseInt(testes[1], 10);
    if (Number.isFinite(qtd) && qtd > 0) return { qtdPorApresentacao: qtd, unidadesPorConteudo: 'TESTE' };
  }

  const unidades = t.match(/(\d+)\s*(UND|UN|UNID|UNIDADE|UNIDADES)\b/);
  if (unidades) {
    const qtd = parseInt(unidades[1], 10);
    if (Number.isFinite(qtd) && qtd > 0) return { qtdPorApresentacao: qtd, unidadesPorConteudo: 'UN' };
  }

  return undefined;
}

export function extrairQtdPorApresentacao(descricao: string): number | undefined {
  return extrairApresentacaoCompleta(descricao)?.qtdPorApresentacao;
}

const MAP_APRESENTACAO: Record<string, string> = {
  cx: 'Caixa',
  fr: 'Frasco',
  pct: 'Pacote',
  kit: 'Kit',
  kt: 'Kit',
  un: 'Unidade',
  und: 'Unidade',
};

export function labelApresentacao(unidade: string): string {
  const u = normalizeUnit(unidade || '');
  return MAP_APRESENTACAO[u] || (unidade || '');
}
