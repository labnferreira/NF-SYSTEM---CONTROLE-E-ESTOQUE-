import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { FlaskConical } from 'lucide-react';
import { LAB_MENU, LabMenuItem } from '../../data/labMenu';
import { getLabMenuVisual } from '../../data/labMenuVisuals';
import { LAB_INFO } from '../../data/labInfo';
import { setSession, getSession, UserRole } from '../../utils/session';
import { canAccessAppHome, hasModuleAccess } from '../../utils/accessControl';
import { registerNavigationVisit } from '../../utils/appNavigationStats';
import { isUnidadeAtiva } from '../../utils/unidadesApi';
import {
  buscarMinhaMatrizConfiguracao,
  buscarContextoMinhaMatriz,
  obterLogoMatrizSalvaLocal,
  salvarLogoMatrizSalvaLocal,
} from '../../utils/matrizConfiguracoesApi';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from '../../components/ui/sidebar';
import { Button } from '../../components/ui/button';
import ModalNotificacaoEstoqueSupervisor from '../../components/ModalNotificacaoEstoqueSupervisor';
import ModalNotificacaoProdutosVencidos from '../../components/ModalNotificacaoProdutosVencidos';
import ModalAlertaEtiquetasPendentesUnidade from '../../components/ModalAlertaEtiquetasPendentesUnidade';
import {
  buscarMeusAlertasEtiquetasPendentes,
  type AlertaEtiquetasPendentesUnidade,
} from '../../services/conferenciaPdfTriagemService';
import { AppBottomNav } from '../../components/AppBottomNav';
import { PwaOfflineBanner } from '../../components/PwaOfflineBanner';
import { PwaInstallPrompt } from '../../components/PwaInstallPrompt';
import CentralNotificacoesSininho from '../../components/CentralNotificacoesSininho';
import { MonitorAlarmeColetaGlobal } from '../../components/MonitorAlarmeColetaGlobal';

import {
  isSupervisorDeVendas,
  foiNotificacaoSupervisorVista,
  carregarRelatorioEstoqueSupervisor,
  type RelatorioEstoqueSupervisor,
} from '../../utils/supervisorEstoqueAlerta';
import {
  foiNotificacaoProdutosVencidosVista,
  limparNotificacaoProdutosVencidosVista,
  carregarRelatorioProdutosVencidosMatriz,
  type RelatorioProdutosVencidosMatriz,
} from '../../utils/produtosVencidosAlerta';
import { listarUsuariosEquipe } from '../../utils/equipeApi';

const roleLabel = (role: UserRole) => {
  if (role === 'admin') return 'Administrador';
  if (role === 'gestor') return 'Gestor';
  if (role === 'tecnico') return 'Técnico';
  if (role === 'recepcao') return 'Recepção';
  if (role === 'auditoria') return 'Auditoria';
  return 'Unidade';
};

const UNIDADE_MENU = {
  inicio: {
    key: 'inicio',
    label: 'Início',
    iconPath:
      'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
  },
  compras: {
    key: 'compras',
    label: 'Solicitações',
    iconPath:
      'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
  },
  estoque: {
    key: 'estoque-unidade',
    label: 'Estoque',
    iconPath: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
  },
} as const;

const moduleDescriptions: Record<string, string> = {
  inicio: 'Visão geral da operação e atalhos por perfil.',
  pacientes: 'Cadastros, histórico e acompanhamento de atendimento.',
  agenda: 'Organização diária de horários, encaixes e fluxo.',
  exames: 'Execução técnica, controle e avanço dos processos.',
  laudos: 'Emissão, revisão e acompanhamento documental.',
  equipamentos: 'Rotinas de uso, conferência e controle operacional.',
  equipe: 'Pessoas, acessos e permissões da operação.',
  relatorios: 'Indicadores e acompanhamento gerencial.',
  amostras: 'Rastreabilidade e fluxo interno de coleta.',
  coleta: 'Triagem de amostras, bipagem física e rastreabilidade de coletas.',
  financeiro: 'Entrada, lançamentos e visão administrativa.',
  cotacao: 'Fluxo de cotações e análise integrada.',
  estoque: 'Controle de entradas, saídas e disponibilidade.',
  unidades: 'Gestão das unidades e acesso aos estoques.',
  solicitacoes: 'Demandas internas e abastecimento operacional.',
  configuracoes: 'Ajustes principais, equipe e unidades da operação.',
  compras: 'Solicitações da unidade para abastecimento central.',
  'estoque-unidade': 'Disponibilidade local e movimentação da unidade.',
};

