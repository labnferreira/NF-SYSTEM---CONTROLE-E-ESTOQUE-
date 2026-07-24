export class TimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TimeoutError";
  }
}

const bindAbortSignal = (source: AbortSignal | null | undefined, target: AbortController) => {
  if (!source) return () => {};
  if (source.aborted) {
    target.abort(source.reason);
    return () => {};
  }
  const onAbort = () => target.abort(source.reason);
  source.addEventListener("abort", onAbort, { once: true });
  return () => source.removeEventListener("abort", onAbort);
};

export const fetchWithTimeout = async (
  input: RequestInfo | URL,
  init: RequestInit = {},
  opts: { timeoutMs?: number; label?: string } = {},
) => {
  const timeoutMs = Math.max(250, Number(opts.timeoutMs || 10000));
  const label = opts.label || "requisição externa";
  const controller = new AbortController();
  const unbind = bindAbortSignal(init.signal, controller);
  const timeoutId = setTimeout(() => {
    controller.abort(new TimeoutError(`Timeout ao aguardar ${label}.`));
  }, timeoutMs);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) {
      const reason = controller.signal.reason;
      if (reason instanceof TimeoutError) throw reason;
      if (reason instanceof Error) throw reason;
      throw new TimeoutError(`Timeout ao aguardar ${label}.`);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
    unbind();
  }
};

export const parseJsonSafe = async <T>(res: Response, fallback: T): Promise<T> => {
  try {
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
};

export const readTextSafe = async (res: Response) => await res.text().catch(() => "");
