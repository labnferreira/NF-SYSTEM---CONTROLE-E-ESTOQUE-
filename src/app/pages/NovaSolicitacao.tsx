import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from '../utils/requestAuth';
import { formatarErro } from '../utils/formatarErro';
import { buscarUnidadePorSlug } from '../utils/unidadesApi';
import { EstoqueGrupo, listarConfiguracoesEstoque } from '../utils/estoqueConfiguracoesApi';

interface ItemSolicitado {
  id: string;
  produto: string;
  codigo: string;
  unidade: string;
  quantidade: number;
}

const API_BASE = `https://${projectId}.supabase.co/functions/v1/make-server-6f68749b`;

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
  const [nomeUnidade, setNomeUnidade] = useState('Unidade');
  const [itens, setItens] = useState<ItemSolicitado[]>([]);
  const [feedback, setFeedback] = useState<{ msg: string; ok: boolean } | null>(null);
  const [enviado, setEnviado] = useState(false);
  const [enviando, setEnviando] = useState(false);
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

  const itensFiltrados = useMemo(() => {
    const s = normalize(search);
    return gruposReferencia.filter((grupo) => {
      const nome = String(grupo.nome || '').trim();
      return !s || normalize(nome).includes(s);
    });
  }, [gruposReferencia, search]);

  const gruposEmColunas = useMemo(() => {
    const totalColunas = 3;
    const porColuna = Math.max(1, Math.ceil(itensFiltrados.length / totalColunas));
    return Array.from({ length: totalColunas }, (_, index) =>
      itensFiltrados.slice(index * porColuna, (index + 1) * porColuna),
    ).filter((coluna) => coluna.length > 0);
  }, [itensFiltrados]);

  const adicionarAoCarrinho = (grupo: EstoqueGrupo) => {
    const codigo = `grupo:${String(grupo.id || '').trim()}`;
    const nome = String(grupo.nome || '').trim();
    if (!codigo || !nome) return;

    const jaExiste = itens.find(item => item.codigo === codigo);
    if (jaExiste) {
      setFeedback({ msg: `${nome} já foi selecionado`, ok: false });
      setTimeout(() => setFeedback(null), 2500);
      return;
    }
    setItens([...itens, {
      id: Date.now().toString(),
      produto: nome,
      codigo,
      unidade: 'Grupo',
      quantidade: 1,
    }]);
    setFeedback({ msg: `${nome} adicionado`, ok: true });
    setTimeout(() => setFeedback(null), 2500);
  };

  const handleRemover = (id: string) => {
    setItens(itens.filter(item => item.id !== id));
  };

  const handleEnviar = async () => {
    if (itens.length === 0) {
      setFeedback({ msg: 'Adicione pelo menos um item à solicitação', ok: false });
      return;
    }

    try {
      setEnviando(true);
      if (!slugAtual) throw new Error('Unidade inválida');

      const res = await fetch(`${API_BASE}/solicitacoes/${slugAtual}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${publicAnonKey}`, ...buildAuthHeaders() },
        body: JSON.stringify({ unidadeNome: nomeUnidade, itens }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || `HTTP ${res.status}`);
      }

      setEnviado(true);
    } catch (err) {
      setFeedback({ msg: `Erro ao enviar: ${formatarErro(err)}`, ok: false });
      setTimeout(() => setFeedback(null), 4000);
    } finally {
      setEnviando(false);
    }
  };

  if (enviado) {
    return (
      <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border border-[#E5E8F0] p-10 text-center max-w-md w-full shadow-sm">
          <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="text-gray-900 mb-1">Solicitação enviada!</h2>
          <p className="text-sm text-gray-400 mb-6">{itens.length} {itens.length === 1 ? 'item solicitado' : 'itens solicitados'} — aguarde a separação pela matriz.</p>
          <button
            onClick={() => (slugAtual ? navigate(`/dashboard-unidade/${slugAtual}`) : navigate('/app'))}
            className="w-full py-3 bg-[#4169E1] hover:bg-[#3558C8] text-white rounded-xl font-medium transition"
          >
            Voltar ao dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F7FB]">
      {/* Header */}
      <header className="bg-white border-b border-[#E5E8F0]">
        <div className="px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              onClick={() => (slugAtual ? navigate(`/dashboard-unidade/${slugAtual}`) : navigate('/app'))}
              className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              Voltar
            </button>
            <div className="h-4 w-px bg-[#E5E8F0]" />
            <div>
              <h1 className="text-gray-900">Solicitações</h1>
              <p className="text-xs text-gray-400">{nomeUnidade} — Selecione os grupos personalizados da matriz para montar o pedido</p>
            </div>
          </div>
        </div>
      </header>

      <div className="p-6 max-w-5xl mx-auto">
        <div className="mb-6 rounded-2xl border border-[#C7D2FE] bg-[#EEF2FF] px-5 py-4">
          <h2 className="text-sm font-semibold text-[#3558C8]">Como solicitar materiais</h2>
          <p className="mt-1 text-sm text-[#3558C8]">
            Selecione os grupos personalizados que a sua unidade precisa e envie a solicitação para a matriz.
            A separação dos itens será feita depois pela equipe responsável.
          </p>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[1.2fr_0.8fr] gap-6 mb-5 items-start">
          <div className="bg-white rounded-2xl border border-[#E5E8F0] shadow-sm overflow-hidden">
            <div className="p-4 border-b border-[#E5E8F0] space-y-3">
              <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
                <div className="relative w-full md:w-96">
                  <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                  <input
                    type="text"
                    placeholder="Buscar grupo personalizado..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 bg-[#F5F7FB] border border-[#E5E8F0] rounded-xl text-sm focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                  />
                </div>

                <div className="w-full md:w-auto rounded-xl border border-[#E5E8F0] bg-[#F8FAFC] px-4 py-2.5 text-sm text-gray-600">
                  {gruposReferencia.length} {gruposReferencia.length === 1 ? 'grupo disponível' : 'grupos disponíveis'}
                </div>
              </div>
            </div>

            {feedback && (
              <div className={`px-4 py-3 border-b border-[#E5E8F0] text-sm font-medium flex items-center gap-2 ${
                feedback.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'
              }`}>
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  {feedback.ok
                    ? <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    : <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />}
                </svg>
                {feedback.msg}
              </div>
            )}

            {loadingReferencia ? (
              <div className="px-6 py-10 text-center text-sm text-gray-500">Carregando grupos personalizados...</div>
            ) : erroReferencia ? (
              <div className="px-6 py-10 text-center text-sm text-red-600">Erro ao carregar: {erroReferencia}</div>
            ) : itensFiltrados.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-gray-500">Nenhum grupo encontrado</div>
            ) : (
              <div className="p-4 md:p-5 bg-[#F8FAFC]">
                <div className="mb-4 rounded-xl bg-[#8CB3E8] px-4 py-2 text-center text-sm font-semibold tracking-wide text-white">
                  SOLICITAR MATERIAIS
                </div>
                <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
                  {gruposEmColunas.map((coluna, colunaIndex) => (
                    <div key={colunaIndex} className="overflow-hidden rounded-xl border border-[#C9D5EA] bg-white">
                      <table className="w-full table-fixed text-left">
                        <thead className="bg-[#DDE8F8] text-[10px] font-semibold uppercase text-[#3558C8]">
                          <tr>
                            <th className="px-4 py-2.5 w-[60%] border-b border-r border-[#C9D5EA]">Material</th>
                            <th className="px-4 py-2.5 w-[40%] border-b border-[#C9D5EA] text-center whitespace-nowrap">Pedir</th>
                          </tr>
                        </thead>
                        <tbody>
                          {coluna.map((grupo) => {
                            const codigo = `grupo:${String(grupo.id || '').trim()}`;
                            const itemSelecionado = itens.find((item) => item.codigo === codigo) || null;
                            const jaSelecionado = Boolean(itemSelecionado);
                            return (
                              <tr key={grupo.id} className="odd:bg-white even:bg-[#FAFBFE]">
                                <td className="px-4 py-3 border-b border-r border-[#E3E8F2] align-top">
                                  <div className="text-xs font-medium text-[#1D2939] leading-5">{grupo.nome}</div>
                                </td>
                                <td className="px-4 py-3 border-b border-[#E3E8F2] text-center">
                                  <button
                                    onClick={() => adicionarAoCarrinho(grupo)}
                                    disabled={jaSelecionado}
                                    className={`inline-flex h-7 w-7 items-center justify-center rounded-md border text-xs transition ${
                                      jaSelecionado
                                        ? 'border-[#3558C8] bg-[#EEF2FF] text-[#3558C8] cursor-not-allowed'
                                        : 'border-[#C9D5EA] bg-white text-gray-500 hover:border-[#3558C8] hover:text-[#3558C8]'
                                    }`}
                                    title={jaSelecionado ? 'Já adicionado' : 'Adicionar grupo'}
                                  >
                                    {jaSelecionado ? 'X' : '+'}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-[#E5E8F0]">
            <div className="px-6 py-4 border-b border-[#E5E8F0] flex items-center justify-between">
              <h2 className="text-gray-800">Grupos da Solicitação ({itens.length})</h2>
              {itens.length > 0 && (
                <button
                  onClick={() => setItens([])}
                  className="text-red-400 hover:text-red-600 text-sm font-medium transition"
                >
                  Limpar todos
                </button>
              )}
            </div>

            {itens.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <div className="w-14 h-14 bg-[#EEF2FF] rounded-xl mx-auto mb-3 flex items-center justify-center">
                  <svg className="w-7 h-7 text-[#4169E1]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                  </svg>
                </div>
                <p className="text-gray-500 font-medium">Nenhum grupo adicionado ainda</p>
                <p className="text-gray-400 text-sm mt-1">Use a lista ao lado para adicionar grupos personalizados</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-[#F5F7FB]">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Grupo</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Tipo</th>
                      <th className="px-6 py-3 text-center text-xs font-medium text-gray-400 uppercase">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F3F9]">
                    {itens.map((item) => (
                      <tr key={item.id} className="hover:bg-[#F5F7FB] transition">
                        <td className="px-6 py-4">
                          <div className="text-sm font-medium text-gray-900">{item.produto}</div>
                        </td>
                        <td className="px-6 py-4 text-sm font-mono text-gray-400">{item.unidade}</td>
                        <td className="px-6 py-4 text-center">
                          <button
                            onClick={() => handleRemover(item.id)}
                            className="text-red-400 hover:text-red-600 transition"
                            title="Remover"
                          >
                            <svg className="w-4 h-4 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="border-t border-[#E5E8F0] px-6 py-4 bg-[#FCFDFF]">
              <p className="text-xs text-gray-500 mb-3">
                Ao finalizar, esta solicitação será enviada para a matriz vinculada a esta unidade.
              </p>
              <button
                onClick={handleEnviar}
                disabled={enviando || itens.length === 0}
                className={`w-full py-3.5 rounded-xl text-sm font-medium transition flex items-center justify-center gap-2 ${
                  enviando || itens.length === 0
                    ? 'bg-[#E5E8F0] text-gray-400 cursor-not-allowed'
                    : 'bg-[#4169E1] hover:bg-[#3558C8] text-white shadow-sm'
                }`}
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                {enviando
                  ? 'Finalizando...'
                  : itens.length === 0
                    ? 'Adicione grupos para finalizar'
                    : `Finalizar Solicitação (${itens.length} ${itens.length === 1 ? 'item' : 'itens'})`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
