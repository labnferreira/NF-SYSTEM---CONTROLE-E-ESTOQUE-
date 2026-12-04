import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronRight, Headphones, LifeBuoy } from 'lucide-react';
import { LAB_INFO } from '../../data/labInfo';
import { LAB_MENU, LabMenuItem } from '../../data/labMenu';
import { canAccessAppHome, hasModuleAccess } from '../../utils/accessControl';
import { rankNavigationItemsByUsage, registerNavigationVisit } from '../../utils/appNavigationStats';
import { buscarContextoMinhaMatriz } from '../../utils/matrizConfiguracoesApi';
import { getSession, setSession, UserRole } from '../../utils/session';

type AtalhoOperacional = {
  key: string;
  label: string;
  path: string;
  subtitle: string;
  iconPath: string;
  accent: string;
  stripColor: string;
};

const roleName = (role?: UserRole) => {
  if (role === 'gestor') return 'Gestão';
  if (role === 'tecnico') return 'Técnico';
  if (role === 'recepcao') return 'Recepção';
  if (role === 'unidade') return 'Unidade';
  return 'Operacional';
};

const moduleMeta: Record<string, { subtitle: string; accent: string; stripColor: string }> = {
  inicio: {
    subtitle: 'Resumo geral, prioridades e acesso rápido.',
    accent: 'from-[#3558C8] to-[#6B8CFF]',
    stripColor: 'bg-[#3558C8]',
  },
  pacientes: {
    subtitle: 'Cadastros, histórico e relacionamento com o atendimento.',
    accent: 'from-[#10B981] to-[#059669]',
    stripColor: 'bg-[#10B981]',
  },
  agenda: {
    subtitle: 'Organização de horários, encaixes e rotina diária.',
    accent: 'from-[#7C3AED] to-[#A78BFA]',
    stripColor: 'bg-[#7C3AED]',
  },
  exames: {
    subtitle: 'Fluxo técnico, execução e acompanhamento de processos.',
    accent: 'from-[#F97316] to-[#EA580C]',
    stripColor: 'bg-[#F97316]',
  },
  laudos: {
    subtitle: 'Documentação, revisões e entrega dos resultados.',
    accent: 'from-[#2563EB] to-[#1D4ED8]',
    stripColor: 'bg-[#2563EB]',
  },
  equipamentos: {
    subtitle: 'Controle de estrutura, operação e apoio técnico.',
    accent: 'from-[#475569] to-[#64748B]',
    stripColor: 'bg-[#475569]',
  },
  equipe: {
    subtitle: 'Acessos, organização de pessoas e permissões.',
    accent: 'from-[#9333EA] to-[#C084FC]',
    stripColor: 'bg-[#9333EA]',
  },
  relatorios: {
    subtitle: 'Indicadores e visão de desempenho da operação.',
    accent: 'from-[#0D9488] to-[#14B8A6]',
    stripColor: 'bg-[#0D9488]',
  },
  amostras: {
    subtitle: 'Rastreabilidade e controle do fluxo interno.',
    accent: 'from-[#EC4899] to-[#DB2777]',
    stripColor: 'bg-[#DB2777]',
  },
  coleta: {
    subtitle: 'Triagem de amostras, bipagem e conferência de coletas.',
    accent: 'from-[#16A34A] to-[#15803D]',
    stripColor: 'bg-[#16A34A]',
  },
  financeiro: {
    subtitle: 'Lançamentos, entradas e visão administrativa.',
    accent: 'from-[#16A34A] to-[#15803D]',
    stripColor: 'bg-[#16A34A]',
  },
  cotacao: {
    subtitle: 'Central de cotação integrada ao fluxo do laboratório.',
    accent: 'from-[#2563EB] to-[#0EA5E9]',
    stripColor: 'bg-[#2563EB]',
  },
  estoque: {
    subtitle: 'Disponibilidade, movimentações e segurança operacional.',
    accent: 'from-[#334155] to-[#1E293B]',
    stripColor: 'bg-[#1E293B]',
  },
  unidades: {
    subtitle: 'Gestão da rede, estoques locais e acesso por unidade.',
    accent: 'from-[#1E3A8A] to-[#3B82F6]',
    stripColor: 'bg-[#1E3A8A]',
  },
  solicitacoes: {
    subtitle: 'Demandas internas e reposição entre setores.',
    accent: 'from-[#C2410C] to-[#F97316]',
    stripColor: 'bg-[#C2410C]',
  },
  configuracoes: {
    subtitle: 'Ajustes principais, equipe e unidades da operação.',
    accent: 'from-[#4338CA] to-[#6366F1]',
    stripColor: 'bg-[#4338CA]',
  },
  compras: {
    subtitle: 'Solicitações da unidade para reposição operacional.',
    accent: 'from-[#C2410C] to-[#FB923C]',
    stripColor: 'bg-[#C2410C]',
  },
  'estoque-unidade': {
    subtitle: 'Estoque local, consumo e reposição da unidade.',
    accent: 'from-[#334155] to-[#1E293B]',
    stripColor: 'bg-[#1E293B]',
  },
};

