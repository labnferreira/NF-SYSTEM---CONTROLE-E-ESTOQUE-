export const formatarErro = (e: unknown) => {
  if (!e) return 'Erro desconhecido';

  if (typeof e === 'string') return e;

  const anyErr = e as any;
  const msg = anyErr?.message || anyErr?.error_description || anyErr?.error || '';

  if (typeof msg === 'string') {
    const trimmed = msg.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed) as { error?: string; message?: string; details?: string };
        const parsedMsg = parsed?.error || parsed?.message || '';
        if (parsedMsg) {
          return parsed.details ? `${parsedMsg} — ${parsed.details}` : parsedMsg;
        }
      } catch {
        // Mantém o fluxo normal quando a mensagem não é JSON válido.
      }
    }
  }

  if (e instanceof TypeError && /failed to fetch/i.test(msg || '')) {
    return 'Falha ao carregar dados: não foi possível conectar ao servidor. Verifique sua internet ou tente novamente.';
  }

  if (e instanceof Error) return e.message || String(e);

  const code = anyErr?.code ? ` (${anyErr.code})` : '';
  const details = anyErr?.details ? ` — ${anyErr.details}` : '';
  if (msg) return `${msg}${code}${details}`;

  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
};
