import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CentralNotificacoesSininho from './CentralNotificacoesSininho';
import * as notificacoesService from '../services/notificacoesService';
import * as produtosVencidosAlerta from '../utils/produtosVencidosAlerta';

const mockNavigate = vi.fn();

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../services/notificacoesService', async (importOriginal) => {
  const actual = await importOriginal<typeof notificacoesService>();
  return {
    ...actual,
    buscarMinhasNotificacoes: vi.fn(),
    marcarNotificacaoLida: vi.fn().mockResolvedValue(true),
    marcarTodasNotificacoesLidas: vi.fn().mockResolvedValue(true),
  };
});

vi.mock('../services/webPushService', () => ({
  isWebPushSupported: () => false,
  obterPermissaoNotificacao: () => 'default',
  solicitarPermissaoEInscreverPush: vi.fn().mockResolvedValue({ sucesso: true, permissao: 'granted' }),
  sincronizarInscricaoSePermitido: vi.fn().mockResolvedValue(true),
}));

vi.mock('../utils/produtosVencidosAlerta', async (importOriginal) => {
  const actual = await importOriginal<typeof produtosVencidosAlerta>();
  return {
    ...actual,
    carregarRelatorioProdutosVencidosMatriz: vi.fn().mockResolvedValue({
      totalProdutosVencidos: 0,
      produtos: [],
      temProdutosVencidos: false,
      autorizado: false,
    }),
  };
});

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
    expect(screen.queryByText(/Testar Notificação neste Celular/i)).not.toBeInTheDocument();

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

  it('exibe notificação persistente de produtos vencidos em Notificações até que seja dada baixa e leva para /estoque-central?aba=resumo', async () => {
    vi.mocked(notificacoesService.buscarMinhasNotificacoes).mockResolvedValue({
      ok: true,
      totalNaoLidas: 0,
      notificacoes: [],
    });

    vi.mocked(produtosVencidosAlerta.carregarRelatorioProdutosVencidosMatriz).mockResolvedValue({
      autorizado: true,
      temProdutosVencidos: true,
      totalProdutosVencidos: 2,
      produtos: [
        {
          id: 'p1',
          codigo: '14921',
          nome: 'Controle de Qualidade',
          qtdDisponivel: 1,
          unidade: 'UN',
          validade: '2026-10-28',
        },
        {
          id: 'p2',
          codigo: 'MANUAL',
          nome: 'Tubo INGRA Amarelo',
          qtdDisponivel: 3,
          unidade: 'UN',
          validade: '2026-11-23',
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

    expect(await screen.findByText(/Produtos vencidos ainda em estoque \(2\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Controle de Qualidade, Tubo INGRA Amarelo/i)).toBeInTheDocument();

    // Clicar no botão leva para /estoque-central?aba=resumo (sub-aba validade)
    fireEvent.click(screen.getByRole('button', { name: /Visualizar produtos vencidos/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/estoque-central?aba=resumo', {
      state: { abaResumo: 'validade' },
    });

    // Ao dar baixa e atualizar o estoque sem mais produtos vencidos, a notificação desaparece
    vi.mocked(produtosVencidosAlerta.carregarRelatorioProdutosVencidosMatriz).mockResolvedValue({
      autorizado: true,
      temProdutosVencidos: false,
      totalProdutosVencidos: 0,
      produtos: [],
    });

    fireEvent(window, new Event('produtos_estoque_atualizado'));
    fireEvent.click(sininho);

    await waitFor(() => {
      expect(screen.queryByText(/Produtos vencidos ainda em estoque/i)).not.toBeInTheDocument();
      expect(screen.getByText('Nenhuma notificação no momento.')).toBeInTheDocument();
    });
  });
});
