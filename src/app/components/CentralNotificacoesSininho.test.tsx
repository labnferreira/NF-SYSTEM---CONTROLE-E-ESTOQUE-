import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CentralNotificacoesSininho from './CentralNotificacoesSininho';
import * as notificacoesService from '../services/notificacoesService';

vi.mock('../services/notificacoesService', async (importOriginal) => {
  const actual = await importOriginal<typeof notificacoesService>();
  return {
    ...actual,
    buscarMinhasNotificacoes: vi.fn(),
    marcarNotificacaoLida: vi.fn().mockResolvedValue(true),
    marcarTodasNotificacoesLidas: vi.fn().mockResolvedValue(true),
    dispararNotificacaoCentralizada: vi.fn().mockResolvedValue({ ok: true, pushEnviadosCount: 1 }),
  };
});

vi.mock('../services/webPushService', () => ({
  isWebPushSupported: () => false,
  obterPermissaoNotificacao: () => 'default',
  solicitarPermissaoEInscreverPush: vi.fn().mockResolvedValue({ sucesso: true, permissao: 'granted' }),
  sincronizarInscricaoSePermitido: vi.fn().mockResolvedValue(true),
}));

describe('CentralNotificacoesSininho - apagar ao ler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('apaga a mensagem imediatamente ao clicar nela para ler', async () => {
    vi.mocked(notificacoesService.buscarMinhasNotificacoes).mockResolvedValue({
      ok: true,
      totalNaoLidas: 2,
      notificacoes: [
        {
          id: 'notif-1',
          user_id: 'angelica@lab.com',
          tipo_evento: 'coleta_escalada',
          titulo: 'Coleta 08:30 - Rafael',
          mensagem: 'Rua Peregrino Filho, 215',
          url_destino: 'https://maps.google.com',
          lida: false,
          created_at: new Date().toISOString(),
        },
        {
          id: 'notif-2',
          user_id: 'angelica@lab.com',
          tipo_evento: 'coleta_escalada',
          titulo: 'Coleta 09:00 - Maria',
          mensagem: 'Centro - Patos',
          url_destino: '/app/agenda',
          lida: false,
          created_at: new Date().toISOString(),
        },
      ],
    });

    render(
      <MemoryRouter>
        <CentralNotificacoesSininho />
      </MemoryRouter>
    );

    const sininho = screen.getByRole('button', { name: /Central de Notificações/i });
    fireEvent.click(sininho);

    await waitFor(() => {
      expect(screen.getByText('Coleta 08:30 - Rafael')).toBeInTheDocument();
      expect(screen.getByText('Coleta 09:00 - Maria')).toBeInTheDocument();
    });

    // Clica para ler a primeira mensagem -> some imediatamente e chama o endpoint de remoção
    fireEvent.click(screen.getByText('Coleta 08:30 - Rafael'));

    await waitFor(() => {
      expect(screen.queryByText('Coleta 08:30 - Rafael')).not.toBeInTheDocument();
      expect(screen.getByText('Coleta 09:00 - Maria')).toBeInTheDocument();
    });
    expect(notificacoesService.marcarNotificacaoLida).toHaveBeenCalledWith('notif-1');

    // Clica em "Limpar todas" -> remove todas as restantes
    fireEvent.click(screen.getByRole('button', { name: /Limpar todas/i }));

    await waitFor(() => {
      expect(screen.queryByText('Coleta 09:00 - Maria')).not.toBeInTheDocument();
      expect(screen.getByText('Nenhuma notificação no momento.')).toBeInTheDocument();
    });
    expect(notificacoesService.marcarTodasNotificacoesLidas).toHaveBeenCalledTimes(1);
  });
});
