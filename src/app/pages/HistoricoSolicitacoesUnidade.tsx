import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { buildAuthHeaders } from '../utils/requestAuth';
import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { formatarErro } from '../utils/formatarErro';
import UnidadeOperacionalShell from '../components/UnidadeOperacionalShell';
import { buscarUnidadePorSlug } from '../utils/unidadesApi';

type SolicitacaoItem = {
  id: string;
  criadaEm: string;
  status: string;
  itens: Array<{ produto?: string; quantidade?: number }>;
};

const API_BASE = `https://${projectId}.supabase.co/functions/v1/make-server-6f68749b`;

export default function HistoricoSolicitacoesUnidade() {
  const { slug } = useParams<{ slug: string }>();
  const slugAtual = slug ?? '';
  const [nomeUnidade, setNomeUnidade] = useState('Unidade');
  const [items, setItems] = useState<SolicitacaoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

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
        const res = await fetch(`${API_BASE}/solicitacoes-unidade/${slugAtual}`, {
          headers: { Authorization: `Bearer ${publicAnonKey}`, ...buildAuthHeaders() },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(String(data?.error || `HTTP ${res.status}`));
        setItems(Array.isArray(data?.solicitacoes) ? data.solicitacoes : []);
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
                items.map((item) => (
                  <tr key={item.id} className="hover:bg-[#F5F7FB] transition">
                    <td className="px-6 py-4 text-sm font-medium text-gray-900">#{String(item.id).slice(0, 8)}</td>
                    <td className="px-6 py-4 text-sm text-gray-500">
                      {item.criadaEm ? new Date(item.criadaEm).toLocaleString('pt-BR') : '-'}
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-600">
                      {Array.isArray(item.itens) ? item.itens.length : 0} item(ns)
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-700">{item.status || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </UnidadeOperacionalShell>
  );
}
