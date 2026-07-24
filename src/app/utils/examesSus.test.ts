import { describe, expect, it } from "vitest";
import {
  PROCEDIMENTOS_SUS_COUNT,
  classificarProcedimento,
  ehProcedimentoSus,
  normalizarNomeProcedimento,
} from "./examesSus";

describe("examesSus", () => {
  it("mantem uma base SUS carregada", () => {
    expect(PROCEDIMENTOS_SUS_COUNT).toBeGreaterThan(200);
  });

  it("reconhece um procedimento SUS por nome completo", () => {
    expect(ehProcedimentoSus("HEMOGRAMA COMPLETO")).toBe(true);
    expect(classificarProcedimento("HEMOGRAMA COMPLETO")).toBe("SUS");
  });

  it("reconhece variacoes sem acento ou com prefixo removido", () => {
    expect(ehProcedimentoSus("Creatinina")).toBe(true);
    expect(ehProcedimentoSus("Deteccao de RNA do virus da hepatite c")).toBe(true);
  });

  it("reconhece siglas e nomes entre parenteses", () => {
    expect(ehProcedimentoSus("ANTI-HBS")).toBe(true);
    expect(ehProcedimentoSus("PSA")).toBe(true);
    expect(ehProcedimentoSus("BETA HCG")).toBe(true);
  });

  it("manda exame fora da base para NAO_SUS", () => {
    expect(classificarProcedimento("PAINEL GENETICO PREMIUM PERSONALIZADO")).toBe("NAO_SUS");
  });

  it("normaliza nomes de forma consistente", () => {
    expect(normalizarNomeProcedimento("  T4 livre  ")).toBe("T4 LIVRE");
  });
});

