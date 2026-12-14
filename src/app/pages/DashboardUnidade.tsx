import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  ChevronRight,
  ClipboardList,
  History,
  Package,
  PackageCheck,
  PlusCircle,
  TestTube2,
} from 'lucide-react';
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

      <div className="space-y-6">
        {/* Banner de boas-vindas (padrão Início da Matriz) */}
        <section className="bg-white rounded-2xl border border-[#E5E8F0] p-6 shadow-sm">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EEF2FF] text-[#3558C8] text-xs font-medium mb-3">
            <span className="w-2 h-2 rounded-full bg-[#4169E1]" />
            <span>Unidade ativa: {nomeUnidade}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
            NF System, Precisão em cada etapa da sua rotina.
          </h2>
          <p className="text-sm text-gray-500 mt-1.5 max-w-2xl">
            Reunimos aqui os caminhos que sua unidade mais usa e os atalhos que ajudam no dia a dia, para deixar a navegação mais prática, leve e natural.
          </p>
        </section>

        {/* Cards principais (padrão Páginas que acompanham sua rotina) */}
        <section className="bg-white rounded-2xl border border-[#E5E8F0] p-5 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-400">
            Mais acessadas pela unidade
          </p>
          <h3 className="text-base font-semibold text-gray-900 mt-0.5 mb-4">
            Páginas que acompanham sua rotina
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                label: 'Nova Solicitação',
                desc: 'Criar pedido de abastecimento para a matriz',
                icon: PlusCircle,
                softBg: 'bg-indigo-50 text-indigo-600',
                onClick: () => navigate(`/nova-solicitacao/${slugAtual}`),
              },
              {
                label: 'Meu Estoque',
                desc: 'Disponibilidade local e controle de insumos',
                icon: Package,
                softBg: 'bg-emerald-50 text-emerald-600',
                onClick: () => navigate(`/estoque-unidade/${slugAtual}`),
              },
              {
                label: 'Histórico',
                desc: 'Solicitações e envios de materiais da matriz',
                icon: History,
                softBg: 'bg-amber-50 text-amber-600',
                onClick: () => navigate(`/historico-unidade/${slugAtual}`),
              },
            ].map((card) => {
              const IconComp = card.icon;
              return (
                <button
                  key={card.label}
                  type="button"
                  onClick={card.onClick}
                  className="bg-[#F8FAFF] hover:bg-white border border-[#E5E8F0] hover:border-[#4169E1]/40 rounded-2xl p-4 text-left transition group shadow-2xs hover:shadow-sm cursor-pointer flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center gap-3 mb-3">
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${card.softBg}`}
                      >
                        <IconComp className="w-5 h-5" />
                      </span>
                      <div>
                        <h4 className="text-sm font-semibold text-gray-900 group-hover:text-[#3558C8] transition">
                          {card.label}
                        </h4>
                        <span className="text-[11px] text-gray-400">Acesso frequente</span>
                      </div>
                    </div>
                    <p className="text-xs text-gray-500 leading-relaxed">{card.desc}</p>
                  </div>
                  <div className="mt-4 pt-3 border-t border-[#E5E8F0] flex items-center justify-between text-xs font-medium text-[#3558C8]">
                    <span>Abrir módulo</span>
                    <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Outros acessos da unidade */}
        <section className="bg-white rounded-2xl border border-[#E5E8F0] p-5 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-400">
            Mais páginas disponíveis
          </p>
          <h3 className="text-base font-semibold text-gray-900 mt-0.5 mb-4">
            Outros acessos da unidade
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              {
                label: 'Amostras',
                icon: TestTube2,
                softBg: 'bg-violet-50 text-violet-600',
                onClick: () => navigate(`/app/amostras?fromUnidade=${encodeURIComponent(slugAtual)}`),
              },
              {
                label: 'Triagem das Coletas',
                icon: ClipboardList,
                softBg: 'bg-teal-50 text-teal-600',
                onClick: () => navigate(`/app/coleta?fromUnidade=${encodeURIComponent(slugAtual)}`),
              },
            ].map((item) => {
              const IconComp = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.onClick}
                  className="bg-white hover:bg-[#F8FAFF] border border-[#E5E8F0] hover:border-[#4169E1]/30 rounded-xl px-4 py-3.5 flex flex-col items-center justify-center gap-2 transition cursor-pointer group"
                >
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center ${item.softBg}`}
                  >
                    <IconComp className="w-4 h-4" />
                  </span>
                  <span className="text-xs font-medium text-gray-700 group-hover:text-[#3558C8]">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Indicadores de estoque e solicitações */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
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
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 mt-6">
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
