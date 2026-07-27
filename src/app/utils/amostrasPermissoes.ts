import type { AmostrasUser } from './amostrasApi';
import { getModulePermission } from './accessControl';
import type { CrudPermission, Session } from './session';

export type AmostrasPerfilOperacional = 'matriz' | 'unidade';

export type AmostrasCapacidades = {
  perfil: AmostrasPerfilOperacional;
  perfilLabel: string;
  escopoLabel: string;
  descricaoPerfil: string;
  podeRegistrarAmostras: boolean;
  podeControlarRecebimento: boolean;
  podeSelecionarOutraUnidade: boolean;
  podeExportarDiscrepancias: boolean;
  podeVerUnidades: boolean;
  podeGerenciarUsuarios: boolean;
  telasDisponiveis: Array<'dashboard' | 'historico'>;
  permissoesModulo: CrudPermission;
  resumoPermissoes: string;
  responsabilidades: string[];
};

const formatarCrud = (permission: CrudPermission) => {
  if (permission.delete) return 'Leitura, edição e exclusão';
  if (permission.write) return 'Leitura e edição';
  if (permission.read) return 'Somente leitura';
  return 'Sem acesso';
};

export const rotularPerfilAmostras = (role: string) => {
  const normalizado = String(role || '').trim().toLowerCase();
  if (normalizado === 'gestor' || normalizado === 'admin') return 'Admin / Matriz';
  if (normalizado === 'unidade') return 'Usuário de unidade';
  if (normalizado === 'tecnico') return 'Técnico';
  if (normalizado === 'recepcao') return 'Recepção';
  if (normalizado === 'auditoria') return 'Auditoria';
  return normalizado || 'Usuário';
};

export const resolverCapacidadesAmostras = (
  session: Session | null,
  amostrasUser?: Pick<AmostrasUser, 'role' | 'unit_id'> | null,
): AmostrasCapacidades => {
  const roleSessao = String(session?.role || '').trim().toLowerCase();
  const roleAmostras = String(amostrasUser?.role || '').trim().toLowerCase();
  const perfil: AmostrasPerfilOperacional =
    roleSessao === 'unidade' || roleAmostras === 'unidade' ? 'unidade' : 'matriz';
  const permissoesModulo =
    roleSessao === 'gestor' || roleSessao === 'admin'
      ? { read: true, write: true, delete: true }
      : getModulePermission(session, 'amostras');

  if (perfil === 'unidade') {
    return {
      perfil,
      perfilLabel: 'Usuário de unidade',
      escopoLabel: 'Opera apenas a unidade vinculada',
      descricaoPerfil: 'Consulta o próprio fluxo de amostras e registra movimentações da unidade atual.',
      podeRegistrarAmostras: true,
      podeControlarRecebimento: false,
      podeSelecionarOutraUnidade: false,
      podeExportarDiscrepancias: false,
      podeVerUnidades: false,
      podeGerenciarUsuarios: false,
      telasDisponiveis: ['dashboard', 'historico'],
      permissoesModulo,
      resumoPermissoes: 'Registro operacional da própria unidade',
      responsabilidades: [
        'Registrar envios da unidade vinculada',
        'Acompanhar apenas eventos e discrepâncias do próprio posto',
        'Sem acesso à administração global do módulo',
      ],
    };
  }

  const podeGerenciarUsuarios = roleSessao === 'gestor' || roleSessao === 'admin';

  return {
    perfil,
    perfilLabel: 'Admin / Matriz',
    escopoLabel: 'Acompanha e configura toda a operação',
    descricaoPerfil: 'Visualiza todas as unidades, consolida discrepâncias e administra usuários e permissões do módulo.',
    podeRegistrarAmostras: Boolean(permissoesModulo.read || permissoesModulo.write || podeGerenciarUsuarios),
    podeControlarRecebimento: true,
    podeSelecionarOutraUnidade: true,
    podeExportarDiscrepancias: true,
    podeVerUnidades: true,
    podeGerenciarUsuarios,
    telasDisponiveis: ['dashboard', 'historico'],
    permissoesModulo,
    resumoPermissoes: podeGerenciarUsuarios ? 'Administração total do módulo' : formatarCrud(permissoesModulo),
    responsabilidades: [
      'Acompanhar o consolidado de todas as unidades',
      'Exportar relatórios e tratar discrepâncias globais',
      podeGerenciarUsuarios ? 'Gerenciar usuários, níveis e permissões' : 'Consultar usuários conforme o perfil liberado',
    ],
  };
};

export const formatarPermissaoAmostras = (permission: CrudPermission | undefined, role?: string) => {
  const normalizado = String(role || '').trim().toLowerCase();
  if (normalizado === 'gestor' || normalizado === 'admin') return 'Administração total';
  if (normalizado === 'unidade') return 'Operação da unidade';
  return formatarCrud(permission || {});
};
