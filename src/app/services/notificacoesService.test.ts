import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  buscarMinhasNotificacoes,
  marcarNotificacaoLida,
  marcarTodasNotificacoesLidas,
  dispararNotificacaoCentralizada,
} from './notificacoesService';

describe('notificacoesService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('busca notificações do usuário com sucesso', async () => {
    const mockNotificacoes = [
      {
        id: '1',
        user_id: 'coletador@lab.com',
        tipo_evento: 'coleta_escalada',
        titulo: 'Coleta Domiciliar Escalada',
        mensagem: 'Rota disponível',
        url_destino: 'https://maps.google.com',
        lida: false,
        created_at: new Date().toISOString(),
      },
    ];

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        notificacoes: mockNotificacoes,
        totalNaoLidas: 1,
      }),
    } as any);

    const resultado = await buscarMinhasNotificacoes();
    expect(resultado.ok).toBe(true);
    expect(resultado.totalNaoLidas).toBe(1);
    expect(resultado.notificacoes).toHaveLength(1);
    expect(resultado.notificacoes[0].tipo_evento).toBe('coleta_escalada');
  });

  it('retorna fallback limpo em caso de erro na resposta', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: async () => 'Internal Server Error',
    } as any);

    const resultado = await buscarMinhasNotificacoes();
    expect(resultado.ok).toBe(false);
    expect(resultado.notificacoes).toEqual([]);
    expect(resultado.totalNaoLidas).toBe(0);
  });

  it('marca uma notificação como lida', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, id: '1' }),
    } as any);

    const ok = await marcarNotificacaoLida('1');
    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/server/notificacoes/lidas'),
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ id: '1' }),
      })
    );
  });

  it('marca todas as notificações como lidas', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, todas: true }),
    } as any);

    const ok = await marcarTodasNotificacoesLidas();
    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/server/notificacoes/lidas'),
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ todas: true }),
      })
    );
  });

  it('dispara notificação centralizada com payload correto', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, destinatariosCount: 1, pushEnviadosCount: 1 }),
    } as any);

    const resultado = await dispararNotificacaoCentralizada({
      tipo_evento: 'coleta_escalada',
      titulo: 'Coleta Escalada',
      mensagem: 'Nova rota',
      userId: 'coletador@lab.com',
    });

    expect(resultado.ok).toBe(true);
    expect(resultado.destinatariosCount).toBe(1);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/server/notificacoes/enviar'),
      expect.objectContaining({
        method: 'POST',
      })
    );
  });
});
