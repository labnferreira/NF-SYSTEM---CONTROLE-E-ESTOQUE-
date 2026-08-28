import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import CotacaoFlowGuide from '../../components/CotacaoFlowGuide';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import {
  COTACAO_GRUPOS_STORAGE_KEY,
  COTACAO_SUBGRUPOS_STORAGE_KEY,
  formatarNomeSubgrupo,
  normalizarNomeSubgrupo,
  type CotacaoSubgrupo,
} from '../../types/cotacao';
import { listarConfiguracoesEstoque } from '../../utils/estoqueConfiguracoesApi';
import type { EstoqueGrupoResumo } from '../../utils/estoqueGrupos';
import { calcularResumoGrupos } from '../../utils/estoqueGrupos';
import {
  anexarCotacaoEspecificacoesSubgrupos,
  listarCotacaoEspecificacoesSubgrupos,
  substituirCotacaoEspecificacoesSubgrupos,
} from '../../utils/cotacaoEspecificacoesApi';
import { fetchSupabaseJson } from '../../utils/supabaseResilience';

type ProdutoCotacao = {
  id: string;
  codigo: string;
  nome: string;
  classificacao?: string;
  grupoId?: string;
  qtdDisponivel: number;
  qtdPorApresentacao?: number;
  unidadesPorConteudo?: string;
  nfeDetails?: {
    qtdPorApresentacao?: number;
    unidadesPorConteudo?: string;
    grupoId?: string;
  };
};

