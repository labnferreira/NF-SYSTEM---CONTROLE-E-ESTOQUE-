/**
 * Gerenciador de PWA: Registro de Service Worker, detecção de instalação e conectividade.
 */

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
const installListeners = new Set<(canInstall: boolean) => void>();

/**
 * Registra o Service Worker do PWA em produção ou em ambientes HTTPS/localhost.
 */
export function registrarServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        // Checa por atualizações a cada 5 minutos se a aba permanecer aberta
        setInterval(() => {
          registration.update().catch(() => {});
        }, 5 * 60 * 1000);
      })
      .catch((error) => {
        console.warn('[PWA] Falha ao registrar Service Worker:', error);
      });
  });

  // Captura o evento de instalação para disparo manual
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e as BeforeInstallPromptEvent;
    installListeners.forEach((listener) => listener(true));
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    installListeners.forEach((listener) => listener(false));
  });
}

/**
 * Inscreve um callback para ser avisado se a instalação está disponível.
 */
export function onCanInstallChange(callback: (canInstall: boolean) => void): () => void {
  installListeners.add(callback);
  callback(deferredInstallPrompt !== null);
  return () => {
    installListeners.delete(callback);
  };
}

/**
 * Dispara o prompt nativo de instalação do PWA.
 */
export async function dispararInstalacaoPwa(): Promise<boolean> {
  if (!deferredInstallPrompt) {
    return false;
  }

  try {
    await deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    installListeners.forEach((listener) => listener(false));
    return choice.outcome === 'accepted';
  } catch (error) {
    console.warn('[PWA] Erro ao disparar prompt de instalação:', error);
    return false;
  }
}

/**
 * Detecta se a aplicação já está rodando em modo Standalone (PWA instalado).
 */
export function isAppStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const isStandaloneMatch =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(display-mode: standalone)').matches
      : false;
  const isIosStandalone = (window.navigator as any)?.standalone === true;
  return isStandaloneMatch || isIosStandalone;
}
