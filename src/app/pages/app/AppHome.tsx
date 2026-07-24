import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { LAB_INFO } from '../../data/labInfo';
import { LAB_MENU, LabMenuItem } from '../../data/labMenu';
import { canAccessAppHome, hasModuleAccess } from '../../utils/accessControl';
import { rankNavigationItemsByUsage, registerNavigationVisit } from '../../utils/appNavigationStats';
import { getSession, UserRole } from '../../utils/session';
import { listarUnidades } from '../../utils/unidadesApi';

type AtalhoOperacional = {
  key: string;
  label: string;
  path: string;
  subtitle: string;
  iconPath: string;
  accent: string;
  visits?: number;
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

const MaisVisitadoCard = ({ item, fallback = false }: { item: AtalhoOperacional; fallback?: boolean }) =>
  renderLink(
    item,
    'group relative overflow-hidden rounded-3xl border border-[#E5E8F0] bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-[#4169E1]/30 hover:shadow-md',
    <>
      <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${item.accent}`} />
      <div className="flex items-start justify-between gap-3">
        <span className={`flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br ${item.accent} text-white`}>
          <Icon path={item.iconPath} />
        </span>
        <span className="rounded-full border border-[#E5E8F0] bg-[#F8FAFF] px-3 py-1 text-[11px] font-medium text-gray-500">
          {fallback ? 'Sugestão inicial' : `${item.visits || 0} acesso${item.visits === 1 ? '' : 's'}`}
        </span>
      </div>
      <div className="mt-4">
        <div className="text-base font-semibold text-gray-900">{item.label}</div>
        <div className="mt-2 text-sm leading-6 text-gray-600">{item.subtitle}</div>
      </div>
      <div className="mt-5 flex items-center justify-between text-sm">
        <span className="font-medium text-[#3558C8]">Abrir módulo</span>
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EEF2FF] text-[#3558C8] transition group-hover:bg-[#3558C8] group-hover:text-white">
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
    'group flex items-start gap-3 rounded-2xl border border-[#E5E8F0] bg-white px-4 py-4 shadow-sm transition hover:border-[#4169E1]/30 hover:shadow-md',
    <>
      <span className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${item.accent} text-white`}>
        <Icon path={item.iconPath} className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-gray-900">{item.label}</span>
        <span className="mt-1 block text-xs leading-5 text-gray-500">{item.subtitle}</span>
      </span>
    </>,
  );

const mapMenuItemToAtalho = (
  item: Pick<LabMenuItem, 'key' | 'label' | 'path' | 'iconPath'> & { visits?: number },
): AtalhoOperacional => ({
  key: item.key,
  label: item.label,
  path: item.path,
  iconPath: item.iconPath,
  subtitle: moduleMeta[item.key]?.subtitle || 'Acesso rápido ao módulo.',
  accent: moduleMeta[item.key]?.accent || 'from-[#3558C8] to-[#6B8CFF]',
  visits: item.visits,
});

export default function AppHome() {
  const session = getSession();
  const role = session?.role as UserRole | undefined;
  const perfilAtual = roleName(role);
  const sessionName = session?.nome || 'Equipe operacional';
  const contextoSessao = session?.matrizNome || session?.unidadeSlug || LAB_INFO.nome;
  const [unidadesCount, setUnidadesCount] = useState(LAB_INFO.unidades.total);

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const unidades = await listarUnidades();
        if (!active) return;
        setUnidadesCount(Array.isArray(unidades) ? unidades.length : 0);
      } catch {
        if (!active) return;
        setUnidadesCount(LAB_INFO.unidades.total);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const atalhosBase = useMemo(() => {
    if (role === 'unidade') {
      return [
        session?.unidadeSlug
          ? {
              key: 'compras',
              label: 'Solicitações',
              path: `/nova-solicitacao/${session.unidadeSlug}`,
              iconPath: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
            }
          : null,
        session?.unidadeSlug
          ? {
              key: 'estoque-unidade',
              label: 'Estoque da Unidade',
              path: `/estoque-unidade/${session.unidadeSlug}`,
              iconPath: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
            }
          : null,
      ].filter(Boolean) as Pick<LabMenuItem, 'key' | 'label' | 'path' | 'iconPath'>[];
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
  const usandoFallbackMaisVisitados = maisVisitadosBrutos.length === 0;
  const maisVisitados = (usandoFallbackMaisVisitados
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
    <div className="space-y-5">
      <section className="rounded-[28px] border border-[#DCE5FF] bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
          <div className="max-w-3xl">
            <div className="inline-flex items-center rounded-full border border-[#DCE5FF] bg-[#EEF2FF] px-3 py-1 text-xs font-medium text-[#3558C8]">
              Perfil ativo: {perfilAtual}
            </div>
            <h1 className="mt-3 text-2xl font-semibold leading-tight text-gray-900 sm:text-3xl">
              Um início mais direto para abrir o que você mais usa no sistema.
            </h1>
            <p className="mt-2 text-sm leading-6 text-gray-600 sm:text-base">
              Esta tela agora prioriza os acessos mais usados por você e mantém atalhos rápidos
              para a rotina diária, deixando a navegação mais leve e dinâmica.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 xl:min-w-[430px]">
            <ResumoCard label="Responsável" value={sessionName} detail={contextoSessao} />
            <ResumoCard label="Rede ativa" value={String(unidadesCount)} detail="Unidades disponíveis na operação." />
            <ResumoCard label="Suporte" value="WhatsApp" detail="Canal rápido para continuidade do atendimento." />
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-3xl border border-[#E5E8F0] bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Mais acessadas por você</div>
              <h2 className="mt-1 text-xl font-semibold text-gray-900">Páginas que acompanham sua rotina</h2>
            </div>
            <div className="text-sm text-gray-500">
              {usandoFallbackMaisVisitados
                ? 'Esses atalhos vão se ajustar automaticamente conforme seu uso.'
                : 'Ranking pessoal baseado na sua navegação recente.'}
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
            {maisVisitados.map((item) => (
              <MaisVisitadoCard key={item.key} item={item} fallback={usandoFallbackMaisVisitados} />
            ))}
          </div>
        </div>

        <div className="rounded-3xl border border-[#E5E8F0] bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Acesso rápido</div>
              <h2 className="mt-1 text-xl font-semibold text-gray-900">Entradas principais do sistema</h2>
            </div>
            <div className="text-sm text-gray-500">{acessosRapidos.length} atalhos prontos para abrir</div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {acessosRapidos.map((item) => (
              <AcessoRapidoCard key={item.key} item={item} />
            ))}
          </div>
        </div>
      </section>

      {demaisModulos.length > 0 && (
        <section className="rounded-3xl border border-[#E5E8F0] bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Mais páginas disponíveis</div>
              <h2 className="mt-1 text-xl font-semibold text-gray-900">Outros acessos do seu perfil</h2>
            </div>
            <a
              href={LAB_INFO.contato.whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="text-sm font-medium text-[#3558C8] hover:underline"
            >
              Abrir suporte rápido
            </a>
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            {demaisModulos.map((item) =>
              renderLink(
                item,
                'inline-flex items-center gap-2 rounded-full border border-[#DCE5FF] bg-[#F8FAFF] px-4 py-2 text-sm font-medium text-gray-700 transition hover:border-[#4169E1]/30 hover:text-[#3558C8]',
                <>
                  <span className={`flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br ${item.accent} text-white`}>
                    <Icon path={item.iconPath} className="h-4 w-4" />
                  </span>
                  <span>{item.label}</span>
                </>,
              ),
            )}
          </div>
        </section>
      )}
    </div>
  );
}
