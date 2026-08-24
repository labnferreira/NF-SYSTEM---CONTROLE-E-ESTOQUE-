import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { setSession } from '../utils/session';
import { buildAuthHeaders } from '../utils/requestAuth';
import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { parseValidade } from '../utils/validade';
import { calcularTotalItemConsolidado } from '../utils/conteudo';

export default function DashboardMatriz() {
  const navigate = useNavigate();

  const API_BASE = `https://${projectId}.supabase.co/functions/v1/server`;

  const [produtos, setProdutos] = useState<any[]>([]);

  useEffect(() => {
    let alive = true;
    const carregar = async (silent?: boolean) => {
      try {
        const res = await fetch(`${API_BASE}/produtos`, {
          headers: { Authorization: `Bearer ${publicAnonKey}`, ...buildAuthHeaders() },
        });
        if (!res.ok) {
          if (!silent) setProdutos([]);
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!alive) return;
        setProdutos(Array.isArray(data?.produtos) ? data.produtos : []);
      } catch {
        if (!alive) return;
        if (!silent) setProdutos([]);
      }
    };

    carregar(false);
    const t = setInterval(() => carregar(true), 12000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const getStatusEstoque = (p: any): 'critico' | 'baixo' | 'vencendo' | 'vencido' | 'ok' => {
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
      const qtdPorApresentacao = (p as any)?.qtdPorApresentacao ?? p?.nfeDetails?.qtdPorApresentacao;
      const unidadesPorConteudo = (p as any)?.unidadesPorConteudo ?? p?.nfeDetails?.unidadesPorConteudo;
      return acc + calcularTotalItemConsolidado(qtdDisponivel, qtdPorApresentacao, unidadesPorConteudo, p?.unidade ?? (p as any)?.uCom);
    }, 0);

    const criticoBaixo = produtos.filter((p) => {
      const st = getStatusEstoque(p);
      return st === 'critico' || st === 'baixo';
    }).length;

    const vencendoVencido = produtos.filter((p) => {
      const st = getStatusEstoque(p);
      return st === 'vencendo' || st === 'vencido';
    }).length;

    const valorTotalEst = produtos.reduce((acc, p) => {
      const qtdDisponivel = Number(p?.qtdDisponivel || 0) || 0;
      const valorUnitario = Number(p?.nfeDetails?.valorUnitario || 0) || 0;
      return acc + qtdDisponivel * valorUnitario;
    }, 0);

    return {
      totalProdutos,
      totalItens,
      criticoBaixo,
      vencendoVencido,
      valorTotalEst,
    };
  }, [produtos]);

  const solicitacoes: { id: string; unidade: string; slug: string; data: string; status: string }[] = [];

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Pendente':  return 'bg-yellow-100 text-yellow-800';
      case 'Separando': return 'bg-blue-100 text-blue-800';
      case 'Enviado':   return 'bg-purple-100 text-purple-800';
      case 'Recebido':  return 'bg-green-100 text-green-800';
      default:          return 'bg-gray-100 text-gray-800';
    }
  };

  const navItems = [
    { label: 'Dashboard',      icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6', active: true,  action: null },
    { label: 'Solicitações',   icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2', active: false, action: () => navigate('/solicitacoes') },
    { label: 'Estoque Central',icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4', active: false, action: () => navigate('/estoque-central') },
    { label: 'Transferências', icon: 'M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4', active: false, action: null, disabled: true },
    { label: 'Relatórios',     icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z', active: false, action: null, disabled: true },
    { label: 'Unidades', icon: 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-2 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4', active: false, action: () => navigate('/app/configuracoes/unidades') },
  ];

  return (
    <div className="min-h-screen bg-[#F5F7FB]">
      {/* Header */}
      <header className="bg-white border-b border-[#E5E8F0]">
        <div className="px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-[#4169E1] rounded-lg flex items-center justify-center">
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
            </div>
            <div>
              <h1 className="text-gray-900">Dashboard Matriz</h1>
              <p className="text-xs text-gray-400">Estoque Central</p>
            </div>
          </div>
          <button
            onClick={() => {
              setSession(null);
              navigate('/');
            }}
            className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
            Sair
          </button>
        </div>
      </header>

      <div className="flex flex-col md:flex-row">
        {/* Sidebar */}
        <aside className="w-full md:w-60 bg-white border-b md:border-b-0 md:border-r border-[#E5E8F0] md:min-h-[calc(100vh-57px)]">
          <nav className="p-3 flex gap-1 md:gap-0.5 md:flex-col overflow-x-auto md:overflow-visible">
            {navItems.map((item) => (
              <button
                key={item.label}
                onClick={item.action ?? undefined}
                disabled={'disabled' in item && item.disabled}
                className={`w-auto md:w-full shrink-0 flex items-center gap-3 text-left px-3 py-2.5 rounded-lg transition text-sm whitespace-nowrap ${
                  item.active
                    ? 'bg-[#EEF2FF] text-[#4169E1] font-medium'
                    : 'disabled' in item && item.disabled
                      ? 'text-gray-300 cursor-not-allowed'
                      : 'text-gray-600 hover:bg-[#F5F7FB] hover:text-gray-900'
                }`}
              >
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={item.icon} />
                </svg>
                {item.label}
              </button>
            ))}
          </nav>
        </aside>

        {/* Main */}
        <main className="flex-1 p-4 sm:p-6">
          {/* Stats */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 mb-6">
            {[
              { label: 'Total de Produtos', value: indicadores.totalProdutos, color: 'text-[#4169E1]' },
              {
                label: 'Total de Itens',
                value: Number.isInteger(indicadores.totalItens)
                  ? String(indicadores.totalItens)
                  : indicadores.totalItens.toFixed(2).replace('.', ','),
                color: 'text-[#7C3AED]',
              },
              { label: 'Crítico/Baixo', value: indicadores.criticoBaixo, color: 'text-orange-600' },
              { label: 'Vencendo/Vencido', value: indicadores.vencendoVencido, color: 'text-red-600' },
              {
                label: 'Valor Total (Est.)',
                value: new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(indicadores.valorTotalEst),
                color: 'text-green-600',
              },
            ].map((stat, index) => (
              <div key={index} className="bg-white p-5 rounded-2xl border border-[#E5E8F0] shadow-sm">
                <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">{stat.label}</p>
                <p className={`text-2xl font-bold mt-1 ${stat.color}`}>{stat.value}</p>
              </div>
            ))}
          </div>

          {/* Solicitações Recentes */}
          <div className="bg-white rounded-xl border border-[#E5E8F0]">
            <div className="px-6 py-4 border-b border-[#E5E8F0] flex items-center justify-between">
              <h2 className="text-gray-800">Solicitações Recentes</h2>
              <button
                onClick={() => navigate('/solicitacoes')}
                className="text-[#4169E1] hover:text-[#3558C8] text-sm font-medium transition"
              >
                Ver todas →
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-[#F5F7FB]">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Nº</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Unidade</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Data</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Status</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F3F9]">
                  {solicitacoes.map((sol) => (
                    <tr key={sol.id} className="hover:bg-[#F5F7FB] transition">
                      <td className="px-6 py-4 text-sm font-medium text-gray-900">#{sol.id}</td>
                      <td className="px-6 py-4 text-sm text-gray-600">{sol.unidade}</td>
                      <td className="px-6 py-4 text-sm text-gray-400">{sol.data}</td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(sol.status)}`}>
                          {sol.status}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <button
                          onClick={() => navigate(`/separacao/${sol.id}`)}
                          className="text-[#4169E1] hover:text-[#3558C8] text-sm font-medium transition"
                        >
                          Abrir →
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
