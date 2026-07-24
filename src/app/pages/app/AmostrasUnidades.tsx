import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import AmostrasShell from '../../components/AmostrasShell';
import { useNavigate } from 'react-router';
import { AmostrasUnit, AmostrasUser, amostrasListUnits, amostrasMe } from '../../utils/amostrasApi';
import { setSession } from '../../utils/session';

export default function AmostrasUnidades() {
  const navigate = useNavigate();
  const [user, setUser] = useState<AmostrasUser | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<AmostrasUnit[]>([]);

  const logout = () => {
    setSession(null);
    navigate('/', { replace: true });
  };

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const me = await amostrasMe();
      setUser(me);
      const units = await amostrasListUnits();
      setItems(Array.isArray(units) ? units : []);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  if (!user) {
    return (
      <div className="space-y-4 bg-zinc-50">
        {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 shadow-sm">{error}</div> : null}
        <div className="rounded-xl border border-zinc-200 bg-white shadow-sm p-5 text-sm text-zinc-600">
          {loading ? 'Carregando...' : 'Não foi possível carregar as unidades.'}
        </div>
      </div>
    );
  }

  return (
    <AmostrasShell title="Unidades" user={user}>
      {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 shadow-sm">{error}</div> : null}
      <div className="rounded-xl border border-zinc-200 bg-white shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-200 bg-zinc-50/50 flex items-center justify-between">
          <div className="text-sm font-semibold text-zinc-900">Unidades</div>
          <button
            type="button"
            onClick={() => refresh()}
            disabled={loading}
            className="flex items-center justify-center rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 transition-all"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
            Atualizar
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200">
            <thead className="bg-zinc-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-zinc-500 uppercase tracking-wider">Unidade</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-zinc-500 uppercase tracking-wider">Código</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-zinc-500 uppercase tracking-wider">Status</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-zinc-200">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-6 py-10 text-center text-sm text-zinc-500">
                    Nenhuma unidade encontrada.
                  </td>
                </tr>
              ) : (
                items.map((u) => (
                  <tr key={u.id} className="hover:bg-zinc-50 transition-colors">
                    <td className="px-6 py-4 text-sm font-medium text-zinc-900">{u.name}</td>
                    <td className="px-6 py-4 text-sm text-zinc-600">{u.code}</td>
                    <td className="px-6 py-4 text-sm text-zinc-600">{u.active ? 'Ativa' : 'Inativa'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AmostrasShell>
  );
}
