export const calcularTotalPorApresentacao = (quantidadeUnitaria: number, qtdPorApresentacao?: number) => {
  const qtd = Number(quantidadeUnitaria || 0) || 0;
  const por = Number(qtdPorApresentacao || 0) || 0;
  if (!qtd || !por) return 0;
  return qtd * por;
};

export const normalizarQtdPorApresentacao = (valor: unknown) => {
  const raw = typeof valor === 'string' ? valor.replace(',', '.').trim() : valor;
  const qtd = typeof raw === 'number' ? raw : parseFloat(String(raw ?? ''));
  if (!Number.isFinite(qtd) || qtd <= 0) return 0;
  return qtd;
};

export const normalizarUnidadeConteudo = (valor: unknown) => {
  const v = String(valor || '').trim().toUpperCase();
  if (v === 'UN' || v === 'UNIDADE') return 'UN';
  if (v === 'ML') return 'ML';
  return '';
};

export const calcularTotalItemConsolidado = (
  quantidade: unknown,
  qtdPorApresentacao: unknown,
  unidadesPorConteudo?: unknown
) => {
  const qtd = Number(quantidade || 0) || 0;
  const por = normalizarQtdPorApresentacao(qtdPorApresentacao);
  if (!por) return 0;
  if (!qtd) return 0;
  return qtd * por;
};

export const calcularTotalConsolidadoItens = <
  T extends { quantidade?: unknown; qtdPorApresentacao?: unknown; unidadesPorConteudo?: unknown }
>(
  itens: T[]
) => {
  return (itens || []).reduce(
    (acc, item) =>
      acc + calcularTotalItemConsolidado(item?.quantidade, item?.qtdPorApresentacao, item?.unidadesPorConteudo),
    0
  );
};

export const calcularTotalMlBruto = <
  T extends { qtdPorApresentacao?: unknown; unidadesPorConteudo?: unknown }
>(
  itens: T[]
) => {
  return (itens || []).reduce((acc, item) => {
    const uni = normalizarUnidadeConteudo(item?.unidadesPorConteudo);
    if (uni !== 'ML') return acc;
    return acc + normalizarQtdPorApresentacao(item?.qtdPorApresentacao);
  }, 0);
};
