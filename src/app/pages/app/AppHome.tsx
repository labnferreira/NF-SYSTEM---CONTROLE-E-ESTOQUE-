import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronRight, Headphones, type LucideIcon } from 'lucide-react';
import { LAB_INFO } from '../../data/labInfo';
import { LAB_MENU, LabMenuItem } from '../../data/labMenu';
import { getLabMenuVisual } from '../../data/labMenuVisuals';
import { canAccessAppHome, hasModuleAccess } from '../../utils/accessControl';
import { rankNavigationItemsByUsage, registerNavigationVisit } from '../../utils/appNavigationStats';
import { buscarContextoMinhaMatriz } from '../../utils/matrizConfiguracoesApi';
import { getSession, setSession, UserRole } from '../../utils/session';

type AtalhoOperacional = {
  key: string;
  label: string;
  path: string;
  iconPath: string;
  subtitle: string;
  icon: LucideIcon;
  softBgClass: string;
  gradientClass: string;
};

const roleName = (role?: UserRole) => {
  if (role === 'gestor') return 'Gestão';
  if (role === 'tecnico') return 'Técnico';
  if (role === 'recepcao') return 'Recepção';
  if (role === 'unidade') return 'Unidade';
  return 'Operacional';
};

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
      <a
        key={item.key}
        href={item.path}
        target="_blank"
        rel="noreferrer"
        className={className}
        onClick={handleClick}
      >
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
 * Card principal ("Mais acessadas por você"):
 * - Mobile: lista vertical 1 coluna, largura total, ícone em gradiente à esquerda, título + subtítulo curto no centro e seta discreta à direita.
 * - Desktop (md/lg): grid responsivo com hierarquia preservada.
 */
const MaisVisitadoCard = ({ item }: { item: AtalhoOperacional }) => {
  const IconComponent = item.icon;

  return renderLink(
    item,
    'group w-full min-h-[64px] rounded-2xl md:rounded-3xl border border-slate-100 md:border-[#E5E8F0] bg-white px-3.5 py-3 md:p-5 shadow-[0_2px_10px_-2px_rgba(15,23,42,0.05),0_1px_3px_-1px_rgba(15,23,42,0.03)] hover:border-blue-200 hover:shadow-md md:hover:-translate-y-0.5 active:scale-[0.98] transition flex items-center gap-3.5 md:flex-col md:items-stretch md:justify-between md:min-h-[148px]',
    <>
      <div className="flex items-center gap-3.5 min-w-0 flex-1 md:block">
        <div className="flex items-center gap-3.5 md:items-start md:gap-3 min-w-0 flex-1">
          <span
            className={`h-11 w-11 rounded-2xl text-white shadow-sm flex items-center justify-center shrink-0 ${item.gradientClass}`}
          >
            <IconComponent className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[15px] md:text-base font-bold text-slate-900 truncate leading-snug">
              {item.label}
            </div>
            <div className="text-xs text-slate-500 truncate mt-0.5 md:hidden">
              {item.subtitle}
            </div>
            <div className="hidden md:block text-xs text-slate-500 font-medium mt-0.5">
              Acesso frequente
            </div>
          </div>
        </div>

        <p className="hidden md:block mt-3 text-sm leading-relaxed text-slate-600 line-clamp-2">
          {item.subtitle}
        </p>
      </div>

      {/* Seta discreta à direita no mobile | Rodapé com ação no desktop */}
      <div className="flex items-center justify-between shrink-0 md:mt-4 md:pt-2.5 md:border-t md:border-slate-100 md:shrink">
        <span className="hidden md:inline text-sm font-semibold text-[#2563EB]">
          Abrir módulo
        </span>
        <ChevronRight className="h-5 w-5 text-slate-400 group-hover:text-[#2563EB] group-hover:translate-x-0.5 transition shrink-0" />
      </div>
    </>,
  );
};

