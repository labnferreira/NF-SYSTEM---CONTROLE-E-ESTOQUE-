import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useIsMobile } from '../components/ui/use-mobile';
import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from '../utils/requestAuth';
import { getSession } from '../utils/session';

interface Produto {
  id: string;
  codigo: string;
  nome: string;
  categoria: string;
  classificacao?: string;
  grupoId?: string;
  grupo?: string;
  lote: string;
  localizacao: string;
  qtdDisponivel: number;
  qtdReservada: number;
  qtdMinima: number;
  validade: string;
  fornecedor: string;
  unidade: string;
}

interface ItemSolicitado {
  id: string;
  produto: string;
  codigo: string;
  unidade: string;
  quantidade: number;
  status?: 'pendente' | 'aprovado' | 'rejeitado';
  justificativa?: string;
}

interface DecisaoItem {
  status: 'pendente' | 'aprovado' | 'rejeitado';
  justificativa: string;
}

interface Solicitacao {
  id: string;
  unidadeSlug: string;
  unidadeNome: string;
  criadaEm: string;
  atualizadaEm?: string;
  aprovadaEm?: string;
  aprovadoPor?: string;
  aprovadaPor?: string;
  justificativa?: string;
  mensagemHistorico?: string;
  decisoes?: Record<string, { status?: string; justificativa?: string }>;
  status: string;
  itens: ItemSolicitado[];
}

const API_BASE = `https://${projectId}.supabase.co/functions/v1/server`;

