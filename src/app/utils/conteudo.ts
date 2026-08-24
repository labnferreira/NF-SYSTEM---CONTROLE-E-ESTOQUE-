export const calcularTotalPorApresentacao = (
  quantidadeUnitaria: number,
  qtdPorApresentacao?: number,
  unidadeApresentacao?: unknown
) => {
  const qtd = Number(quantidadeUnitaria || 0) || 0;
  if (!qtd) return 0;
  if (isApresentacaoUnitariaDireta(unidadeApresentacao)) {
    return qtd;
  }
  const por = Number(qtdPorApresentacao || 0) || 0;
  if (!por) return 0;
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

const UNIDADES_APRESENTACAO_DIRETA = new Set([
  'UN', 'UNID', 'UNIDADE', 'UNIDADES',
  'FR', 'FRS', 'FRASCO', 'FRASCOS',
  'AMP', 'AMPO', 'AMPOLA', 'AMPOLAS',
  'FA', 'FRASCO-AMPOLA', 'FRASCO AMPOLA', 'FRASCOAMPOLA',
  'TB', 'TUB', 'TUBO', 'TUBOS',
  'SER', 'SERI', 'SERINGA', 'SERINGAS',
  'PC', 'PÇ', 'PCA', 'PÇA', 'PEC', 'PECA', 'PEÇA', 'PECAS', 'PEÇAS', 'PCS', 'PÇS',
]);

export const isApresentacaoUnitariaDireta = (unidade: unknown): boolean => {
  const limpa = String(unidade || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9Ç]/g, '');
  return UNIDADES_APRESENTACAO_DIRETA.has(limpa);
};

export const inferirQtdPorApresentacaoXml = (
  unidade: unknown,
  quantidade: unknown
): { qtdPorApresentacao?: number; unidadesPorConteudo?: string } => {
  if (isApresentacaoUnitariaDireta(unidade)) {
    const qtd = Number(quantidade || 0) || 1;
    return {
      qtdPorApresentacao: qtd,
      unidadesPorConteudo: 'UN',
    };
  }
  return {};
};

export const calcularTotalItemConsolidado = (
  quantidade: unknown,
  qtdPorApresentacao: unknown,
  unidadesPorConteudo?: unknown,
  unidadeApresentacao?: unknown
) => {
  const qtd = Number(quantidade || 0) || 0;
  if (!qtd) return 0;

  const uniConteudo = normalizarUnidadeConteudo(unidadesPorConteudo);

  // Nos casos em que a apresentação for unitária direta (UN, FR, AMP, FA, TB, SER, PC/PÇ)
  // e não for um produto líquido em mL, a multiplicação entre qtd e qtd por apresentação NÃO deve ser feita
  if (isApresentacaoUnitariaDireta(unidadeApresentacao) && uniConteudo !== 'ML') {
    return qtd;
  }

  const por = normalizarQtdPorApresentacao(qtdPorApresentacao);
  if (!por) return 0;
  return qtd * por;
};

export const calcularTotalConsolidadoItens = <
  T extends {
    quantidade?: unknown;
    qtdPorApresentacao?: unknown;
    unidadesPorConteudo?: unknown;
    unidade?: unknown;
    uCom?: unknown;
  }
>(
  itens: T[]
) => {
  return (itens || []).reduce(
    (acc, item) =>
      acc +
      calcularTotalItemConsolidado(
        item?.quantidade,
        item?.qtdPorApresentacao,
        item?.unidadesPorConteudo,
        item?.unidade ?? item?.uCom
      ),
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
