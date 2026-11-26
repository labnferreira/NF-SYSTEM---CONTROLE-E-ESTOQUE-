import React, { useState } from 'react';
import { Link, useLocation } from 'react-router';
import {
  Home,
  Calendar,
  ClipboardList,
  Package,
  Menu,
  X,
  LogOut,
  ChevronRight,
  Shield,
  Layers,
} from 'lucide-react';
import { LabMenuItem } from '../data/labMenu';
import { LAB_INFO } from '../data/labInfo';
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
  DrawerClose,
} from './ui/drawer';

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
  sessionName,
  roleName,
  sessionContext,
  onSair,
  onNavigateItem,
}) => {
  const location = useLocation();
  const [drawerAberto, setDrawerAberto] = useState(false);

  // Módulos prioritários para os atalhos diretos da barra inferior
  const rotaInicio = '/app';
  const rotaColeta = '/app/coleta';
  const rotaAgenda = '/app/agenda';
  const itemEstoque = menu.find((i) => i.key === 'estoque' || i.key === 'estoque-unidade');
  const rotaEstoque = itemEstoque?.path || '/app/estoque';

  const isAtivo = (caminho: string) => {
    if (caminho === '/app') {
      return location.pathname === '/app';
    }
    return location.pathname.startsWith(caminho);
  };

  // Módulos exibidos dentro do Drawer "Mais" (todos os que o usuário tem acesso)
  const itensMenuMais = menu.filter((item) => {
    // Não duplica os que já estão no topo da barra inferior se a lista for longa
    return true;
  });

  const handleNavegar = (item: LabMenuItem) => {
    setDrawerAberto(false);
    onNavigateItem?.(item);
  };

  return (
    <>
      {/* Barra de Navegação Inferior Fixa (Apenas Mobile - md:hidden) */}
      <nav
        aria-label="Navegação móvel principal"
        className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-white/95 backdrop-blur-md border-t border-gray-200 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-15 items-center px-1">
          {/* 1. Início */}
          <Link
            to={rotaInicio}
            className={`flex flex-col items-center justify-center gap-1 py-1 transition-all ${
              isAtivo(rotaInicio)
                ? 'text-[#2952F3] font-bold scale-105'
                : 'text-gray-500 hover:text-gray-900 font-medium'
            }`}
          >
            <div
              className={`p-1 rounded-xl transition-colors ${
                isAtivo(rotaInicio) ? 'bg-blue-50 text-[#2952F3]' : ''
              }`}
            >
              <Home className="w-5 h-5" />
            </div>
            <span className="text-[10px] leading-none">Início</span>
          </Link>

          {/* 2. Coletas / Triagem */}
          <Link
            to={rotaColeta}
            className={`flex flex-col items-center justify-center gap-1 py-1 transition-all ${
              isAtivo(rotaColeta)
                ? 'text-[#2952F3] font-bold scale-105'
                : 'text-gray-500 hover:text-gray-900 font-medium'
            }`}
          >
            <div
              className={`p-1 rounded-xl transition-colors ${
                isAtivo(rotaColeta) ? 'bg-blue-50 text-[#2952F3]' : ''
              }`}
            >
              <ClipboardList className="w-5 h-5" />
            </div>
            <span className="text-[10px] leading-none truncate max-w-[62px]">Coletas</span>
          </Link>

          {/* 3. Agenda */}
          <Link
            to={rotaAgenda}
            className={`flex flex-col items-center justify-center gap-1 py-1 transition-all ${
              isAtivo(rotaAgenda)
                ? 'text-[#2952F3] font-bold scale-105'
                : 'text-gray-500 hover:text-gray-900 font-medium'
            }`}
          >
            <div
              className={`p-1 rounded-xl transition-colors ${
                isAtivo(rotaAgenda) ? 'bg-blue-50 text-[#2952F3]' : ''
              }`}
            >
              <Calendar className="w-5 h-5" />
            </div>
            <span className="text-[10px] leading-none">Agenda</span>
          </Link>

          {/* 4. Estoque */}
          <Link
            to={rotaEstoque}
            className={`flex flex-col items-center justify-center gap-1 py-1 transition-all ${
              isAtivo(rotaEstoque)
                ? 'text-[#2952F3] font-bold scale-105'
                : 'text-gray-500 hover:text-gray-900 font-medium'
            }`}
          >
            <div
              className={`p-1 rounded-xl transition-colors ${
                isAtivo(rotaEstoque) ? 'bg-blue-50 text-[#2952F3]' : ''
              }`}
            >
              <Package className="w-5 h-5" />
            </div>
            <span className="text-[10px] leading-none">Estoque</span>
          </Link>

          {/* 5. Menu Completo (Mais) */}
          <button
            type="button"
            onClick={() => setDrawerAberto(true)}
            className={`flex flex-col items-center justify-center gap-1 py-1 transition-all cursor-pointer ${
              drawerAberto
                ? 'text-[#2952F3] font-bold scale-105'
                : 'text-gray-500 hover:text-gray-900 font-medium'
            }`}
            aria-label="Abrir menu de módulos"
          >
            <div
              className={`p-1 rounded-xl transition-colors ${
                drawerAberto ? 'bg-blue-50 text-[#2952F3]' : ''
              }`}
            >
              <Menu className="w-5 h-5" />
            </div>
            <span className="text-[10px] leading-none">Mais</span>
          </button>
        </div>
      </nav>

      {/* Drawer Deslizante (Vaul) com Todos os Módulos do NFSystem */}
      <Drawer open={drawerAberto} onOpenChange={setDrawerAberto}>
        <DrawerContent className="max-h-[85dvh] bg-white rounded-t-3xl border-t border-gray-200">
          {/* Header do Drawer */}
          <DrawerHeader className="border-b border-gray-100 pb-3 px-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#1F3C88] to-[#2952F3] flex items-center justify-center p-1.5 shadow-sm">
                  <img src="/icons/icon-192x192.png" alt="NFSystem" className="w-full h-full object-contain" />
                </div>
                <div>
                  <DrawerTitle className="text-sm font-black text-gray-900 leading-tight">
                    NFSystem Menu
                  </DrawerTitle>
                  <DrawerDescription className="text-[11px] text-gray-500 leading-none mt-0.5">
                    {LAB_INFO.nome} • {roleName}
                  </DrawerDescription>
                </div>
              </div>
              <DrawerClose asChild>
                <button
                  type="button"
                  className="p-1.5 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition cursor-pointer"
                  aria-label="Fechar menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </DrawerClose>
            </div>
          </DrawerHeader>

          {/* Lista de Módulos com Rolagem Suave */}
          <div className="overflow-y-auto px-4 py-3 space-y-1.5 flex-1 min-h-0">
            {/* Informações da Sessão */}
            <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-200/80 mb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#EEF2FF] text-[#2952F3] flex items-center justify-center text-xs font-black shrink-0">
                  {String(sessionName).trim().charAt(0).toUpperCase() || 'U'}
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold text-gray-900 truncate block">
                    {sessionName}
                  </span>
                  <span className="text-[10px] text-gray-500 truncate block">
                    {sessionContext}
                  </span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-blue-100 text-[#2952F3] text-[10px] font-black uppercase tracking-wider shrink-0">
                {roleName}
              </span>
            </div>

            {/* Grid de Acesso aos 14 Módulos */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {itensMenuMais.map((item) => {
                const ativo = isAtivo(item.path);
                return (
                  <Link
                    key={item.key}
                    to={item.path}
                    onClick={() => handleNavegar(item)}
                    className={`flex items-center justify-between p-3 rounded-2xl transition-all cursor-pointer ${
                      ativo
                        ? 'bg-[#EEF2FF] text-[#2952F3] font-bold shadow-2xs border border-blue-200'
                        : 'bg-white hover:bg-gray-50 text-gray-700 border border-gray-100'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gray-100 text-gray-700 shrink-0">
                        <Layers className="w-4 h-4" />
                      </span>
                      <span className="text-xs font-semibold truncate">{item.label}</span>
                    </div>
                    <ChevronRight className={`w-4 h-4 shrink-0 ${ativo ? 'text-[#2952F3]' : 'text-gray-300'}`} />
                  </Link>
                );
              })}
            </div>

            {/* Botão Sair */}
            <div className="pt-3 pb-6">
              <button
                type="button"
                onClick={() => {
                  setDrawerAberto(false);
                  onSair();
                }}
                className="w-full flex items-center justify-center gap-2 p-3 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Encerrar Sessão</span>
              </button>
            </div>
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
};
