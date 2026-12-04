import React from 'react';
import { Link, useLocation } from 'react-router';
import { Home, CalendarDays, ClipboardCheck, Package } from 'lucide-react';
import { LabMenuItem } from '../data/labMenu';

interface AppBottomNavProps {
  menu: LabMenuItem[];
  sessionName: string;
  roleName: string;
  sessionContext: string;
  onSair: () => void;
  onNavigateItem?: (item: LabMenuItem) => void;
}

export const AppBottomNav: React.FC<AppBottomNavProps> = ({
  menu,
  onNavigateItem,
}) => {
  const location = useLocation();

  // Módulos prioritários para os 4 atalhos diretos da barra inferior (sem "Mais", pois o menu lateral já existe no topo)
  const itemInicio = menu.find((i) => i.key === 'inicio');
  const itemColeta = menu.find((i) => i.key === 'coleta');
  const itemAgenda = menu.find((i) => i.key === 'agenda');
  const itemEstoque = menu.find((i) => i.key === 'estoque' || i.key === 'estoque-unidade');

  const abas = [
    {
      key: 'inicio',
      label: 'Início',
      path: itemInicio?.path || '/app',
      icon: Home,
      menuItem: itemInicio,
    },
    {
      key: 'coleta',
      label: 'Coletas',
      path: itemColeta?.path || '/app/coleta',
      icon: ClipboardCheck,
      menuItem: itemColeta,
    },
    {
      key: 'agenda',
      label: 'Agenda',
      path: itemAgenda?.path || '/app/agenda',
      icon: CalendarDays,
      menuItem: itemAgenda,
    },
    {
      key: 'estoque',
      label: 'Estoque',
      path: itemEstoque?.path || '/app/estoque',
      icon: Package,
      menuItem: itemEstoque,
    },
  ];

  const isAtivo = (caminho: string) => {
    if (caminho === '/app') {
      return location.pathname === '/app';
    }
    return location.pathname.startsWith(caminho);
  };

  return (
    <nav
      aria-label="Navegação móvel principal"
      className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-white/95 backdrop-blur-md border-t border-slate-200/80 shadow-[0_-4px_16px_-2px_rgba(15,23,42,0.06)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-4 items-center px-2 pt-1.5 pb-2">
        {abas.map((aba) => {
          const ativo = isAtivo(aba.path);
          const IconComp = aba.icon;
          return (
            <Link
              key={aba.key}
              to={aba.path}
              onClick={() => {
                if (aba.menuItem) {
                  onNavigateItem?.(aba.menuItem);
                }
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-1 py-1 rounded-xl active:scale-[0.98] transition ${
                ativo
                  ? 'text-[#2563EB] font-bold'
                  : 'text-slate-500 hover:text-slate-800 font-medium'
              }`}
            >
              <div
                className={`px-3 py-1 rounded-full transition-colors ${
                  ativo ? 'bg-blue-50 text-[#2563EB]' : 'bg-transparent'
                }`}
              >
                <IconComp className="w-5 h-5" />
              </div>
              <span className={`text-[11px] leading-none truncate max-w-[72px] ${ativo ? 'font-bold' : 'font-medium'}`}>
                {aba.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
};
