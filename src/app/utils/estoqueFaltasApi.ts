import { fetchSupabaseJson } from './supabaseResilience';

export type NotificarFaltaPedidoPayload = {
  fornecedorId: string;
  pedidoNome: string;
  fornecedorNome: string;
  itensFaltantes: Array<{
    nomeProduto: string;
    grupo: string;
    quantidade: string;
    unidade: string;
  }>;
};

export const notificarFaltaPedido = async (payload: NotificarFaltaPedidoPayload) => {
  const { data } = await fetchSupabaseJson<{
    ok?: boolean;
    notificationSent?: boolean;
    recipientEmail?: string;
    recipientName?: string;
  }>(
    '/estoque/pedidos-pendentes/notificar-falta',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    {
      retries: 1,
      retryDelayMs: 250,
      timeoutMs: 12000,
      fallbackToCacheOnTransient: false,
    },
  );

  return {
    ok: Boolean(data?.ok),
    notificationSent: Boolean(data?.notificationSent),
    recipientEmail: String(data?.recipientEmail || ''),
    recipientName: String(data?.recipientName || ''),
  };
};
