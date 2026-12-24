import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  ArrowLeft,
  Boxes,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  Filter,
  Info,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  Package2,
  Plus,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from '../utils/requestAuth';
import { formatarErro } from '../utils/formatarErro';
import { buscarUnidadePorSlug } from '../utils/unidadesApi';
import { EstoqueGrupo, listarConfiguracoesEstoque } from '../utils/estoqueConfiguracoesApi';
import UnidadeOperacionalShell from '../components/UnidadeOperacionalShell';

interface ItemSolicitado {
  id: string;
  produto: string;
  codigo: string;
  unidade: string;
  quantidade?: number;
  estoqueUnidade?: number;
}

const API_BASE = `https://${projectId}.supabase.co/functions/v1/server`;

const normalize = (v: string) =>
  String(v || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

export default function NovaSolicitacao() {
  const navigate = useNavigate();
  const { slug } = useParams<{ slug: string }>();
  const slugAtual = slug ?? '';

  const [search, setSearch] = useState('');
  const [filtroLetra, setFiltroLetra] = useState<string>('TODOS');
  const [filtroStatus, setFiltroStatus] = useState<'todos' | 'selecionados' | 'nao_selecionados'>('todos');
  const [modoVisualizacao, setModoVisualizacao] = useState<'grade' | 'tabela'>('grade');

  const [nomeUnidade, setNomeUnidade] = useState('Unidade');
  const [itens, setItens] = useState<ItemSolicitado[]>([]);
  const [feedback, setFeedback] = useState<{ msg: string; ok: boolean } | null>(null);
  const [enviado, setEnviado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [solicitacaoEnviadaId, setSolicitacaoEnviadaId] = useState<string | null>(null);

  const [loadingReferencia, setLoadingReferencia] = useState(true);
  const [erroReferencia, setErroReferencia] = useState<string | null>(null);
  const [gruposReferencia, setGruposReferencia] = useState<EstoqueGrupo[]>([]);

  useEffect(() => {
    if (!slugAtual) return;
    buscarUnidadePorSlug(slugAtual)
      .then((unidade) => setNomeUnidade(unidade?.nome || slugAtual))
      .catch(() => setNomeUnidade(slugAtual));
  }, [slugAtual]);

  useEffect(() => {
    let alive = true;

    const carregar = async () => {
      try {
        setLoadingReferencia(true);
        setErroReferencia(null);
        const data = await listarConfiguracoesEstoque();
        const grupos = Array.isArray(data.configuracao?.grupos) ? data.configuracao.grupos : [];
        if (!alive) return;
        setGruposReferencia(
          grupos
            .filter((grupo) => String(grupo?.nome || '').trim())
            .sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR')),
        );
      } catch (e) {
        if (!alive) return;
        setErroReferencia(formatarErro(e));
        setGruposReferencia([]);
      } finally {
        if (!alive) return;
        setLoadingReferencia(false);
      }
    };

    void carregar();
    return () => {
      alive = false;
    };
  }, []);

  // Conjunto de códigos selecionados para busca rápida O(1)
  const codigosSelecionadosSet = useMemo(() => {
    return new Set(itens.map((it) => it.codigo));
  }, [itens]);

  // Letras disponíveis calculadas a partir dos grupos
  const letrasDisponiveis = useMemo(() => {
    const set = new Set<string>();
    gruposReferencia.forEach((g) => {
      const primeiroChar = normalize(g.nome || '').charAt(0).toUpperCase();
      if (primeiroChar >= 'A' && primeiroChar <= 'Z') {
        set.add(primeiroChar);
      }
    });
    return Array.from(set).sort();
  }, [gruposReferencia]);

  // Grupos filtrados por busca, letra e status de seleção
  const itensFiltrados = useMemo(() => {
    const s = normalize(search);

    return gruposReferencia.filter((grupo) => {
      const nome = String(grupo.nome || '').trim();
      const nomeNorm = normalize(nome);
      const codigo = `grupo:${String(grupo.id || '').trim()}`;
      const estaSelecionado = codigosSelecionadosSet.has(codigo);

      // Filtro de texto
      if (s && !nomeNorm.includes(s)) return false;

      // Filtro de letra
      if (filtroLetra !== 'TODOS') {
        const primeiroChar = nomeNorm.charAt(0).toUpperCase();
        if (primeiroChar !== filtroLetra) return false;
      }

      // Filtro de status
      if (filtroStatus === 'selecionados' && !estaSelecionado) return false;
      if (filtroStatus === 'nao_selecionados' && estaSelecionado) return false;

      return true;
    });
  }, [gruposReferencia, search, filtroLetra, filtroStatus, codigosSelecionadosSet]);

  const totalGrupos = gruposReferencia.length;
  const totalSelecionados = itens.length;
  const percentualSelecionado = Math.round((totalSelecionados / (totalGrupos || 1)) * 100);

  // Toggle de seleção de grupo ao clicar no card/linha
  const toggleGrupo = (grupo: EstoqueGrupo) => {
    const codigo = `grupo:${String(grupo.id || '').trim()}`;
    const nome = String(grupo.nome || '').trim();
    if (!codigo || !nome) return;

    const jaExiste = itens.find((item) => item.codigo === codigo);
    if (jaExiste) {
      setItens((prev) => prev.filter((item) => item.codigo !== codigo));
      setFeedback({ msg: `${nome} removido da solicitação`, ok: true });
    } else {
      setItens((prev) => [
        ...prev,
        {
          id: Date.now().toString() + Math.random().toString(36).substring(2, 6),
          produto: nome,
          codigo,
          unidade: 'Grupo',
          quantidade: undefined,
        },
      ]);
      setFeedback({ msg: `${nome} adicionado à solicitação`, ok: true });
    }
    setTimeout(() => setFeedback(null), 2500);
  };

  const selecionarTodosFiltrados = () => {
    const novosItens = [...itens];
    let adicionados = 0;

    itensFiltrados.forEach((grupo) => {
      const codigo = `grupo:${String(grupo.id || '').trim()}`;
      const nome = String(grupo.nome || '').trim();
      if (!codigo || !nome) return;

      if (!novosItens.some((item) => item.codigo === codigo)) {
        novosItens.push({
          id: Date.now().toString() + Math.random().toString(36).substring(2, 6),
          produto: nome,
          codigo,
          unidade: 'Grupo',
          quantidade: undefined,
        });
        adicionados++;
      }
    });

    setItens(novosItens);
    setFeedback({
      msg: adicionados > 0 ? `${adicionados} grupo(s) adicionado(s)` : 'Todos os grupos filtrados já estão selecionados',
      ok: true,
    });
    setTimeout(() => setFeedback(null), 2500);
  };

  const limparSelecao = () => {
    if (itens.length === 0) return;
    setItens([]);
    setFeedback({ msg: 'Seleção limpa com sucesso', ok: true });
    setTimeout(() => setFeedback(null), 2500);
  };

  const handleRemover = (id: string) => {
    setItens((prev) => prev.filter((item) => item.id !== id));
  };

  const handleQuantidadeChange = (id: string, valorRaw: string) => {
    if (valorRaw.trim() === '') {
      setItens((prev) =>
        prev.map((item) => (item.id === id ? { ...item, quantidade: undefined } : item))
      );
      return;
    }
    const valor = Number(valorRaw);
    const quantidade = Number.isFinite(valor) && valor >= 0 ? Math.floor(valor) : 0;
    setItens((prev) =>
      prev.map((item) => (item.id === id ? { ...item, quantidade } : item))
    );
  };

  const handleEstoqueUnidadeChange = (id: string, valorRaw: string) => {
    if (valorRaw.trim() === '') {
      setItens((prev) =>
        prev.map((item) => (item.id === id ? { ...item, estoqueUnidade: undefined } : item))
      );
      return;
    }
    const valor = Number(valorRaw);
    const estoqueUnidade = Number.isFinite(valor) && valor >= 0 ? Math.floor(valor) : 0;
    setItens((prev) =>
      prev.map((item) => (item.id === id ? { ...item, estoqueUnidade } : item))
    );
  };

  const handleEnviar = async () => {
    if (itens.length === 0) {
      setFeedback({ msg: 'Selecione pelo menos um grupo para a solicitação', ok: false });
      return;
    }

    const itensSemEstoque = itens.filter(
      (item) =>
        item.estoqueUnidade === undefined ||
        item.estoqueUnidade === null ||
        !Number.isFinite(item.estoqueUnidade)
    );
    if (itensSemEstoque.length > 0) {
      setFeedback({
        msg: 'Informe a quantidade em estoque de todos os grupos para finalizar a solicitação.',
        ok: false,
      });
      setTimeout(() => setFeedback(null), 4000);
      return;
    }

    const itensSemQuantidade = itens.filter(
      (item) =>
        item.quantidade === undefined ||
        item.quantidade === null ||
        !Number.isFinite(item.quantidade) ||
        item.quantidade <= 0
    );
    if (itensSemQuantidade.length > 0) {
      setFeedback({
        msg: 'Informe a quantidade solicitada (maior que zero) de todos os grupos para finalizar a solicitação.',
        ok: false,
      });
      setTimeout(() => setFeedback(null), 4000);
      return;
    }

    try {
      setEnviando(true);
      if (!slugAtual) throw new Error('Unidade inválida');

      const res = await fetch(`${API_BASE}/solicitacoes/${slugAtual}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${publicAnonKey}`,
          ...buildAuthHeaders(),
        },
        body: JSON.stringify({ unidadeNome: nomeUnidade, itens }),
      });

      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(d?.error || `HTTP ${res.status}`);
      }

      setSolicitacaoEnviadaId(d?.id || null);
      setEnviado(true);
    } catch (err) {
      setFeedback({ msg: `Erro ao enviar solicitação: ${formatarErro(err)}`, ok: false });
      setTimeout(() => setFeedback(null), 4000);
    } finally {
      setEnviando(false);
    }
  };

  // Tela de Sucesso
  if (enviado) {
    const conteudoSucesso = (
      <div className="max-w-2xl mx-auto py-12 px-4 sm:px-6">
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden text-center p-8 sm:p-12 transition-all">
          <div className="relative mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-400 text-white shadow-lg shadow-emerald-500/25">
            <CheckCircle2 className="h-10 w-10 animate-scale-in" />
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 mb-3">
            <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
            Solicitação Registrada com Sucesso
          </span>

          <h2 className="text-2xl font-bold text-slate-900 tracking-tight sm:text-3xl">
            Pedido Enviado para a Matriz!
          </h2>

          <p className="mt-2 text-sm text-slate-500 max-w-md mx-auto">
            A unidade <strong className="text-slate-700">{nomeUnidade}</strong> solicitou{' '}
            <strong className="text-indigo-600">{itens.length} {itens.length === 1 ? 'grupo' : 'grupos'}</strong>. A equipe da matriz receberá o pedido para separação e envio.
          </p>

          {/* Resumo compacto dos itens enviados */}
          <div className="mt-6 rounded-2xl border border-slate-100 bg-slate-50/70 p-4 text-left max-h-52 overflow-y-auto">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 flex items-center justify-between">
              <span>Grupos Solicitados ({itens.length})</span>
              {solicitacaoEnviadaId && (
                <span className="text-[11px] font-mono text-slate-400">ID: {solicitacaoEnviadaId.slice(0, 8)}</span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {itens.map((it) => (
                <span
                  key={it.id}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-white border border-slate-200 text-slate-700 shadow-2xs"
                >
                  <Package2 className="w-3 h-3 text-indigo-500" />
                  {it.produto} ({it.quantidade}x)
                </span>
              ))}
            </div>
          </div>

          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              onClick={() => {
                setEnviado(false);
                setItens([]);
                setSearch('');
                setFiltroLetra('TODOS');
                setFiltroStatus('todos');
              }}
              className="w-full sm:w-auto px-6 py-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm transition active:scale-95 cursor-pointer shadow-xs"
            >
              Fazer Nova Solicitação
            </button>
            <button
              onClick={() => (slugAtual ? navigate(`/historico-unidade/${slugAtual}`) : navigate('/app'))}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-semibold text-sm transition active:scale-95 cursor-pointer shadow-xs"
            >
              Ver Histórico de Pedidos
            </button>
            <button
              onClick={() => (slugAtual ? navigate(`/dashboard-unidade/${slugAtual}`) : navigate('/app'))}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white font-semibold text-sm transition active:scale-95 cursor-pointer shadow-md shadow-indigo-600/20"
            >
              Voltar ao Dashboard
            </button>
          </div>
        </div>
      </div>
    );

    if (slugAtual) {
      return (
        <UnidadeOperacionalShell
          slug={slugAtual}
          active="nova-solicitacao"
          title="Nova Solicitação de Materiais"
          subtitle="Solicitação confirmada"
          unidadeNome={nomeUnidade}
        >
          {conteudoSucesso}
        </UnidadeOperacionalShell>
      );
    }

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        {conteudoSucesso}
      </div>
    );
  }

  // Conteúdo principal da página
  const conteudoPrincipal = (
    <div className="w-full max-w-[1750px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Toast / Banner de Feedback */}
      {feedback && (
        <div
          className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 px-5 py-3.5 rounded-2xl shadow-xl backdrop-blur-md text-sm font-semibold transition-all animate-slide-up border ${
            feedback.ok
              ? 'bg-emerald-950/90 text-emerald-200 border-emerald-700/50 shadow-emerald-950/20'
              : 'bg-rose-950/90 text-rose-200 border-rose-700/50 shadow-rose-950/20'
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <X className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* Hero Banner Executivo com Indicadores */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-blue-950 text-white p-6 sm:p-8 shadow-xl border border-slate-800">
        <div className="absolute top-0 right-0 -mt-12 -mr-12 w-96 h-96 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/3 -mb-12 w-80 h-80 rounded-full bg-blue-500/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-500/20 text-indigo-200 border border-indigo-400/30 backdrop-blur-md">
              <Boxes className="w-3.5 h-3.5 text-indigo-400" />
              Catálogo de Grupos da Matriz
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Solicitação de Grupos de Materiais
            </h1>
          </div>

          {/* Estatísticas Rápidas do Pedido */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
            <div className="flex-1 sm:flex-initial bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl px-5 py-3.5 min-w-[140px]">
              <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold block">
                Grupos no Catálogo
              </span>
              <span className="text-2xl font-black text-white mt-0.5 block">
                {totalGrupos}
              </span>
            </div>

            <div className="flex-1 sm:flex-initial bg-indigo-500/20 backdrop-blur-md border border-indigo-400/30 rounded-2xl px-5 py-3.5 min-w-[150px]">
              <span className="text-[11px] uppercase tracking-wider text-indigo-300 font-bold block">
                Selecionados
              </span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-black text-indigo-200">
                  {totalSelecionados}
                </span>
                <span className="text-xs text-indigo-300 font-medium">
                  ({percentualSelecionado}%)
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Barra de Progresso Visual */}
        <div className="mt-6 pt-5 border-t border-white/10 flex items-center justify-between gap-4">
          <div className="flex-1 bg-white/10 h-2 rounded-full overflow-hidden">
            <div
              className="bg-gradient-to-r from-indigo-400 to-blue-400 h-full rounded-full transition-all duration-300"
              style={{ width: `${Math.min(100, percentualSelecionado)}%` }}
            />
          </div>
          <span className="text-xs font-semibold text-slate-300 shrink-0">
            {totalSelecionados === 0
              ? 'Nenhum grupo adicionado'
              : `${totalSelecionados} de ${totalGrupos} adicionado(s)`}
          </span>
        </div>
      </div>

      {/* Grid Principal: Área de Seleção (Maximizada) + Painel Lateral Sticky */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_390px] 2xl:grid-cols-[1fr_420px] gap-6 items-start">
        {/* COLUNA ESQUERDA: CATÁLOGO DE GRUPOS */}
        <div className="space-y-4 min-w-0">
          {/* Barra de Ferramentas: Busca, Visualização e Ações em Massa */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
              {/* Campo de Pesquisa Amplo */}
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Pesquisar grupos por nome (ex: Sangue, Urina, Curativo, EPI)..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-800 placeholder-slate-400 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
                {search && (
                  <button
                    onClick={() => setSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-md hover:bg-slate-200/60 transition"
                    title="Limpar busca"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Botões de Ações e Visualização */}
              <div className="flex items-center gap-2 self-end md:self-auto">
                {/* Alternador de Modo de Visualização */}
                <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
                  <button
                    onClick={() => setModoVisualizacao('grade')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      modoVisualizacao === 'grade'
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                    title="Visualização em Grade de Cards"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Cards</span>
                  </button>
                  <button
                    onClick={() => setModoVisualizacao('tabela')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      modoVisualizacao === 'tabela'
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                    title="Visualização em Tabela Compacta"
                  >
                    <List className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Tabela</span>
                  </button>
                </div>

                {/* Selecionar todos os visíveis */}
                <button
                  onClick={selecionarTodosFiltrados}
                  disabled={itensFiltrados.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 text-slate-700 text-xs font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-2xs"
                  title="Adicionar todos os grupos exibidos nesta lista"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Selecionar Todos</span>
                </button>

                {/* Limpar tudo */}
                {itens.length > 0 && (
                  <button
                    onClick={limparSelecao}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition cursor-pointer"
                    title="Limpar todos os grupos adicionados"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Limpar</span>
                  </button>
                )}
              </div>
            </div>

            {/* Filtros de Status (Tabs) */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => setFiltroStatus('todos')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    filtroStatus === 'todos'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Todos ({totalGrupos})
                </button>
                <button
                  onClick={() => setFiltroStatus('selecionados')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    filtroStatus === 'selecionados'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Selecionados ({totalSelecionados})
                </button>
                <button
                  onClick={() => setFiltroStatus('nao_selecionados')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    filtroStatus === 'nao_selecionados'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Não Selecionados ({Math.max(0, totalGrupos - totalSelecionados)})
                </button>
              </div>

              <div className="text-xs font-medium text-slate-500">
                Mostrando <strong className="text-slate-800">{itensFiltrados.length}</strong> de {totalGrupos} grupos
              </div>
            </div>

            {/* Barra Alfabética Rápida A-Z */}
            {letrasDisponiveis.length > 1 && (
              <div className="pt-2 border-t border-slate-100 flex items-center gap-1 overflow-x-auto pb-1 scrollbar-thin">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1 shrink-0">
                  Inicial:
                </span>
                <button
                  onClick={() => setFiltroLetra('TODOS')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition shrink-0 cursor-pointer ${
                    filtroLetra === 'TODOS'
                      ? 'bg-slate-800 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  TODAS
                </button>
                {letrasDisponiveis.map((letra) => (
                  <button
                    key={letra}
                    onClick={() => setFiltroLetra(filtroLetra === letra ? 'TODOS' : letra)}
                    className={`w-7 h-7 flex items-center justify-center rounded-md text-xs font-bold transition shrink-0 cursor-pointer ${
                      filtroLetra === letra
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-indigo-50 hover:text-indigo-600'
                    }`}
                  >
                    {letra}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* LISTAGEM DE GRUPOS */}
          {loadingReferencia ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center shadow-xs">
              <Loader2 className="w-8 h-8 text-indigo-600 animate-spin mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-700">Carregando grupos disponíveis...</p>
              <p className="text-xs text-slate-400 mt-1">Sincronizando catálogo de estoque da matriz</p>
            </div>
          ) : erroReferencia ? (
            <div className="bg-rose-50 rounded-2xl border border-rose-200 p-8 text-center text-rose-800">
              <p className="font-semibold text-sm">Erro ao carregar os grupos de estoque</p>
              <p className="text-xs mt-1 text-rose-600">{erroReferencia}</p>
            </div>
          ) : itensFiltrados.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-14 text-center shadow-xs">
              <div className="w-14 h-14 bg-indigo-50 rounded-2xl flex items-center justify-center mx-auto mb-3 text-indigo-500">
                <Search className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-slate-800">Nenhum grupo encontrado</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Não encontramos nenhum grupo com os critérios aplicados. Tente remover os filtros ou buscar por outro termo.
              </p>
              {(search || filtroLetra !== 'TODOS' || filtroStatus !== 'todos') && (
                <button
                  onClick={() => {
                    setSearch('');
                    setFiltroLetra('TODOS');
                    setFiltroStatus('todos');
                  }}
                  className="mt-4 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition"
                >
                  Limpar Todos os Filtros
                </button>
              )}
            </div>
          ) : modoVisualizacao === 'grade' ? (
            /* MODO GRADE DE CARDS (Maximizada & Ampla) */
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 gap-3.5">
              {itensFiltrados.map((grupo) => {
                const codigo = `grupo:${String(grupo.id || '').trim()}`;
                const jaSelecionado = codigosSelecionadosSet.has(codigo);

                return (
                  <div
                    key={grupo.id}
                    onClick={() => toggleGrupo(grupo)}
                    className={`group relative rounded-2xl p-4 transition-all duration-200 cursor-pointer select-none flex flex-col justify-between border ${
                      jaSelecionado
                        ? 'bg-gradient-to-br from-indigo-50/90 via-blue-50/60 to-white border-indigo-500 ring-2 ring-indigo-500/25 shadow-md shadow-indigo-500/10'
                        : 'bg-white hover:bg-slate-50/80 border-slate-200 hover:border-indigo-300 hover:shadow-md'
                    }`}
                  >
                    <div>
                      {/* Topo do Card */}
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center transition ${
                            jaSelecionado
                              ? 'bg-indigo-600 text-white shadow-xs'
                              : 'bg-slate-100 text-slate-500 group-hover:bg-indigo-100 group-hover:text-indigo-600'
                          }`}
                        >
                          <Package2 className="w-5 h-5" />
                        </div>

                        {/* Indicador visual de Seleção */}
                        <div
                          className={`flex items-center justify-center w-7 h-7 rounded-xl border transition ${
                            jaSelecionado
                              ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                              : 'border-slate-300 bg-white text-transparent group-hover:border-indigo-400 group-hover:text-indigo-400'
                          }`}
                        >
                          <Check className="w-4 h-4 stroke-[3]" />
                        </div>
                      </div>

                      {/* Nome do Grupo */}
                      <h3
                        className={`text-sm font-bold leading-snug tracking-tight transition line-clamp-2 ${
                          jaSelecionado ? 'text-indigo-950 font-extrabold' : 'text-slate-800 group-hover:text-indigo-600'
                        }`}
                        title={grupo.nome}
                      >
                        {grupo.nome}
                      </h3>
                    </div>

                    {/* Rodapé do Card */}
                    <div className="mt-4 pt-3 border-t border-slate-100/80 flex items-center justify-between text-xs">
                      <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                        Kit / Grupo
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 font-bold text-xs transition ${
                          jaSelecionado ? 'text-indigo-600 font-extrabold' : 'text-slate-500 group-hover:text-indigo-600'
                        }`}
                      >
                        {jaSelecionado ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            Adicionado
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" />
                            Adicionar
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* MODO TABELA AMPLA */
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-3.5 w-12 text-center">Status</th>
                      <th className="px-5 py-3.5">Nome do Grupo</th>
                      <th className="px-5 py-3.5 w-32">Tipo</th>
                      <th className="px-5 py-3.5 w-36 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {itensFiltrados.map((grupo) => {
                      const codigo = `grupo:${String(grupo.id || '').trim()}`;
                      const jaSelecionado = codigosSelecionadosSet.has(codigo);

                      return (
                        <tr
                          key={grupo.id}
                          onClick={() => toggleGrupo(grupo)}
                          className={`transition cursor-pointer select-none ${
                            jaSelecionado
                              ? 'bg-indigo-50/70 hover:bg-indigo-50 font-medium'
                              : 'hover:bg-slate-50/90'
                          }`}
                        >
                          <td className="px-5 py-3.5 text-center">
                            <div
                              className={`mx-auto flex items-center justify-center w-5 h-5 rounded-md border transition ${
                                jaSelecionado
                                  ? 'bg-indigo-600 border-indigo-600 text-white'
                                  : 'border-slate-300 bg-white text-transparent'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-slate-900 font-semibold">
                            {grupo.nome}
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-500 font-medium">
                            <span className="inline-flex px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                              Kit / Grupo
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleGrupo(grupo);
                              }}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                                jaSelecionado
                                  ? 'bg-indigo-100 text-indigo-700 hover:bg-indigo-200'
                                  : 'border border-slate-200 bg-white hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-300 text-slate-700'
                              }`}
                            >
                              {jaSelecionado ? (
                                <>
                                  <Check className="w-3 h-3" />
                                  Selecionado
                                </>
                              ) : (
                                <>
                                  <Plus className="w-3 h-3" />
                                  Adicionar
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* COLUNA DIREITA: RESUMO DA SOLICITAÇÃO (STICKY) */}
        <div className="w-full xl:sticky xl:top-6 space-y-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden">
            {/* Header do Painel */}
            <div className="p-5 bg-gradient-to-r from-slate-900 to-indigo-950 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center text-white backdrop-blur-xs">
                  <Layers className="w-5 h-5 text-indigo-300" />
                </div>
                <div>
                  <h2 className="text-base font-bold leading-tight">Grupos da Solicitação</h2>
                  <p className="text-xs text-indigo-200">{nomeUnidade}</p>
                </div>
              </div>

              <span className="inline-flex items-center justify-center min-w-[28px] h-7 px-2.5 rounded-full bg-indigo-500/30 border border-indigo-400/30 text-xs font-bold text-white">
                {itens.length}
              </span>
            </div>

            {/* Lista dos Grupos Adicionados */}
            <div className="p-4 sm:p-5 space-y-3">
              {itens.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-3">
                  <div className="w-14 h-14 bg-indigo-50 rounded-2xl flex items-center justify-center mx-auto text-indigo-500">
                    <Boxes className="w-7 h-7" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-800">Nenhum grupo adicionado</p>
                    <p className="text-xs text-slate-400 mt-1 max-w-[240px] mx-auto">
                      Clique nos cards de grupo ao lado para montar a solicitação da sua unidade.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between text-xs text-slate-500 pb-2 border-b border-slate-100">
                    <span className="font-semibold">Itens selecionados</span>
                    <button
                      onClick={limparSelecao}
                      className="text-rose-500 hover:text-rose-700 font-medium transition cursor-pointer"
                    >
                      Remover todos
                    </button>
                  </div>

                  <div className="max-h-[380px] overflow-y-auto space-y-2 pr-1 scrollbar-thin">
                    {itens.map((item, idx) => (
                      <div
                        key={item.id}
                        className="group flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 hover:bg-indigo-50/50 border border-slate-200/80 transition"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-white border border-slate-200 text-slate-500 text-xs font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-800 truncate" title={item.produto}>
                              {item.produto}
                            </p>
                            <span className="text-[10px] text-slate-400 uppercase font-semibold">
                              Kit Personalizado
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="flex flex-col items-center">
                            <span className="text-[9px] font-semibold text-slate-400 uppercase leading-none mb-0.5">
                              Estoque <span className="text-rose-500">*</span>
                            </span>
                            <input
                              type="number"
                              min={0}
                              required
                              value={item.estoqueUnidade ?? ''}
                              onChange={(e) => handleEstoqueUnidadeChange(item.id, e.target.value)}
                              placeholder="0"
                              title="Quantidade atual em estoque na unidade (obrigatório)"
                              aria-label={`Estoque na unidade de ${item.produto}`}
                              className={`w-14 h-7 px-1.5 rounded-lg border bg-white text-center text-xs font-semibold text-slate-700 placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 ${
                                item.estoqueUnidade === undefined ? 'border-amber-300' : 'border-slate-200'
                              }`}
                            />
                          </div>
                          <div className="flex flex-col items-center">
                            <span className="text-[9px] font-semibold text-slate-400 uppercase leading-none mb-0.5">
                              Solicitado <span className="text-rose-500">*</span>
                            </span>
                            <input
                              type="number"
                              min={1}
                              required
                              value={item.quantidade ?? ''}
                              onChange={(e) => handleQuantidadeChange(item.id, e.target.value)}
                              placeholder="0"
                              title="Quantidade solicitada à matriz (obrigatório)"
                              aria-label={`Quantidade de ${item.produto}`}
                              className={`w-14 h-7 px-1.5 rounded-lg border bg-white text-center text-xs font-bold text-slate-800 placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 ${
                                item.quantidade === undefined || item.quantidade <= 0
                                  ? 'border-amber-300'
                                  : 'border-slate-200'
                              }`}
                            />
                          </div>
                          <button
                            onClick={() => handleRemover(item.id)}
                            className="w-7 h-7 mt-3 flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer shrink-0"
                            title="Remover grupo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Rodapé e Botão de Ação */}
            <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Total de Grupos Solicitados:</span>
                <span className="text-sm font-black text-slate-900">{itens.length}</span>
              </div>

              <button
                onClick={handleEnviar}
                disabled={enviando || itens.length === 0}
                className={`w-full py-3.5 px-5 rounded-2xl text-sm font-bold transition flex items-center justify-center gap-2 shadow-md cursor-pointer ${
                  enviando || itens.length === 0
                    ? 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed shadow-none'
                    : 'bg-gradient-to-r from-indigo-600 via-indigo-700 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white shadow-indigo-600/25 active:scale-98'
                }`}
              >
                {enviando ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Enviando Solicitação...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    {itens.length === 0
                      ? 'Adicione grupos para finalizar'
                      : `Finalizar Solicitação (${itens.length} ${itens.length === 1 ? 'grupo' : 'grupos'})`}
                  </>
                )}
              </button>

              <p className="text-[11px] text-center text-slate-400 leading-tight">
                Após o envio, a equipe de logística da matriz iniciará a separação dos materiais.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  // Se a rota possuir slug, renderiza dentro do UnidadeOperacionalShell
  if (slugAtual) {
    return (
      <UnidadeOperacionalShell
        slug={slugAtual}
        active="nova-solicitacao"
        title="Nova Solicitação de Materiais"
        subtitle="Escolha os grupos personalizados da matriz"
        unidadeNome={nomeUnidade}
      >
        {conteudoPrincipal}
      </UnidadeOperacionalShell>
    );
  }

  // Fallback quando não há slug (acesso direto legado)
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 shadow-2xs">
        <div className="max-w-[1750px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/app')}
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition px-3 py-2 rounded-xl hover:bg-slate-100"
            >
              <ArrowLeft className="w-4 h-4" />
              Voltar ao Início
            </button>
            <div className="h-4 w-px bg-slate-200" />
            <div>
              <h1 className="text-base font-bold text-slate-900 leading-tight">Solicitações de Materiais</h1>
              <p className="text-xs text-slate-400">{nomeUnidade}</p>
            </div>
          </div>
        </div>
      </header>
      {conteudoPrincipal}
    </div>
  );
}
