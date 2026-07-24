import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from '../utils/requestAuth';

interface Solicitacao {
  id: string;
  unidadeSlug: string;
  unidadeNome: string;
  criadaEm: string;
  status: string;
  itens: Array<{ id: string; produto: string; codigo: string; unidade: string; quantidade: number }>;
}

const API_BASE = `https://${projectId}.supabase.co/functions/v1/make-server-6f68749b`;

const fmtData = (iso: string) => {
  try {
    const d = new Date(iso);
    return d.toLocaleString('pt-BR');
  } catch {
    return iso;
  }
};

export default function Solicitacoes() {
  const navigate = useNavigate();
  const [filtroStatus, setFiltroStatus] = useState('Todas');
  const [busca, setBusca] = useState('');
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [solicitacoes, setSolicitacoes] = useState<Solicitacao[]>([]);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Pendente':  return 'bg-yellow-100 text-yellow-800';
      case 'Aprovada':  return 'bg-blue-100 text-blue-800';
      case 'Enviada':   return 'bg-purple-100 text-purple-800';
      default:          return 'bg-gray-100 text-gray-800';
    }
  };

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        setErro(null);
        const res = await fetch(`${API_BASE}/solicitacoes`, {
          headers: { Authorization: `Bearer ${publicAnonKey}`, ...buildAuthHeaders() },
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error || `HTTP ${res.status}`);
        }
        const data = await res.json();
        const lista: Solicitacao[] = Array.isArray(data?.solicitacoes) ? data.solicitacoes : [];
        setSolicitacoes(lista);
      } catch (err) {
        setErro(String(err));
        setSolicitacoes([]);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const filtrosSolicitacoes = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return solicitacoes.filter(s => {
      const matchStatus = filtroStatus === 'Todas' || s.status === filtroStatus;
      const matchBusca = !b || s.id.toLowerCase().includes(b) || s.unidadeNome.toLowerCase().includes(b) || s.unidadeSlug.toLowerCase().includes(b);
      return matchStatus && matchBusca;
    });
  }, [busca, filtroStatus, solicitacoes]);

  const filterBtns = ['Todas', 'Pendente', 'Aprovada', 'Enviada'];

  return (
    <div className="min-h-screen bg-[#F5F7FB]">
      {/* Header */}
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
            <h1 className="text-gray-900">Solicitações</h1>
            <p className="text-xs text-gray-400">Gerenciar pedidos das unidades</p>
          </div>
        </div>
      </header>

      <div className="p-6">
        {/* Filtros */}
        <div className="bg-white rounded-xl border border-[#E5E8F0] px-5 py-4 mb-5">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-sm text-gray-500 font-medium">Filtrar por status:</span>
            {filterBtns.map((status) => (
              <button
                key={status}
                onClick={() => setFiltroStatus(status)}
                className={`px-4 py-1.5 rounded-lg text-sm font-medium transition ${
                  filtroStatus === status
                    ? 'bg-[#4169E1] text-white'
                    : 'bg-[#F5F7FB] text-gray-600 hover:bg-[#EEF2FF] hover:text-[#4169E1] border border-[#E5E8F0]'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {/* Tabela */}
        <div className="bg-white rounded-xl border border-[#E5E8F0]">
          <div className="px-6 py-4 border-b border-[#E5E8F0] flex items-center justify-between">
            <h2 className="text-gray-800">{filtrosSolicitacoes.length} solicitação(ões)</h2>
            <input
              type="text"
              value={busca}
              onChange={e => setBusca(e.target.value)}
              placeholder="Buscar por nº ou unidade..."
              className="px-4 py-2 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none bg-[#F5F7FB] text-sm"
            />
          </div>

          {loading ? (
            <div className="px-6 py-10 text-center text-sm text-gray-500">Carregando solicitações...</div>
          ) : erro ? (
            <div className="px-6 py-10 text-center text-sm text-red-600">Erro ao carregar: {erro}</div>
          ) : filtrosSolicitacoes.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-gray-500">Nenhuma solicitação encontrada</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-[#F5F7FB]">
                  <tr>
                    {['Nº Solicitação', 'Unidade', 'Data/Hora', 'Itens', 'Status', 'Ação'].map(col => (
                      <th key={col} className="px-6 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F3F9]">
                  {filtrosSolicitacoes.map((sol) => (
                    <tr key={sol.id} className="hover:bg-[#F5F7FB] transition">
                      <td className="px-6 py-4 text-sm font-medium text-gray-900">#{sol.id.slice(0, 8)}</td>
                      <td className="px-6 py-4 text-sm text-gray-600">{sol.unidadeNome}</td>
                      <td className="px-6 py-4 text-sm text-gray-400">{fmtData(sol.criadaEm)}</td>
                      <td className="px-6 py-4 text-sm text-gray-600 font-medium">{sol.itens.length} itens</td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(sol.status)}`}>
                          {sol.status}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <button
                          onClick={() => navigate(`/separacao/${sol.id}`)}
                          className="inline-flex items-center px-3 py-1.5 bg-[#4169E1] hover:bg-[#3558C8] text-white text-sm font-medium rounded-lg transition"
                        >
                          Abrir →
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