export default function AppLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const session = getSession();

  const role = session?.role;
  const email = session?.email;
  const portalTitle = 'Portal Operacional';

  const menu = (() => {
    if (role === 'unidade') {
      const unidadeAtiva = session?.unidadeSlug ? isUnidadeAtiva(session.unidadeSlug) : true;
      if (!unidadeAtiva) {
        return [];
      }

      const unidadeItems = [
        {
          ...UNIDADE_MENU.inicio,
          path: '/app',
        },
        ...(hasModuleAccess(session, 'solicitacoes', 'read')
          ? [
              {
                ...UNIDADE_MENU.compras,
                path: session?.unidadeSlug ? `/nova-solicitacao/${session.unidadeSlug}` : '/app/solicitacoes',
              },
            ]
          : []),
        ...(hasModuleAccess(session, 'estoque', 'read')
          ? [
              {
                ...UNIDADE_MENU.estoque,
                path: session?.unidadeSlug ? `/estoque-unidade/${session.unidadeSlug}` : '/app/estoque',
              },
            ]
          : []),
      ];

      // Inclui os módulos do LAB_MENU para os quais o colaborador tem permissão explícita
      const extraItems = LAB_MENU.filter((item) => {
        if (item.key === 'inicio') return false;
        // Evita duplicar se já tem compras/estoque de unidade
        if (item.key === 'solicitacoes' || item.key === 'estoque') return false;
        return hasModuleAccess(session, item.key, 'read');
      });

      return [...unidadeItems, ...extraItems];
    }

    return LAB_MENU.filter((item) => {
      if (item.key === 'inicio') return canAccessAppHome(session);
      return hasModuleAccess(session, item.key, 'read');
    });
  })();

  const currentItem =
    menu.find((item) => location.pathname === item.path) ||
    menu.find((item) => item.path !== '/app' && location.pathname.startsWith(item.path)) ||
    menu[0];
  const roleName = role ? roleLabel(role) : 'Operacional';
  const sessionName = session?.nome || email || 'Acesso operacional';
  const sessionContext = session?.matrizNome || (role === 'unidade' ? session?.unidadeSlug : session?.matrizSlug) || LAB_INFO.nome;

  const [logoUrl, setLogoUrl] = useState<string>(() => session?.matrizLogoUrl || obterLogoMatrizSalvaLocal() || '');

  useEffect(() => {
    let montado = true;
    const buscarLogo = async () => {
      const salvaLocal = obterLogoMatrizSalvaLocal();
      if (salvaLocal && montado) {
        setLogoUrl(salvaLocal);
      }
      try {
        const matriz = await buscarMinhaMatrizConfiguracao();
        if (montado && matriz?.logoUrl) {
          setLogoUrl(matriz.logoUrl);
          salvarLogoMatrizSalvaLocal(matriz.logoUrl);
          const current = getSession();
          if (current) {
            setSession({ ...current, matrizLogoUrl: matriz.logoUrl });
          }
          return;
        }
      } catch {
        // Fallback
      }

      try {
        const ctx = await buscarContextoMinhaMatriz();
        if (montado && ctx?.logoUrl) {
          setLogoUrl(ctx.logoUrl);
          salvarLogoMatrizSalvaLocal(ctx.logoUrl);
        }
      } catch {
        // Silencioso
      }
    };

    const handleLogoAtualizada = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail && typeof detail.logoUrl === 'string') {
        setLogoUrl(detail.logoUrl);
      } else {
        setLogoUrl(obterLogoMatrizSalvaLocal());
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('matriz_logo_updated', handleLogoAtualizada);
    }

    buscarLogo();
    return () => {
      montado = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener('matriz_logo_updated', handleLogoAtualizada);
      }
    };
  }, []);

  useEffect(() => {
    if (!currentItem) return;
    if (location.pathname === '/app') return;
    registerNavigationVisit(currentItem);
  }, [currentItem, location.pathname]);

  const [modalSupervisorEstoqueAberto, setModalSupervisorEstoqueAberto] = useState(false);
  const [relatorioSupervisor, setRelatorioSupervisor] = useState<RelatorioEstoqueSupervisor>({
    totalGruposAbaixoDoMinimo: 0,
    gruposPorClassificacao: [],
    temGruposParaComprar: false,
  });
  const [modalProdutosVencidosAberto, setModalProdutosVencidosAberto] = useState(false);
  const [relatorioProdutosVencidos, setRelatorioProdutosVencidos] = useState<RelatorioProdutosVencidosMatriz>({
    totalProdutosVencidos: 0,
    produtos: [],
    temProdutosVencidos: false,
    autorizado: false,
  });
  const [modalEtiquetasPendentesAberto, setModalEtiquetasPendentesAberto] = useState(false);
  const [alertasEtiquetasPendentes, setAlertasEtiquetasPendentes] = useState<AlertaEtiquetasPendentesUnidade[]>([]);
  const [isSupervisor, setIsSupervisor] = useState(() => isSupervisorDeVendas(session?.organizationalLevel));

  useEffect(() => {
    let montado = true;

    const checarSupervisorENotificar = async () => {
      const sess = getSession();
      let nivel = sess?.organizationalLevel;

      if (!nivel && sess?.email) {
        try {
          const usuarios = await listarUsuariosEquipe();
          const match = usuarios.find((u) => u.email?.toLowerCase() === sess.email?.toLowerCase());
          if (match?.organizationalLevel) {
            nivel = match.organizationalLevel;
            setSession({ ...sess, organizationalLevel: nivel });
          }
        } catch {
          // silencioso
        }
      }

      const ehSupervisor = isSupervisorDeVendas(nivel);
      if (!montado) return;
      setIsSupervisor(ehSupervisor);

      if (ehSupervisor) {
        const relatorio = await carregarRelatorioEstoqueSupervisor();
        if (!montado) return;
        setRelatorioSupervisor(relatorio);

        if (!foiNotificacaoSupervisorVista() && relatorio.temGruposParaComprar) {
          setModalSupervisorEstoqueAberto(true);
        }
      }

      if (!foiNotificacaoProdutosVencidosVista()) {
        const relatorioVencidos = await carregarRelatorioProdutosVencidosMatriz(getSession());
        if (!montado) return;
        setRelatorioProdutosVencidos(relatorioVencidos);

        if (relatorioVencidos.autorizado && relatorioVencidos.temProdutosVencidos) {
          setModalProdutosVencidosAberto(true);
        }
      }

      // Verifica alertas de etiquetas pendentes da conferência diária (WorkLab PDF) para a unidade
      if (sess?.unidadeSlug && sess.unidadeSlug !== 'matriz' && sess.unidadeSlug !== '__matriz__') {
        const alertasUnidade = await buscarMeusAlertasEtiquetasPendentes();
        if (!montado) return;
        setAlertasEtiquetasPendentes(alertasUnidade);
        if (alertasUnidade.length > 0) {
          setModalEtiquetasPendentesAberto(true);
        }
      }
    };

    void checarSupervisorENotificar();

    return () => {
      montado = false;
    };
  }, []);

  const handleSair = () => {
    limparNotificacaoProdutosVencidosVista();
    setSession(null);
    navigate('/', { replace: true });
  };

  return (
    <SidebarProvider>
      <AppLayoutInner
        menu={menu}
        currentItem={currentItem}
        portalTitle={portalTitle}
        roleName={roleName}
        sessionName={sessionName}
        sessionContext={sessionContext}
        email={email}
        logoUrl={logoUrl}
        isSupervisor={isSupervisor}
        relatorioSupervisor={relatorioSupervisor}
        modalSupervisorEstoqueAberto={modalSupervisorEstoqueAberto}
        setModalSupervisorEstoqueAberto={setModalSupervisorEstoqueAberto}
        modalProdutosVencidosAberto={modalProdutosVencidosAberto}
        setModalProdutosVencidosAberto={setModalProdutosVencidosAberto}
        relatorioProdutosVencidos={relatorioProdutosVencidos}
        modalEtiquetasPendentesAberto={modalEtiquetasPendentesAberto}
        setModalEtiquetasPendentesAberto={setModalEtiquetasPendentesAberto}
        alertasEtiquetasPendentes={alertasEtiquetasPendentes}
        setAlertasEtiquetasPendentes={setAlertasEtiquetasPendentes}
        handleSair={handleSair}
      />
    </SidebarProvider>
  );
}