const Icon = ({ path, className = 'h-5 w-5' }: { path: string; className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={path} />
  </svg>
);

const renderLink = (
  item: AtalhoOperacional,
  className: string,
  children: ReactNode,
) => {
  const handleClick = () => {
    if (!item.path.startsWith('/app')) {
      registerNavigationVisit(item);
    }
  };

  if (item.path.startsWith('http')) {
    return (
      <a key={item.key} href={item.path} target="_blank" rel="noreferrer" className={className} onClick={handleClick}>
        {children}
      </a>
    );
  }

  return (
    <Link key={item.key} to={item.path} className={className} onClick={handleClick}>
      {children}
    </Link>
  );
};

/**
 * Card principal "Mais acessadas por você":
 * - Mobile: pilha compacta horizontal com faixa lateral colorida, ícone 48x48 e chevron circular (igual ao protótipo mobile-first)
 * - Tablet/Desktop: card espaçoso em grade com faixa superior e rodapé "Abrir módulo"
 */
const MaisVisitadoCard = ({ item }: { item: AtalhoOperacional }) =>
  renderLink(
    item,
    'group relative w-full overflow-hidden rounded-2xl sm:rounded-3xl border border-slate-100 sm:border-[#E5E8F0] bg-white p-3.5 sm:p-5 shadow-[0_2px_10px_-2px_rgba(15,23,42,0.05),0_1px_3px_-1px_rgba(15,23,42,0.03)] transition-all active:scale-[0.985] sm:hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md flex items-center gap-3.5 sm:flex-col sm:items-stretch sm:justify-between sm:min-h-[144px]',
    <>
      {/* Faixa de destaque: lateral no mobile, topo no desktop */}
      <div
        className={`absolute left-0 top-0 bottom-0 w-1 sm:inset-x-0 sm:bottom-auto sm:h-1 sm:w-auto bg-gradient-to-b sm:bg-gradient-to-r ${item.accent}`}
      />

      {/* Mobile: conteúdo horizontal compacto | Desktop: cabeçalho + descrição */}
      <div className="flex items-center gap-3.5 flex-1 min-w-0 sm:block">
        <div className="flex items-center gap-3.5 sm:items-start sm:gap-3 min-w-0 flex-1">
          <span
            className={`flex h-12 w-12 sm:h-11 sm:w-11 items-center justify-center rounded-xl sm:rounded-2xl bg-gradient-to-br ${item.accent} text-white shrink-0 shadow-sm`}
          >
            <Icon path={item.iconPath} className="h-6 w-6 sm:h-5 sm:w-5" />
          </span>
          <div className="flex-1 min-w-0">
            <div className="text-[15px] sm:text-base font-bold text-slate-900 truncate">{item.label}</div>
            <div className="hidden sm:block text-xs text-slate-500 font-medium">Acesso frequente</div>
            <div className="sm:hidden text-xs text-slate-500 truncate mt-0.5">{item.subtitle}</div>
          </div>
        </div>
        <div className="hidden sm:block mt-3 text-sm leading-relaxed text-slate-600 line-clamp-2">
          {item.subtitle}
        </div>
      </div>

      {/* Seta circular direita no mobile | Rodapé completo no desktop */}
      <div className="sm:mt-4 sm:pt-2 sm:border-t sm:border-slate-100 flex items-center justify-between shrink-0 sm:shrink">
        <span className="hidden sm:inline text-sm font-bold text-[#2563EB]">Abrir módulo</span>
        <span className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full bg-blue-50 text-blue-600 transition-colors group-hover:bg-blue-600 group-hover:text-white">
          <ChevronRight className="h-4 w-4" />
        </span>
      </div>
    </>,
  );

const mapMenuItemToAtalho = (
  item: Pick<LabMenuItem, 'key' | 'label' | 'path' | 'iconPath'>,
): AtalhoOperacional => ({
  key: item.key,
  label: item.label,
  path: item.path,
  iconPath: item.iconPath,
  subtitle: moduleMeta[item.key]?.subtitle || 'Acesso rápido ao módulo.',
  accent: moduleMeta[item.key]?.accent || 'from-[#2563EB] to-[#60A5FA]',
  stripColor: moduleMeta[item.key]?.stripColor || 'bg-[#2563EB]',
});

export default function AppHome() {
  const session = getSession();
  const role = session?.role as UserRole | undefined;
  const perfilAtual = roleName(role);
  const [, setMatrizContexto] = useState(() => ({
    nome: session?.matrizNome || '',
    gestorNome: session?.matrizGestorNome || '',
  }));

  useEffect(() => {
    if (!session || session.role === 'admin' || session.matrizGestorNome || (!session.matrizSlug && !session.email)) {
      return;
    }

    let active = true;

    const carregarContextoMatriz = async () => {
      try {
        const matriz = await buscarContextoMinhaMatriz();
        if (!active || !matriz) return;

        setMatrizContexto({
          nome: matriz.nome || session.matrizNome || '',
          gestorNome: matriz.gestorNome || session.matrizGestorNome || '',
        });

        setSession({
          ...session,
          matrizSlug: matriz.slug || session.matrizSlug,
          matrizCodigo: matriz.codigo || session.matrizCodigo,
          matrizNome: matriz.nome || session.matrizNome,
          matrizGestorNome: matriz.gestorNome || session.matrizGestorNome,
        });
      } catch {
        return;
      }
    };

    void carregarContextoMatriz();

    return () => {
      active = false;
    };
  }, [
    session,
    session?.email,
    session?.matrizCodigo,
    session?.matrizGestorNome,
    session?.matrizNome,
    session?.matrizSlug,
    session?.role,
  ]);

  const atalhosBase = useMemo(() => {
    if (role === 'unidade') {
      const unidadeItems = [
        session?.unidadeSlug && hasModuleAccess(session, 'solicitacoes', 'read')
          ? {
              key: 'compras',
              label: 'Solicitações',
              path: `/nova-solicitacao/${session.unidadeSlug}`,
              iconPath:
                'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
            }
          : !session?.unidadeSlug && hasModuleAccess(session, 'solicitacoes', 'read')
            ? {
                key: 'solicitacoes',
                label: 'Solicitações',
                path: '/solicitacoes',
                iconPath:
                  'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
              }
            : null,
        session?.unidadeSlug && hasModuleAccess(session, 'estoque', 'read')
          ? {
              key: 'estoque-unidade',
              label: 'Estoque da Unidade',
              path: `/estoque-unidade/${session.unidadeSlug}`,
              iconPath: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
            }
          : !session?.unidadeSlug && hasModuleAccess(session, 'estoque', 'read')
            ? {
                key: 'estoque',
                label: 'Estoque',
                path: '/app/estoque',
                iconPath: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
              }
            : null,
      ].filter(Boolean) as Pick<LabMenuItem, 'key' | 'label' | 'path' | 'iconPath'>[];

      const extraItems = LAB_MENU.filter((item) => {
        if (item.key === 'inicio' || item.key === 'solicitacoes' || item.key === 'estoque') return false;
        return hasModuleAccess(session, item.key, 'read');
      });

      return [...unidadeItems, ...extraItems];
    }

    return LAB_MENU.filter((item) => {
      if (item.key === 'inicio') return canAccessAppHome(session);
      return hasModuleAccess(session, item.key, 'read');
    });
  }, [role, session]);

  const atalhosDisponiveis = useMemo(
    () => atalhosBase.filter((item) => item.key !== 'inicio').map((item) => mapMenuItemToAtalho(item)),
    [atalhosBase],
  );

  const rankingPorUso = useMemo(
    () => rankNavigationItemsByUsage(atalhosBase, { excludeKeys: ['inicio'] }),
    [atalhosBase, session?.email, session?.matrizSlug, session?.matrizCodigo, session?.unidadeSlug, session?.role],
  );

  const maisVisitadosBrutos = rankingPorUso.filter((item) => item.visits > 0).slice(0, 3);
  const maisVisitados = (maisVisitadosBrutos.length === 0
    ? atalhosBase.filter((item) => item.key !== 'inicio').slice(0, 3)
    : maisVisitadosBrutos
  ).map((item) => mapMenuItemToAtalho(item));

  // Exibe os demais módulos acessíveis do perfil (excluindo apenas os 3 já destacados em "Mais acessadas")
  const demaisModulos = useMemo(() => {
    const destacados = new Set(maisVisitados.map((item) => item.key));
    return atalhosDisponiveis.filter((item) => !destacados.has(item.key)).slice(0, 9);
  }, [maisVisitados, atalhosDisponiveis]);

  return (
    <div className="space-y-5 w-full min-w-0">
      {/* 1. HERO / CARD DE STATUS COMPACTO */}
      <section className="rounded-2xl sm:rounded-[28px] border border-slate-100 sm:border-[#DCE5FF] bg-white p-4 sm:p-6 shadow-[0_2px_10px_-2px_rgba(15,23,42,0.05),0_1px_3px_-1px_rgba(15,23,42,0.03)]">
        <div className="flex items-center justify-between gap-2 mb-2.5 sm:mb-3">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold border border-blue-100/80">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0" />
            <span>Perfil ativo: {perfilAtual}</span>
          </span>

          <a
            href={LAB_INFO.contato.whatsappUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 py-1 px-2 rounded-lg text-xs font-semibold text-blue-600 hover:text-blue-700 hover:bg-blue-50 active:opacity-70 transition"
          >
            <LifeBuoy className="w-3.5 h-3.5 shrink-0" />
            <span>Suporte</span>
          </a>
        </div>

        <h1 className="text-lg sm:text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight leading-snug">
          <span className="sm:hidden">NF System</span>
          <span className="hidden sm:inline">NF System, Precisão em cada etapa da sua rotina.</span>
        </h1>
        <p className="mt-0.5 sm:mt-2 text-[13px] sm:text-sm md:text-base leading-relaxed text-slate-500 sm:text-slate-600 max-w-3xl">
          <span className="sm:hidden">Precisão em cada etapa da sua rotina.</span>
          <span className="hidden sm:inline">
            Reunimos aqui os caminhos que você mais usa e os atalhos que ajudam no dia a dia,
            para deixar a navegação mais prática, leve e natural.
          </span>
        </p>
      </section>

      {/* 2. SEÇÃO: MAIS ACESSADAS POR VOCÊ */}
      <section className="sm:rounded-3xl sm:border sm:border-[#E5E8F0] sm:bg-white sm:p-5 sm:shadow-xs">
        <div className="mb-3 px-0.5 sm:px-0 sm:mb-4">
          <p className="text-[10px] sm:text-[11px] font-bold tracking-wider text-slate-400 uppercase">
            Mais acessadas por você
          </p>
          <h2 className="mt-0.5 text-base sm:text-xl font-bold text-slate-900 leading-snug">
            Páginas que acompanham sua rotina
          </h2>
        </div>

        <div className="space-y-2.5 sm:space-y-0 sm:grid sm:grid-cols-2 xl:grid-cols-3 sm:gap-4">
          {maisVisitados.map((item) => (
            <MaisVisitadoCard key={item.key} item={item} />
          ))}
        </div>
      </section>

      {/* 3. SEÇÃO: OUTROS ACESSOS DO SEU PERFIL */}
      {demaisModulos.length > 0 && (
        <section className="sm:rounded-3xl sm:border sm:border-[#E5E8F0] sm:bg-white sm:p-5 sm:shadow-xs">
          <div className="mb-3 px-0.5 sm:px-0 sm:mb-4 flex items-end justify-between gap-2">
            <div>
              <p className="text-[10px] sm:text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                Mais páginas disponíveis
              </p>
              <h2 className="mt-0.5 text-base sm:text-xl font-bold text-slate-900 leading-snug">
                Outros acessos do seu perfil
              </h2>
            </div>

            <a
              href={LAB_INFO.contato.whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-block text-xs sm:text-sm font-semibold text-[#2563EB] hover:underline shrink-0"
            >
              Abrir suporte rápido
            </a>
          </div>

          {/* Mobile: Grade simétrica 3 colunas (estilo app nativo) | Desktop: Chips horizontais */}
          <div className="grid grid-cols-3 gap-2.5 sm:flex sm:flex-wrap sm:gap-3">
            {demaisModulos.map((item) =>
              renderLink(
                item,
                'group bg-white rounded-2xl sm:rounded-full p-3 sm:px-3.5 sm:py-2 shadow-[0_2px_10px_-2px_rgba(15,23,42,0.05),0_1px_3px_-1px_rgba(15,23,42,0.03)] sm:shadow-2xs border border-slate-100 sm:border-[#DCE5FF] sm:bg-[#F8FAFF] hover:border-blue-200 active:scale-95 transition-all flex flex-col sm:flex-row items-center justify-center text-center sm:text-left gap-2 min-h-[94px] sm:min-h-[44px] min-w-0',
                <>
                  <span
                    className={`flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-gradient-to-br ${item.accent} text-white shadow-sm shrink-0`}
                  >
                    <Icon path={item.iconPath} className="h-5 w-5 sm:h-4 sm:w-4" />
                  </span>
                  <span className="text-[11px] sm:text-sm font-semibold text-slate-800 group-hover:text-blue-700 leading-tight line-clamp-2 sm:truncate">
                    {item.label}
                  </span>
                </>,
              ),
            )}
          </div>

          {/* Barra dedicada de Suporte Rápido no Mobile (conforme protótipo) */}
          <a
            href={LAB_INFO.contato.whatsappUrl}
            target="_blank"
            rel="noreferrer"
            className="sm:hidden mt-3 w-full bg-blue-50/90 hover:bg-blue-100/80 active:scale-[0.985] border border-blue-200/70 rounded-2xl p-3.5 flex items-center justify-between transition-all"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Headphones className="w-4 h-4" />
              </div>
              <div className="text-left min-w-0">
                <p className="text-xs font-medium text-blue-700/80 leading-tight">Precisa de ajuda?</p>
                <p className="text-[13px] font-bold text-blue-900 leading-tight mt-0.5">
                  Abrir suporte rápido
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-blue-600 shrink-0" />
          </a>
        </section>
      )}
    </div>
  );
}
