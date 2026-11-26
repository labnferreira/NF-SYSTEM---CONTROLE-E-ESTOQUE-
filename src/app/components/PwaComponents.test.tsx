import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { PwaOfflineBanner } from './PwaOfflineBanner';
import { PwaInstallPrompt } from './PwaInstallPrompt';
import * as pwaService from '../utils/pwaService';

describe('PwaOfflineBanner', () => {
  it('renderiza aviso visual quando o navegador fica offline', () => {
    render(<PwaOfflineBanner />);

    // Dispara evento de offline
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });

    expect(screen.getByText('Modo Offline')).toBeInTheDocument();
    expect(screen.getByText(/Você está desconectado/i)).toBeInTheDocument();
  });

  it('exibe confirmação de reconexão quando volta a ficar online', () => {
    render(<PwaOfflineBanner />);

    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText('Modo Offline')).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.getByText(/Conexão restabelecida!/i)).toBeInTheDocument();
  });
});

describe('PwaInstallPrompt', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    if (typeof window !== 'undefined') {
      window.matchMedia = vi.fn().mockImplementation((query) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
    }
  });

  it('exibe prompt de instalação quando evento de instalação estiver disponível', () => {
    vi.spyOn(pwaService, 'onCanInstallChange').mockImplementation((cb) => {
      cb(true);
      return () => {};
    });

    render(<PwaInstallPrompt />);

    expect(screen.getByText('Instalar o NFSystem')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Instalar no Celular/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Agora não/i })).toBeInTheDocument();
  });

  it('salva no localStorage ao clicar em Agora não', () => {
    vi.spyOn(pwaService, 'onCanInstallChange').mockImplementation((cb) => {
      cb(true);
      return () => {};
    });

    render(<PwaInstallPrompt />);

    const botaoAgoraNao = screen.getByRole('button', { name: /Agora não/i });
    fireEvent.click(botaoAgoraNao);

    expect(localStorage.getItem('nfsystem_pwa_install_dismissed')).toBeTruthy();
    expect(screen.queryByText('Instalar o NFSystem')).not.toBeInTheDocument();
  });
});