const normalize = (v: string) =>
  String(v || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const produtoPertenceAoItem = (p: Produto, it: ItemSolicitado) => {
  if ((Number(p.qtdDisponivel) || 0) <= 0) return false;
  const rawCod = String(it.codigo || '').trim();
  const grupoId = rawCod.toLowerCase().startsWith('grupo:') ? rawCod.slice(6).trim() : '';
  const chave = normalize(it.produto);
  const g = normalize(p.grupo || '');

  // Quando a solicitação é por grupo, só exibe itens vinculados exatamente àquele grupo
  if (grupoId) {
    if (p.grupoId && String(p.grupoId).trim() === grupoId) return true;
    if (g && chave && g === chave) return true;
    return false;
  }

  const cod = normalize(rawCod);
  const n = normalize(p.nome);
  const c = normalize(p.codigo);
  const cat = normalize(p.categoria || '');

  const matchPalavra = chave
    ? new RegExp(`(^|\\s)${chave.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`).test(n)
    : false;

  return (
    (chave && (matchPalavra || g === chave || cat === chave)) ||
    (cod && (c === cod || c.includes(cod)))
  );
};

const fmtData = (iso: string) => {
  try {
    return new Date(iso).toLocaleString('pt-BR');
  } catch {
    return iso;
  }
};

export default function Separacao() {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const { id } = useParams<{ id: string }>();
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [solicitacao, setSolicitacao] = useState<Solicitacao | null>(null);
  const [produtosCentral, setProdutosCentral] = useState<Produto[]>([]);
  const [aprovando, setAprovando] = useState(false);
  const [decisoes, setDecisoes] = useState<Record<string, DecisaoItem>>({});
  const [enviando, setEnviando] = useState(false);
  const [selecoes, setSelecoes] = useState<Record<string, { produtoId: string; quantidade: number }>>({});

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        setLoading(true);
        setErro(null);

        const r1 = await fetch(`${API_BASE}/solicitacoes/${id}`, {
          headers: { Authorization: `Bearer ${publicAnonKey}`, ...buildAuthHeaders() },
        });
        if (!r1.ok) {
          const d = await r1.json().catch(() => ({}));
          throw new Error(d.error || `HTTP ${r1.status}`);
        }
        const d1 = await r1.json();
        const sol: Solicitacao | null = d1?.solicitacao ?? null;
        if (!sol) throw new Error('Solicitação inválida');

        let lista: Produto[] = [];
        const r2 = await fetch(`${API_BASE}/produtos`, {
          headers: { Authorization: `Bearer ${publicAnonKey}`, ...buildAuthHeaders() },
        });
        if (r2.ok) {
          const d2 = await r2.json().catch(() => ({}));
          lista = Array.isArray(d2?.produtos) ? d2.produtos : [];
        } else {
          const d2 = await r2.json().catch(() => ({}));
          throw new Error(d2.error || `HTTP ${r2.status}`);
        }

        setSolicitacao(sol);
        setProdutosCentral(lista);

        const init: Record<string, { produtoId: string; quantidade: number }> = {};
        const initDecisoes: Record<string, DecisaoItem> = {};
        sol.itens.forEach((it) => {
          init[it.id] = { produtoId: '', quantidade: it.quantidade };
          const temEstoque = lista.some((p) => produtoPertenceAoItem(p, it));
          initDecisoes[it.id] = {
            status: it.status || (temEstoque ? 'pendente' : 'rejeitado'),
            justificativa: it.justificativa || (temEstoque ? '' : 'Sem estoque disponível na matriz'),
          };
        });
        setSelecoes(init);
        setDecisoes(initDecisoes);
      } catch (err) {
        setErro(String(err));
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  const aprovavel = solicitacao?.status === 'Pendente';
  const enviavel = solicitacao?.status === 'Aprovada';

  const produtosPorId = useMemo(() => new Map(produtosCentral.map(p => [p.id, p])), [produtosCentral]);

  const sugestoesPorItem = useMemo(() => {
    const out: Record<string, Produto[]> = {};
    if (!solicitacao) return out;
    solicitacao.itens.forEach((it) => {
      const match = produtosCentral.filter((p) => produtoPertenceAoItem(p, it));
      out[it.id] = match.slice(0, 30);
    });
    return out;
  }, [produtosCentral, solicitacao]);

  const validarEnvio = () => {
    if (!solicitacao) return 'Solicitação inválida';
    let aprovados = 0;
    for (const it of solicitacao.itens) {
      const dec = decisoes[it.id] || { status: 'pendente', justificativa: '' };
      if (dec.status === 'pendente') {
        return `Aprove ou rejeite o item: ${it.produto}`;
      }
      if (dec.status === 'rejeitado') {
        if (!dec.justificativa.trim()) {
          return `Informe a justificativa da rejeição para: ${it.produto}`;
        }
        continue;
      }
      aprovados++;
      const sel = selecoes[it.id];
      if (!sel?.produtoId) return `Selecione o item do estoque para: ${it.produto}`;
      if (!Number.isFinite(sel.quantidade) || sel.quantidade <= 0) return `Quantidade inválida para: ${it.produto}`;
      const p = produtosPorId.get(sel.produtoId);
      if (!p) return `Item do estoque inválido para: ${it.produto}`;
      if (sel.quantidade > p.qtdDisponivel) return `Quantidade maior que o disponível para: ${it.produto}`;
    }
    if (aprovados === 0) {
      return null; // Todos rejeitados -> finalizar como Rejeitada
    }
    return null;
  };

  const atualizarStatus = async (status: string, extra?: Record<string, unknown>) => {
    if (!solicitacao) return;
    const res = await fetch(`${API_BASE}/solicitacoes/${solicitacao.id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${publicAnonKey}`, ...buildAuthHeaders() },
      body: JSON.stringify({ status, ...extra }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      throw new Error(d.error || `HTTP ${res.status}`);
    }
  };

  const todosDecididos = useMemo(() => {
    if (!solicitacao || solicitacao.itens.length === 0) return false;
    return solicitacao.itens.every((it) => {
      const d = decisoes[it.id]?.status;
      return d === 'aprovado' || d === 'rejeitado';
    });
  }, [solicitacao, decisoes]);

  const montarMensagemHistorico = () => {
    if (!solicitacao) return '';
    const aprovados = solicitacao.itens.filter((it) => decisoes[it.id]?.status === 'aprovado');
    const rejeitados = solicitacao.itens.filter((it) => decisoes[it.id]?.status === 'rejeitado');
    const partes: string[] = [];
    if (aprovados.length > 0) {
      partes.push(
        `Aprovados para envio: ${aprovados
          .map((it) => `${it.produto} (${selecoes[it.id]?.quantidade ?? it.quantidade}x)`)
          .join(', ')}`
      );
    }
    if (rejeitados.length > 0) {
      partes.push(
        `Rejeitados: ${rejeitados
          .map((it) => `${it.produto} (${decisoes[it.id]?.justificativa || 'Sem justificativa'})`)
          .join(', ')}`
      );
    }
    return partes.join(' | ');
  };

  const handleAprovar = async () => {
    if (!solicitacao) return;
    if (!todosDecididos) {
      setErro('Aprove ou rejeite todos os itens antes de aprovar o pedido.');
      return;
    }
    try {
      setAprovando(true);
      setErro(null);
      const session = getSession();
      const usuarioAtual = session?.nome || session?.email || 'Usuário';
      const agoraIso = new Date().toISOString();
      const mensagemHistorico = montarMensagemHistorico();
      await atualizarStatus('Aprovada', {
        decisoes,
        mensagemHistorico,
        aprovadaPor: usuarioAtual,
        aprovadaEm: agoraIso,
      });
      setSolicitacao(prev =>
        prev
          ? { ...prev, status: 'Aprovada', aprovadaPor: usuarioAtual, aprovadaEm: agoraIso }
          : prev
      );
    } catch (err) {
      setErro(String(err));
    } finally {
      setAprovando(false);
    }
  };

  const carregarEstoqueUnidade = async (slug: string) => {
    const res = await fetch(`${API_BASE}/estoque-unidade/${slug}`, {
      headers: { Authorization: `Bearer ${publicAnonKey}`, ...buildAuthHeaders() },
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      throw new Error(d.error || `HTTP ${res.status}`);
    }
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data?.produtos) ? (data.produtos as Produto[]) : [];
  };

  const salvarLoteUnidade = async (slug: string, produtos: Produto[]) => {
    const res = await fetch(`${API_BASE}/estoque-unidade/${slug}/lote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${publicAnonKey}`, ...buildAuthHeaders() },
      body: JSON.stringify({ produtos }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      throw new Error(d.error || `HTTP ${res.status}`);
    }
  };

  const salvarLoteCentral = async (produtos: Produto[]) => {
    const res = await fetch(`${API_BASE}/produtos/lote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${publicAnonKey}`, ...buildAuthHeaders() },
      body: JSON.stringify({ produtos }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      throw new Error(d.error || `HTTP ${res.status}`);
    }
  };

  const handleEnviar = async () => {
    if (!solicitacao) return;
    const err = validarEnvio();
    if (err) {
      setErro(err);
      return;
    }

    try {
      setEnviando(true);
      setErro(null);
      const aprovadosIds = solicitacao.itens
        .filter((it) => decisoes[it.id]?.status === 'aprovado')
        .map((it) => it.id);

      const mensagemHistorico = montarMensagemHistorico();

      if (aprovadosIds.length === 0) {
        await atualizarStatus('Rejeitada', { decisoes, mensagemHistorico });
        setSolicitacao((prev) => (prev ? { ...prev, status: 'Rejeitada' } : prev));
        navigate('/app/solicitacoes');
        return;
      }

      const selecoesAprovadas: Record<string, { produtoId: string; quantidade: number }> = {};
      aprovadosIds.forEach((itemId) => {
        if (selecoes[itemId]) selecoesAprovadas[itemId] = selecoes[itemId];
      });

      const res = await fetch(`${API_BASE}/solicitacoes/${solicitacao.id}/enviar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${publicAnonKey}`, ...buildAuthHeaders() },
        body: JSON.stringify({ selecoes: selecoesAprovadas, decisoes, mensagemHistorico }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || `HTTP ${res.status}`);
      }
      setSolicitacao(prev => (prev ? { ...prev, status: 'Enviada' } : prev));
      navigate('/app/solicitacoes');
    } catch (err2) {
      const msg = String(err2);
      if (msg.includes('Transição inválida') && msg.includes('Aprovada') && msg.includes('Rejeitada')) {
        const session = getSession();
        const responsavel =
          solicitacao.aprovadaPor ||
          solicitacao.aprovadoPor ||
          session?.nome ||
          session?.email ||
          'Usuário';
        const dataRef = new Date(solicitacao.aprovadaEm || solicitacao.atualizadaEm || solicitacao.criadaEm);
        const hora = Number.isNaN(dataRef.getTime())
          ? '--:--'
          : dataRef.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        const data = Number.isNaN(dataRef.getTime())
          ? '--/--/----'
          : dataRef.toLocaleDateString('pt-BR');
        setErro(`Esse pedido já foi aprovado por ${responsavel} às ${hora} de ${data} e não pode ser anexado.`);
      } else {
        setErro(msg);
      }
    } finally {
      setEnviando(false);
    }
  };

  if (loading) {
    return <div className="py-16 flex items-center justify-center text-sm text-gray-500">Carregando...</div>;
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="bg-white rounded-xl border border-[#E5E8F0]">
        <div className="p-4 sm:px-6 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/app/solicitacoes')}
              className="min-h-[44px] flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition shrink-0"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              Voltar
            </button>
            <div className="h-4 w-px bg-[#E5E8F0] shrink-0" />
            <div className="min-w-0">
              <h1 className="text-gray-900 font-semibold text-sm sm:text-base truncate">Separação — Solicitação #{solicitacao?.id?.slice(0, 8) || id}</h1>
              <p className="text-xs text-gray-400 truncate">
                {solicitacao ? `${solicitacao.unidadeNome} · ${fmtData(solicitacao.criadaEm)} · ${solicitacao.status}` : '—'}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="p-3 sm:p-6 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6 max-w-7xl mx-auto space-y-4">
        {erro && (
          <div className="mb-4 px-4 py-3 rounded-xl text-sm font-medium flex items-center gap-2 bg-red-50 text-red-700 border border-red-200">
            <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
            {erro}
          </div>
        )}

        {!solicitacao ? (
          <div className="bg-white rounded-xl border border-[#E5E8F0] p-6 text-sm text-gray-500">Solicitação não encontrada</div>
        ) : solicitacao.status === 'Rejeitada' ? (
          <div className="bg-white rounded-xl border border-[#E5E8F0] overflow-hidden">
            <div className="p-4 sm:px-6 sm:py-4 bg-rose-50/70 border-b border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-rose-900 font-semibold text-sm sm:text-base">
                  Solicitação Rejeitada ({solicitacao.itens.length} {solicitacao.itens.length === 1 ? 'item' : 'itens'})
                </h2>
                <p className="text-xs text-rose-700 mt-0.5">
                  {solicitacao.justificativa ||
                    solicitacao.mensagemHistorico ||
                    'Confira abaixo os itens solicitados e suas respectivas justificativas.'}
                </p>
              </div>
              <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 border border-rose-200 w-fit">
                Rejeitada
              </span>
            </div>

            <div className="divide-y divide-[#F1F3F9]">
              {solicitacao.itens.map((it) => {
                const justItem =
                  it.justificativa ||
                  solicitacao.decisoes?.[it.id]?.justificativa ||
                  decisoes[it.id]?.justificativa ||
                  solicitacao.justificativa ||
                  'Justificativa não informada';

                return (
                  <div
                    key={it.id}
                    className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-gray-900">{it.produto}</div>
                      <div className="text-xs text-gray-400 mt-0.5">
                        {it.codigo ? `Código: ${it.codigo}` : it.unidade} · Solicitado:{' '}
                        <strong className="text-gray-700">{it.quantidade}</strong>
                      </div>
                    </div>

                    <div className="sm:max-w-md w-full sm:w-auto px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                      <span className="font-semibold block text-[11px] uppercase tracking-wide text-rose-600 mb-0.5">
                        Justificativa
                      </span>
                      {justItem}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-[#E5E8F0] overflow-hidden">
            <div className="p-3.5 sm:px-6 sm:py-4 border-b border-[#E5E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-gray-800 font-semibold text-sm sm:text-base">
                  {aprovavel
                    ? `Etapa 1: Aprovação dos itens (${solicitacao.itens.length})`
                    : `Etapa 2: Seleção no estoque e envio (${solicitacao.itens.filter((it) => decisoes[it.id]?.status !== 'rejeitado').length})`}
                </h2>
                <p className="text-xs text-gray-400">
                  {aprovavel
                    ? 'Aprove ou rejeite cada item antes de selecionar os produtos no estoque.'
                    : 'Selecione o produto no estoque central e a quantidade para envio.'}
                </p>
              </div>
              <span className="text-xs text-gray-400">Estoque central: {produtosCentral.length} itens</span>
            </div>

            {!isMobile ? (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-[#F5F7FB]">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Item solicitado</th>
                      {aprovavel ? (
                        <>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Decisão</th>
                          <th className="px-6 py-3 text-center text-xs font-medium text-gray-400 uppercase">Solicitado</th>
                        </>
                      ) : (
                        <>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Selecionar no estoque</th>
                          <th className="px-6 py-3 text-center text-xs font-medium text-gray-400 uppercase">Solicitado</th>
                          <th className="px-6 py-3 text-center text-xs font-medium text-gray-400 uppercase">Disponível</th>
                          <th className="px-6 py-3 text-center text-xs font-medium text-gray-400 uppercase">Enviar</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F3F9]">
                    {solicitacao.itens
                      .filter((it) => aprovavel || decisoes[it.id]?.status !== 'rejeitado')
                      .map((it) => {
                      const sel = selecoes[it.id] || { produtoId: '', quantidade: it.quantidade };
                      const dec = decisoes[it.id] || { status: 'pendente', justificativa: '' };
                      const p = sel.produtoId ? produtosPorId.get(sel.produtoId) : undefined;
                      const disponivel = p?.qtdDisponivel ?? 0;
                      const sugestoes = sugestoesPorItem[it.id] || [];
                      const itemAprovado = dec.status === 'aprovado';
                      const itemRejeitado = dec.status === 'rejeitado';

                      return (
                        <tr key={it.id} className={`transition ${itemRejeitado ? 'bg-rose-50/40' : 'hover:bg-[#F5F7FB]'}`}>
                          <td className="px-6 py-4">
                            <div className="text-sm font-medium text-gray-900">{it.produto}</div>
                            <div className="text-xs text-gray-400">{it.codigo ? `Código: ${it.codigo}` : it.unidade}</div>
                          </td>
                          {aprovavel ? (
                            <>
                              <td className="px-6 py-4">
                                <div className="space-y-2 min-w-[240px]">
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={sugestoes.length === 0}
                                      title={sugestoes.length === 0 ? 'Sem estoque disponível na matriz' : 'Aprovar item'}
                                      onClick={() =>
                                        setDecisoes((prev) => ({
                                          ...prev,
                                          [it.id]: { status: 'aprovado', justificativa: '' },
                                        }))
                                      }
                                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                                        sugestoes.length === 0
                                          ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
                                          : itemAprovado
                                            ? 'bg-emerald-600 text-white border-emerald-600 cursor-pointer'
                                            : 'bg-white text-gray-600 border-[#E5E8F0] hover:border-emerald-400 hover:text-emerald-700 cursor-pointer'
                                      }`}
                                    >
                                      Aprovar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDecisoes((prev) => ({
                                          ...prev,
                                          [it.id]: {
                                            status: 'rejeitado',
                                            justificativa: prev[it.id]?.justificativa || '',
                                          },
                                        }))
                                      }
                                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                                        itemRejeitado
                                          ? 'bg-rose-600 text-white border-rose-600'
                                          : 'bg-white text-gray-600 border-[#E5E8F0] hover:border-rose-400 hover:text-rose-700'
                                      }`}
                                    >
                                      Rejeitar
                                    </button>
                                  </div>
                                  {itemRejeitado && (
                                    <input
                                      type="text"
                                      value={dec.justificativa}
                                      onChange={(e) =>
                                        setDecisoes((prev) => ({
                                          ...prev,
                                          [it.id]: { status: 'rejeitado', justificativa: e.target.value },
                                        }))
                                      }
                                      placeholder="Justificativa obrigatória..."
                                      className="w-full px-2.5 py-1.5 border border-rose-300 rounded-lg bg-white text-xs text-gray-800 focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 outline-none"
                                    />
                                  )}
                                </div>
                              </td>
                              <td className="px-6 py-4 text-center text-sm font-semibold text-gray-900">{it.quantidade}</td>
                            </>
                          ) : (
                            <>
                              <td className="px-6 py-4">
                                <select
                                  value={sel.produtoId}
                                  onChange={(e) => {
                                    const pid = e.target.value;
                                    setSelecoes(prev => ({ ...prev, [it.id]: { ...prev[it.id], produtoId: pid } }));
                                  }}
                                  className="w-full max-w-[420px] px-3 py-2 border border-[#E5E8F0] rounded-lg bg-white text-sm focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:text-gray-400"
                                  disabled={!enviavel}
                                >
                                  <option value="">
                                    {sugestoes.length === 0 ? 'Sem estoque disponível na matriz' : 'Selecione...'}
                                  </option>
                                  {sugestoes.map((op) => (
                                    <option key={op.id} value={op.id}>
                                      {op.nome} · {op.unidade} · Lote {op.lote || '-'} · Val {op.validade || '-'} · Disp {op.qtdDisponivel}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-6 py-4 text-center text-sm font-semibold text-gray-900">{it.quantidade}</td>
                              <td className="px-6 py-4 text-center text-sm text-gray-600">{p ? disponivel : '—'}</td>
                              <td className="px-6 py-4 text-center">
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={1}
                                  max={p ? disponivel : undefined}
                                  value={Number.isFinite(sel.quantidade) ? sel.quantidade : it.quantidade}
                                  onChange={(e) => {
                                    const n = parseInt(e.target.value || '0', 10);
                                    setSelecoes(prev => ({ ...prev, [it.id]: { ...prev[it.id], quantidade: n } }));
                                  }}
                                  className="w-24 px-3 py-2 border border-[#E5E8F0] rounded-lg bg-white text-sm text-center focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:text-gray-400"
                                  disabled={!enviavel || !p}
                                />
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="divide-y divide-[#F1F3F9] p-3 space-y-3">
                {solicitacao.itens.map((it, idx) => {
                  const sel = selecoes[it.id] || { produtoId: '', quantidade: it.quantidade };
                  const p = sel.produtoId ? produtosPorId.get(sel.produtoId) : undefined;
                  const disponivel = p?.qtdDisponivel ?? 0;
                  const sugestoes = sugestoesPorItem[it.id] || [];
                  const itemQtd = Number.isFinite(sel.quantidade) ? sel.quantidade : it.quantidade;
                  const itemCompleto = Boolean(sel.produtoId && itemQtd > 0);

                  return (
                    <div key={it.id} className={`p-4 rounded-xl border transition space-y-3 ${itemCompleto ? 'bg-white border-emerald-200' : 'bg-white border-gray-100 shadow-xs'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${itemCompleto ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'}`}>
                            {itemCompleto ? '✓' : idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-gray-900 leading-tight">{it.produto}</p>
                            <p className="text-xs text-gray-400 mt-0.5">{it.codigo ? `Código: ${it.codigo}` : it.unidade}</p>
                          </div>
                        </div>
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${itemCompleto ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                          {itemCompleto ? 'Pronto' : 'Pendente'}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
                          Selecionar no Estoque Central
                        </label>
                        <select
                          value={sel.produtoId}
                          onChange={(e) => {
                            const pid = e.target.value;
                            setSelecoes(prev => ({ ...prev, [it.id]: { ...prev[it.id], produtoId: pid } }));
                          }}
                          className="w-full min-h-[44px] px-3 py-2 border border-[#E5E8F0] rounded-xl bg-[#F5F7FB] text-xs font-medium text-gray-800 focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                          disabled={!aprovavel && !enviavel}
                        >
                          <option value="">Selecione item do estoque...</option>
                          {sugestoes.map((op) => (
                            <option key={op.id} value={op.id}>
                              {op.nome} · Lote {op.lote || '-'} · Val {op.validade || '-'} · Disp: {op.qtdDisponivel}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs bg-gray-50/80 p-2.5 rounded-lg border border-gray-100">
                        <div>
                          <span className="text-gray-400 block font-medium">Solicitado</span>
                          <span className="font-bold text-gray-900 text-sm">{it.quantidade} <span className="font-normal text-xs text-gray-500">{it.unidade}</span></span>
                        </div>
                        <div>
                          <span className="text-gray-400 block font-medium">Disponível em Estoque</span>
                          <span className={`font-bold text-sm ${p ? (disponivel >= it.quantidade ? 'text-emerald-700' : 'text-amber-700') : 'text-gray-400'}`}>
                            {p ? `${disponivel} ${p.unidade || it.unidade}` : '—'}
                          </span>
                        </div>
                      </div>

                      {/* Single-handed counter */}
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs font-semibold text-gray-600">Qtd a Enviar:</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const prox = Math.max(0, itemQtd - 1);
                              setSelecoes(prev => ({ ...prev, [it.id]: { ...prev[it.id], quantidade: prox } }));
                            }}
                            disabled={!enviavel || !p || itemQtd <= 0}
                            className="w-11 h-11 rounded-xl bg-gray-100 hover:bg-gray-200 active:bg-gray-300 disabled:opacity-40 text-gray-800 font-bold text-lg flex items-center justify-center transition cursor-pointer"
                            title="Diminuir 1"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={p ? disponivel : undefined}
                            value={itemQtd}
                            onChange={(e) => {
                              const n = parseInt(e.target.value || '0', 10);
                              setSelecoes(prev => ({ ...prev, [it.id]: { ...prev[it.id], quantidade: n } }));
                            }}
                            className="w-16 h-11 border border-[#E5E8F0] rounded-xl bg-white text-base font-bold text-center focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                            disabled={!enviavel || !p}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const maxVal = p ? disponivel : 9999;
                              const prox = Math.min(maxVal, itemQtd + 1);
                              setSelecoes(prev => ({ ...prev, [it.id]: { ...prev[it.id], quantidade: prox } }));
                            }}
                            disabled={!enviavel || !p || (p && itemQtd >= disponivel)}
                            className="w-11 h-11 rounded-xl bg-gray-100 hover:bg-gray-200 active:bg-gray-300 disabled:opacity-40 text-gray-800 font-bold text-lg flex items-center justify-center transition cursor-pointer"
                            title="Aumentar 1"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Rodapé com resumo e ações */}
            <div className="p-4 sm:px-6 sm:py-4 bg-[#F8FAFF] border-t border-[#E5E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-gray-600 flex flex-wrap items-center gap-2">
                <span>
                  Aprovados:{' '}
                  <strong className="text-emerald-700">
                    {solicitacao.itens.filter((it) => decisoes[it.id]?.status === 'aprovado').length}
                  </strong>
                </span>
                <span className="text-gray-300">•</span>
                <span>
                  Rejeitados:{' '}
                  <strong className="text-rose-700">
                    {solicitacao.itens.filter((it) => decisoes[it.id]?.status === 'rejeitado').length}
                  </strong>
                </span>
                <span className="text-gray-300">•</span>
                <span>
                  Pendentes:{' '}
                  <strong className="text-amber-700">
                    {solicitacao.itens.filter((it) => (decisoes[it.id]?.status || 'pendente') === 'pendente').length}
                  </strong>
                </span>
              </div>

              <div className="flex gap-2 w-full sm:w-auto">
                {aprovavel ? (
                  solicitacao.itens.every((it) => decisoes[it.id]?.status === 'rejeitado') ? (
                    <button
                      type="button"
                      onClick={handleEnviar}
                      disabled={!todosDecididos || enviando}
                      className={`flex-1 sm:flex-initial min-h-[44px] px-5 py-2 rounded-xl text-sm font-semibold transition flex items-center justify-center ${
                        todosDecididos
                          ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-xs cursor-pointer'
                          : 'bg-[#E5E8F0] text-gray-400 cursor-not-allowed'
                      }`}
                    >
                      {enviando ? 'Anexando...' : 'Anexar solicitação'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleAprovar}
                      disabled={!todosDecididos || aprovando}
                      className={`flex-1 sm:flex-initial min-h-[44px] px-5 py-2 rounded-xl text-sm font-semibold transition flex items-center justify-center ${
                        todosDecididos
                          ? 'bg-[#4169E1] hover:bg-[#3558C8] text-white shadow-xs cursor-pointer'
                          : 'bg-[#E5E8F0] text-gray-400 cursor-not-allowed'
                      }`}
                    >
                      {aprovando ? 'Aprovando...' : 'Aprovar Pedido'}
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={handleEnviar}
                    disabled={!enviavel || enviando}
                    className={`flex-1 sm:flex-initial min-h-[44px] px-5 py-2 rounded-xl text-sm font-semibold transition flex items-center justify-center ${
                      enviavel
                        ? 'bg-green-600 hover:bg-green-700 text-white shadow-xs cursor-pointer'
                        : 'bg-[#E5E8F0] text-gray-400 cursor-not-allowed'
                    }`}
                  >
                    {enviando ? 'Enviando...' : 'Enviar Itens'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