interface AppLayoutInnerProps {
  menu: LabMenuItem[];
  currentItem?: LabMenuItem;
  portalTitle: string;
  roleName: string;
  sessionName: string;
  sessionContext: string;
  email?: string;
  logoUrl?: string;
  isSupervisor: boolean;
  relatorioSupervisor: RelatorioEstoqueSupervisor;
  modalSupervisorEstoqueAberto: boolean;
  setModalSupervisorEstoqueAberto: (aberto: boolean) => void;
  modalProdutosVencidosAberto: boolean;
  setModalProdutosVencidosAberto: (aberto: boolean) => void;
  relatorioProdutosVencidos: RelatorioProdutosVencidosMatriz;
  modalEtiquetasPendentesAberto: boolean;
  setModalEtiquetasPendentesAberto: (aberto: boolean) => void;
  alertasEtiquetasPendentes: AlertaEtiquetasPendentesUnidade[];
  setAlertasEtiquetasPendentes: (alertas: AlertaEtiquetasPendentesUnidade[]) => void;
  handleSair: () => void;
}

function AppLayoutInner({
  menu,
  currentItem,
  portalTitle,
  roleName,
  sessionName,
  sessionContext,
  email,
  logoUrl,
  isSupervisor,
  relatorioSupervisor,
  modalSupervisorEstoqueAberto,
  setModalSupervisorEstoqueAberto,
  modalProdutosVencidosAberto,
  setModalProdutosVencidosAberto,
  relatorioProdutosVencidos,
  modalEtiquetasPendentesAberto,
  setModalEtiquetasPendentesAberto,
  alertasEtiquetasPendentes,
  setAlertasEtiquetasPendentes,
  handleSair,
}: AppLayoutInnerProps) {
  const location = useLocation();
  const { setOpenMobile } = useSidebar();

  // Fecha o menu lateral móvel automaticamente ao navegar entre páginas
  useEffect(() => {
    setOpenMobile(false);
  }, [location.pathname, setOpenMobile]);

  return (
    <>
      <Sidebar collapsible="offcanvas" variant="inset" className="border-r-0">
        <SidebarHeader>
          <div className="px-2 py-2">
            <div className="rounded-2xl border border-[#DCE5FF] bg-gradient-to-br from-[#1F3C88] via-[#3558C8] to-[#6B8CFF] px-4 py-4 text-white shadow-sm">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/25 bg-white/20 shadow-sm backdrop-blur ring-2 ring-white/20">
                  {logoUrl ? (
                    <img src={logoUrl} alt="Logo" className="h-full w-full rounded-full object-cover object-center" />
                  ) : (
                    <FlaskConical className="w-5 h-5 text-white" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] uppercase tracking-[0.14em] text-white/75">Painel principal</div>
                  <div className="mt-1 text-base font-semibold leading-tight">{portalTitle}</div>
                  <div className="mt-1 text-xs text-white/80">{LAB_INFO.nome}</div>
                </div>
              </div>
            </div>
          </div>
        </SidebarHeader>

        <SidebarContent className="px-3 pl-4">
          <div className="px-2 pb-2">
            <div className="rounded-xl border border-[#E5E8F0] bg-white/90 px-3 py-2">
              <div className="text-[11px] uppercase tracking-[0.12em] text-gray-400">Área atual</div>
              <div className="mt-1 text-sm font-semibold text-gray-900">{currentItem?.label || 'Início'}</div>
              <div className="mt-1 text-xs text-gray-500">
                {moduleDescriptions[currentItem?.key || 'inicio'] || 'Acesso rápido ao fluxo operacional.'}
              </div>
            </div>
          </div>
          <SidebarMenu>
            {menu.map((item) => {
              const active =
                location.pathname === item.path ||
                (item.path !== '/app' && location.pathname.startsWith(item.path));
              const visual = getLabMenuVisual(item.key);
              const IconComponent = visual.icon;

              return (
                <SidebarMenuItem key={item.key}>
                  <SidebarMenuButton
                    asChild
                    isActive={active}
                    size="lg"
                    tooltip={{
                      hidden: false,
                      side: 'right',
                      align: 'center',
                      sideOffset: 10,
                      className:
                        'max-w-[230px] rounded-xl border border-[#DCE5FF] bg-[#4169E1] px-3 py-2 text-white shadow-lg',
                      children: (
                        <>
                          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/75">
                            {item.label}
                          </div>
                          <div className="mt-1 text-xs leading-5 text-white/95">
                            {moduleDescriptions[item.key] || 'Acesso rápido ao fluxo operacional.'}
                          </div>
                        </>
                      ),
                    }}
                    className="rounded-xl px-2.5 text-gray-600 hover:text-gray-900 data-[active=true]:bg-[#EEF2FF] data-[active=true]:text-[#3558C8] data-[active=true]:shadow-sm active:scale-[0.98] transition"
                  >
                    <Link
                      to={item.path}
                      className="flex items-center gap-2.5 min-h-[44px]"
                      onClick={() => {
                        if (!item.path.startsWith('/app')) {
                          registerNavigationVisit(item);
                        }
                      }}
                    >
                      <span
                        className={`rounded-xl h-9 w-9 flex items-center justify-center shrink-0 ${visual.softBgClass}`}
                      >
                        <IconComponent className="h-[18px] w-[18px]" />
                      </span>
                      <span className="truncate font-medium">{item.label}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarContent>

        <SidebarFooter>
          <div className="px-2 py-2 space-y-2">
            <div className="rounded-2xl border border-[#E5E8F0] bg-white px-3 py-3 shadow-sm">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#3558C8] font-semibold">
                  {String(sessionName).trim().charAt(0).toUpperCase() || 'O'}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-gray-900 truncate">{sessionName}</div>
                  <div className="text-xs text-gray-500 truncate">{sessionContext}</div>
                </div>
              </div>
              <div className="mt-3 rounded-xl bg-[#F5F7FB] px-3 py-2">
                <div className="text-[11px] uppercase tracking-[0.12em] text-gray-400">Sessão</div>
                <div className="mt-1 text-xs text-gray-600 truncate">{email || 'Sem e-mail identificado'}</div>
              </div>
            </div>
            <Button variant="outline" className="w-full justify-start rounded-xl border-[#D8DDE8] bg-white" onClick={handleSair}>
              Sair
            </Button>
          </div>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset className="min-w-0 overflow-x-clip">
        {/* Cabeçalho Responsivo (Desktop Preservado / Compacto e Seguro no Mobile) */}
        <header className="border-b border-[#E5E8F0] bg-white/85 backdrop-blur sticky top-0 z-30 pt-[env(safe-area-inset-top)]">
          <div className="flex min-h-[56px] sm:min-h-[64px] md:min-h-[76px] items-center justify-between gap-3 px-3 sm:px-4 py-2 sm:py-3">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <SidebarTrigger className="rounded-xl border border-[#E5E8F0] bg-white text-gray-600 hover:bg-[#F5F7FB] p-2 shrink-0 cursor-pointer" />
              <div className="min-w-0">
                <div className="text-[10px] sm:text-[11px] uppercase tracking-[0.14em] text-gray-400 leading-none">
                  {portalTitle}
                </div>
                <div className="mt-0.5 sm:mt-1 text-sm sm:text-lg font-semibold text-gray-900 truncate">
                  {currentItem?.label || portalTitle}
                </div>
                <div className="hidden sm:block mt-0.5 text-xs text-gray-500 truncate">
                  {moduleDescriptions[currentItem?.key || 'inicio'] || 'Acesso principal para a rotina operacional.'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <CentralNotificacoesSininho />
              {isSupervisor && (
                <button
                  type="button"
                  onClick={() => setModalSupervisorEstoqueAberto(true)}
                  className="relative flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-semibold text-amber-800 hover:bg-amber-100 transition shadow-xs cursor-pointer"
                  title="Ver grupos abaixo do mínimo para compras"
                >
                  <span className="relative flex h-2 w-2">
                    {relatorioSupervisor.temGruposParaComprar && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                    )}
                    <span
                      className={`relative inline-flex rounded-full h-2 w-2 ${
                        relatorioSupervisor.temGruposParaComprar ? 'bg-red-500' : 'bg-emerald-500'
                      }`}
                    />
                  </span>
                  <span className="hidden sm:inline">Compras (Abaixo do Mínimo)</span>
                  <span className="sm:hidden">Compras</span>
                  {relatorioSupervisor.temGruposParaComprar && (
                    <span className="ml-0.5 rounded-full bg-red-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                      {relatorioSupervisor.totalGruposAbaixoDoMinimo}
                    </span>
                  )}
                </button>
              )}
              {alertasEtiquetasPendentes.length > 0 && (
                <button
                  type="button"
                  onClick={() => setModalEtiquetasPendentesAberto(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 sm:px-3 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
                  title="Ver etiquetas pendentes de cadastro sinalizadas pela Triagem"
                >
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-600" />
                  </span>
                  <span className="hidden sm:inline">Etiquetas Pendentes</span>
                  <span className="rounded-full bg-rose-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                    {alertasEtiquetasPendentes.reduce((acc, a) => acc + (a.total_pendentes || 0), 0)}
                  </span>
                </button>
              )}
              <div className="hidden md:flex items-center gap-2">
                <div className="rounded-full border border-[#DCE5FF] bg-[#EEF2FF] px-3 py-1 text-xs font-medium text-[#3558C8]">
                  {roleName}
                </div>
                <a
                  href={LAB_INFO.contato.whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full border border-[#E5E8F0] bg-white px-3 py-1 text-xs font-medium text-gray-700 hover:bg-[#F5F7FB] transition"
                >
                  Suporte rápido
                </a>
              </div>
            </div>
          </div>
        </header>

        {/* Área de Conteúdo com 100dvh, padding seguro para Bottom Navigation e Safe Area */}
        <div
          className={`min-h-[calc(100dvh-56px)] md:min-h-[calc(100vh-77px)] w-full min-w-0 bg-[radial-gradient(circle_at_top_left,_rgba(65,105,225,0.10),_transparent_32%),linear-gradient(180deg,#F8FAFF_0%,#F5F7FB_45%,#F7F8FC_100%)] p-2.5 sm:p-4 md:p-5 lg:p-6 ${
            location.pathname === '/app'
              ? 'pb-[env(safe-area-inset-bottom)] md:pb-6'
              : 'pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:pb-6'
          }`}
        >
          <div className="mx-auto max-w-7xl 2xl:max-w-[1700px] w-full min-w-0">
            <Outlet />
          </div>
        </div>
      </SidebarInset>

      {/* Navegação Móvel Inferior (Exclusiva Mobile - md:hidden) */}
      <AppBottomNav
        menu={menu}
        sessionName={sessionName}
        roleName={roleName}
        sessionContext={sessionContext}
        onSair={handleSair}
        onNavigateItem={(item) => {
          if (!item.path.startsWith('/app')) {
            registerNavigationVisit(item);
          }
        }}
      />

      {/* Alertas Visuais de Status Offline e Banner de Instalação PWA */}
      <PwaOfflineBanner />
      <PwaInstallPrompt />

      <ModalNotificacaoEstoqueSupervisor
        open={modalSupervisorEstoqueAberto}
        onOpenChange={setModalSupervisorEstoqueAberto}
        relatorio={relatorioSupervisor}
      />

      <ModalNotificacaoProdutosVencidos
        open={modalProdutosVencidosAberto}
        onOpenChange={setModalProdutosVencidosAberto}
        relatorio={relatorioProdutosVencidos}
      />

      <ModalAlertaEtiquetasPendentesUnidade
        open={modalEtiquetasPendentesAberto}
        onOpenChange={setModalEtiquetasPendentesAberto}
        alertas={alertasEtiquetasPendentes}
        onAlertasAtualizados={setAlertasEtiquetasPendentes}
      />

      {/* Monitoramento global e modal único de alarme de coleta (30 min antes) */}
      <MonitorAlarmeColetaGlobal />
    </>
  );
}
