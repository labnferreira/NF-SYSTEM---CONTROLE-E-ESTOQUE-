/**
 * Monitor automático de nova versão (deploy) do sistema.
 * Verifica periodicamente `/version.json` (sem cache) e recarrega a página
 * com segurança quando há uma modificação publicada, sem interromper o usuário
 * enquanto ele estiver digitando ou preenchendo formulários/modais.
 */

const INTERVALO_CHECAGEM_MS = 60_000; // 1 minuto
const INTERVALO_ESPERA_OCIOSO_MS = 5_000; // recheca a cada 5s quando há atualização pendente
const TEMPO_MINIMO_SEM_DIGITACAO_MS = 10_000; // aguarda 10s após última digitação
const SESSION_RELOAD_KEY = 'nfsystem:last_reloaded_version';

let monitorIniciado = false;

const obterVersaoAtual = (): string => {
  try {
    return typeof __APP_BUILD_VERSION__ === 'string' ? __APP_BUILD_VERSION__ : '';
  } catch {
    return '';
  }
};

/**
 * Detecta se o usuário está atualmente interagindo com algum campo de entrada
 * ou se existe um modal/formulário em andamento para evitar perda de dados.
 */
export const isUsuarioEmEdicaoAtiva = (ultimaDigitacaoMs: number): boolean => {
  if (typeof document === 'undefined') return false;

  // Se digitou recentemente (últimos 10s), aguarda terminar
  if (Date.now() - ultimaDigitacaoMs < TEMPO_MINIMO_SEM_DIGITACAO_MS) {
    return true;
  }

  // Se o foco está em um campo editável, aguarda sair do campo
  const active = document.activeElement as HTMLElement | null;
  if (active) {
    const tag = active.tagName;
    if (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      active.isContentEditable
    ) {
      return true;
    }
  }

  // Se existe um modal/diálogo aberto com campos preenchidos, aguarda fechar
  const dialogs = document.querySelectorAll('[role="dialog"]');
  if (dialogs.length > 0) {
    return true;
  }

  // Se existe alguma textarea visível preenchida (ex: bipagem de códigos em andamento)
  const textareas = document.querySelectorAll('textarea');
  for (const ta of Array.from(textareas)) {
    if (ta.value.trim().length > 0 && ta.offsetParent !== null) {
      return true;
    }
  }

  return false;
};

const recarregarComSeguranca = (novaVersao: string): void => {
  try {
    const jaRecarregouPara = sessionStorage.getItem(SESSION_RELOAD_KEY);
    if (jaRecarregouPara === novaVersao) {
      return;
    }
    sessionStorage.setItem(SESSION_RELOAD_KEY, novaVersao);
  } catch {
    // ignora erro de sessionStorage
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => reg?.update().catch(() => {}))
      .catch(() => {})
      .finally(() => {
        window.location.reload();
      });
    return;
  }
  window.location.reload();
};

export const iniciarMonitorAtualizacaoSistema = (): (() => void) => {
  if (
    monitorIniciado ||
    typeof window === 'undefined' ||
    typeof fetch !== 'function' ||
    !import.meta.env.PROD
  ) {
    return () => {};
  }

  const versaoLocal = obterVersaoAtual();
  if (!versaoLocal) {
    return () => {};
  }

  monitorIniciado = true;
  let ultimaDigitacaoMs = 0;
  let versaoPendente: string | null = null;
  let checando = false;

  const registrarDigitacao = () => {
    ultimaDigitacaoMs = Date.now();
  };

  const tentarAplicarAtualizacaoPendente = () => {
    if (!versaoPendente) return;
    if (isUsuarioEmEdicaoAtiva(ultimaDigitacaoMs)) return;
    recarregarComSeguranca(versaoPendente);
  };

  const verificarNovaVersao = async () => {
    if (checando || document.visibilityState === 'hidden') return;
    if (versaoPendente) {
      tentarAplicarAtualizacaoPendente();
      return;
    }

    checando = true;
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
        },
      });
      if (!res.ok) return;

      const data = (await res.json().catch(() => null)) as { version?: string } | null;
      const versaoRemota = String(data?.version || '').trim();
      if (!versaoRemota || versaoRemota === versaoLocal) return;

      versaoPendente = versaoRemota;
      tentarAplicarAtualizacaoPendente();
    } catch {
      // falha de rede silenciosa; tenta novamente no próximo ciclo
    } finally {
      checando = false;
    }
  };

  const handleVisibilityOrFocus = () => {
    if (document.visibilityState === 'visible') {
      void verificarNovaVersao();
    }
  };

  window.addEventListener('keydown', registrarDigitacao, { passive: true });
  window.addEventListener('input', registrarDigitacao, { passive: true });
  window.addEventListener('focus', handleVisibilityOrFocus);
  document.addEventListener('visibilitychange', handleVisibilityOrFocus);

  const intervalChecagemId = window.setInterval(() => {
    void verificarNovaVersao();
  }, INTERVALO_CHECAGEM_MS);

  const intervalPendenteId = window.setInterval(() => {
    tentarAplicarAtualizacaoPendente();
  }, INTERVALO_ESPERA_OCIOSO_MS);

  // Primeira checagem após 15 segundos da abertura
  const initialTimeoutId = window.setTimeout(() => {
    void verificarNovaVersao();
  }, 15_000);

  return () => {
    monitorIniciado = false;
    window.removeEventListener('keydown', registrarDigitacao);
    window.removeEventListener('input', registrarDigitacao);
    window.removeEventListener('focus', handleVisibilityOrFocus);
    document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    window.clearInterval(intervalChecagemId);
    window.clearInterval(intervalPendenteId);
    window.clearTimeout(initialTimeoutId);
  };
};
