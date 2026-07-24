import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import CotacaoTabsNav from '../../components/CotacaoTabsNav';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { listarCotacaoFornecedores } from '../../utils/cotacaoFornecedoresApi';
import { listarCotacaoPdfBiblioteca } from '../../utils/cotacaoPdfBiblioteca';
import {
  COTACAO_PDF_BIBLIOTECA_STATUS_LABEL,
  COTACAO_GRUPOS_STORAGE_KEY,
  COTACAO_SUBGRUPOS_STORAGE_KEY,
  type CotacaoPdfBibliotecaItem,
  type CotacaoSubgrupo,
} from '../../types/cotacao';
import { listarConfiguracoesEstoque } from '../../utils/estoqueConfiguracoesApi';
import { calcularResumoGrupos, EstoqueGrupoResumo } from '../../utils/estoqueGrupos';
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

const statusLabel: Record<EstoqueGrupoResumo['status'], string> = {
  ok: 'OK',
  proximo: 'Próximo do mínimo',
  baixo: 'Abaixo do mínimo',
  zerado: 'Sem estoque',
};

const statusClassName: Record<EstoqueGrupoResumo['status'], string> = {
  ok: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  proximo: 'bg-amber-50 text-amber-700 border border-amber-200',
  baixo: 'bg-orange-50 text-orange-700 border border-orange-200',
  zerado: 'bg-red-50 text-red-700 border border-red-200',
};

const criarCotacaoSelecaoDiretaId = () => `cotacao-selecao-direta-${crypto.randomUUID()}`;

