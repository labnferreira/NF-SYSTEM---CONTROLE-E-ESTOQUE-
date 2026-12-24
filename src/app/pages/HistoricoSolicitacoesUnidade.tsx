import { Fragment, useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { ChevronDown, ChevronUp, Package2 } from 'lucide-react';
import { buildAuthHeaders } from '../utils/requestAuth';
import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { formatarErro } from '../utils/formatarErro';
import UnidadeOperacionalShell from '../components/UnidadeOperacionalShell';
import { buscarUnidadePorSlug } from '../utils/unidadesApi';

type SolicitacaoItem = {
  id: string;
  criadaEm: string;
  status: string;
  justificativa?: string;
  mensagemHistorico?: string;
  decisoes?: Record<string, { status?: string; justificativa?: string }>;
  itens: Array<{
    id?: string;
    produto?: string;
    codigo?: string;
    unidade?: string;
    quantidade?: number;
    estoqueUnidade?: number;
    status?: string;
    justificativa?: string;
  }>;
};

type EnvioMatrizEvento = {
  id: string;
  at: string;
  actorName?: string;
  actorEmail?: string;
  details?: {
    summary?: string;
    totalItens?: number;
    itens?: Array<{ nome?: string; codigo?: string; quantidade?: number; unidade?: string }>;
  };
};

const API_BASE = `https://${projectId}.supabase.co/functions/v1/server`;

export default function HistoricoSolicitacoesUnidade() {
  const { slug } = useParams<{ slug: string }>();
  const slugAtual = slug ?? '';
  const [nomeUnidade, setNomeUnidade] = useState('Unidade');
  const [items, setItems] = useState<SolicitacaoItem[]>([]);
  const [enviosMatriz, setEnviosMatriz] = useState<EnvioMatrizEvento[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [expandidos, setExpandidos] = useState<Record<string, boolean>>({});

  const toggleExpandido = (id: string) => {
    setExpandidos((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  useEffect(() => {
    if (!slugAtual) return;
    buscarUnidadePorSlug(slugAtual)
      .then((unidade) => setNomeUnidade(unidade?.nome || slugAtual))
      .catch(() => setNomeUnidade(slugAtual));
  }, [slugAtual]);

  useEffect(() => {
    if (!slugAtual) return;
    (async () => {
      try {
        setLoading(true);
        setErro(null);
        const [resSolicitacoes, resHistorico] = await Promise.all([
          fetch(`${API_BASE}/solicitacoes-unidade/${slugAtual}`, {
            headers: { Authorization: `Bearer ${publicAnonKey}`, ...buildAuthHeaders() },
          }),
          fetch(`${API_BASE}/estoque-unidade/${slugAtual}/historico?limit=80`, {
            headers: { Authorization: `Bearer ${publicAnonKey}`, ...buildAuthHeaders() },
          }).catch(() => null),
        ]);
        const data = await resSolicitacoes.json().catch(() => ({}));
        if (!resSolicitacoes.ok) throw new Error(String(data?.error || `HTTP ${resSolicitacoes.status}`));
        setItems(Array.isArray(data?.solicitacoes) ? data.solicitacoes : []);

        if (resHistorico && resHistorico.ok) {
          const histData = await resHistorico.json().catch(() => ({}));
          const eventos: EnvioMatrizEvento[] = Array.isArray(histData?.eventos) ? histData.eventos : [];
          setEnviosMatriz(
            eventos.filter((ev) => {
              const tipo = String((ev as any)?.details?.type || (ev as any)?.action || '').toLowerCase();
              const mov = String((ev as any)?.details?.movimento || '').toLowerCase();
              return mov === 'entrada' || tipo.includes('entrada') || tipo.includes('envio') || tipo.includes('recebimento') || (Array.isArray(ev?.details?.itens) && ev.details.itens.length > 0);
            })
          );
        } else {
          setEnviosMatriz([]);
        }
      } catch (e) {
        setErro(formatarErro(e));
        setItems([]);
      } finally {
        setLoading(false);
      }
    })();
  }, [slugAtual]);

  return (
    <UnidadeOperacionalShell
      slug={slugAtual}
      active="historico"
      title="Histórico de Solicitações"
      subtitle="Acompanhamento das solicitações da unidade"
      unidadeNome={nomeUnidade}
    >
      {erro && (
        <div className="mb-5 px-5 py-3 rounded-lg text-sm font-medium bg-red-50 text-red-700 border border-red-200">
          {erro}
        </div>
      )}

      <div className="space-y-6">
        {/* Envios de materiais da Matriz */}
        <div className="bg-white rounded-xl border border-[#E5E8F0] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E8F0] flex items-center justify-between">
            <div>
              <h2 className="text-gray-800 font-semibold">Envios de materiais da Matriz</h2>
              <p className="text-xs text-gray-400 mt-0.5">
                Materiais enviados e liberados pela Matriz para esta unidade
              </p>
            </div>
            <span className="text-xs text-gray-400">{enviosMatriz.length} envio(s)</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-[#F5F7FB]">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Data</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Materiais enviados</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase">Liberado por (Matriz)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F3F9]">
                {loading ? (
                  <tr>
                    <td colSpan={3} className="px-6 py-8 text-center text-gray-400">Carregando envios...</td>
                  </tr>
                ) : enviosMatriz.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-6 py-8 text-center text-gray-400">Nenhum envio de material registrado pela Matriz.</td>
                  </tr>
                ) : (
                  enviosMatriz.map((ev) => {
                    const itensEv = Array.isArray(ev.details?.itens) ? ev.details.itens : [];
                    const resumoItens = itensEv.length > 0
                      ? itensEv
                          .map((it) => `${it.quantidade ?? 0} ${it.unidade || 'un'} de ${it.nome || it.codigo || 'Item'}`)
                          .join(', ')
                      : ev.details?.summary || 'Envio de materiais da Matriz';
                    const responsavel = ev.actorName || ev.actorEmail || 'Matriz';
                    return (
                      <tr key={ev.id} className="hover:bg-[#F5F7FB] transition">
                        <td className="px-6 py-4 text-sm text-gray-500 whitespace-nowrap">
                          {ev.at ? new Date(ev.at).toLocaleString('pt-BR') : '-'}
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-800 font-medium">
                          Matriz enviou: {resumoItens}
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-700">
                          {responsavel}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Solicitações registradas */}
        <div className="bg-white rounded-xl border border-[#E5E8F0] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5E8F0] flex items-center justify-between">
          <h2 className="text-gray-800">Solicitações registradas</h2>
          <span className="text-xs text-gray-400">{items.length} registro(s)</span>
        </div>

        <div className="overflow-x-auto">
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
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-6 py-10 text-center text-gray-400">Carregando histórico...</td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-10 text-center text-gray-400">Nenhuma solicitação registrada.</td>
                </tr>
              ) : (
                items.map((item) => {
                  const listaItens = Array.isArray(item.itens) ? item.itens : [];
                  const isExpanded = Boolean(expandidos[item.id]);
                  return (
                    <Fragment key={item.id}>
                      <tr className="hover:bg-[#F5F7FB] transition">
                        <td className="px-6 py-4 text-sm font-medium text-gray-900">#{String(item.id).slice(0, 8)}</td>
                        <td className="px-6 py-4 text-sm text-gray-500">
                          {item.criadaEm ? new Date(item.criadaEm).toLocaleString('pt-BR') : '-'}
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-600">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span>{listaItens.length} item(ns)</span>
                            {listaItens.length > 0 && (
                              <button
                                type="button"
                                onClick={() => toggleExpandido(item.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E5E8F0] bg-white hover:bg-[#F5F7FB] text-xs font-semibold text-[#4169E1] transition cursor-pointer"
                              >
                                {isExpanded ? (
                                  <>
                                    Ocultar itens <ChevronUp className="w-3.5 h-3.5" />
                                  </>
                                ) : (
                                  <>
                                    Ver itens <ChevronDown className="w-3.5 h-3.5" />
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-700">{item.status || '-'}</td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-[#F8FAFF]">
                          <td colSpan={4} className="px-6 py-4 border-t border-dashed border-[#E5E8F0]">
                            <div className="space-y-2.5">
                              <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                                Itens solicitados
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {listaItens.map((it, idx) => {
                                  const dec = (it.id && item.decisoes?.[it.id]) || undefined;
                                  const statusItem = it.status || dec?.status;
                                  const justItem = it.justificativa || dec?.justificativa;
                                  return (
                                    <div
                                      key={it.id || `${item.id}-it-${idx}`}
                                      className="inline-flex flex-wrap items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-[#E5E8F0] text-gray-800 shadow-2xs"
                                    >
                                      <Package2 className="w-3.5 h-3.5 text-[#4169E1] shrink-0" />
                                      <span className="font-semibold">{it.produto || 'Item'}</span>
                                      <span className="px-1.5 py-0.5 rounded bg-[#F5F7FB] border border-[#E5E8F0] text-[11px] font-bold text-gray-900">
                                        Solicitado: {Number(it.quantidade) || 0}
                                      </span>
                                      {it.estoqueUnidade !== undefined && it.estoqueUnidade !== null && (
                                        <span className="px-1.5 py-0.5 rounded bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                                          Estoque inf.: {it.estoqueUnidade}
                                        </span>
                                      )}
                                      {statusItem === 'rejeitado' && (
                                        <span className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-700">
                                          Rejeitado{justItem ? `: ${justItem}` : ''}
                                        </span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                              {(item.mensagemHistorico || item.justificativa) && (
                                <p className="text-xs text-gray-600 pt-1">
                                  <strong className="text-gray-700">Observação:</strong>{' '}
                                  {item.mensagemHistorico || item.justificativa}
                                </p>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      </div>
    </UnidadeOperacionalShell>
  );
}
