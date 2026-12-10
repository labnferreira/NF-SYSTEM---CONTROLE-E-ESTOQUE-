export type ValidationResult<T> =
  | { ok: true; value: T; error?: never }
  | { ok: false; error: string; value?: never };

const MAX_TEXT = 240;
const MAX_LONG_TEXT = 2000;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const sanitizeString = (
  value: unknown,
  field: string,
  maxLength = MAX_TEXT,
): ValidationResult<string | null> => {
  if (value == null || value === "") return { ok: true, value: null };
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
    return { ok: false, error: `${field} inválido.` };
  }
  const next = String(value).trim();
  if (!next) return { ok: true, value: null };
  if (next.length > maxLength) return { ok: false, error: `${field} excede ${maxLength} caracteres.` };
  return { ok: true, value: next };
};

const sanitizeNumber = (
  value: unknown,
  field: string,
): ValidationResult<number | null> => {
  if (value == null || value === "") return { ok: true, value: null };
  if (typeof value === "boolean" || Array.isArray(value) || (typeof value === "object" && value !== null)) {
    return { ok: false, error: `${field} inválido.` };
  }
  let strVal = String(value).trim();
  if (strVal.includes(",") && !strVal.includes(".")) {
    strVal = strVal.replace(",", ".");
  }
  const next = Number(strVal);
  if (!Number.isFinite(next)) return { ok: false, error: `${field} deve ser numérico.` };
  return { ok: true, value: next };
};

const sanitizeDateLike = (
  value: unknown,
  field: string,
): ValidationResult<string | null> => {
  const text = sanitizeString(value, field, 40);
  if (!text.ok) return { ok: false, error: text.error };
  if (!text.value) return { ok: true, value: null };
  if (!/^\d{4}-\d{2}-\d{2}(?:[tT ].*)?$/.test(text.value)) {
    return { ok: false, error: `${field} deve estar em formato de data válido.` };
  }
  return text;
};

export const validateAndNormalizeStockProduct = (
  input: unknown,
): ValidationResult<Record<string, unknown>> => {
  if (!isPlainObject(input)) return { ok: false, error: "Produto inválido." };

  const id = sanitizeString(input.id, "id", 255);
  if (!id.ok) return { ok: false, error: id.error };
  if (!id.value) return { ok: false, error: "id obrigatório." };

  const payload: Record<string, unknown> = { ...input, id: id.value };
  for (const field of ["nome", "codigo", "categoria", "classificacao", "unidade", "fornecedor", "localizacao", "lote"]) {
    const sanitized = sanitizeString(input[field], field, 500);
    if (!sanitized.ok) return { ok: false, error: sanitized.error };
    if (sanitized.value !== null) payload[field] = sanitized.value;
  }
  for (const field of ["descricao", "observacoes"]) {
    const sanitized = sanitizeString(input[field], field, MAX_LONG_TEXT);
    if (!sanitized.ok) return { ok: false, error: sanitized.error };
    if (sanitized.value !== null) payload[field] = sanitized.value;
  }
  for (const field of ["qtd", "quantidade", "qtdDisponivel", "qtdReservada", "qtdMinima", "qtdPorApresentacao", "valorUnitario", "valorTotal"]) {
    const sanitized = sanitizeNumber(input[field], field);
    if (!sanitized.ok) return { ok: false, error: sanitized.error };
    if (sanitized.value !== null && sanitized.value < 0) {
      return { ok: false, error: `${field} não pode ser negativo.` };
    }
    if (sanitized.value !== null) payload[field] = sanitized.value;
  }

  return { ok: true, value: payload };
};

export const validateAndNormalizeStockBatch = (
  input: unknown,
): ValidationResult<{ produtos: Record<string, unknown>[]; [key: string]: unknown }> => {
  if (!isPlainObject(input)) return { ok: false, error: "Payload inválido." };
  const produtos = input.produtos;
  if (!Array.isArray(produtos)) {
    return { ok: false, error: "produtos deve ser um array." };
  }
  if (produtos.length > 5000) {
    return { ok: false, error: "produtos excede o limite máximo de 5000 itens por lote." };
  }
  const normalized: Record<string, unknown>[] = [];
  for (let index = 0; index < produtos.length; index += 1) {
    const result = validateAndNormalizeStockProduct(produtos[index]);
    if (!result.ok) {
      return { ok: false, error: `Produto ${index + 1}: ${result.error}` };
    }
    normalized.push(result.value);
  }
  return { ok: true, value: { ...input, produtos: normalized } };
};

type FinanceiroPayload = {
  data_transacao: string | null;
  custo: string | null;
  fonte_financeira: string | null;
  unidade: string | null;
  tipo: string | null;
  descricao: string | null;
  valor: number | null;
  competencia: string | null;
  vencimento: string | null;
  data_pagamento: string | null;
  forma_pagamento: string | null;
};

export const validateAndNormalizeFinanceiroExpense = (
  input: unknown,
  opts: { partial?: boolean } = {},
): ValidationResult<Partial<FinanceiroPayload>> => {
  if (!isPlainObject(input)) return { ok: false, error: "Payload financeiro inválido." };
  const partial = Boolean(opts.partial);
  const payload: Partial<FinanceiroPayload> = {};

  for (const field of ["data_transacao", "competencia", "vencimento", "data_pagamento"] as const) {
    const sanitized = sanitizeDateLike(input[field], field);
    if (!sanitized.ok) return { ok: false, error: sanitized.error };
    if (sanitized.value !== null || !partial) payload[field] = sanitized.value;
  }
  for (const field of ["custo", "fonte_financeira", "unidade", "tipo", "descricao", "forma_pagamento"] as const) {
    const sanitized = sanitizeString(input[field], field, field === "descricao" ? MAX_LONG_TEXT : 160);
    if (!sanitized.ok) return { ok: false, error: sanitized.error };
    if (sanitized.value !== null || !partial) payload[field] = sanitized.value;
  }

  const valor = sanitizeNumber(input.valor, "valor");
  if (!valor.ok) return { ok: false, error: valor.error };
  if (valor.value !== null && Math.abs(valor.value) > 999999999) {
    return { ok: false, error: "valor excede o limite permitido." };
  }
  if (valor.value !== null || !partial) payload.valor = valor.value;

  return { ok: true, value: payload };
};
