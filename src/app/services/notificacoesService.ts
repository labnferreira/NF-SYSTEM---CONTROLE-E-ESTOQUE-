import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from '../utils/requestAuth';

const API_BASE = `https://${projectId}.supabase.co/functions/v1/server`;

export interface NotificacaoItem {
  id: string;
  user_id: string;
  tipo_evento: string;
  titulo: string;
  mensagem: string;
  url_destino?: string;
  lida: boolean;
  created_at: string;
}

export interface ListarNotificacoesResposta {
  ok: boolean;
  notificacoes: NotificacaoItem[];
  totalNaoLidas: number;
}

const getHeaders = () => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${publicAnonKey}`,
  ...buildAuthHeaders(),
});

export const buscarMinhasNotificacoes = async (): Promise<ListarNotificacoesResposta> => {
  try {
    const res = await fetch(`${API_BASE}/notificacoes`, {
      method: 'GET',
      headers: getHeaders(),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn('[NotificacoesService] Erro ao buscar notificações:', res.status, errText);
      return { ok: false, notificacoes: [], totalNaoLidas: 0 };
    }

    const data = await res.json();
    return {
      ok: Boolean(data?.ok),
      notificacoes: Array.isArray(data?.notificacoes) ? data.notificacoes : [],
      totalNaoLidas: typeof data?.totalNaoLidas === 'number' ? data.totalNaoLidas : 0,
    };
  } catch (err) {
    console.warn('[NotificacoesService] Falha de conexão ao buscar notificações:', err);
    return { ok: false, notificacoes: [], totalNaoLidas: 0 };
  }
};

export const marcarNotificacaoLida = async (id: string): Promise<boolean> => {
  try {
    const res = await fetch(`${API_BASE}/notificacoes/lidas`, {
      method: 'PATCH',
      headers: getHeaders(),
      body: JSON.stringify({ id }),
    });
    return res.ok;
  } catch (err) {
    console.warn('[NotificacoesService] Erro ao marcar notificação como lida:', err);
    return false;
  }
};

export const marcarTodasNotificacoesLidas = async (): Promise<boolean> => {
  try {
    const res = await fetch(`${API_BASE}/notificacoes/lidas`, {
      method: 'PATCH',
      headers: getHeaders(),
      body: JSON.stringify({ todas: true }),
    });
    return res.ok;
  } catch (err) {
    console.warn('[NotificacoesService] Erro ao marcar todas as notificações como lidas:', err);
    return false;
  }
};

export interface DispararNotificacaoPayload {
  tipo_evento: string;
  titulo: string;
  mensagem: string;
  url_destino?: string;
  url_rota?: string;
  url_app?: string;
  url_alarme?: string;
  actions?: Array<{ action: string; title: string; icon?: string }>;
  userId?: string;
  matrizSlug?: string;
}

export const dispararNotificacaoCentralizada = async (
  payload: DispararNotificacaoPayload
): Promise<{
  ok: boolean;
  destinatariosCount?: number;
  pushEnviadosCount?: number;
  inscricoesRemovidasCount?: number;
  pushErros?: Array<{ statusCode: number; message: string }>;
}> => {
  try {
    const res = await fetch(`${API_BASE}/notificacoes/enviar`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn('[NotificacoesService] Erro ao disparar notificação centralizada:', res.status, errText);
      return { ok: false };
    }

    const data = await res.json();
    return {
      ok: Boolean(data?.ok),
      destinatariosCount: data?.destinatariosCount,
      pushEnviadosCount: data?.pushEnviadosCount,
      inscricoesRemovidasCount: data?.inscricoesRemovidasCount,
      pushErros: Array.isArray(data?.pushErros) ? data.pushErros : undefined,
    };
  } catch (err) {
    console.warn('[NotificacoesService] Falha de conexão ao disparar notificação:', err);
    return { ok: false };
  }
};
