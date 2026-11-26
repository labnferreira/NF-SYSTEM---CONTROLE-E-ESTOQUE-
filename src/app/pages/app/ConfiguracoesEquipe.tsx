import ConfiguracoesAcessoRestrito from '../../components/ConfiguracoesAcessoRestrito';
import ConfiguracoesTabsNav from '../../components/ConfiguracoesTabsNav';
import Equipe from './Equipe';
import { getSession } from '../../utils/session';
import { hasModuleAccess } from '../../utils/accessControl';
import { useLocation } from 'react-router';

export default function ConfiguracoesEquipe() {
  const session = getSession();
  const location = useLocation();
  const canAccess = hasModuleAccess(session, 'configuracoes', 'read');

  return (
    <div className="space-y-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-2">
          <div className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Configurações</div>
          <h1 className="text-2xl font-semibold text-gray-900">Equipe e acessos</h1>
          <p className="text-sm leading-6 text-gray-500">
            Centralize a criação de usuários, convites e permissões no mesmo fluxo de configuração da matriz.
          </p>
        </div>
      </div>

      <ConfiguracoesTabsNav value="equipe" />

      {canAccess ? (
        <Equipe key={location.key || location.pathname} />
      ) : (
        <ConfiguracoesAcessoRestrito descricao="Somente o gestor pode administrar colaboradores, convites e permissões da operação." />
      )}
    </div>
  );
}
