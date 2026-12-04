import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from '../utils/requestAuth';
import { getSession } from '../utils/session';

const API_BASE = `https://${projectId}.supabase.co/functions/v1/server`;

/**
 * Chave pública VAPID oficial padrão do NFSystem
 */
export const DEFAULT_VAPID_PUBLIC_KEY =
  'BCGMagEkRQEmvGvrM5BgzdgPEbjer7KOZJhADa7SHqBl6802dACZPWV4iICyz70pq5Uy4TWOWW9TUtD5dRQdvw4';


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

    const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY || DEFAULT_VAPID_PUBLIC_KEY;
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

    // Obtém inscrição existente ou cria uma nova com a chave VAPID atual
    let subscription = await reg.pushManager.getSubscription();
    if (!subscription) {
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey as unknown as BufferSource,
      });
    }

    const subJson = subscription.toJSON();
    const endpoint = subJson.endpoint;
    const p256dh = subJson.keys?.p256dh;
    const auth = subJson.keys?.auth;

    if (!endpoint || !p256dh || !auth) {
      // Se a assinatura existente estava corrompida, tenta renovar do zero
      try {
        if (subscription) await subscription.unsubscribe();
        subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: applicationServerKey as unknown as BufferSource,
        });
      } catch (subErr) {
        return {
          sucesso: false,
          permissao,
          motivo: 'Não foi possível gerar uma nova assinatura push no dispositivo.',
        };
      }
    }

    const finalSubJson = subscription.toJSON();
    const finalEndpoint = finalSubJson.endpoint;
    const finalP256dh = finalSubJson.keys?.p256dh;
    const finalAuth = finalSubJson.keys?.auth;

    if (!finalEndpoint || !finalP256dh || !finalAuth) {
      return {
        sucesso: false,
        permissao,
        motivo: 'Não foi possível extrair as chaves da assinatura push.',
      };
    }

    // Salva a assinatura na Edge Function / Supabase (priorizando user_id UUID, fallback e-mail)
    const session = getSession();
    const destinatarioId = session?.userId || session?.id || session?.email || undefined;
    const res = await fetch(`${API_BASE}/notificacoes/subscribe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${publicAnonKey}`,
        ...buildAuthHeaders(),
      },
      body: JSON.stringify({
        endpoint: finalEndpoint,
        keys: { p256dh: finalP256dh, auth: finalAuth },
        userAgent: navigator.userAgent,
        userId: destinatarioId,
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

/**
 * Garante que a assinatura push do dispositivo atual está sincronizada
 * com o backend caso o usuário já tenha concedido permissão anteriormente.
 */
export async function sincronizarInscricaoSePermitido(): Promise<boolean> {
  if (!isWebPushSupported() || obterPermissaoNotificacao() !== 'granted') {
    return false;
  }

  try {
    const reg = await navigator.serviceWorker.ready;
    if (!reg.pushManager) return false;

    const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY || DEFAULT_VAPID_PUBLIC_KEY;
    if (!vapidPublicKey) return false;

    const applicationServerKey = urlBase64ToUint8Array(vapidPublicKey);
    let subscription = await reg.pushManager.getSubscription();

    if (!subscription) {
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey as unknown as BufferSource,
      });
    }

    const subJson = subscription.toJSON();
    const endpoint = subJson.endpoint;
    const p256dh = subJson.keys?.p256dh;
    const auth = subJson.keys?.auth;

    if (!endpoint || !p256dh || !auth) return false;

    const session = getSession();
    const destinatarioId = session?.userId || session?.id || session?.email || undefined;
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
        userId: destinatarioId,
      }),
    });

    return res.ok;
  } catch (err) {
    console.warn('[WebPush] Falha silenciosa ao sincronizar assinatura existente:', err);
    return false;
  }
}

