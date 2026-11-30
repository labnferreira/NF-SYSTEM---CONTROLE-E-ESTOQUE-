import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setSession } from '../utils/session';
import {
  urlBase64ToUint8Array,
  isWebPushSupported,
  obterPermissaoNotificacao,
  solicitarPermissaoEInscreverPush,
  sincronizarInscricaoSePermitido,
} from './webPushService';


describe('webPushService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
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

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
      text: async () => JSON.stringify({ ok: true }),
    } as any);

    const res = await solicitarPermissaoEInscreverPush();

    expect(res.sucesso).toBe(true);
    expect(res.permissao).toBe('granted');
    expect(fetchSpy).toHaveBeenCalled();

    const fetchCall = fetchSpy.mock.calls[0];
    expect(fetchCall[0]).toContain('/notificacoes/subscribe');
    const body = JSON.parse(fetchCall[1]?.body as string);
    expect(body.endpoint).toBe('https://fcm.googleapis.com/fcm/send/test-endpoint-123');
    expect(body.userId).toBe('tecnico.coleta@lab.com');
  });
});
