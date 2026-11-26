import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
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
};

const roleName = (role?: UserRole) => {
  if (role === 'gestor') return 'Gestão';
  if (role === 'tecnico') return 'Técnico';
  if (role === 'recepcao') return 'Recepção';
  if (role === 'unidade') return 'Unidade';
  return 'Operacional';
};

const moduleMeta: Record<string, { subtitle: string; accent: string }> = {
  inicio: { subtitle: 'Resumo geral, prioridades e acesso rápido.', accent: 'from-[#3558C8] to-[#6B8CFF]' },
  pacientes: { subtitle: 'Cadastros, histórico e relacionamento com o atendimento.', accent: 'from-[#0F766E] to-[#34D399]' },
  agenda: { subtitle: 'Organização de horários, encaixes e rotina diária.', accent: 'from-[#7C3AED] to-[#A78BFA]' },
  exames: { subtitle: 'Fluxo técnico, execução e acompanhamento de processos.', accent: 'from-[#C2410C] to-[#FB923C]' },
  laudos: { subtitle: 'Documentação, revisões e entrega dos resultados.', accent: 'from-[#1D4ED8] to-[#60A5FA]' },
  equipamentos: { subtitle: 'Controle de estrutura, operação e apoio técnico.', accent: 'from-[#475569] to-[#94A3B8]' },
  equipe: { subtitle: 'Acessos, organização de pessoas e permissões.', accent: 'from-[#9333EA] to-[#C084FC]' },
  relatorios: { subtitle: 'Indicadores e visão de desempenho da operação.', accent: 'from-[#0F766E] to-[#2DD4BF]' },
  amostras: { subtitle: 'Rastreabilidade e controle do fluxo interno.', accent: 'from-[#BE185D] to-[#F472B6]' },
  coleta: { subtitle: 'Triagem de amostras, bipagem e conferência de coletas.', accent: 'from-[#059669] to-[#10B981]' },
  financeiro: { subtitle: 'Lançamentos, entradas e visão administrativa.', accent: 'from-[#0F766E] to-[#84CC16]' },
  cotacao: { subtitle: 'Central de cotação integrada ao fluxo do laboratório.', accent: 'from-[#2563EB] to-[#22D3EE]' },
  estoque: { subtitle: 'Disponibilidade, movimentações e segurança operacional.', accent: 'from-[#111827] to-[#4B5563]' },
  unidades: { subtitle: 'Gestão da rede, estoques locais e acesso por unidade.', accent: 'from-[#1E3A8A] to-[#60A5FA]' },
  solicitacoes: { subtitle: 'Demandas internas e reposição entre setores.', accent: 'from-[#7C2D12] to-[#F97316]' },
  configuracoes: { subtitle: 'Ajustes principais, equipe e unidades da operação.', accent: 'from-[#4338CA] to-[#818CF8]' },
  compras: { subtitle: 'Solicitações da unidade para reposição operacional.', accent: 'from-[#7C2D12] to-[#FB923C]' },
  'estoque-unidade': { subtitle: 'Estoque local, consumo e reposição da unidade.', accent: 'from-[#111827] to-[#6B7280]' },
};

const Icon = ({ path, className = 'h-5 w-5' }: { path: string; className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={path} />
  </svg>
);

const ResumoCard = ({ label, value, detail }: { label: string; value: string; detail: string }) => (
  <div className="rounded-2xl border border-[#E5E8F0] bg-[#F8FAFF] p-4">
    <div className="text-[11px] uppercase tracking-[0.14em] text-gray-400">{label}</div>
    <div className="mt-2 text-lg font-semibold text-gray-900">{value}</div>
    <div className="mt-1 text-xs text-gray-500">{detail}</div>
  </div>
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
      <a href={item.path} target="_blank" rel="noreferrer" className={className} onClick={handleClick}>
        {children}
      </a>
    );
  }

  return (
    <Link to={item.path} className={className} onClick={handleClick}>
      {children}
    </Link>
  );
};

