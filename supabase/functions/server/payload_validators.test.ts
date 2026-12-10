import { describe, expect, it } from "vitest";
import {
  validateAndNormalizeFinanceiroExpense,
  validateAndNormalizeStockBatch,
  validateAndNormalizeStockProduct,
} from "./payload_validators";

describe("payload_validators", () => {
  it("normaliza produto de estoque válido", () => {
    const result = validateAndNormalizeStockProduct({
      id: "  PROD-1  ",
      nome: " Tubo Azul ",
      qtd: "10",
      quantidade: "4",
      qtdDisponivel: "12,5",
      qtdReservada: "2",
      valorUnitario: "12.5",
    });

    expect(result).toEqual({
      ok: true,
      value: {
        id: "PROD-1",
        nome: "Tubo Azul",
        qtd: 10,
        quantidade: 4,
        qtdDisponivel: 12.5,
        qtdReservada: 2,
        valorUnitario: 12.5,
      },
    });
  });

  it("rejeita produto com número inválido ou negativo", () => {
    expect(validateAndNormalizeStockProduct({ id: "P1", qtd: "abc" })).toEqual({
      ok: false,
      error: "qtd deve ser numérico.",
    });
    expect(validateAndNormalizeStockProduct({ id: "P1", qtd: -1 })).toEqual({
      ok: false,
      error: "qtd não pode ser negativo.",
    });
    expect(validateAndNormalizeStockProduct({ id: "P1", qtdDisponivel: -3 })).toEqual({
      ok: false,
      error: "qtdDisponivel não pode ser negativo.",
    });
  });

  it("rejeita lote acima do limite", () => {
    const produtos = Array.from({ length: 5001 }, (_, index) => ({ id: `P-${index + 1}` }));
    expect(validateAndNormalizeStockBatch({ produtos })).toEqual({
      ok: false,
      error: "produtos excede o limite máximo de 5000 itens por lote.",
    });
  });

  it("permite salvar lote vazio para zerar o estoque", () => {
    expect(validateAndNormalizeStockBatch({ produtos: [] })).toEqual({
      ok: true,
      value: {
        produtos: [],
      },
    });
  });

  it("normaliza despesa financeira válida", () => {
    const result = validateAndNormalizeFinanceiroExpense({
      data_transacao: "2026-06-30",
      descricao: " Compra de reagentes ",
      valor: "99.8",
      unidade: " Matriz ",
    });

    expect(result).toEqual({
      ok: true,
      value: {
        data_transacao: "2026-06-30",
        custo: null,
        fonte_financeira: null,
        unidade: "Matriz",
        tipo: null,
        descricao: "Compra de reagentes",
        valor: 99.8,
        competencia: null,
        vencimento: null,
        data_pagamento: null,
        forma_pagamento: null,
      },
    });
  });

  it("rejeita despesa com data e valor inválidos", () => {
    expect(validateAndNormalizeFinanceiroExpense({ data_transacao: "30/06/2026" })).toEqual({
      ok: false,
      error: "data_transacao deve estar em formato de data válido.",
    });
    expect(validateAndNormalizeFinanceiroExpense({ valor: "nan" })).toEqual({
      ok: false,
      error: "valor deve ser numérico.",
    });
  });
});
