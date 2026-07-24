import type { FinanceiroCatalogos, FinanceiroRegraImportacao, FinanceiroRegraImportacaoPayload } from './financeiroApi';

export const normalizeFinanceiroRuleKeyword = (value: string) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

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