const MaisVisitadoCard = ({ item }: { item: AtalhoOperacional }) =>
  renderLink(
    item,
    'group relative overflow-hidden rounded-2xl sm:rounded-3xl border border-[#E5E8F0] bg-white p-4 sm:p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-[#4169E1]/30 hover:shadow-md min-h-[140px] flex flex-col justify-between',
    <>
      <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${item.accent}`} />
      <div>
        <div className="flex items-start gap-3">
          <span className={`flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-xl sm:rounded-2xl bg-gradient-to-br ${item.accent} text-white shrink-0 shadow-xs`}>
            <Icon path={item.iconPath} />
          </span>
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold text-gray-900 truncate">{item.label}</div>
            <div className="text-[11px] sm:text-xs text-gray-500 font-medium">Acesso frequente</div>
          </div>
        </div>
        <div className="mt-3 text-xs sm:text-sm leading-relaxed text-gray-600 line-clamp-2">{item.subtitle}</div>
      </div>
      <div className="mt-4 pt-2 border-t border-gray-100 flex items-center justify-between text-xs sm:text-sm">
        <span className="font-bold text-[#3558C8]">Abrir módulo</span>
        <span className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full bg-[#EEF2FF] text-[#3558C8] transition group-hover:bg-[#3558C8] group-hover:text-white">
          <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </span>
      </div>
    </>,
  );

const AcessoRapidoCard = ({ item }: { item: AtalhoOperacional }) =>
  renderLink(
    item,
    'group flex items-start gap-3 rounded-2xl border border-[#E5E8F0] bg-white px-3.5 py-3 sm:px-4 sm:py-4 shadow-xs transition hover:border-[#4169E1]/30 hover:shadow-md min-h-[52px]',
    <>
      <span className={`mt-0.5 flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl sm:rounded-2xl bg-gradient-to-br ${item.accent} text-white shadow-2xs`}>
        <Icon path={item.iconPath} className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs sm:text-sm font-bold text-gray-900">{item.label}</span>
        <span className="mt-0.5 block text-[11px] sm:text-xs leading-tight text-gray-500 truncate">{item.subtitle}</span>
      </span>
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
  accent: moduleMeta[item.key]?.accent || 'from-[#3558C8] to-[#6B8CFF]',
});

export default function AppHome() {
  const session = getSession();
  const role = session?.role as UserRole | undefined;
  const perfilAtual = roleName(role);
  const [matrizContexto, setMatrizContexto] = useState(() => ({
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
              iconPath: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
            }
          : !session?.unidadeSlug && hasModuleAccess(session, 'solicitacoes', 'read')
            ? {
                key: 'solicitacoes',
                label: 'Solicitações',
                path: '/solicitacoes',
                iconPath: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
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

  const acessosRapidos = useMemo(() => {
    const seen = new Set<string>();
    const ordered = [...rankingPorUso, ...atalhosBase.filter((item) => item.key !== 'inicio')];
    return ordered
      .filter((item) => {
        if (item.key === 'inicio' || seen.has(item.key)) return false;
        seen.add(item.key);
        return true;
      })
      .slice(0, 6)
      .map((item) => mapMenuItemToAtalho(item));
  }, [atalhosBase, rankingPorUso]);

  const demaisModulos = useMemo(() => {
    const usados = new Set(acessosRapidos.map((item) => item.key));
    return atalhosDisponiveis.filter((item) => !usados.has(item.key)).slice(0, 6);
  }, [acessosRapidos, atalhosDisponiveis]);

  return (
    <div className="space-y-4 sm:space-y-5">
      <section className="rounded-2xl sm:rounded-[28px] border border-[#DCE5FF] bg-white p-4 sm:p-6 shadow-xs">
        <div className="flex flex-col gap-3 sm:gap-5 xl:flex-row xl:items-start xl:justify-between">
          <div className="max-w-3xl">
            <div className="inline-flex items-center rounded-full border border-[#DCE5FF] bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#3558C8]">
              Perfil ativo: {perfilAtual}
            </div>
            <h1 className="mt-2 sm:mt-3 text-xl sm:text-2xl md:text-3xl font-bold leading-tight text-gray-900">
              NF System, Precisão em cada etapa da sua rotina.
            </h1>
            <p className="mt-1.5 sm:mt-2 text-xs sm:text-sm md:text-base leading-relaxed text-gray-600">
              Reunimos aqui os caminhos que você mais usa e os atalhos que ajudam no dia a dia,
              para deixar a navegação mais prática, leve e natural.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl sm:rounded-3xl border border-[#E5E8F0] bg-white p-4 sm:p-5 shadow-xs">
        <div>
          <div>
            <div className="text-[10px] sm:text-[11px] uppercase tracking-[0.14em] text-gray-400 font-bold">Mais acessadas por você</div>
            <h2 className="mt-1 text-base sm:text-xl font-bold text-gray-900">Páginas que acompanham sua rotina</h2>
          </div>
        </div>

        <div className="mt-4 sm:mt-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
          {maisVisitados.map((item) => (
            <MaisVisitadoCard key={item.key} item={item} />
          ))}
        </div>
      </section>

      {demaisModulos.length > 0 && (
        <section className="rounded-2xl sm:rounded-3xl border border-[#E5E8F0] bg-white p-4 sm:p-5 shadow-xs">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="text-[10px] sm:text-[11px] uppercase tracking-[0.14em] text-gray-400 font-bold">Mais páginas disponíveis</div>
              <h2 className="mt-1 text-base sm:text-xl font-bold text-gray-900">Outros acessos do seu perfil</h2>
            </div>
            <a
              href={LAB_INFO.contato.whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="text-xs sm:text-sm font-semibold text-[#3558C8] hover:underline"
            >
              Abrir suporte rápido
            </a>
          </div>

          <div className="mt-3.5 sm:mt-4 flex flex-wrap gap-2 sm:gap-3">
            {demaisModulos.map((item) =>
              renderLink(
                item,
                'inline-flex items-center gap-2 rounded-2xl sm:rounded-full border border-[#DCE5FF] bg-[#F8FAFF] px-3.5 py-2 text-xs sm:text-sm font-semibold text-gray-700 transition hover:border-[#4169E1]/30 hover:text-[#3558C8] min-h-[44px] shadow-2xs',
                <>
                  <span className={`flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-xl sm:rounded-full bg-gradient-to-br ${item.accent} text-white shrink-0`}>
                    <Icon path={item.iconPath} className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  </span>
                  <span className="truncate">{item.label}</span>
                </>,
              ),
            )}
          </div>
        </section>
      )}
    </div>
  );
}
