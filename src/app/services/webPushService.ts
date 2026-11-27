import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from '../utils/requestAuth';

const API_BASE = `https://${projectId}.supabase.co/functions/v1/server`;

/**
 * Converte chave pública VAPID codificada em Base64 URL para Uint8Array
 */
export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, '+')
    .replace(/_/g, '/');

  if (typeof window !== 'undefined' && typeof window.atob === 'function') {
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);

    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }

  return new Uint8Array(0);
}

/**
 * Verifica se o navegador atual suporta Service Worker, PushManager e Notificações
 */
export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/**
 * Retorna o status atual de permissão de notificação
 */
export function obterPermissaoNotificacao(): NotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied';
  }
  return Notification.permission;
}

/**
 * Solicita permissão ao usuário e registra a inscrição Web Push na Edge Function
 */
export async function solicitarPermissaoEInscreverPush(): Promise<{
  sucesso: boolean;
  permissao: NotificationPermission;
  motivo?: string;
}> {
  if (!isWebPushSupported()) {
    return {
      sucesso: false,
      permissao: 'denied',
      motivo: 'Web Push não é suportado neste navegador.',
    };
  }

  try {
    const permissao = await Notification.requestPermission();
    if (permissao !== 'granted') {
      return {
        sucesso: false,
        permissao,
        motivo: 'Permissão para notificações não foi concedida pelo usuário.',
      };
    }

    const reg = await navigator.serviceWorker.ready;
    if (!reg.pushManager) {
      return {
        sucesso: false,
        permissao,
        motivo: 'PushManager não disponível no Service Worker.',
      };
    }

    const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY;
    if (!vapidPublicKey) {
      console.warn(
        '[WebPush] Variável VITE_VAPID_PUBLIC_KEY não encontrada no ambiente. Configure no .env e no provedor de deploy.'
      );
      return {
        sucesso: false,
        permissao,
        motivo: 'Chave pública VAPID não configurada no ambiente.',
      };
    }

    const applicationServerKey = urlBase64ToUint8Array(vapidPublicKey);

    // Obtém inscrição existente ou cria uma nova
    let subscription = await reg.pushManager.getSubscription();
    if (!subscription) {
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      });
    }

    const subJson = subscription.toJSON();
    const endpoint = subJson.endpoint;
    const p256dh = subJson.keys?.p256dh;
    const auth = subJson.keys?.auth;

    if (!endpoint || !p256dh || !auth) {
      return {
        sucesso: false,
        permissao,
        motivo: 'Não foi possível extrair as chaves da assinatura push.',
      };
    }

    // Salva a assinatura na Edge Function / Supabase
    const res = await fetch(`${API_BASE}/notificacoes/subscribe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${publicAnonKey}`,
        ...buildAuthHeaders(),
      },
      body: JSON.stringify({
        endpoint,
        keys: { p256dh, auth },
        userAgent: navigator.userAgent,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn('[WebPush] Erro ao sincronizar inscrição push com o servidor:', res.status, errText);
      return {
        sucesso: false,
        permissao,
        motivo: 'Erro ao registrar assinatura no servidor.',
      };
    }

    return { sucesso: true, permissao };
  } catch (err: any) {
    console.error('[WebPush] Falha ao registrar notificações push:', err);
    return {
      sucesso: false,
      permissao: obterPermissaoNotificacao(),
      motivo: String(err?.message || err),
    };
  }
}