const lerGruposSalvos = (): EstoqueGrupoResumo[] => {
  try {
    const raw = sessionStorage.getItem(COTACAO_GRUPOS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const lerSubgruposSalvos = (): CotacaoSubgrupo[] => {
  try {
    const raw = sessionStorage.getItem(COTACAO_SUBGRUPOS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const deduplicarGrupos = (grupos: EstoqueGrupoResumo[]) =>
  Array.from(new Map(grupos.map((grupo) => [grupo.id, grupo])).values());

const criarSubgruposFallback = (grupos: EstoqueGrupoResumo[]): CotacaoSubgrupo[] => {
  const gruposUnicos = deduplicarGrupos(grupos);
  if (gruposUnicos.length === 0) return [];
  return [
    {
      id: 'subgrupo-1',
      nome: formatarNomeSubgrupo(1),
      grupos: gruposUnicos,
    },
  ];
};

export default function CotacaoEspecificacoes() {
  const navigate = useNavigate();
  const location = useLocation();
  const locationState =
    (location.state as
      | {
          gruposSelecionados?: EstoqueGrupoResumo[];
          subgruposSelecionados?: CotacaoSubgrupo[];
          novosSubgrupos?: CotacaoSubgrupo[];
          returnToPdfId?: string;
        }
      | null) || null;
  const [loadingSubgrupos, setLoadingSubgrupos] = useState(true);
  const [salvandoSubgrupos, setSalvandoSubgrupos] = useState(false);
  const [erroSubgrupos, setErroSubgrupos] = useState<string | null>(null);
  const [subgrupoModalId, setSubgrupoModalId] = useState<string | null>(null);
  const [loadingGruposModal, setLoadingGruposModal] = useState(false);
  const [erroGruposModal, setErroGruposModal] = useState<string | null>(null);
  const [gruposDosAlertas, setGruposDosAlertas] = useState<EstoqueGrupoResumo[]>([]);
  const [grupoIdsSelecionadosModal, setGrupoIdsSelecionadosModal] = useState<string[]>([]);
  const fallbackSubgrupos = useMemo(() => {
    if (Array.isArray(locationState?.subgruposSelecionados) && locationState.subgruposSelecionados.length > 0) {
      return locationState.subgruposSelecionados;
    }

    const subgruposSalvos = lerSubgruposSalvos();
    if (subgruposSalvos.length > 0) return subgruposSalvos;

    if (Array.isArray(locationState?.gruposSelecionados) && locationState.gruposSelecionados.length > 0) {
      return criarSubgruposFallback(locationState.gruposSelecionados);
    }

    return criarSubgruposFallback(lerGruposSalvos());
  }, [locationState]);
  const novosSubgrupos = useMemo(
    () => (Array.isArray(locationState?.novosSubgrupos) ? locationState.novosSubgrupos : []),
    [locationState],
  );
  const novosSubgruposHash = useMemo(() => JSON.stringify(novosSubgrupos.map((subgrupo) => subgrupo.id)), [novosSubgrupos]);
  const [subgruposSelecionados, setSubgruposSelecionados] = useState<CotacaoSubgrupo[]>(fallbackSubgrupos);

  const gruposSelecionados = useMemo(() => subgruposSelecionados.flatMap((subgrupo) => subgrupo.grupos), [subgruposSelecionados]);
  const subgrupoModal = useMemo(
    () => subgruposSelecionados.find((subgrupo) => subgrupo.id === subgrupoModalId) || null,
    [subgrupoModalId, subgruposSelecionados],
  );

  const gruposSelecionadosUnicos = useMemo(
    () => deduplicarGrupos(subgruposSelecionados.flatMap((subgrupo) => subgrupo.grupos)),
    [subgruposSelecionados],
  );

  const totalSugestao = useMemo(
    () => gruposSelecionados.reduce((acc, grupo) => acc + Math.max(0, grupo.estoqueMinimo - grupo.totalAtual), 0),
    [gruposSelecionados],
  );

  const proximaAcaoEspecificacoes = useMemo(() => {
    if (subgruposSelecionados.length === 0) {
      return 'Voltar para a lista de cotação, selecionar grupos e criar ao menos um subgrupo.';
    }
    return 'Revisar os subgrupos e, quando estiver tudo certo, cadastrar os PDFs para abrir a pré-visualização.';
  }, [subgruposSelecionados.length]);

  useEffect(() => {
    let active = true;

    const carregarSubgrupos = async () => {
      try {
        setLoadingSubgrupos(true);
        setErroSubgrupos(null);

        const salvos = await listarCotacaoEspecificacoesSubgrupos();
        let next = salvos.subgrupos;

        if (novosSubgrupos.length > 0) {
          const anexados = await anexarCotacaoEspecificacoesSubgrupos(novosSubgrupos);
          next = anexados.subgrupos;
        } else if (next.length === 0 && fallbackSubgrupos.length > 0) {
          const anexados = await anexarCotacaoEspecificacoesSubgrupos(fallbackSubgrupos);
          next = anexados.subgrupos;
        }

        if (!active) return;
        setSubgruposSelecionados(next.length > 0 ? next : fallbackSubgrupos);
      } catch (error) {
        if (!active) return;
        setErroSubgrupos(error instanceof Error ? error.message : 'Não foi possível carregar as seleções da cotação.');
        setSubgruposSelecionados(fallbackSubgrupos);
      } finally {
        if (active) setLoadingSubgrupos(false);
      }
    };

    void carregarSubgrupos();

    return () => {
      active = false;
    };
  }, [fallbackSubgrupos, novosSubgrupos, novosSubgruposHash]);

  useEffect(() => {
    sessionStorage.setItem(COTACAO_SUBGRUPOS_STORAGE_KEY, JSON.stringify(subgruposSelecionados));
    sessionStorage.setItem(COTACAO_GRUPOS_STORAGE_KEY, JSON.stringify(gruposSelecionadosUnicos));
  }, [gruposSelecionadosUnicos, subgruposSelecionados]);
  const gruposDisponiveisNoModal = useMemo(() => {
    if (!subgrupoModal) return [];
    const grupoIdsNoSubgrupo = new Set(subgrupoModal.grupos.map((grupo) => grupo.id));
    return gruposDosAlertas.filter((grupo) => !grupoIdsNoSubgrupo.has(grupo.id));
  }, [gruposDosAlertas, subgrupoModal]);

  const [modalTermoPesquisa, setModalTermoPesquisa] = useState('');
  const [modalFiltroCategoria, setModalFiltroCategoria] = useState('Todas');

  const categoriasModal = useMemo(() => {
    const unicos = new Set<string>();
    for (const g of gruposDosAlertas) {
      if (g.categoria) unicos.add(g.categoria.trim());
      if (g.classificacao) unicos.add(g.classificacao.trim());
      if (Array.isArray(g.categorias)) {
        g.categorias.forEach((c) => c && unicos.add(c.trim()));
      }
    }
    return Array.from(unicos).filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [gruposDosAlertas]);

  const gruposDisponiveisFiltradosModal = useMemo(() => {
    const termo = (modalTermoPesquisa || '').toLowerCase().trim();
    return gruposDisponiveisNoModal.filter((grupo) => {
      if (modalFiltroCategoria !== 'Todas') {
        const matchCat =
          grupo.categoria === modalFiltroCategoria ||
          grupo.classificacao === modalFiltroCategoria ||
          (Array.isArray(grupo.categorias) && grupo.categorias.includes(modalFiltroCategoria));
        if (!matchCat) return false;
      }
      if (!termo) return true;
      const nome = (grupo.nome || '').toLowerCase();
      const desc = (grupo.descricao || '').toLowerCase();
      return nome.includes(termo) || desc.includes(termo);
    });
  }, [gruposDisponiveisNoModal, modalTermoPesquisa, modalFiltroCategoria]);

  const salvarSubgrupos = async (next: CotacaoSubgrupo[]) => {
    try {
      setSalvandoSubgrupos(true);
      setErroSubgrupos(null);
      const result = await substituirCotacaoEspecificacoesSubgrupos(next);
      setSubgruposSelecionados(result.subgrupos);
    } catch (error) {
      setErroSubgrupos(error instanceof Error ? error.message : 'Não foi possível salvar as seleções da cotação.');
    } finally {
      setSalvandoSubgrupos(false);
    }
  };

  const removerGrupoDoSubgrupo = async (subgrupoId: string, grupoId: string) => {
    const next = subgruposSelecionados
      .map((subgrupo) =>
        subgrupo.id === subgrupoId
          ? { ...subgrupo, grupos: subgrupo.grupos.filter((grupo) => grupo.id !== grupoId) }
          : subgrupo,
      )
      .filter((subgrupo) => subgrupo.grupos.length > 0);

    await salvarSubgrupos(next);
  };

  const removerSubgrupo = async (subgrupoId: string) => {
    const next = subgruposSelecionados.filter((subgrupo) => subgrupo.id !== subgrupoId);
    await salvarSubgrupos(next);
  };

  const carregarGruposDosAlertas = async () => {
    setLoadingGruposModal(true);
    setErroGruposModal(null);
    try {
      const [{ configuracao }, { data }] = await Promise.all([
        listarConfiguracoesEstoque(),
        fetchSupabaseJson<{ produtos?: ProdutoCotacao[] }>('/produtos', undefined, { retries: 2 }),
      ]);

      const produtos = Array.isArray(data?.produtos) ? data.produtos : [];
      const grupos = calcularResumoGrupos(configuracao, produtos)
        .filter((grupo) => grupo.totalAtual <= grupo.estoqueMinimo)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

      setGruposDosAlertas(grupos);
    } catch (error) {
      setErroGruposModal(error instanceof Error ? error.message : 'Não foi possível carregar os grupos dos alertas.');
      setGruposDosAlertas([]);
    } finally {
      setLoadingGruposModal(false);
    }
  };

  const abrirModalAdicionarItens = async (subgrupoId: string) => {
    setSubgrupoModalId(subgrupoId);
    setGrupoIdsSelecionadosModal([]);
    setModalTermoPesquisa('');
    setModalFiltroCategoria('Todas');
    await carregarGruposDosAlertas();
  };

  const fecharModalAdicionarItens = () => {
    setSubgrupoModalId(null);
    setGrupoIdsSelecionadosModal([]);
    setModalTermoPesquisa('');
    setModalFiltroCategoria('Todas');
    setErroGruposModal(null);
  };

  const toggleGrupoModal = (grupoId: string) => {
    setGrupoIdsSelecionadosModal((current) =>
      current.includes(grupoId) ? current.filter((id) => id !== grupoId) : [...current, grupoId],
    );
  };

  const adicionarItensAoSubgrupo = async () => {
    if (!subgrupoModal || grupoIdsSelecionadosModal.length === 0) return;

    const gruposParaAdicionar = gruposDisponiveisNoModal.filter((grupo) => grupoIdsSelecionadosModal.includes(grupo.id));
    if (gruposParaAdicionar.length === 0) return;

    const next = subgruposSelecionados.map((subgrupo) =>
      subgrupo.id === subgrupoModal.id
        ? {
            ...subgrupo,
            grupos: [...subgrupo.grupos, ...gruposParaAdicionar],
          }
        : subgrupo,
    );

    await salvarSubgrupos(next);
    fecharModalAdicionarItens();
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB]">
      <header className="bg-white border-b border-[#E5E8F0]">
        <div className="px-6 py-4 flex items-center gap-4">
          <button
            onClick={() =>
              locationState?.returnToPdfId
                ? navigate(`/cotacao/pdfs/${encodeURIComponent(locationState.returnToPdfId)}`)
                : navigate('/cotacao/pdfs')
            }
            className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            Voltar para visualizar e ajustar cotação
          </button>
          <div className="h-4 w-px bg-[#E5E8F0]" />
          <div>
            <h1 className="text-gray-900 text-lg font-semibold">Especificações da cotação</h1>
            <p className="text-sm text-gray-500 mt-1">
              Cada subgrupo fica separado para você organizar os itens da cotação sem misturar os blocos.
            </p>
          </div>
        </div>
      </header>

      <div className="p-6 space-y-6">
        <CotacaoFlowGuide
          title="Revise os subgrupos antes de gerar os PDFs"
          description="Nesta etapa os grupos são organizados em blocos para a cotação. Quando a estrutura estiver correta, o sistema cadastra os PDFs e envia tudo para a pré-visualização."
          nextStep={proximaAcaoEspecificacoes}
          metrics={[
            {
              label: 'Subgrupos criados',
              value: subgruposSelecionados.length,
              helper: 'Cada subgrupo gera um PDF na próxima etapa.',
              tone: subgruposSelecionados.length > 0 ? 'blue' : 'slate',
            },
            {
              label: 'Grupos únicos',
              value: gruposSelecionadosUnicos.length,
              helper: 'Itens distribuídos entre os subgrupos.',
              tone: 'slate',
            },
            {
              label: 'Reposição sugerida',
              value: totalSugestao,
              helper: 'Soma da sugestão inicial dos grupos.',
              tone: totalSugestao > 0 ? 'green' : 'slate',
            },
            {
              label: 'Novos subgrupos',
              value: novosSubgrupos.length,
              helper: 'Criados a partir da seleção anterior.',
              tone: novosSubgrupos.length > 0 ? 'amber' : 'slate',
            },
          ]}
          checkpoints={[
            { label: 'Subgrupos carregados', done: !loadingSubgrupos },
            { label: 'Estrutura pronta para PDF', done: subgruposSelecionados.length > 0 },
            { label: 'Seguir para pré-visualização', done: subgruposSelecionados.length > 0 },
          ]}
          actions={[
            {
              label: 'Cadastrar nova cotação',
              onClick: () => navigate('/cotacao/pdfs', { state: { cadastrarAtuais: true } }),
              disabled: subgruposSelecionados.length === 0,
            },
            {
              label: 'Voltar para lista',
              onClick: () => navigate('/cotacao'),
              variant: 'secondary',
            },
          ]}
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white border border-[#E5E8F0] rounded-xl p-5">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Subgrupos criados</p>
            <p className="text-2xl font-bold mt-1 text-[#4169E1]">{subgruposSelecionados.length}</p>
          </div>
          <div className="bg-white border border-[#E5E8F0] rounded-xl p-5">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Grupos totais</p>
            <p className="text-2xl font-bold mt-1 text-[#3558C8]">{gruposSelecionados.length}</p>
          </div>
          <div className="bg-white border border-[#E5E8F0] rounded-xl p-5">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Reposição sugerida</p>
            <p className="text-2xl font-bold mt-1 text-emerald-600">{totalSugestao}</p>
          </div>
        </div>

        {erroSubgrupos ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{erroSubgrupos}</div>
        ) : null}

        {subgruposSelecionados.length === 0 ? (
          <div className="bg-white border border-[#E5E8F0] rounded-xl p-8 text-center">
            <p className="text-base font-medium text-gray-800">Nenhum subgrupo foi montado.</p>
            <p className="text-sm text-gray-500 mt-2">
              Volte para `/cotacao`, selecione os grupos e crie um ou mais subgrupos antes de seguir.
            </p>
            <button
              type="button"
              onClick={() => navigate('/cotacao')}
              className="mt-4 rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#3558C8] transition"
            >
              Voltar para cotação
            </button>
          </div>
        ) : loadingSubgrupos ? (
          <div className="bg-white border border-[#E5E8F0] rounded-xl p-8 text-center text-sm text-gray-500">
            Carregando seleções salvas da cotação...
          </div>
        ) : (
          <>
            <section className="bg-white border border-[#E5E8F0] rounded-xl p-6">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <h2 className="text-base font-semibold text-gray-900">Cotação geral por subgrupo</h2>
                  <p className="text-sm text-gray-500 mt-1">
                    Esta etapa organiza os itens por subgrupo. O cadastro dos PDFs para a pré-visualização acontece aqui antes de abrir cada um.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('/cotacao/pdfs', { state: { cadastrarAtuais: true } })}
                    className="rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#3558C8] transition"
                  >
                    Cadastrar nova cotação
                  </button>
                  <p className="text-sm text-gray-500">{subgruposSelecionados.length} subgrupo(s) pronto(s) para cotação</p>
                </div>
              </div>
            </section>

            {subgruposSelecionados.map((subgrupo) => (
              <section key={subgrupo.id} className="space-y-6">
                <section className="bg-white border border-[#E5E8F0] rounded-xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-[#E5E8F0] flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div>
                      <h2 className="text-base font-semibold text-gray-900">{normalizarNomeSubgrupo(subgrupo.nome)}</h2>
                      <p className="text-sm text-gray-500 mt-1">
                        {subgrupo.grupos.length} grupo(s) neste subgrupo. Revise os itens antes de cadastrar este PDF na pré-visualização.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void abrirModalAdicionarItens(subgrupo.id)}
                        disabled={salvandoSubgrupos}
                        className="rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] px-4 py-2.5 text-sm font-medium text-[#3558C8] hover:bg-[#E0E7FF] transition disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        Adicionar itens
                      </button>
                      <button
                        type="button"
                        onClick={() => void removerSubgrupo(subgrupo.id)}
                        disabled={salvandoSubgrupos}
                        className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700 hover:bg-red-100 transition disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        Remover subgrupo
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="bg-[#F5F7FB]">
                        <tr>
                          <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Grupo</th>
                          <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Estoque atual</th>
                          <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Estoque mínimo</th>
                          <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Sugestão inicial</th>
                          <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Itens vinculados</th>
                          <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Ação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F3F9]">
                        {subgrupo.grupos.map((grupo) => (
                          <tr key={grupo.id}>
                            <td className="px-6 py-4">
                              <div>
                                <p className="text-sm font-medium text-gray-900">{grupo.nome}</p>
                                <p className="text-xs text-gray-500 mt-1">{grupo.descricao || 'Sem descrição informada'}</p>
                              </div>
                            </td>
                            <td className="px-6 py-4 text-sm text-gray-600">
                              {grupo.totalAtual} {grupo.unidade}
                            </td>
                            <td className="px-6 py-4 text-sm text-gray-600">
                              {grupo.estoqueMinimo} {grupo.unidade}
                            </td>
                            <td className="px-6 py-4 text-sm font-semibold text-[#3558C8]">
                              {Math.max(0, grupo.estoqueMinimo - grupo.totalAtual)} {grupo.unidade}
                            </td>
                            <td className="px-6 py-4 text-sm text-gray-600">{grupo.itensRelacionados}</td>
                            <td className="px-6 py-4">
                              <button
                                type="button"
                                onClick={() => void removerGrupoDoSubgrupo(subgrupo.id, grupo.id)}
                                disabled={salvandoSubgrupos}
                                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-100 transition disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                Remover
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="bg-white border border-[#E5E8F0] rounded-xl p-5">
                    <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Itens no subgrupo</p>
                    <p className="text-2xl font-bold mt-1 text-[#4169E1]">{subgrupo.grupos.length}</p>
                  </div>
                  <div className="bg-white border border-[#E5E8F0] rounded-xl p-5">
                    <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Reposição sugerida</p>
                    <p className="text-2xl font-bold mt-1 text-emerald-600">
                      {subgrupo.grupos.reduce((acc, grupo) => acc + Math.max(0, grupo.estoqueMinimo - grupo.totalAtual), 0)}
                    </p>
                  </div>
                  <div className="bg-white border border-[#E5E8F0] rounded-xl p-5">
                    <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Próxima etapa</p>
                    <p className="text-sm font-medium mt-2 text-gray-700">Cadastrar e abrir o PDF na pré-visualização</p>
                  </div>
                </section>
              </section>
            ))}

            <section className="bg-white border border-[#E5E8F0] rounded-xl p-6">
              <p className="text-sm text-gray-500">
                Total atual: {subgruposSelecionados.length} subgrupo(s) prontos para seguir para a pré-visualização.
              </p>
            </section>
          </>
        )}
      </div>

      <Dialog open={Boolean(subgrupoModal)} onOpenChange={(open) => (!open ? fecharModalAdicionarItens() : undefined)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Adicionar itens ao {normalizarNomeSubgrupo(subgrupoModal?.nome || '')}</DialogTitle>
            <DialogDescription>
              Selecione os grupos dos alertas que devem entrar neste subgrupo. A lista abaixo mostra apenas os nomes para deixar a escolha mais rápida.
            </DialogDescription>
          </DialogHeader>

          {erroGruposModal ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{erroGruposModal}</div>
          ) : loadingGruposModal ? (
            <div className="rounded-xl border border-[#E5E8F0] bg-[#FAFBFF] p-6 text-center text-sm text-gray-500">
              Carregando grupos dos alertas...
            </div>
          ) : gruposDisponiveisNoModal.length === 0 ? (
            <div className="rounded-xl border border-[#E5E8F0] bg-[#FAFBFF] p-6 text-center text-sm text-gray-500">
              Não há novos grupos disponíveis para este subgrupo no momento.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={modalTermoPesquisa}
                  onChange={(e) => setModalTermoPesquisa(e.target.value)}
                  placeholder="Pesquisar por nome ou descrição..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#E5E8F0] bg-[#F8FAFC] outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1]"
                />
                <select
                  value={modalFiltroCategoria}
                  onChange={(e) => setModalFiltroCategoria(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#E5E8F0] bg-[#F8FAFC] outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] cursor-pointer"
                >
                  <option value="Todas">Todas as Categorias ({gruposDisponiveisNoModal.length})</option>
                  {categoriasModal.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between text-xs text-gray-500 px-1">
                <span>{gruposDisponiveisFiltradosModal.length} de {gruposDisponiveisNoModal.length} itens disponíveis</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const ids = gruposDisponiveisFiltradosModal.map((g) => g.id);
                      setGrupoIdsSelecionadosModal((curr) => Array.from(new Set([...curr, ...ids])));
                    }}
                    className="text-[#4169E1] font-medium hover:underline cursor-pointer"
                  >
                    Selecionar todos
                  </button>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={() => {
                      const ids = new Set(gruposDisponiveisFiltradosModal.map((g) => g.id));
                      setGrupoIdsSelecionadosModal((curr) => curr.filter((id) => !ids.has(id)));
                    }}
                    className="text-gray-500 hover:text-gray-700 cursor-pointer"
                  >
                    Desmarcar
                  </button>
                </div>
              </div>

              <div className="max-h-[360px] overflow-y-auto rounded-xl border border-[#E5E8F0]">
                {gruposDisponiveisFiltradosModal.length === 0 ? (
                  <div className="p-6 text-center text-xs text-gray-500">
                    Nenhum item corresponde à pesquisa ou categoria selecionada.
                  </div>
                ) : (
                  <div className="divide-y divide-[#F1F3F9]">
                    {gruposDisponiveisFiltradosModal.map((grupo) => {
                      const checked = grupoIdsSelecionadosModal.includes(grupo.id);
                      return (
                        <label
                          key={grupo.id}
                          className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-3 transition ${
                            checked ? 'bg-[#F5F8FF]' : 'bg-white hover:bg-[#FAFBFF]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-medium text-gray-900">{grupo.nome}</p>
                              {(grupo.categoria || grupo.classificacao) && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-[#EEF2FF] text-[#3558C8] border border-[#C7D2FE]">
                                  {grupo.categoria || grupo.classificacao}
                                </span>
                              )}
                            </div>
                            {grupo.descricao && (
                              <p className="text-xs text-gray-500 mt-0.5 line-clamp-1">{grupo.descricao}</p>
                            )}
                          </div>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleGrupoModal(grupo.id)}
                            className="h-4 w-4 rounded border-[#C7D2FE] text-[#4169E1] focus:ring-[#4169E1]/30"
                          />
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          <DialogFooter>
            <button
              type="button"
              onClick={fecharModalAdicionarItens}
              className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void adicionarItensAoSubgrupo()}
              disabled={loadingGruposModal || salvandoSubgrupos || grupoIdsSelecionadosModal.length === 0}
              className="rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#3558C8] transition disabled:cursor-not-allowed disabled:bg-[#B9C4D6]"
            >
              Adicionar ao subgrupo
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