const normalizarTextoBusca = (value: string) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export default function Cotacao() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [gruposResumo, setGruposResumo] = useState<EstoqueGrupoResumo[]>([]);
  const [fornecedoresCadastrados, setFornecedoresCadastrados] = useState(0);
  const [pdfsDaCotacao, setPdfsDaCotacao] = useState<CotacaoPdfBibliotecaItem[]>([]);
  const [gruposSelecionadosIds, setGruposSelecionadosIds] = useState<string[]>([]);
  const [termoPesquisa, setTermoPesquisa] = useState('');
  const [modalNovaCotacaoAberto, setModalNovaCotacaoAberto] = useState(false);
  const [nomeNovaCotacao, setNomeNovaCotacao] = useState('');
  const [erroNovaCotacao, setErroNovaCotacao] = useState<string | null>(null);

  useEffect(() => {
    const carregar = async () => {
      try {
        setLoading(true);
        setErro(null);
        const [{ configuracao }, { data }] = await Promise.all([
          listarConfiguracoesEstoque(),
          fetchSupabaseJson<{ produtos?: ProdutoCotacao[] }>('/produtos', undefined, { retries: 2 }),
        ]);

        const produtos = Array.isArray(data?.produtos) ? data.produtos : [];
        setGruposResumo(calcularResumoGrupos(configuracao, produtos));
      } catch (error) {
        setErro(error instanceof Error ? error.message : 'Não foi possível gerar a lista de cotação.');
        setGruposResumo([]);
      } finally {
        setLoading(false);
      }
    };

    void carregar();
  }, []);

  useEffect(() => {
    const carregarFornecedores = async () => {
      try {
        const fornecedoresData = await listarCotacaoFornecedores();
        setFornecedoresCadastrados(fornecedoresData.fornecedores.length);
      } catch {
        setFornecedoresCadastrados(0);
      }
    };

    void carregarFornecedores();
  }, []);

  useEffect(() => {
    const pdfs = listarCotacaoPdfBiblioteca();
    setPdfsDaCotacao(pdfs);
  }, []);

  const gruposParaCotacao = useMemo(
    () =>
      gruposResumo
        .sort((a, b) => {
          const prioridade = (status: EstoqueGrupoResumo['status']) =>
            status === 'zerado' ? 0 : status === 'baixo' ? 1 : status === 'proximo' ? 2 : 3;
          return prioridade(a.status) - prioridade(b.status) || a.nome.localeCompare(b.nome, 'pt-BR');
        }),
    [gruposResumo],
  );

  const totalSugestaoCotacao = useMemo(
    () =>
      gruposParaCotacao.reduce((acc, grupo) => {
        const falta = Math.max(0, grupo.estoqueMinimo - grupo.totalAtual);
        return acc + falta;
      }, 0),
    [gruposParaCotacao],
  );

  const grupoCotacaoInfo = useMemo(() => {
    const grouped = new Map<
      string,
      Array<{
        pdfId: string;
        nome: string;
        status: string;
      }>
    >();

    for (const pdf of pdfsDaCotacao) {
      for (const grupo of pdf.subgrupo.grupos) {
        const current = grouped.get(grupo.id) || [];
        current.push({
          pdfId: pdf.id,
          nome: pdf.nome,
          status: COTACAO_PDF_BIBLIOTECA_STATUS_LABEL[pdf.status || 'pendente'],
        });
        grouped.set(grupo.id, current);
      }
    }

    return Object.fromEntries(grouped);
  }, [pdfsDaCotacao]);

  const grupoIdsNaListagem = useMemo(
    () => Object.keys(grupoCotacaoInfo),
    [grupoCotacaoInfo],
  );

  const gruposNaCotacao = useMemo(() => grupoIdsNaListagem.length, [grupoIdsNaListagem]);

  const gruposForaCotacao = useMemo(
    () => gruposParaCotacao.filter((grupo) => !grupoIdsNaListagem.includes(grupo.id)).length,
    [grupoIdsNaListagem, gruposParaCotacao],
  );

  const gruposSelecionados = useMemo(
    () => gruposParaCotacao.filter((grupo) => gruposSelecionadosIds.includes(grupo.id)),
    [gruposParaCotacao, gruposSelecionadosIds],
  );

  const gruposFiltradosParaCotacao = useMemo(() => {
    const termo = normalizarTextoBusca(termoPesquisa);
    if (!termo) return gruposParaCotacao;

    return gruposParaCotacao.filter((grupo) => {
      const nome = normalizarTextoBusca(grupo.nome);
      const descricao = normalizarTextoBusca(grupo.descricao || '');
      return nome.includes(termo) || descricao.includes(termo);
    });
  }, [gruposParaCotacao, termoPesquisa]);

  const gruposSelecionadosVisiveis = useMemo(
    () => gruposFiltradosParaCotacao.filter((grupo) => gruposSelecionadosIds.includes(grupo.id)),
    [gruposFiltradosParaCotacao, gruposSelecionadosIds],
  );

  useEffect(() => {
    setGruposSelecionadosIds((current) => current.filter((id) => gruposParaCotacao.some((grupo) => grupo.id === id)));
  }, [gruposParaCotacao]);

  const toggleGrupoSelecionado = (grupoId: string) => {
    setGruposSelecionadosIds((current) =>
      current.includes(grupoId) ? current.filter((id) => id !== grupoId) : [...current, grupoId],
    );
  };

  const toggleSelecionarTodos = () => {
    const idsVisiveis = gruposFiltradosParaCotacao.map((grupo) => grupo.id);
    if (idsVisiveis.length === 0) return;

    const todosVisiveisSelecionados = idsVisiveis.every((id) => gruposSelecionadosIds.includes(id));

    if (todosVisiveisSelecionados) {
      setGruposSelecionadosIds((current) => current.filter((id) => !idsVisiveis.includes(id)));
      return;
    }

    setGruposSelecionadosIds((current) => Array.from(new Set([...current, ...idsVisiveis])));
  };

  const irParaSecaoAlertas = () => {
    document.getElementById('cotacao-alertas')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const abrirModalNovaCotacao = () => {
    if (gruposSelecionados.length === 0) return;
    setErroNovaCotacao(null);
    setNomeNovaCotacao('');
    setModalNovaCotacaoAberto(true);
  };

  const enviarDiretoParaPreVisualizacao = () => {
    if (gruposSelecionados.length === 0) return;

    const nomeCotacao = String(nomeNovaCotacao || '').trim();
    if (!nomeCotacao) {
      setErroNovaCotacao('Informe um nome para a nova cotação.');
      return;
    }

    const subgrupoDireto: CotacaoSubgrupo = {
      id: criarCotacaoSelecaoDiretaId(),
      nome: nomeCotacao,
      grupos: gruposSelecionados,
    };

    sessionStorage.setItem(COTACAO_SUBGRUPOS_STORAGE_KEY, JSON.stringify([subgrupoDireto]));
    sessionStorage.setItem(COTACAO_GRUPOS_STORAGE_KEY, JSON.stringify(gruposSelecionados));
    setModalNovaCotacaoAberto(false);
    navigate('/cotacao/pdfs', {
      state: {
        cadastrarAtuais: true,
        fluxoDireto: true,
      },
    });
  };

  const irParaEspecificacoes = () => {
    if (gruposSelecionados.length === 0) return;

    const subgrupoDireto: CotacaoSubgrupo = {
      id: criarCotacaoSelecaoDiretaId(),
      nome: 'Seleção atual',
      grupos: gruposSelecionados,
    };

    sessionStorage.setItem(COTACAO_SUBGRUPOS_STORAGE_KEY, JSON.stringify([subgrupoDireto]));
    sessionStorage.setItem(COTACAO_GRUPOS_STORAGE_KEY, JSON.stringify(gruposSelecionados));
    navigate('/cotacao/especificacoes', {
      state: {
        novosSubgrupos: [subgrupoDireto],
        subgruposSelecionados: [subgrupoDireto],
        gruposSelecionados,
      },
    });
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB]">
      <header className="bg-white border-b border-[#E5E8F0]">
        <div className="px-6 py-4 flex items-center gap-4">
          <button
            onClick={() => navigate('/app')}
            className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            Voltar
          </button>
          <div className="h-4 w-px bg-[#E5E8F0]" />
          <div>
            <h1 className="text-gray-900 text-lg font-semibold">Cotação</h1>
            <p className="text-sm text-gray-500 mt-1">
              Central para organizar cotações de materiais, comparar fornecedores e acompanhar negociações da matriz.
            </p>
          </div>
        </div>
      </header>

      <div className="p-6 space-y-6">
        <CotacaoTabsNav value="lista" />
        <section className="rounded-2xl border border-[#DCE4F5] bg-white p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#3558C8]">Fluxo principal</p>
              <h2 className="mt-1 text-lg font-semibold text-gray-900">Selecionar grupos, gerar pré-visualização e fechar na cotação final</h2>
              <p className="mt-2 text-sm text-gray-500">
                A partir daqui o caminho fica direto: marque os grupos, cadastre a nova cotação, abra a pré-visualização e depois finalize com o PDF do fornecedor.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => navigate('/cotacao/fornecedores')}
                className="rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] px-4 py-2.5 text-sm font-medium text-[#3558C8] hover:bg-[#E0E7FF] transition"
              >
                Cadastrar fornecedores
              </button>
            </div>
          </div>

        </section>

        {erro ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{erro}</div>
        ) : null}

        <section id="cotacao-alertas" className="bg-white border border-[#E5E8F0] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E8F0] flex items-center justify-between gap-3">
            <div>
              <h2 className="text-gray-900 text-base font-semibold">1. Selecione os grupos da cotação</h2>
              <p className="text-sm text-gray-500 mt-1">
                Marque os grupos desejados e use o botão principal para cadastrar a nova cotação.
              </p>
            </div>
            <div className="flex flex-col items-stretch gap-2 sm:items-end">
              <p className="text-xs text-gray-500">
                {gruposSelecionados.length > 0
                  ? `${gruposSelecionados.length} grupo(s) selecionado(s)`
                  : 'Selecione um ou mais grupos para continuar'}
              </p>
              <button
                type="button"
                onClick={abrirModalNovaCotacao}
                disabled={gruposSelecionados.length === 0}
                className="rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#3558C8] transition disabled:cursor-not-allowed disabled:bg-[#B9C4D6]"
              >
                Cadastrar nova cotação
              </button>
            </div>
          </div>

          <div className="px-6 py-4 border-b border-[#E5E8F0] bg-white">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-xl flex-1">
                <label className="block text-sm font-medium text-gray-900 mb-1">Pesquisar grupos</label>
                <input
                  type="text"
                  value={termoPesquisa}
                  onChange={(e) => setTermoPesquisa(e.target.value)}
                  placeholder="Digite o nome ou a descrição do grupo"
                  className="w-full rounded-xl border border-[#E5E8F0] bg-[#F8FAFC] px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1]"
                />
              </div>
              <p className="text-sm text-gray-500">
                {termoPesquisa.trim()
                  ? `${gruposFiltradosParaCotacao.length} grupo(s) encontrado(s) na pesquisa`
                  : `${gruposParaCotacao.length} grupo(s) disponíveis na lista`}
              </p>
            </div>
          </div>

          {loading ? (
            <div className="px-6 py-10 text-center text-sm text-gray-500">Gerando lista de cotação...</div>
          ) : gruposParaCotacao.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-gray-500">
              Nenhum grupo cadastrado foi encontrado no momento.
            </div>
          ) : gruposFiltradosParaCotacao.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-gray-500">
              Nenhum grupo corresponde à pesquisa digitada.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-[#F5F7FB]">
                  <tr>
                    <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={
                            gruposFiltradosParaCotacao.length > 0 &&
                            gruposSelecionadosVisiveis.length === gruposFiltradosParaCotacao.length
                          }
                          onChange={toggleSelecionarTodos}
                          className="h-4 w-4 rounded border-[#C7D2FE] text-[#4169E1] focus:ring-[#4169E1]/30"
                        />
                        <span>Selecionar</span>
                      </label>
                    </th>
                    <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Grupo</th>
                    <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Estoque atual</th>
                    <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Estoque mínimo</th>
                    <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F3F9]">
                  {gruposFiltradosParaCotacao.map((grupo) => {
                    const selecionado = gruposSelecionadosIds.includes(grupo.id);
                    const cotacoesDoGrupo = Array.isArray(grupoCotacaoInfo[grupo.id]) ? grupoCotacaoInfo[grupo.id] : [];
                    const cotacoesPendentes = cotacoesDoGrupo.filter((cotacao) => cotacao.status === COTACAO_PDF_BIBLIOTECA_STATUS_LABEL.pendente).length;
                    return (
                      <tr
                        key={grupo.id}
                        role="button"
                        tabIndex={0}
                        aria-pressed={selecionado}
                        onClick={() => toggleGrupoSelecionado(grupo.id)}
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter' && event.key !== ' ') return;
                          event.preventDefault();
                          toggleGrupoSelecionado(grupo.id);
                        }}
                        className={`cursor-pointer transition focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#4169E1]/30 ${
                          selecionado ? 'bg-[#F5F8FF]' : 'hover:bg-[#F8F9FC]'
                        }`}
                      >
                        <td className="px-6 py-4">
                          <input
                            type="checkbox"
                            checked={selecionado}
                            onChange={() => toggleGrupoSelecionado(grupo.id)}
                            onClick={(event) => event.stopPropagation()}
                            className="h-4 w-4 rounded border-[#C7D2FE] text-[#4169E1] focus:ring-[#4169E1]/30"
                          />
                        </td>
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
                        <td className="px-6 py-4">
                          <div className="flex flex-col items-start gap-2">
                            <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ${statusClassName[grupo.status]}`}>
                              {statusLabel[grupo.status]}
                            </span>
                            <span className="text-sm text-gray-500">
                              {cotacoesDoGrupo.length > 0
                                ? `Esse grupo tem ${cotacoesPendentes} cotaç${cotacoesPendentes === 1 ? 'ão pendente' : 'ões pendentes'}.`
                                : 'Esse grupo não tem cotações pendentes.'}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {gruposSelecionados.length > 0 ? (
          <section className="rounded-2xl border border-[#DCE4F5] bg-white p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <p className="text-sm font-semibold text-gray-900">{gruposSelecionados.length} grupo(s) pronto(s) para seguir</p>
                <p className="text-sm text-gray-500 mt-1">
                  Ao continuar, a aplicação cria ou atualiza a pré-visualização direta com os grupos selecionados.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={abrirModalNovaCotacao}
                  className="rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#3558C8] transition"
                >
                  Cadastrar nova cotação
                </button>
                <button
                  type="button"
                  onClick={irParaSecaoAlertas}
                  className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
                >
                  Revisar seleção
                </button>
              </div>
            </div>
          </section>
        ) : null}
      </div>

      <Dialog open={modalNovaCotacaoAberto} onOpenChange={setModalNovaCotacaoAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cadastrar nova cotação</DialogTitle>
            <DialogDescription>
              Informe um nome para esta cotação antes de abrir a pré-visualização.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Nome da cotação</label>
              <input
                type="text"
                value={nomeNovaCotacao}
                onChange={(e) => {
                  setNomeNovaCotacao(e.target.value);
                  if (erroNovaCotacao) setErroNovaCotacao(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    enviarDiretoParaPreVisualizacao();
                  }
                }}
                placeholder="Ex.: Cotação mensal de reposição"
                className="w-full rounded-xl border border-[#E5E8F0] bg-[#F8FAFC] px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1]"
                autoFocus
              />
            </div>

            {erroNovaCotacao ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {erroNovaCotacao}
              </div>
            ) : null}
          </div>

          <DialogFooter>
            <button
              type="button"
              onClick={() => {
                setModalNovaCotacaoAberto(false);
                setErroNovaCotacao(null);
              }}
              className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={enviarDiretoParaPreVisualizacao}
              className="rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#3558C8] transition"
            >
              Cadastrar nova cotação
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
