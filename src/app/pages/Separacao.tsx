import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from '../utils/requestAuth';

interface Produto {
  id: string;
  codigo: string;
  nome: string;
  categoria: string;
  classificacao?: string;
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
}

interface Solicitacao {
  id: string;
  unidadeSlug: string;
  unidadeNome: string;
  criadaEm: string;
  status: string;
  itens: ItemSolicitado[];
}

const API_BASE = `https://${projectId}.supabase.co/functions/v1/make-server-6f68749b`;

const normalize = (v: string) =>
  String(v || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

const fmtData = (iso: string) => {
  try {
    return new Date(iso).toLocaleString('pt-BR');
  } catch {
    return iso;
  }
};

export default function Separacao() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [solicitacao, setSolicitacao] = useState<Solicitacao | null>(null);
  const [produtosCentral, setProdutosCentral] = useState<Produto[]>([]);
  const [aprovando, setAprovando] = useState(false);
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
        sol.itens.forEach((it) => {
          init[it.id] = { produtoId: '', quantidade: it.quantidade };
        });
        setSelecoes(init);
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
      const chave = normalize(it.produto);
      const cod = normalize(it.codigo);
      const match = produtosCentral.filter(p => {
        const n = normalize(p.nome);
        const c = normalize(p.codigo);
        return (chave && n.includes(chave)) || (cod && c === cod) || (cod && c.includes(cod));
      });
      out[it.id] = match.slice(0, 30);
    });
    return out;
  }, [produtosCentral, solicitacao]);

  const validarEnvio = () => {
    if (!solicitacao) return 'Solicitação inválida';
    for (const it of solicitacao.itens) {
      const sel = selecoes[it.id];
      if (!sel?.produtoId) return `Selecione o item do estoque para: ${it.produto}`;
      if (!Number.isFinite(sel.quantidade) || sel.quantidade <= 0) return `Quantidade inválida para: ${it.produto}`;
      const p = produtosPorId.get(sel.produtoId);
      if (!p) return `Item do estoque inválido para: ${it.produto}`;
      if (sel.quantidade > p.qtdDisponivel) return `Quantidade maior que o disponível para: ${it.produto}`;
    }
    return null;
  };

  const atualizarStatus = async (status: string) => {
    if (!solicitacao) return;
    const res = await fetch(`${API_BASE}/solicitacoes/${solicitacao.id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${publicAnonKey}`, ...buildAuthHeaders() },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      throw new Error(d.error || `HTTP ${res.status}`);
    }
  };

  const handleAprovar = async () => {
    if (!solicitacao) return;
    try {
      setAprovando(true);
      await atualizarStatus('Aprovada');
      setSolicitacao(prev => (prev ? { ...prev, status: 'Aprovada' } : prev));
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
      const res = await fetch(`${API_BASE}/solicitacoes/${solicitacao.id}/enviar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${publicAnonKey}`, ...buildAuthHeaders() },
        body: JSON.stringify({ selecoes }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || `HTTP ${res.status}`);
      }
      setSolicitacao(prev => (prev ? { ...prev, status: 'Enviada' } : prev));
      navigate('/solicitacoes');
    } catch (err2) {
      setErro(String(err2));
    } finally {
      setEnviando(false);
    }
  };

  if (loading) {
    return <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center text-sm text-gray-500">Carregando...</div>;
  }

  return (
    <div className="min-h-screen bg-[#F5F7FB]">
      <header className="bg-white border-b border-[#E5E8F0]">
        <div className="px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate('/solicitacoes')}
              className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              Voltar
            </button>
            <div className="h-4 w-px bg-[#E5E8F0]" />
            <div>
              <h1 className="text-gray-900">Separação — Solicitação #{solicitacao?.id?.slice(0, 8) || id}</h1>
              <p className="text-xs text-gray-400">
                {solicitacao ? `${solicitacao.unidadeNome} · ${fmtData(solicitacao.criadaEm)} · ${solicitacao.status}` : '—'}
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              onClick={handleAprovar}
              disabled={!aprovavel || aprovando || !!erro}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                aprovavel ? 'bg-[#4169E1] hover:bg-[#3558C8] text-white' : 'bg-[#F1F3F9] text-gray-400 cursor-not-allowed'
              }`}
            >
              {aprovando ? 'Aprovando...' : 'Aprovar'}
            </button>
            <button
              onClick={handleEnviar}
              disabled={!enviavel || enviando}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                enviavel ? 'bg-green-500 hover:bg-green-600 text-white' : 'bg-[#F1F3F9] text-gray-400 cursor-not-allowed'
              }`}
            >
              {enviando ? 'Enviando...' : 'Enviar Itens'}
            </button>
          </div>
        </div>
      </header>

      <div className="p-6 max-w-7xl mx-auto">
        {erro && (
          <div className="mb-5 px-5 py-3 rounded-lg text-sm font-medium flex items-center gap-2 bg-red-50 text-red-700 border border-red-200">
            <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
            {erro}
          </div>
        )}

        {!solicitacao ? (
          <div className="bg-white rounded-xl border border-[#E5E8F0] p-6 text-sm text-gray-500">Solicitação não encontrada</div>
        ) : (
          <div className="bg-white rounded-xl border border-[#E5E8F0] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5E8F0] flex items-center justify-between">
              <h2 className="text-gray-800">Itens solicitados ({solicitacao.itens.length})</h2>
              <span className="text-xs text-gray-400">Estoque central: {produtosCentral.length} itens</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-[#F5F7FB]">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Item solicitado</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Selecionar no estoque</th>
                    <th className="px-6 py-3 text-center text-xs font-medium text-gray-400 uppercase">Solicitado</th>
                    <th className="px-6 py-3 text-center text-xs font-medium text-gray-400 uppercase">Disponível</th>
                    <th className="px-6 py-3 text-center text-xs font-medium text-gray-400 uppercase">Enviar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F3F9]">
                  {solicitacao.itens.map((it) => {
                    const sel = selecoes[it.id] || { produtoId: '', quantidade: it.quantidade };
                    const p = sel.produtoId ? produtosPorId.get(sel.produtoId) : undefined;
                    const disponivel = p?.qtdDisponivel ?? 0;
                    const sugestoes = sugestoesPorItem[it.id] || [];

                    return (
                      <tr key={it.id} className="hover:bg-[#F5F7FB] transition">
                        <td className="px-6 py-4">
                          <div className="text-sm font-medium text-gray-900">{it.produto}</div>
                          <div className="text-xs text-gray-400">{it.codigo ? `Código: ${it.codigo}` : it.unidade}</div>
                        </td>
                        <td className="px-6 py-4">
                          <select
                            value={sel.produtoId}
                            onChange={(e) => {
                              const pid = e.target.value;
                              setSelecoes(prev => ({ ...prev, [it.id]: { ...prev[it.id], produtoId: pid } }));
                            }}
                            className="w-full max-w-[520px] px-3 py-2 border border-[#E5E8F0] rounded-lg bg-white text-sm focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                            disabled={!aprovavel && !enviavel}
                          >
                            <option value="">Selecione...</option>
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
                            min={1}
                            max={p ? disponivel : undefined}
                            value={Number.isFinite(sel.quantidade) ? sel.quantidade : it.quantidade}
                            onChange={(e) => {
                              const n = parseInt(e.target.value || '0', 10);
                              setSelecoes(prev => ({ ...prev, [it.id]: { ...prev[it.id], quantidade: n } }));
                            }}
                            className="w-24 px-3 py-2 border border-[#E5E8F0] rounded-lg bg-white text-sm text-center focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                            disabled={!enviavel || !p}
                          />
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
    </div>
  );
}
