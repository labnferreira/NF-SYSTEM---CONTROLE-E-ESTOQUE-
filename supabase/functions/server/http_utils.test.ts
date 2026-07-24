import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchWithTimeout, parseJsonSafe, readTextSafe, TimeoutError } from "./http_utils";

describe("http_utils", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("parseJsonSafe retorna fallback quando o body não é json", async () => {
    const res = new Response("texto puro", { status: 200 });
    await expect(parseJsonSafe(res, { ok: false })).resolves.toEqual({ ok: false });
  });

  it("readTextSafe retorna texto vazio quando a leitura falha", async () => {
    const res = {
      text: vi.fn().mockRejectedValue(new Error("boom")),
    } as unknown as Response;
    await expect(readTextSafe(res)).resolves.toBe("");
  });

  it("fetchWithTimeout aborta requisições lentas", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        await new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
        });
        return new Response("ok");
      }),
    );

    await expect(
      fetchWithTimeout("https://example.com", {}, { timeoutMs: 20, label: "teste externo" }),
    ).rejects.toBeInstanceOf(TimeoutError);
  });

  it("fetchWithTimeout preserva a resposta quando termina no prazo", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );

    const res = await fetchWithTimeout("https://example.com", {}, { timeoutMs: 100 });
    await expect(parseJsonSafe(res, { ok: false })).resolves.toEqual({ ok: true });
  });
});
