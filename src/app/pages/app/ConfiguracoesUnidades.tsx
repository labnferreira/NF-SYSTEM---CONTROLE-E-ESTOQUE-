import ConfiguracoesAcessoRestrito from '../../components/ConfiguracoesAcessoRestrito';
import ConfiguracoesTabsNav from '../../components/ConfiguracoesTabsNav';
import SelecionarUnidade from '../SelecionarUnidade';
import { getSession } from '../../utils/session';
import { hasModuleAccess } from '../../utils/accessControl';

export default function ConfiguracoesUnidades() {
  const session = getSession();
  const canAccess = hasModuleAccess(session, 'configuracoes', 'read');

  return (
    <div className="space-y-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-2">
          <div className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Configurações</div>
          <h1 className="text-2xl font-semibold text-gray-900">Unidades da operação</h1>
          <p className="text-sm leading-6 text-gray-500">
            Cadastre, edite e acompanhe as unidades em um fluxo unificado dentro das configurações da matriz.
          </p>
        </div>
      </div>

      <ConfiguracoesTabsNav value="unidades" />

      {canAccess ? (
        <SelecionarUnidade embedded />
      ) : (
        <ConfiguracoesAcessoRestrito descricao="Somente o gestor pode cadastrar, editar e organizar as unidades vinculadas à matriz." />
      )}
    </div>
  );
}