const mapMenuItemToAtalho = (
  item: Pick<LabMenuItem, 'key' | 'label' | 'path' | 'iconPath'>,
): AtalhoOperacional => {
  const visual = getLabMenuVisual(item.key);
  return {
    key: item.key,
    label: item.label,
    path: item.path,
    iconPath: item.iconPath,
    subtitle: visual.subtitle,
    icon: visual.icon,
    softBgClass: visual.softBgClass,
    gradientClass: visual.gradientClass,
  };
};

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
                path: '/app/solicitacoes',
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

  // Exibe os demais módulos acessíveis do perfil (excluindo os 3 já destacados em "Mais acessadas")
  const demaisModulos = useMemo(() => {
    const destacados = new Set(maisVisitados.map((item) => item.key));
    return atalhosDisponiveis.filter((item) => !destacados.has(item.key)).slice(0, 9);
  }, [maisVisitados, atalhosDisponiveis]);

  return (
    <div className="space-y-4 md:space-y-5 w-full min-w-0 pb-24 md:pb-6">
      {/* 1. HERO COMPACTO (permite visualizar os módulos principais já na primeira dobra do celular) */}
      <section className="rounded-2xl md:rounded-[28px] border border-slate-100 md:border-[#DCE5FF] bg-white px-3.5 py-3 md:p-6 shadow-[0_2px_10px_-2px_rgba(15,23,42,0.05),0_1px_3px_-1px_rgba(15,23,42,0.03)]">
        <div className="flex items-center justify-between gap-2 mb-1.5 md:mb-2.5">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 md:py-1 rounded-full bg-blue-50 text-blue-700 text-[11px] md:text-xs font-semibold border border-blue-100/80">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0" />
            <span>Perfil ativo: {perfilAtual}</span>
          </span>
        </div>

        <h1 className="text-[16px] sm:text-xl md:text-2xl lg:text-3xl font-extrabold text-slate-900 tracking-tight leading-snug">
          NF System,{' '}
          <span className="font-semibold text-slate-600 md:font-extrabold md:text-slate-900">
            Precisão em cada etapa da sua rotina.
          </span>
        </h1>
        <p className="hidden md:block mt-2 text-sm lg:text-base leading-relaxed text-slate-600 max-w-3xl">
          Reunimos aqui os caminhos que você mais usa e os atalhos que ajudam no dia a dia,
          para deixar a navegação mais prática, leve e natural.
        </p>
      </section>

      {/* 2. SEÇÃO: MAIS ACESSADAS POR VOCÊ (1 coluna em largura total no mobile | grid responsivo no desktop) */}
      <section className="md:rounded-3xl md:border md:border-[#E5E8F0] md:bg-white md:p-5 md:shadow-xs">
        <div className="mb-2.5 md:mb-4 px-0.5 md:px-0">
          <p className="text-[10px] md:text-[11px] font-bold tracking-wider text-slate-400 uppercase">
            Mais acessadas por você
          </p>
          <h2 className="mt-0.5 text-[15px] md:text-xl font-bold text-slate-900 leading-snug">
            Páginas que acompanham sua rotina
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3 md:gap-4">
          {maisVisitados.map((item) => (
            <MaisVisitadoCard key={item.key} item={item} />
          ))}
        </div>
      </section>

      {/* 3. SEÇÃO: OUTROS ACESSOS DO SEU PERFIL (Grid simétrico de 3 colunas no mobile + Suporte rápido abaixo) */}
      <section className="md:rounded-3xl md:border md:border-[#E5E8F0] md:bg-white md:p-5 md:shadow-xs">
        {demaisModulos.length > 0 && (
          <>
            <div className="mb-2.5 md:mb-4 px-0.5 md:px-0">
              <p className="text-[10px] md:text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                Mais páginas disponíveis
              </p>
              <h2 className="mt-0.5 text-[15px] md:text-xl font-bold text-slate-900 leading-snug">
                Outros acessos do seu perfil
              </h2>
            </div>

            <div className="grid grid-cols-3 gap-3 md:grid-cols-4 lg:grid-cols-6">
              {demaisModulos.map((item) => {
                const IconComponent = item.icon;
                return renderLink(
                  item,
                  'group bg-white rounded-2xl p-3 shadow-[0_2px_10px_-2px_rgba(15,23,42,0.05),0_1px_3px_-1px_rgba(15,23,42,0.03)] border border-slate-100 md:border-[#E5E8F0] hover:border-blue-200 hover:shadow-sm active:scale-[0.98] transition flex flex-col items-center justify-center text-center gap-2 min-h-[92px] min-w-0',
                  <>
                    <span
                      className={`rounded-xl h-9 w-9 flex items-center justify-center shrink-0 ${item.softBgClass}`}
                    >
                      <IconComponent className="h-5 w-5" />
                    </span>
                    <span className="text-[11px] md:text-xs font-semibold text-slate-700 group-hover:text-blue-700 leading-tight line-clamp-2">
                      {item.label}
                    </span>
                  </>,
                );
              })}
            </div>
          </>
        )}

        {/* Botão "Abrir suporte rápido" em destaque suave logo abaixo do grid (largura total) */}
        <a
          href={LAB_INFO.contato.whatsappUrl}
          target="_blank"
          rel="noreferrer"
          className={`${demaisModulos.length > 0 ? 'mt-3.5' : ''} w-full min-h-[48px] bg-blue-50/85 hover:bg-blue-100/80 border border-blue-200/75 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 active:scale-[0.98] transition`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="rounded-xl h-9 w-9 flex items-center justify-center shrink-0 bg-blue-100 text-blue-600">
              <Headphones className="h-4 w-4" />
            </span>
            <div className="text-left min-w-0">
              <p className="text-sm font-semibold text-blue-900 leading-tight">
                Abrir suporte rápido
              </p>
              <p className="text-xs text-blue-700/80 leading-tight truncate mt-0.5">
                Precisa de ajuda? Fale com a equipe pelo WhatsApp.
              </p>
            </div>
          </div>
          <ChevronRight className="h-5 w-5 text-blue-500 shrink-0" />
        </a>
      </section>
    </div>
  );
}
