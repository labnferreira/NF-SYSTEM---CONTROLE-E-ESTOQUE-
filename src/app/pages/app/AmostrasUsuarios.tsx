import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Loader2, Search } from 'lucide-react';
import AmostrasShell from '../../components/AmostrasShell';
import { AmostrasUser, AmostrasUnit, amostrasListUsers, amostrasListUnits, amostrasMe } from '../../utils/amostrasApi';
import { listarUsuariosEquipe, type EquipeUsuarioResumo } from '../../utils/equipeApi';
import { formatarPermissaoAmostras, resolverCapacidadesAmostras, rotularPerfilAmostras } from '../../utils/amostrasPermissoes';
import { getSession } from '../../utils/session';

type UsuarioAmostrasView = {
  id: string;
  nome: string;
  email: string;
  perfil: string;
  grupoAcesso: 'Matriz / Admin' | 'Unidade';
  unidade: string;
  nivel: string;
  status: string;
  permissaoAmostras: string;
  telas: string;
};

const normalizarTexto = (value: string) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const obterTelaPorPerfil = (role: string) =>
  String(role || '').trim().toLowerCase() === 'unidade'
    ? 'Dashboard da própria unidade'
    : 'Dashboard, Unidades e Usuários';

const badgeGrupoAcesso = (grupo: UsuarioAmostrasView['grupoAcesso']) =>
  grupo === 'Matriz / Admin'
    ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
    : 'border-emerald-200 bg-emerald-50 text-emerald-700';

