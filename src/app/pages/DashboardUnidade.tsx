import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { buildAuthHeaders } from '../utils/requestAuth';
import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { formatarErro } from '../utils/formatarErro';
import { parseValidade } from '../utils/validade';
import { calcularTotalItemConsolidado } from '../utils/conteudo';
import UnidadeOperacionalShell from '../components/UnidadeOperacionalShell';
import { buscarUnidadePorSlug } from '../utils/unidadesApi';

type SolicitacaoResumo = {
  id: string;
  data: string;
  itens: number;
  status: string;
};

type ProdutoUnidade = {
  id: string;
  nome: string;
  codigo: string;
  qtdDisponivel: number;
  validade?: string;
  qtdPorApresentacao?: number;
  unidadesPorConteudo?: string;
};

export default function DashboardUnidade() {
  const navigate = useNavigate();
  const { slug } = useParams<{ slug: string }>();
  const slugAtual = slug ?? '';

  const [solicitacoes, setSolicitacoes] = useState<SolicitacaoResumo[]>([]);
  const [produtos, setProdutos] = useState<ProdutoUnidade[]>([]);
  const [nomeUnidade, setNomeUnidade] = useState('Unidade');
  const [erro, setErro] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);

  const API_BASE = `https://${projectId}.supabase.co/functions/v1/server`;

  useEffect(() => {
    if (!slugAtual) return;
    (async () => {
      try {
        setLoading(true);
        setErro(null);
        const headers = { Authorization: `Bearer ${publicAnonKey}`, ...buildAuthHeaders() };
        const [resSolicitacoes, resEstoque] = await Promise.all([
          fetch(`${API_BASE}/solicitacoes-unidade/${slugAtual}`, { headers }),
          fetch(`${API_BASE}/estoque-unidade/${slugAtual}`, { headers }),
        ]);

        if (!resSolicitacoes.ok || !resEstoque.ok) {
          const erroSolic = resSolicitacoes.ok
            ? null
            : await resSolicitacoes.json().catch(() => ({}));
          const erroEstoque = resEstoque.ok
            ? null
            : await resEstoque.json().catch(() => ({}));
          throw new Error(
            String(
              erroSolic?.error ||
                erroEstoque?.error ||
                `Falha ao carregar dados da unidade ${slugAtual}`,
            ),
          );
        }

        const dataSolicitacoes = await resSolicitacoes.json().catch(() => ({}));
        const dataEstoque = await resEstoque.json().catch(() => ({}));
        const unidade = await buscarUnidadePorSlug(slugAtual).catch(() => null);

        const lista = Array.isArray(dataSolicitacoes?.solicitacoes) ? dataSolicitacoes.solicitacoes : [];
        const listaProdutos = Array.isArray(dataEstoque?.produtos) ? dataEstoque.produtos : [];

        setSolicitacoes(
          lista.map((s: any) => ({
            id: String(s?.id || '').slice(0, 8),
            data: (() => {
              try { return new Date(String(s?.criadaEm || '')).toLocaleString('pt-BR'); } catch { return String(s?.criadaEm || ''); }
            })(),
            itens: Array.isArray(s?.itens) ? s.itens.length : 0,
            status: String(s?.status || ''),
          }))
        );
        setProdutos(listaProdutos);
        setNomeUnidade(unidade?.nome || slugAtual || 'Unidade');
      } catch (e) {
        setErro(formatarErro(e));
        setSolicitacoes([]);
        setProdutos([]);
        setNomeUnidade(slugAtual || 'Unidade');
      } finally {
        setLoading(false);
      }
    })();
  }, [reloadKey, slugAtual]);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Pendente':  return 'bg-yellow-100 text-yellow-800';
      case 'Separando': return 'bg-blue-100 text-blue-800';
      case 'Enviado':   return 'bg-purple-100 text-purple-800';
      case 'Recebido':  return 'bg-green-100 text-green-800';
      default:          return 'bg-gray-100 text-gray-800';
    }
  };

  const getStatusEstoque = (p: ProdutoUnidade): 'critico' | 'baixo' | 'vencendo' | 'vencido' | 'ok' => {
    const qtdDisponivel = Number(p?.qtdDisponivel || 0) || 0;
    if (qtdDisponivel <= 0) return 'critico';
    const venc = parseValidade(String(p?.validade || ''));
    if (venc) {
      const diffDias = (venc.getTime() - Date.now()) / (1000 * 60 * 60 * 24);
      if (diffDias < 0) return 'vencido';
      if (diffDias < 90) return 'vencendo';
    }
    if (qtdDisponivel <= 10) return 'baixo';
    return 'ok';
  };

  const indicadores = useMemo(() => {
    const totalProdutos = produtos.length;
    const totalItens = produtos.reduce((acc, p) => {
      const qtdDisponivel = Number(p?.qtdDisponivel || 0) || 0;
      return acc + calcularTotalItemConsolidado(qtdDisponivel, p?.qtdPorApresentacao, p?.unidadesPorConteudo, p?.unidade ?? (p as any)?.uCom);
    }, 0);
    const criticoBaixo = produtos.filter((p) => {
      const st = getStatusEstoque(p);
      return st === 'critico' || st === 'baixo';
    }).length;
    const vencendoVencido = produtos.filter((p) => {
      const st = getStatusEstoque(p);
      return st === 'vencendo' || st === 'vencido';
    }).length;
    return {
      totalProdutos,
      totalItens,
      criticoBaixo,
      vencendoVencido,
      solicitacoesPendentes: solicitacoes.filter((s) => s.status === 'Pendente' || s.status === 'Aprovada').length,
    };
  }, [produtos, solicitacoes]);

  const actions = [
    {
      label: 'Nova Solicitação',
      desc: 'Criar pedido da unidade',
      icon: 'M12 4v16m8-8H4',
      action: () => navigate(`/nova-solicitacao/${slugAtual}`),
    },
    {
      label: 'Receber Materiais',
      desc: 'Dar entrada no estoque da unidade',
      icon: 'M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10',
      action: () => navigate(`/receber-materiais/${slugAtual}`),
    },
    {
      label: 'Meu Estoque',
      desc: 'Gerenciar o estoque próprio da unidade',
      icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
      action: () => navigate(`/estoque-unidade/${slugAtual}`),
    },
    {
      label: 'Amostras',
      desc: 'Abrir o mesmo módulo de amostras da matriz',
      icon: 'M19.428 15.428a2 2 0 00-1.428-.595h-1.5a2 2 0 01-2-2v-1.5a2 2 0 00-.595-1.428l-2.667-2.667a2 2 0 00-1.428-.595H8.5a2 2 0 00-2 2V18.5a2 2 0 002 2H18.5a2 2 0 002-2v-1.238a2 2 0 00-.595-1.428l-.477-.406z',
      action: () => navigate(`/app/amostras?fromUnidade=${encodeURIComponent(slugAtual)}`),
    },
  ];

  return (
    <UnidadeOperacionalShell
      slug={slugAtual}
      active="dashboard"
      title={nomeUnidade}
      subtitle="Dashboard da unidade"
      unidadeNome={nomeUnidade}
    >
      {erro && (
        <div className="mb-5">
          <div className="px-5 py-3 rounded-lg text-sm font-medium flex items-center justify-between gap-3 bg-red-50 text-red-700 border border-red-200">
            <div className="flex items-center gap-2">
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
              <span>{erro}</span>
            </div>
            <button
              onClick={() => setReloadKey((v) => v + 1)}
              className="px-3 py-1.5 bg-[#4169E1] hover:bg-[#3558C8] text-white rounded-lg text-xs font-medium transition"
            >
              Tentar novamente
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 mb-6">
        {[
          { label: 'Produtos no estoque', value: indicadores.totalProdutos, color: 'text-[#4169E1]' },
          {
            label: 'Total de itens',
            value: Number.isInteger(indicadores.totalItens)
              ? String(indicadores.totalItens)
              : indicadores.totalItens.toFixed(2).replace('.', ','),
            color: 'text-[#7C3AED]',
          },
          { label: 'Crítico/Baixo', value: indicadores.criticoBaixo, color: 'text-orange-600' },
          { label: 'Vencendo/Vencido', value: indicadores.vencendoVencido, color: 'text-red-600' },
          { label: 'Solicitações abertas', value: indicadores.solicitacoesPendentes, color: 'text-green-600' },
        ].map((stat) => (
          <div key={stat.label} className="bg-white p-5 rounded-2xl border border-[#E5E8F0] shadow-sm">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">{stat.label}</p>
            <p className={`text-2xl font-bold mt-1 ${stat.color}`}>{loading ? '...' : stat.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        {actions.map((action) => (
          <button
            key={action.label}
            onClick={action.action}
            className="bg-white border border-[#E5E8F0] rounded-xl p-5 text-left transition group hover:bg-[#EEF2FF] hover:border-[#4169E1]/30 cursor-pointer"
          >
            <div className="w-10 h-10 bg-[#EEF2FF] rounded-lg flex items-center justify-center mb-3 transition group-hover:bg-[#4169E1]">
              <svg className="w-5 h-5 text-[#4169E1] transition group-hover:text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={action.icon} />
              </svg>
            </div>
            <h3 className="text-sm font-medium text-gray-800 transition group-hover:text-[#4169E1]">{action.label}</h3>
            <p className="text-xs text-gray-400 mt-0.5">{action.desc}</p>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 bg-white rounded-xl border border-[#E5E8F0]">
          <div className="px-6 py-4 border-b border-[#E5E8F0] flex items-center justify-between">
            <h2 className="text-gray-800">Solicitações da unidade</h2>
            <button
              onClick={() => navigate(`/nova-solicitacao/${slugAtual}`)}
              className="text-[#4169E1] hover:text-[#3558C8] text-sm font-medium transition"
            >
              Nova solicitação
            </button>
          </div>
          <div className="overflow-x-auto">
            {solicitacoes.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-gray-400 text-sm">
                  {loading ? 'Carregando solicitações...' : 'Nenhuma solicitação encontrada.'}
                </p>
              </div>
            ) : (
              <table className="w-full">
                <thead className="bg-[#F5F7FB]">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Nº</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Data</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Itens</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F3F9]">
                  {solicitacoes.map((sol) => (
                    <tr key={sol.id} className="hover:bg-[#F5F7FB] transition">
                      <td className="px-6 py-4 text-sm font-medium text-gray-900">#{sol.id}</td>
                      <td className="px-6 py-4 text-sm text-gray-400">{sol.data}</td>
                      <td className="px-6 py-4 text-sm text-gray-600">{sol.itens} itens</td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(sol.status)}`}>
                          {sol.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#E5E8F0]">
          <div className="px-6 py-4 border-b border-[#E5E8F0]">
            <h2 className="text-gray-800">Resumo operacional</h2>
          </div>
          <div className="p-6 space-y-4">
            <div className="rounded-xl bg-[#F8FAFC] border border-[#E5E8F0] p-4">
              <div className="text-xs text-gray-500 uppercase tracking-wide">Unidade ativa</div>
              <div className="text-sm font-semibold text-gray-900 mt-1">{nomeUnidade}</div>
              <div className="text-xs text-gray-500 mt-1">Slug: {slugAtual}</div>
            </div>
            <div className="rounded-xl bg-[#F8FAFC] border border-[#E5E8F0] p-4">
              <div className="text-xs text-gray-500 uppercase tracking-wide">Ações rápidas</div>
              <div className="mt-3 grid grid-cols-1 gap-2">
                <button
                  onClick={() => navigate(`/receber-materiais/${slugAtual}`)}
                  className="px-3 py-2 rounded-lg bg-[#4169E1] hover:bg-[#3558C8] text-white text-sm font-medium transition"
                >
                  Receber materiais
                </button>
                <button
                  onClick={() => navigate(`/estoque-unidade/${slugAtual}`)}
                  className="px-3 py-2 rounded-lg border border-[#E5E8F0] bg-white hover:bg-[#F5F7FB] text-gray-700 text-sm font-medium transition"
                >
                  Abrir estoque
                </button>
                <button
                  onClick={() => navigate(`/historico-unidade/${slugAtual}`)}
                  className="px-3 py-2 rounded-lg border border-[#E5E8F0] bg-white hover:bg-[#F5F7FB] text-gray-700 text-sm font-medium transition"
                >
                  Ver histórico
                </button>
                <button
                  onClick={() => navigate(`/app/amostras?fromUnidade=${encodeURIComponent(slugAtual)}`)}
                  className="px-3 py-2 rounded-lg border border-[#E5E8F0] bg-white hover:bg-[#F5F7FB] text-gray-700 text-sm font-medium transition"
                >
                  Abrir amostras
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </UnidadeOperacionalShell>
  );
}
