import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setSession } from '../utils/session';
import {
  urlBase64ToUint8Array,
  isWebPushSupported,
  obterPermissaoNotificacao,
  solicitarPermissaoEInscreverPush,
  sincronizarInscricaoSePermitido,
  limparCacheChaveVapid,
  DEFAULT_VAPID_PUBLIC_KEY,
} from './webPushService';


describe('webPushService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    limparCacheChaveVapid();
  });

  it('converte string base64url para Uint8Array corretamente', () => {
    // Chave simulada válida em base64url (65 bytes de P-256)
    const fakeKey = 'BNbx_sample_key_1234567890-abcdef_1234567890_abcdef_1234567890_abcdef_1234567890_abcdef=';
    const validBase64Url = 'BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
    const result = urlBase64ToUint8Array(validBase64Url);
    expect(result).toBeInstanceOf(Uint8Array);
    expect(result.length).toBeGreaterThan(0);
  });

  it('verifica status de permissão de notificação padrão', () => {
    const permissao = obterPermissaoNotificacao();
    expect(['default', 'granted', 'denied']).toContain(permissao);
  });

  it('trata recusa de permissão pelo usuário', async () => {
    (globalThis as any).Notification = {
      permission: 'default',
      requestPermission: vi.fn().mockResolvedValue('denied'),
    };
    (globalThis as any).navigator = {
      serviceWorker: {},
    };
    (globalThis as any).PushManager = {};

    const res = await solicitarPermissaoEInscreverPush();
    expect(res.sucesso).toBe(false);
    expect(res.permissao).toBe('denied');
  });

  it('retorna falso na sincronização se a permissão não for granted', async () => {
    (globalThis as any).Notification = {
      permission: 'default',
    };
    const res = await sincronizarInscricaoSePermitido();
    expect(res).toBe(false);
  });

  it('inscreve no push e sincroniza com o backend com o email do usuario da sessao', async () => {
    setSession({
      role: 'tecnico',
      email: 'tecnico.coleta@lab.com',
      nome: 'Técnico Coleta',
    });

    const mockSubJson = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/test-endpoint-123',
      keys: {
        p256dh: 'BNbx_test_p256dh_key',
        auth: 'test_auth_secret',
      },
    };

    const mockPushManager = {
      getSubscription: vi.fn().mockResolvedValue(null),
      subscribe: vi.fn().mockResolvedValue({
        toJSON: () => mockSubJson,
      }),
    };

    (globalThis as any).Notification = {
      permission: 'granted',
      requestPermission: vi.fn().mockResolvedValue('granted'),
    };
    (globalThis as any).navigator = {
      userAgent: 'Mozilla/5.0 Test Browser',
      serviceWorker: {
        ready: Promise.resolve({
          pushManager: mockPushManager,
        }),
      },
    };
    (globalThis as any).PushManager = {};

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/notificacoes/vapid-public-key')) {
        return {
          ok: true,
          json: async () => ({ ok: true, publicKey: DEFAULT_VAPID_PUBLIC_KEY }),
        } as any;
      }
      return {
        ok: true,
        json: async () => ({ ok: true }),
        text: async () => JSON.stringify({ ok: true }),
      } as any;
    });

    const res = await solicitarPermissaoEInscreverPush();

    expect(res.sucesso).toBe(true);
    expect(res.permissao).toBe('granted');
    expect(fetchSpy).toHaveBeenCalled();

    const subscribeCall = fetchSpy.mock.calls.find((c) => String(c[0]).includes('/notificacoes/subscribe'));
    expect(subscribeCall).toBeTruthy();
    const body = JSON.parse(subscribeCall![1]?.body as string);
    expect(body.endpoint).toBe('https://fcm.googleapis.com/fcm/send/test-endpoint-123');
    expect(body.userId).toBe('tecnico.coleta@lab.com');
  });

  it('renova automaticamente a assinatura quando a chave VAPID do dispositivo difere da chave ativa no servidor', async () => {
    setSession({
      role: 'tecnico',
      email: 'angelica@lab.com',
      nome: 'Angelica',
    });

    const chaveAntigaBytes = urlBase64ToUint8Array(
      'BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
    );
    const chaveServidor = DEFAULT_VAPID_PUBLIC_KEY;

    const unsubscribeMock = vi.fn().mockResolvedValue(true);
    const oldSub = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/old-endpoint',
      options: { applicationServerKey: chaveAntigaBytes.buffer },
      unsubscribe: unsubscribeMock,
      toJSON: () => ({
        endpoint: 'https://fcm.googleapis.com/fcm/send/old-endpoint',
        keys: { p256dh: 'old_p256dh', auth: 'old_auth' },
      }),
    };

    const newSub = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/new-endpoint',
      toJSON: () => ({
        endpoint: 'https://fcm.googleapis.com/fcm/send/new-endpoint',
        keys: { p256dh: 'new_p256dh', auth: 'new_auth' },
      }),
    };

    const mockPushManager = {
      getSubscription: vi.fn().mockResolvedValue(oldSub),
      subscribe: vi.fn().mockResolvedValue(newSub),
    };

    (globalThis as any).Notification = {
      permission: 'granted',
      requestPermission: vi.fn().mockResolvedValue('granted'),
    };
    (globalThis as any).navigator = {
      userAgent: 'Mozilla/5.0 Android',
      serviceWorker: {
        ready: Promise.resolve({ pushManager: mockPushManager }),
      },
    };
    (globalThis as any).PushManager = {};

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/notificacoes/vapid-public-key')) {
        return {
          ok: true,
          json: async () => ({ ok: true, publicKey: chaveServidor }),
        } as any;
      }
      return {
        ok: true,
        json: async () => ({ ok: true }),
        text: async () => JSON.stringify({ ok: true }),
      } as any;
    });

    const ok = await sincronizarInscricaoSePermitido();

    expect(ok).toBe(true);
    expect(unsubscribeMock).toHaveBeenCalledTimes(1);
    expect(mockPushManager.subscribe).toHaveBeenCalledTimes(1);

    const subscribeCall = fetchSpy.mock.calls.find((c) => String(c[0]).includes('/notificacoes/subscribe'));
    expect(subscribeCall).toBeTruthy();
    const body = JSON.parse(subscribeCall![1]?.body as string);
    expect(body.endpoint).toBe('https://fcm.googleapis.com/fcm/send/new-endpoint');
    expect(body.previousEndpoint).toBe('https://fcm.googleapis.com/fcm/send/old-endpoint');
  });
});
