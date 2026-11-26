import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { onCanInstallChange, dispararInstalacaoPwa, isAppStandalone } from '../utils/pwaService';

const STORAGE_KEY_DISMISSED = 'nfsystem_pwa_install_dismissed';
const DISMISS_DAYS = 7;

export const PwaInstallPrompt: React.FC = () => {
  const [podeInstalar, setPodeInstalar] = useState(false);
  const [instalando, setInstalando] = useState(false);
  const [ignorado, setIgnorado] = useState(() => {
    if (typeof window === 'undefined') return true;
    if (isAppStandalone()) return true;
    const salvo = localStorage.getItem(STORAGE_KEY_DISMISSED);
    if (!salvo) return false;
    const diffDias = (Date.now() - Number(salvo)) / (1000 * 60 * 60 * 24);
    return diffDias < DISMISS_DAYS;
  });

  useEffect(() => {
    if (isAppStandalone() || ignorado) return;
    const unsubscribe = onCanInstallChange((pode) => {
      setPodeInstalar(pode);
    });
    return unsubscribe;
  }, [ignorado]);

  const handleIgnorar = () => {
    localStorage.setItem(STORAGE_KEY_DISMISSED, String(Date.now()));
    setIgnorado(true);
  };

  const handleInstalar = async () => {
    setInstalando(true);
    try {
      const aceitou = await dispararInstalacaoPwa();
      if (aceitou) {
        setIgnorado(true);
      }
    } finally {
      setInstalando(false);
    }
  };

  if (ignorado || !podeInstalar) {
    return null;
  }

  return (
    <aside
      aria-label="Sugestão de instalação do NFSystem"
      className="fixed bottom-20 md:bottom-6 right-4 left-4 sm:left-auto sm:right-6 sm:w-96 z-50 bg-white/95 backdrop-blur-md rounded-2xl border border-[#DCE5FF] p-4 shadow-2xl transition-all animate-slide-up"
    >
      <div className="flex items-start gap-3">
        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#1F3C88] to-[#2952F3] flex items-center justify-center p-2 shrink-0 shadow-sm border border-white/20">
          <img src="/icons/icon-192x192.png" alt="NFSystem" className="w-full h-full object-contain" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-black text-gray-900 leading-snug">
              Instalar o NFSystem
            </span>
            <button
              type="button"
              onClick={handleIgnorar}
              className="text-gray-400 hover:text-gray-700 p-1 -mr-1 transition cursor-pointer"
              title="Lembrar mais tarde"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[11px] text-gray-600 mt-0.5 leading-relaxed font-medium">
            Instale na tela inicial para ter acesso instantâneo em tela cheia como um aplicativo.
          </p>

          <div className="flex items-center gap-2 mt-3">
            <button
              type="button"
              disabled={instalando}
              onClick={handleInstalar}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-[#2952F3] hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{instalando ? 'Instalando...' : 'Instalar no Celular'}</span>
            </button>
            <button
              type="button"
              onClick={handleIgnorar}
              className="px-2.5 py-1.5 text-xs text-gray-500 hover:text-gray-800 font-semibold transition cursor-pointer"
            >
              Agora não
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
