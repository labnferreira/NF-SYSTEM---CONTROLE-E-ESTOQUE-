import React, { useEffect, useState } from 'react';
import { WifiOff, Wifi, RefreshCw } from 'lucide-react';

export const PwaOfflineBanner: React.FC = () => {
  const [isOffline, setIsOffline] = useState(() => (typeof navigator !== 'undefined' ? !navigator.onLine : false));
  const [mostrouRetorno, setMostrouRetorno] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOffline = () => {
      setIsOffline(true);
      setMostrouRetorno(false);
    };

    const handleOnline = () => {
      setIsOffline(false);
      setMostrouRetorno(true);
      const timer = setTimeout(() => {
        setMostrouRetorno(false);
      }, 4000);
      return () => clearTimeout(timer);
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  if (!isOffline && !mostrouRetorno) {
    return null;
  }

  if (mostrouRetorno) {
    return (
      <aside
        aria-label="Status de conexão online"
        className="fixed top-2 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-xs font-bold rounded-full shadow-lg transition-all animate-bounce"
      >
        <Wifi className="w-4 h-4 text-emerald-200" />
        <span>Conexão restabelecida! O NFSystem está online.</span>
      </aside>
    );
  }

  return (
    <aside
      aria-label="Aviso de conexão offline"
      className="fixed top-2 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2.5 bg-amber-500 text-slate-950 text-xs font-bold rounded-2xl shadow-xl border border-amber-400 max-w-[92vw] sm:max-w-md transition-all animate-fade-in"
    >
      <div className="w-7 h-7 rounded-full bg-amber-400 flex items-center justify-center shrink-0">
        <WifiOff className="w-4 h-4 text-slate-950" />
      </div>
      <div className="flex-1 min-w-0">
        <span className="block text-[11px] font-black uppercase tracking-wider text-slate-900 leading-none">
          Modo Offline
        </span>
        <span className="text-[11px] font-medium text-slate-950 leading-tight block mt-0.5">
          Você está desconectado. Os dados salvos localmente continuam disponíveis.
        </span>
      </div>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="p-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 transition cursor-pointer shrink-0"
        title="Tentar reconectar"
      >
        <RefreshCw className="w-3.5 h-3.5" />
      </button>
    </aside>
  );
};
