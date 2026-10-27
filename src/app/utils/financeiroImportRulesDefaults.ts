import type { FinanceiroCatalogos, FinanceiroRegraImportacao, FinanceiroRegraImportacaoPayload } from './financeiroApi';

export const normalizeFinanceiroRuleKeyword = (value: string) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export const normalizeText = (value: unknown): string =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Extrai a palavra-chave limpa do nome do arquivo (ou descrição),
 * removendo datas (ex: 01.05), valores monetários (ex: 1.000,00),
 * prefixos de sistema (ex: Foto, Comprovante de Pagamento) e marcadores de lote (ex: 3 de 3).
 */
export const extrairPalavraChaveDeNomeArquivo = (fileName: string): string => {
  if (!fileName) return '';

  let name = String(fileName).replace(/\.[a-zA-Z0-9]{1,5}$/, '').trim();

  // Remove prefixos comuns no início
  name = name.replace(/^(?:foto|imagem|scan)[\s_\-]+/i, ' ');

  // Remove datas em formatos variados: DD.MM, DD/MM, DD-MM, DD.MM.AAAA, DD/MM/AAAA, AAAA-MM-DD
  name = name.replace(/(?:^|[\s_\-])\d{1,2}[\.\/\-]\d{1,2}(?:[\.\/\-]\d{2,4})?(?:[\s_\-]|$)/g, ' ');
  name = name.replace(/(?:^|[\s_\-])\d{4}[\.\/\-]\d{1,2}[\.\/\-]\d{1,2}(?:[\s_\-]|$)/g, ' ');

  // Remove valores monetários (ex: "1.000,00", "150,00", "R$ 350,00", "1.739,35")
  name = name.replace(/(?:r\$\s*)?\d{1,3}(?:\.\d{3})*,\d{2}(?![./-]\d)/gi, ' ');
  name = name.replace(/(?:r\$\s*)?\d+[.,]\d{2}(?![./-]\d)/gi, ' ');
  name = name.replace(/(?:r\$\s*)\d+(?:[\s_\-]|$)/gi, ' ');

  // Remove sufixos como "3 de 3", "1 de 2", "parte 1", "(1)", "(2)", "_1", etc.
  name = name.replace(/\b\d+\s*de\s*\d+\b/gi, ' ');
  name = name.replace(/\bparte\s*\d+\b/gi, ' ');
  name = name.replace(/\(\d+\)/g, ' ');
  name = name.replace(/_\d+$/g, ' ');

  // Remove termos genéricos de comprovantes
  name = name.replace(/^(?:comprovante(?:\s+de\s+(?:pagamento|transferencia|pix|ted|deposito))?|recibo(?:\s+de)?|nota\s+fiscal|danfe|extrato)[\s_\-:]+/i, ' ');
  name = name.replace(/[\s_\-]+(?:comprovante|recibo)$/i, ' ');

  // Normaliza espaços e separadores
  name = name
    .replace(/[_\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Se o resultado tiver letras e tamanho razoável, retorna o texto limpo
  if (/[a-zA-ZÀ-ÿ]/.test(name) && name.length >= 2) {
    return name;
  }

  // Fallback: nome sem extensão limpo
  return String(fileName).replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
};

/**
 * Verifica com precisão se a palavra-chave corresponde ao texto alvo.
 * Utiliza limites de palavra para evitar falsos positivos (ex: "99" não casa em "199,00"; "darf" não casa em "cardápio").
 */
export const regraCorrespondeAoTexto = (palavraChave: string, textoAlvo: string): boolean => {
  const keywordNorm = normalizeText(palavraChave);
  const textNorm = normalizeText(textoAlvo);
  if (!keywordNorm || !textNorm) return false;

  if (textNorm === keywordNorm) return true;

  const escaped = keywordNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, 'i');
  return regex.test(` ${textNorm} `);
};

/**
 * Encontra a regra mais específica aplicável a um documento / despesa.
 * - Busca apenas no nome do arquivo, descrição e texto extraído (JAMAIS em campos de catálogo como unidade/fonte/tipo).
 * - Ordena regras do keyword mais longo para o mais curto, garantindo prioridade para regras mais específicas.
 */
export const encontrarRegraAplicavel = (
  raw: Record<string, unknown>,
  sourceText: string | undefined,
  regras: FinanceiroRegraImportacao[],
): FinanceiroRegraImportacao | null => {
  if (!regras || regras.length === 0) return null;

  const textoAlvo = [
    sourceText,
    raw.descricao,
    raw.texto,
    raw.textoExtraido,
    raw.observacoes,
  ]
    .filter(Boolean)
    .join(' ');

  if (!textoAlvo.trim()) return null;

  // Ordena pelo tamanho da palavra-chave decrescente para que regras mais específicas vençam
  const regrasOrdenadas = [...regras].sort((a, b) => {
    const lenA = normalizeText(a.palavra_chave).length;
    const lenB = normalizeText(b.palavra_chave).length;
    return lenB - lenA;
  });

  return (
    regrasOrdenadas.find((regra) =>
      regraCorrespondeAoTexto(regra.palavra_chave, textoAlvo),
    ) || null
  );
};

export const FINANCEIRO_CATALOGOS_PADRAO_LEGADO: Partial<FinanceiroCatalogos> = {
  custo: [
    'Alimentacao',
    'Estrutura',
    'Impostos',
    'Marketing',
    'Manutencao',
    'Servicos',
    'Suprimentos',
    'Taxas Bancarias',
    'Transporte',
    'Utilidades',
  ],
  tipo: ['Despesa Operacional'],
  forma_pagamento: ['Boleto', 'Cartao de Credito', 'Cartao de Debito', 'Dinheiro', 'PIX'],
};

export const FINANCEIRO_REGRAS_IMPORTACAO_PADRAO_LEGADO: FinanceiroRegraImportacaoPayload[] = [
  { palavra_chave: 'uber', custo: 'Transporte', tipo: 'Despesa Operacional' },
  { palavra_chave: '99', custo: 'Transporte', tipo: 'Despesa Operacional' },
  { palavra_chave: 'combustivel', custo: 'Transporte', tipo: 'Despesa Operacional' },
  { palavra_chave: 'posto', custo: 'Transporte', tipo: 'Despesa Operacional' },
  { palavra_chave: 'ifood', custo: 'Alimentacao', tipo: 'Despesa Operacional' },
  { palavra_chave: 'restaurante', custo: 'Alimentacao', tipo: 'Despesa Operacional' },
  { palavra_chave: 'lanche', custo: 'Alimentacao', tipo: 'Despesa Operacional' },
  { palavra_chave: 'energia', custo: 'Utilidades', tipo: 'Despesa Operacional' },
  { palavra_chave: 'enel', custo: 'Utilidades', tipo: 'Despesa Operacional' },
  { palavra_chave: 'agua', custo: 'Utilidades', tipo: 'Despesa Operacional' },
  { palavra_chave: 'internet', custo: 'Utilidades', tipo: 'Despesa Operacional' },
  { palavra_chave: 'telefone', custo: 'Utilidades', tipo: 'Despesa Operacional' },
  { palavra_chave: 'claro', custo: 'Utilidades', tipo: 'Despesa Operacional' },
  { palavra_chave: 'vivo', custo: 'Utilidades', tipo: 'Despesa Operacional' },
  { palavra_chave: 'aluguel', custo: 'Estrutura', tipo: 'Despesa Operacional' },
  { palavra_chave: 'condominio', custo: 'Estrutura', tipo: 'Despesa Operacional' },
  { palavra_chave: 'imposto', custo: 'Impostos', tipo: 'Despesa Operacional' },
  { palavra_chave: 'darf', custo: 'Impostos', tipo: 'Despesa Operacional' },
  { palavra_chave: 'simples nacional', custo: 'Impostos', tipo: 'Despesa Operacional' },
  { palavra_chave: 'tarifa bancaria', custo: 'Taxas Bancarias', tipo: 'Despesa Operacional' },
  { palavra_chave: 'juros', custo: 'Taxas Bancarias', tipo: 'Despesa Operacional' },
  { palavra_chave: 'encargos', custo: 'Taxas Bancarias', tipo: 'Despesa Operacional' },
  { palavra_chave: 'manutencao', custo: 'Manutencao', tipo: 'Despesa Operacional' },
  { palavra_chave: 'conserto', custo: 'Manutencao', tipo: 'Despesa Operacional' },
  { palavra_chave: 'limpeza', custo: 'Suprimentos', tipo: 'Despesa Operacional' },
  { palavra_chave: 'escritorio', custo: 'Suprimentos', tipo: 'Despesa Operacional' },
  { palavra_chave: 'marketing', custo: 'Marketing', tipo: 'Despesa Operacional' },
  { palavra_chave: 'google ads', custo: 'Marketing', tipo: 'Despesa Operacional' },
  { palavra_chave: 'meta ads', custo: 'Marketing', tipo: 'Despesa Operacional' },
  { palavra_chave: 'contabilidade', custo: 'Servicos', tipo: 'Despesa Operacional' },
  { palavra_chave: 'consultoria', custo: 'Servicos', tipo: 'Despesa Operacional' },
  { palavra_chave: 'boleto', forma_pagamento: 'Boleto', tipo: 'Despesa Operacional' },
  { palavra_chave: 'pix', forma_pagamento: 'PIX', tipo: 'Despesa Operacional' },
  { palavra_chave: 'cartao de credito', forma_pagamento: 'Cartao de Credito', tipo: 'Despesa Operacional' },
  { palavra_chave: 'cartao de debito', forma_pagamento: 'Cartao de Debito', tipo: 'Despesa Operacional' },
  { palavra_chave: 'dinheiro', forma_pagamento: 'Dinheiro', tipo: 'Despesa Operacional' },
];

export const filtrarRegrasImportacaoPadraoPendentes = (regrasAtuais: FinanceiroRegraImportacao[]) => {
  const existentes = new Set(regrasAtuais.map((regra) => normalizeFinanceiroRuleKeyword(regra.palavra_chave)));
  return FINANCEIRO_REGRAS_IMPORTACAO_PADRAO_LEGADO.filter(
    (regra) => !existentes.has(normalizeFinanceiroRuleKeyword(regra.palavra_chave)),
  );
};