export default function AmostrasUsuarios() {
  const session = getSession();
  const [user, setUser] = useState<AmostrasUser | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [usuarios, setUsuarios] = useState<UsuarioAmostrasView[]>([]);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const [me, users, units, equipe] = await Promise.all([
        amostrasMe(),
        amostrasListUsers(),
        amostrasListUnits(),
        listarUsuariosEquipe(),
      ]);

      setUser(me);

      const unitsArray = Array.isArray(units) ? units : [];
      const equipeArray = Array.isArray(equipe) ? equipe : [];
      const usersArray = Array.isArray(users) ? users : [];
      const unidadePorSlugOuId = new Map<string, AmostrasUnit>();

      for (const unidade of unitsArray) {
        if (unidade.id) unidadePorSlugOuId.set(String(unidade.id), unidade);
        if (unidade.code) unidadePorSlugOuId.set(String(unidade.code), unidade);
      }

      const equipePorEmail = new Map<string, EquipeUsuarioResumo>();
      for (const usuario of equipeArray) {
        const email = String(usuario.email || '').trim().toLowerCase();
        if (!email || equipePorEmail.has(email)) continue;
        equipePorEmail.set(email, usuario);
      }

      const itens = usersArray.map((usuario) => {
        const email = String(usuario.username || '').trim().toLowerCase();
        const equipeUsuario = equipePorEmail.get(email);
        const role = String(equipeUsuario?.role || usuario.role || '').trim();
        const unidadeSlug = String(equipeUsuario?.unidadeSlug || usuario.unit_id || '').trim();
        const unidade = unidadePorSlugOuId.get(unidadeSlug);
        const permissao =
          equipeUsuario?.permissions?.rights?.amostras ||
          equipeUsuario?.permissions?.rights?.rastreabilidade;
        const grupoAcesso =
          role.toLowerCase() === 'gestor' || role.toLowerCase() === 'admin' || !unidadeSlug
            ? 'Matriz / Admin'
            : 'Unidade';

        return {
          id: usuario.id,
          nome: String(usuario.full_name || equipeUsuario?.nome || usuario.username || 'Sem nome'),
          email: email || '-',
          perfil: rotularPerfilAmostras(role || usuario.role),
          grupoAcesso,
          unidade: unidade?.name || (grupoAcesso === 'Matriz / Admin' ? 'Matriz' : unidadeSlug || '-'),
          nivel: String(equipeUsuario?.organizationalLevel || '-'),
          status: usuario.active ? 'Ativo' : 'Inativo',
          permissaoAmostras: formatarPermissaoAmostras(permissao, role || usuario.role),
          telas: obterTelaPorPerfil(role || usuario.role),
        } satisfies UsuarioAmostrasView;
      });

      setUsuarios(itens);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const capacidades = resolverCapacidadesAmostras(session, user);

  const usuariosFiltrados = useMemo(() => {
    const termo = normalizarTexto(busca);
    if (!termo) return usuarios;
    return usuarios.filter((usuario) =>
      [usuario.nome, usuario.email, usuario.perfil, usuario.unidade, usuario.nivel, usuario.permissaoAmostras]
        .some((campo) => normalizarTexto(campo).includes(termo)),
    );
  }, [busca, usuarios]);

  const grupoMatriz = usuariosFiltrados.filter((usuario) => usuario.grupoAcesso === 'Matriz / Admin');
  const grupoUnidade = usuariosFiltrados.filter((usuario) => usuario.grupoAcesso === 'Unidade');

  if (!user) {
    return (
      <div className="space-y-4 bg-zinc-50">
        {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 shadow-sm">{error}</div> : null}
        <div className="rounded-xl border border-zinc-200 bg-white shadow-sm p-5 text-sm text-zinc-600">
          {loading ? 'Carregando...' : 'Não foi possível carregar os usuários.'}
        </div>
      </div>
    );
  }

  const renderTabela = (titulo: string, descricao: string, items: UsuarioAmostrasView[]) => (
    <div className="rounded-2xl border border-zinc-200 bg-white shadow-sm overflow-hidden">
      <div className="border-b border-zinc-200 px-6 py-4 bg-zinc-50/70">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">{titulo}</h2>
            <p className="mt-1 text-xs text-zinc-500">{descricao}</p>
          </div>
          <span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold ${badgeGrupoAcesso(titulo as UsuarioAmostrasView['grupoAcesso'])}`}>
            {items.length} usuário(s)
          </span>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-zinc-200">
          <thead className="bg-white">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-zinc-500">Usuário</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-zinc-500">Perfil</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-zinc-500">Unidade</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-zinc-500">Nível</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-zinc-500">Permissão em amostras</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-zinc-500">Telas liberadas</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-zinc-500">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 bg-white">
            {items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-sm text-zinc-500">
                  Nenhum usuário encontrado nesse grupo.
                </td>
              </tr>
            ) : (
              items.map((usuario) => (
                <tr key={usuario.id} className="hover:bg-zinc-50 transition-colors">
                  <td className="px-4 py-4">
                    <div className="text-sm font-medium text-zinc-900">{usuario.nome}</div>
                    <div className="text-xs text-zinc-500">{usuario.email}</div>
                  </td>
                  <td className="px-4 py-4 text-sm text-zinc-700">{usuario.perfil}</td>
                  <td className="px-4 py-4 text-sm text-zinc-700">{usuario.unidade}</td>
                  <td className="px-4 py-4 text-sm text-zinc-700">{usuario.nivel}</td>
                  <td className="px-4 py-4 text-sm text-zinc-700">{usuario.permissaoAmostras}</td>
                  <td className="px-4 py-4 text-sm text-zinc-700">{usuario.telas}</td>
                  <td className="px-4 py-4">
                    <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                      {usuario.status}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <AmostrasShell title="Usuários" user={user}>
      {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 shadow-sm">{error}</div> : null}

      <div className="grid grid-cols-1 xl:grid-cols-[1.4fr_1fr] gap-6">
        <div className="rounded-2xl border border-zinc-200 bg-white shadow-sm p-6">
          <div className="inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-[11px] font-semibold text-indigo-700">
            Hierarquia operacional
          </div>
          <h2 className="mt-3 text-xl font-semibold text-zinc-900">Perfis que dirigem o módulo de amostras</h2>
          <p className="mt-2 text-sm leading-6 text-zinc-600">
            Aqui a gente separa o que é gestão global da matriz do que é operação da unidade. Assim fica claro quem pode alterar regras, acompanhar
            o consolidado e quem trabalha só no fluxo do próprio posto.
          </p>
          <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4">
              <div className="text-sm font-semibold text-indigo-900">Admin / Matriz</div>
              <p className="mt-2 text-sm text-indigo-900/80">
                Perfil para quem administra todas as unidades, visualiza discrepâncias gerais, exporta relatórios e ajusta permissões.
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
              <div className="text-sm font-semibold text-emerald-900">Unidade</div>
              <p className="mt-2 text-sm text-emerald-900/80">
                Perfil focado na operação local: registra movimentações, consulta o próprio histórico e não altera a configuração global do módulo.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white shadow-sm p-6">
          <div className="text-sm font-semibold text-zinc-900">Leitura atual do módulo</div>
          <div className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-4">
              <span className="text-zinc-500">Perfil logado</span>
              <span className="font-semibold text-zinc-900">{capacidades.perfilLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-zinc-500">Escopo</span>
              <span className="font-semibold text-zinc-900 text-right">{capacidades.escopoLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-zinc-500">Permissão em amostras</span>
              <span className="font-semibold text-zinc-900 text-right">{capacidades.resumoPermissoes}</span>
            </div>
          </div>
          <div className="mt-5 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Ajuste fino</div>
            <p className="mt-2 text-sm text-zinc-600">
              A criação, edição de níveis e permissões detalhadas continua centralizada na equipe para manter o mesmo padrão do restante do sistema.
            </p>
            <Link
              to="/app/configuracoes/equipe"
              className="mt-4 inline-flex rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 transition-colors"
            >
              Abrir gestão completa de permissões
            </Link>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-zinc-200 bg-white shadow-sm p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">Usuários vinculados ao módulo</h2>
            <p className="mt-1 text-xs text-zinc-500">Busca por nome, e-mail, unidade, nível ou permissão.</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <label className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Pesquisar usuário..."
                className="w-full min-w-[260px] rounded-lg border border-zinc-300 bg-white py-2 pl-9 pr-3 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
              />
            </label>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              className="inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 transition-colors"
            >
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Atualizar
            </button>
          </div>
        </div>
      </div>

      {renderTabela(
        'Matriz / Admin',
        'Usuários que podem operar o consolidado da matriz e, quando aplicável, administrar permissões.',
        grupoMatriz,
      )}

      {renderTabela(
        'Unidade',
        'Usuários ligados à operação local, com visibilidade restrita ao fluxo da própria unidade.',
        grupoUnidade,
      )}
    </AmostrasShell>
  );
}
