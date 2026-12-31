import { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import {
  atualizarPermissoesUsuario,
  criarConviteTerceirizado,
  criarUsuarioUnidade,
  EquipeUsuarioResumo,
  excluirUsuarioEquipe,
  listarUsuariosEquipe,
  MATRIZ_UNIDADE_VALUE,
} from '../../utils/equipeApi';
import { formatarErro } from '../../utils/formatarErro';
import { listarUnidades, UnidadeResumo } from '../../utils/unidadesApi';
import { buscarMinhaMatrizConfiguracao } from '../../utils/matrizConfiguracoesApi';
import { getSession } from '../../utils/session';
import { hasModuleAccess } from '../../utils/accessControl';
import ConfiguracoesAcessoRestrito from '../../components/ConfiguracoesAcessoRestrito';
import {
  DEFAULT_ORGANIZATIONAL_LEVELS,
  normalizeOrganizationalLevels,
  getOrganizationalLevelPermissions,
  getUserPermissionsOverride,
  normalizeFullPermissionsMap,
  saveUserPermissionsOverride,
  syncPermissionsConfigFromCloud,
  type OrganizationalLevelRulesMap,
  normalizeOrganizationalLevelRules,
  getOrganizationalLevelRulesMap,
  setOrganizationalLevelRulesMap,
  isOrganizationalLevelUnitOnly,
} from '../../utils/organizationalLevels';
import { normalizarEmail, validarEmail } from '../../utils/usuarioCadastro';

const roleLabel = (role: string) => {
  if (role === 'gestor') return 'Gestor';
  if (role === 'tecnico') return 'Técnico';
  if (role === 'recepcao') return 'Recepção';
  if (role === 'auditoria') return 'Auditoria';
  if (role === 'unidade') return 'Unidade';
  return role || 'Usuário';
};

type DireitoCrud = { read: boolean; write: boolean; delete: boolean };
type DireitosPorModulo = Record<string, DireitoCrud>;

const DIREITOS_CATEGORIAS = [
  {
    key: 'cadastros',
    label: 'Cadastros',
    modulos: [
      { key: 'pacientes', label: 'Pacientes' },
      { key: 'agenda', label: 'Agenda' },
    ],
  },
  {
    key: 'laboratorio',
    label: 'Laboratório',
    modulos: [
      { key: 'exames', label: 'Exames' },
      { key: 'laudos', label: 'Laudos' },
      { key: 'amostras', label: 'Amostras' },
      { key: 'coleta', label: 'Coleta' },
      { key: 'triagem-coletas', label: 'Triagem de Coletas' },
    ],
  },
  {
    key: 'operacao',
    label: 'Operação',
    modulos: [
      { key: 'equipamentos', label: 'Equipamentos' },
      { key: 'cotacao', label: 'Cotação' },
      { key: 'estoque', label: 'Estoque' },
      { key: 'solicitacoes', label: 'Solicitações' },
    ],
  },
  {
    key: 'gestao',
    label: 'Gestão',
    modulos: [
      { key: 'relatorios', label: 'Relatórios' },
      { key: 'financeiro', label: 'Financeiro' },
      { key: 'configuracoes', label: 'Configurações' },
    ],
  },
] as const;

const defaultDireito = (): DireitoCrud => ({ read: false, write: false, delete: false });

const normalizarDireitos = (value: unknown): DireitosPorModulo => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const entries = Object.entries(value as Record<string, any>);
  const result: DireitosPorModulo = {};
  for (const [key, item] of entries) {
    const moduleKey = String(key || '').trim();
    if (!moduleKey) continue;
    result[moduleKey] = {
      read: Boolean(item?.read),
      write: Boolean(item?.write),
      delete: Boolean(item?.delete),
    };
  }
  return result;
};

const nivelExigeUnidade = (nivel: string, levelRules?: OrganizationalLevelRulesMap) =>
  isOrganizationalLevelUnitOnly(nivel, levelRules);

const rolePorNivel = (nivel: string, levelRules?: OrganizationalLevelRulesMap) => {
  if (isOrganizationalLevelUnitOnly(nivel, levelRules)) {
    return 'unidade';
  }
  const value = String(nivel || '').toLowerCase();
  if (value.includes('direção') || value.includes('sócios') || value.includes('gerente geral')) return 'gestor';
  if (value.includes('supervisor de vendas') || value.includes('supervisor vendas')) return 'gestor';
  if (value.includes('recepcionista')) return 'recepcao';
  if (value.includes('tesoureiro')) return 'auditoria';
  if (value.includes('técnico') || value.includes('analista') || value.includes('qualidade')) return 'tecnico';
  return 'unidade';
};

const DIREITOS_MODULOS = DIREITOS_CATEGORIAS.flatMap((categoria) => categoria.modulos.map((modulo) => modulo.key));
const CRUD_LEITURA: DireitoCrud = { read: true, write: false, delete: false };
const CRUD_EDICAO: DireitoCrud = { read: true, write: true, delete: false };
const CRUD_TOTAL: DireitoCrud = { read: true, write: true, delete: true };

const montarDireitosAutomaticosPorNivel = (nivel: string): DireitosPorModulo => {
  const customPerms = getOrganizationalLevelPermissions(nivel);
  if (customPerms && Object.keys(customPerms).length > 0) {
    return customPerms;
  }

  const value = String(nivel || '').trim().toLowerCase();
  const direitos: DireitosPorModulo = {};
  const aplicar = (modulos: string[], crud: DireitoCrud) => {
    for (const modulo of modulos) {
      direitos[modulo] = { ...crud };
    }
  };

  if (!value) return direitos;

  if (value.includes('direção') || value.includes('sócios') || value.includes('gerente geral')) {
    aplicar(DIREITOS_MODULOS, CRUD_TOTAL);
    return direitos;
  }

  if (value.includes('gestor de qualidade') || value.includes('supervisor de qualidade')) {
    aplicar(['laudos', 'amostras', 'coleta', 'triagem-coletas', 'relatorios', 'exames'], CRUD_TOTAL);
    aplicar(['estoque', 'configuracoes'], CRUD_EDICAO);
    aplicar(['cotacao', 'financeiro', 'equipamentos'], CRUD_LEITURA);
    return direitos;
  }

  if (value.includes('coordenador do setor técnico') || value.includes('analista de nível superior')) {
    aplicar(['exames', 'laudos', 'amostras', 'coleta', 'triagem-coletas'], CRUD_EDICAO);
    aplicar(['estoque', 'equipamentos'], CRUD_EDICAO);
    aplicar(['relatorios', 'cotacao', 'solicitacoes'], CRUD_LEITURA);
    return direitos;
  }

  if (
    value.includes('técnico de análises clínicas') ||
    value.includes('aux. de laboratório') ||
    value.includes('técnico de unidade') ||
    value.includes('aux. laboratório') ||
    value.includes('técnico de lab')
  ) {
    aplicar(['exames', 'laudos', 'amostras', 'coleta', 'triagem-coletas'], CRUD_EDICAO);
    aplicar(['estoque', 'equipamentos', 'solicitacoes'], CRUD_LEITURA);
    return direitos;
  }

  if (value.includes('técnico de informática')) {
    aplicar(['equipamentos', 'configuracoes'], CRUD_TOTAL);
    aplicar(['relatorios', 'estoque'], CRUD_LEITURA);
    return direitos;
  }

  if (value.includes('tesoureiro')) {
    aplicar(['financeiro'], CRUD_TOTAL);
    aplicar(['relatorios'], CRUD_EDICAO);
    aplicar(['cotacao'], CRUD_LEITURA);
    return direitos;
  }

  if (value.includes('técnico administrativo')) {
    aplicar(['financeiro', 'cotacao', 'solicitacoes'], CRUD_EDICAO);
    aplicar(['relatorios', 'pacientes', 'agenda', 'estoque'], CRUD_LEITURA);
    return direitos;
  }

  if (value.includes('supervisor de vendas') || value.includes('supervisor vendas')) {
    aplicar(['cotacao', 'estoque', 'relatorios'], CRUD_TOTAL);
    aplicar(['financeiro', 'solicitacoes'], CRUD_EDICAO);
    return direitos;
  }

  if (value.includes('representante comercial')) {
    aplicar(['cotacao'], CRUD_EDICAO);
    aplicar(['relatorios', 'solicitacoes', 'financeiro'], CRUD_LEITURA);
    return direitos;
  }

  if (value.includes('recepcionista')) {
    aplicar(['pacientes', 'agenda', 'solicitacoes'], CRUD_EDICAO);
    aplicar(['exames', 'laudos', 'cotacao'], CRUD_LEITURA);
    return direitos;
  }

  if (value.includes('aux. de serviços gerais')) {
    aplicar(['estoque', 'equipamentos'], CRUD_LEITURA);
    return normalizeFullPermissionsMap(direitos);
  }

  return normalizeFullPermissionsMap(direitos);
};

export default function Equipe() {
  const session = getSession();
  const [abaPrincipal, setAbaPrincipal] = useState<'colaboradores' | 'criar' | 'terceirizado'>('colaboradores');
  const [unidades, setUnidades] = useState<UnidadeResumo[]>([]);
  const [loading, setLoading] = useState(true);
  const [erroCarregamento, setErroCarregamento] = useState<string | null>(null);
  const [niveisOrganizacionais, setNiveisOrganizacionais] = useState<string[]>(DEFAULT_ORGANIZATIONAL_LEVELS.slice());
  const [levelRules, setLevelRules] = useState<OrganizationalLevelRulesMap>(() => getOrganizationalLevelRulesMap());
  const [usuarios, setUsuarios] = useState<EquipeUsuarioResumo[]>([]);
  const [usuariosErro, setUsuariosErro] = useState<string | null>(null);
  const [usuariosLoading, setUsuariosLoading] = useState(true);
  const [configTab, setConfigTab] = useState<(typeof DIREITOS_CATEGORIAS)[number]['key']>('cadastros');
  const [configUsuario, setConfigUsuario] = useState<EquipeUsuarioResumo | null>(null);
  const [configNivel, setConfigNivel] = useState('');
  const [configCelular, setConfigCelular] = useState('');
  const [configDireitos, setConfigDireitos] = useState<DireitosPorModulo>({});
  const [configCanSendSameDayBox, setConfigCanSendSameDayBox] = useState(false);
  const [configErro, setConfigErro] = useState<string | null>(null);
  const [configFeedback, setConfigFeedback] = useState<string | null>(null);
  const [configSalvando, setConfigSalvando] = useState(false);
  const [permissoesModalAberto, setPermissoesModalAberto] = useState(false);

  const [manualErro, setManualErro] = useState<string | null>(null);
  const [manualFeedback, setManualFeedback] = useState<string | null>(null);
  const [manualSalvando, setManualSalvando] = useState(false);
  const [showSenha, setShowSenha] = useState(false);
  const [showConfirmarSenha, setShowConfirmarSenha] = useState(false);
  const [manualCreated, setManualCreated] = useState<{ login: string; usuario: string } | null>(null);
  const [manualForm, setManualForm] = useState({
    nome: '',
    email: '',
    celular: '',
    unidadeSlug: '',
    nivel: '',
    senha: '',
    confirmarSenha: '',
  });

  const [inviteErro, setInviteErro] = useState<string | null>(null);
  const [inviteFeedback, setInviteFeedback] = useState<string | null>(null);
  const [inviteSalvando, setInviteSalvando] = useState(false);
  const [inviteCreated, setInviteCreated] = useState<{ email: string; unidadeNome: string; expiresAt: string } | null>(null);
  const [inviteForm, setInviteForm] = useState({
    unidadeSlug: '',
    email: '',
  });

  const [excluirUsuario, setExcluirUsuario] = useState<EquipeUsuarioResumo | null>(null);
  const [excluirErro, setExcluirErro] = useState<string | null>(null);
  const [excluirSalvando, setExcluirSalvando] = useState(false);

  const senha = String(manualForm.senha || '');
  const confirmarSenha = String(manualForm.confirmarSenha || '');
  const rules = useMemo(
    () => [
      { label: 'Pelo menos 8 caracteres', ok: senha.length >= 8 },
      { label: 'Pelo menos uma letra maiúscula', ok: /[A-Z]/.test(senha) },
      { label: 'Pelo menos uma letra minúscula', ok: /[a-z]/.test(senha) },
      { label: 'Pelo menos um número', ok: /\d/.test(senha) },
      { label: 'Pelo menos um caractere especial', ok: /[^A-Za-z0-9]/.test(senha) },
    ],
    [senha],
  );
  const senhaOk = rules.every((rule) => rule.ok);
  const confirmarOk = Boolean(confirmarSenha) && confirmarSenha === senha;

  if (!hasModuleAccess(session, 'configuracoes', 'read')) {
    return (
      <ConfiguracoesAcessoRestrito descricao="O seu perfil atual não possui permissão para administrar colaboradores, convites e permissões da operação." />
    );
  }

  const IconEye = ({ open }: { open: boolean }) =>
    open ? (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M2.458 12C3.732 7.943 7.523 5 12 5c4.477 0 8.268 2.943 9.542 7-1.274 4.057-5.065 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
        />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ) : (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3l18 18M10.477 10.477a3 3 0 104.243 4.243" />
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M7.362 7.561C5.68 8.739 4.357 10.26 3.458 12c1.274 4.057 5.065 7 9.542 7 1.497 0 2.92-.33 4.191-.919M9.88 5.082A9.77 9.77 0 0112 5c4.477 0 8.268 2.943 9.542 7a11.772 11.772 0 01-2.213 3.592"
        />
      </svg>
    );

  const RuleIcon = ({ ok }: { ok: boolean }) =>
    ok ? (
      <svg className="w-4 h-4 text-green-600 shrink-0 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
      </svg>
    ) : (
      <svg className="w-4 h-4 text-red-600 shrink-0 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
      </svg>
    );

  const carregarUnidades = async () => {
    try {
      setLoading(true);
      setErroCarregamento(null);
      const data = [
        {
          id: MATRIZ_UNIDADE_VALUE,
          slug: MATRIZ_UNIDADE_VALUE,
          nome: 'Matriz',
          cidade: '',
          estado: '',
        },
        ...(await listarUnidades()),
      ];
      setUnidades(data);
      if (data.length) {
        setManualForm((prev) => ({ ...prev, unidadeSlug: prev.unidadeSlug || data[0].slug }));
        setInviteForm((prev) => ({ ...prev, unidadeSlug: prev.unidadeSlug || data[0].slug }));
      }
    } catch (e) {
      setErroCarregamento(formatarErro(e));
      setUnidades([]);
    } finally {
      setLoading(false);
    }
  };

  const carregarUsuarios = async () => {
    try {
      setUsuariosLoading(true);
      setUsuariosErro(null);
      const data = await listarUsuariosEquipe();
      setUsuarios(data);
    } catch (e) {
      setUsuariosErro(formatarErro(e));
      setUsuarios([]);
    } finally {
      setUsuariosLoading(false);
    }
  };

  useEffect(() => {
    void syncPermissionsConfigFromCloud().catch(() => false);
    carregarUnidades();
    carregarUsuarios();
    (async () => {
      try {
        const matriz = await buscarMinhaMatrizConfiguracao();
        const niveis = normalizeOrganizationalLevels((matriz as any)?.organizationalLevels);
        if (niveis.length) setNiveisOrganizacionais(niveis);
        const serverRules = normalizeOrganizationalLevelRules((matriz as any)?.organizationalLevelRules);
        if (Object.keys(serverRules).length > 0) {
          const merged = { ...getOrganizationalLevelRulesMap(), ...serverRules };
          setOrganizationalLevelRulesMap(merged);
          setLevelRules(merged);
        }
      } catch {
        setNiveisOrganizacionais(DEFAULT_ORGANIZATIONAL_LEVELS.slice());
      }
    })();

    const onPermissionsUpdated = () => {
      setLevelRules(getOrganizationalLevelRulesMap());
    };
    window.addEventListener('permissions_updated', onPermissionsUpdated);
    return () => {
      window.removeEventListener('permissions_updated', onPermissionsUpdated);
    };
  }, []);

  const unidadeLabel = (usuario?: Pick<EquipeUsuarioResumo, 'unidadeSlug'> | null) =>
    !usuario?.unidadeSlug || usuario.unidadeSlug === MATRIZ_UNIDADE_VALUE ? 'Matriz' : usuario.unidadeSlug;

  const abrirConfiguracao = (usuario: EquipeUsuarioResumo) => {
    const nivelTrim = String(usuario.organizationalLevel || '').trim();
    const userOverride = getUserPermissionsOverride(usuario.email);
    const levelPerms = nivelTrim ? getOrganizationalLevelPermissions(nivelTrim) : null;
    const direitosExistentes = normalizarDireitos(usuario.permissions?.rights);
    setConfigUsuario(usuario);
    setConfigNivel(nivelTrim);
    setConfigCelular(String(usuario.celular || '').trim());
    setConfigCanSendSameDayBox(Boolean(usuario.permissions?.canSendSameDayBox));
    if (userOverride && Object.keys(userOverride).length > 0) {
      setConfigDireitos(userOverride);
    } else if (levelPerms && Object.keys(levelPerms).length > 0) {
      setConfigDireitos(levelPerms);
    } else if (Object.keys(direitosExistentes).length > 0) {
      setConfigDireitos(normalizeFullPermissionsMap(direitosExistentes));
    } else {
      setConfigDireitos(montarDireitosAutomaticosPorNivel(nivelTrim));
    }
    setConfigErro(null);
    setConfigFeedback(null);
    setConfigTab('cadastros');
    setPermissoesModalAberto(false);
  };

  const fecharConfiguracao = () => {
    setConfigUsuario(null);
    setConfigErro(null);
    setConfigFeedback(null);
    setPermissoesModalAberto(false);
  };

  const atualizarDireito = (moduleKey: string, action: keyof DireitoCrud, value: boolean) => {
    setConfigDireitos((prev) => ({
      ...prev,
      [moduleKey]: {
        ...(prev[moduleKey] || defaultDireito()),
        [action]: value,
      },
    }));
  };

  const marcarTodosCategoria = (categoriaKey: (typeof DIREITOS_CATEGORIAS)[number]['key'], action: keyof DireitoCrud, value: boolean) => {
    const categoria = DIREITOS_CATEGORIAS.find((item) => item.key === categoriaKey) || null;
    if (!categoria) return;
    setConfigDireitos((prev) => {
      const next = { ...prev };
      for (const modulo of categoria.modulos) {
        next[modulo.key] = {
          ...(next[modulo.key] || defaultDireito()),
          [action]: value,
        };
      }
      return next;
    });
  };

  const salvarConfiguracao = async () => {
    if (!configUsuario || configSalvando) return;
    try {
      setConfigSalvando(true);
      setConfigErro(null);
      setConfigFeedback(null);
      const direitosNormalizados = normalizeFullPermissionsMap(configDireitos);
      const celularTrim = String(configCelular || '').trim();
      const atualizado = await atualizarPermissoesUsuario(configUsuario.email, {
        organizationalLevel: configNivel || undefined,
        celular: celularTrim,
        rights: direitosNormalizados,
        manageStock: Boolean(direitosNormalizados?.estoque?.write || direitosNormalizados?.estoque?.delete),
        canSendSameDayBox: configCanSendSameDayBox,
      });
      if (atualizado) {
        setUsuarios((prev) => prev.map((item) => (item.email === atualizado.email ? atualizado : item)));
        setConfigUsuario(atualizado);
        setConfigNivel(String(atualizado.organizationalLevel || '').trim());
        setConfigCelular(String(atualizado.celular || celularTrim).trim());
        setConfigCanSendSameDayBox(Boolean(atualizado.permissions?.canSendSameDayBox));
        setConfigFeedback('Dados e permissões do colaborador salvos com sucesso.');
        setPermissoesModalAberto(false);
      }
    } catch (e) {
      setConfigErro(formatarErro(e));
    } finally {
      setConfigSalvando(false);
    }
  };

  const onSubmitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (manualSalvando) return;

    try {
      if (!manualForm.unidadeSlug) {
        setManualErro('Selecione uma unidade.');
        return;
      }
      if (!manualForm.nome.trim()) {
        setManualErro('Informe o usuário.');
        return;
      }
      const emailNormalizado = normalizarEmail(manualForm.email);
      const emailErro = validarEmail(emailNormalizado);
      if (emailErro) {
        setManualErro(emailErro);
        return;
      }
      if (!String(manualForm.nivel || '').trim()) {
        setManualErro('Selecione o nível do usuário.');
        return;
      }
      if (nivelExigeUnidade(manualForm.nivel, levelRules) && (!manualForm.unidadeSlug || manualForm.unidadeSlug === MATRIZ_UNIDADE_VALUE)) {
        setManualErro(`Para o nível ${manualForm.nivel}, é obrigatório selecionar uma unidade (não a Matriz).`);
        return;
      }
      if (!manualForm.unidadeSlug) {
        setManualErro('Selecione uma unidade.');
        return;
      }
      if (!senhaOk) {
        setManualErro('A senha não atende aos requisitos mínimos.');
        return;
      }
      if (!confirmarOk) {
        setManualErro('As senhas não coincidem.');
        return;
      }

      setManualSalvando(true);
      setManualErro(null);
      setManualFeedback(null);
      setManualCreated(null);
      const celularLimpo = String(manualForm.celular || '').trim();
      const user = await criarUsuarioUnidade({
        unidadeSlug: manualForm.unidadeSlug,
        nome: manualForm.nome,
        email: emailNormalizado,
        ...(celularLimpo ? { celular: celularLimpo } : {}),
        senha: manualForm.senha,
        role: rolePorNivel(manualForm.nivel, levelRules),
        organizationalLevel: manualForm.nivel,
      });
      const direitosIniciais = montarDireitosAutomaticosPorNivel(manualForm.nivel);
      saveUserPermissionsOverride(emailNormalizado, direitosIniciais);
      await atualizarPermissoesUsuario(emailNormalizado, {
        organizationalLevel: manualForm.nivel,
        ...(celularLimpo ? { celular: celularLimpo } : {}),
        rights: direitosIniciais,
        manageStock: Boolean(direitosIniciais?.estoque?.write || direitosIniciais?.estoque?.delete),
      }).catch(() => null);
      if (user?.login && user?.usuario) setManualCreated({ login: user.login, usuario: user.usuario });
      setManualFeedback('Usuário criado com sucesso.');
      setManualForm((prev) => ({ ...prev, nome: '', email: '', celular: '', senha: '', confirmarSenha: '' }));
      carregarUsuarios();
    } catch (e) {
      setManualErro(formatarErro(e));
    } finally {
      setManualSalvando(false);
    }
  };

  const onSubmitInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inviteSalvando) return;

    try {
      if (!inviteForm.unidadeSlug) {
        setInviteErro('Selecione uma unidade.');
        return;
      }
      if (!String(inviteForm.email || '').trim()) {
        setInviteErro('Informe o e-mail do novo usuário.');
        return;
      }

      setInviteSalvando(true);
      setInviteErro(null);
      setInviteFeedback(null);
      setInviteCreated(null);
      const convite = await criarConviteTerceirizado({
        unidadeSlug: inviteForm.unidadeSlug,
        email: inviteForm.email,
      });
      if (convite?.email && convite?.unidadeNome && convite?.expiresAt) {
        setInviteCreated({
          email: convite.email,
          unidadeNome: convite.unidadeNome,
          expiresAt: convite.expiresAt,
        });
      }
      setInviteFeedback('Convite enviado com sucesso. O usuário receberá um link temporário para cadastrar a própria senha.');
      setInviteForm((prev) => ({ ...prev, email: '' }));
      carregarUsuarios();
    } catch (e) {
      setInviteErro(formatarErro(e));
    } finally {
      setInviteSalvando(false);
    }
  };

  const confirmarExclusaoUsuario = async () => {
    if (!excluirUsuario || excluirSalvando) return;
    try {
      setExcluirSalvando(true);
      setExcluirErro(null);
      await excluirUsuarioEquipe(excluirUsuario.email);
      setUsuarios((prev) => prev.filter((item) => item.email !== excluirUsuario.email));
      setExcluirUsuario(null);
    } catch (e) {
      setExcluirErro(formatarErro(e));
    } finally {
      setExcluirSalvando(false);
    }
  };

  return (
    <div className="bg-white border border-[#E5E8F0] rounded-xl p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-gray-900 text-lg font-semibold">Equipe</h1>
          <p className="text-sm text-gray-500 mt-2">
            Gestão de colaboradores, perfis de acesso, escalas e responsabilidades. Este módulo é restrito ao gestor.
          </p>
        </div>
      </div>

      <div className="mt-5">
        {configUsuario ? (
          <div className="space-y-5">
            <div className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFC] p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <div className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Configuração do colaborador</div>
                  <h2 className="mt-2 text-xl font-semibold text-gray-900">{configUsuario.nome || 'Sem nome'}</h2>
                  <p className="mt-1 text-sm text-gray-500">{configUsuario.email}</p>
                </div>
                <button
                  type="button"
                  onClick={fecharConfiguracao}
                  className="inline-flex items-center justify-center rounded-xl border border-[#D7DCEC] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-[#F8FAFC]"
                >
                  Voltar para colaboradores
                </button>
              </div>
            </div>

            <Tabs value="informacoes">
              <TabsList className="bg-[#F5F7FB] border border-[#E5E8F0] flex-wrap h-auto">
                <TabsTrigger value="informacoes">Informações do usuário</TabsTrigger>
              </TabsList>

              <TabsContent value="informacoes" className="mt-5">
                {configErro ? (
                  <div className="mb-4 px-5 py-3 rounded-lg text-sm font-medium bg-red-50 text-red-700 border border-red-200">
                    {configErro}
                  </div>
                ) : null}
                {configFeedback ? (
                  <div className="mb-4 px-5 py-3 rounded-lg text-sm font-medium bg-green-50 text-green-700 border border-green-200">
                    {configFeedback}
                  </div>
                ) : null}

                <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.1fr_0.9fr]">
                  <div className="rounded-xl border border-[#E5E8F0] bg-white p-5">
                    <div className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Dados do colaborador</div>
                    <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                      <div className="rounded-xl border border-[#F1F3F9] bg-[#F8FAFC] px-4 py-3">
                        <div className="text-[11px] uppercase tracking-[0.12em] text-gray-400">Perfil</div>
                        <div className="mt-1 text-sm font-medium text-gray-900">{roleLabel(configUsuario.role)}</div>
                      </div>
                      <div className="rounded-xl border border-[#F1F3F9] bg-[#F8FAFC] px-4 py-3">
                        <div className="text-[11px] uppercase tracking-[0.12em] text-gray-400">Unidade</div>
                        <div className="mt-1 text-sm font-medium text-gray-900">{unidadeLabel(configUsuario)}</div>
                      </div>
                      <div className="rounded-xl border border-[#F1F3F9] bg-[#F8FAFC] px-4 py-3">
                        <div className="text-[11px] uppercase tracking-[0.12em] text-gray-400">E-mail</div>
                        <div className="mt-1 text-sm font-medium text-gray-900 break-all">{configUsuario.email}</div>
                      </div>
                    </div>

                    <div className="mt-4 rounded-xl border border-[#E5E8F0] bg-[#F8FAFC] p-4">
                      <label htmlFor="config-celular" className="block">
                        <span className="text-sm font-medium text-gray-800">Celular / WhatsApp do colaborador</span>
                        <input
                          id="config-celular"
                          type="tel"
                          value={configCelular}
                          onChange={(e) => setConfigCelular(e.target.value)}
                          placeholder="(83) 99999-9999"
                          disabled={configSalvando}
                          className="mt-1.5 w-full px-3 py-2.5 border border-[#D7DCEC] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none bg-white text-sm transition"
                        />
                      </label>
                      <p className="mt-1.5 text-xs text-gray-500">
                        Utilizado na Agenda de Coletas para enviar o roteiro diário diretamente no WhatsApp do coletador.
                      </p>
                      <div className="mt-3">
                        <button
                          type="button"
                          onClick={salvarConfiguracao}
                          disabled={configSalvando}
                          className="inline-flex items-center justify-center rounded-xl bg-[#4169E1] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#3558C8] disabled:opacity-60 cursor-pointer"
                        >
                          {configSalvando ? 'Salvando...' : 'Salvar celular e dados'}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#E5E8F0] bg-white p-5">
                    <div className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Níveis de acesso</div>
                    <h3 className="mt-2 text-base font-semibold text-gray-900">Selecione o nível do colaborador</h3>
                    <p className="mt-1 text-sm text-gray-500">
                      Escolha o nível organizacional, do mais alto ao mais operacional, para refletir a hierarquia desse usuário.
                    </p>
                    <p className="mt-2 text-xs text-[#3558C8]">
                      As permissões sugeridas são preenchidas automaticamente conforme o nível selecionado.
                    </p>

                    <label className="mt-4 block">
                      <span className="text-sm text-gray-700">Nível</span>
                      <select
                        value={configNivel}
                        onChange={(e) => {
                          const nextNivel = e.target.value;
                          setConfigNivel(nextNivel);
                          setConfigDireitos(montarDireitosAutomaticosPorNivel(nextNivel));
                        }}
                        className="mt-1 w-full px-3 py-2.5 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none bg-white text-sm transition"
                        disabled={configSalvando}
                      >
                        <option value="">Não definido</option>
                        {niveisOrganizacionais.map((nivel) => (
                          <option key={nivel} value={nivel}>
                            {nivel}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setPermissoesModalAberto(true)}
                        className="inline-flex items-center justify-center rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#3558C8]"
                      >
                        Abrir permissões
                      </button>
                      <button
                        type="button"
                        onClick={salvarConfiguracao}
                        disabled={configSalvando}
                        className="inline-flex items-center justify-center rounded-xl border border-[#D7DCEC] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-[#F8FAFC] disabled:opacity-60"
                      >
                        {configSalvando ? 'Salvando...' : 'Salvar nível'}
                      </button>
                    </div>
                  </div>
                </div>
              </TabsContent>
            </Tabs>
          </div>
        ) : (
        <Tabs value={abaPrincipal} onValueChange={(v) => setAbaPrincipal(v as any)}>
          <TabsList className="bg-[#F5F7FB] border border-[#E5E8F0] flex-wrap h-auto">
            <TabsTrigger value="colaboradores" onClick={() => setAbaPrincipal('colaboradores')}>Colaboradores</TabsTrigger>
            <TabsTrigger value="criar" onClick={() => setAbaPrincipal('criar')}>Criar usuário</TabsTrigger>
            <TabsTrigger value="terceirizado" onClick={() => setAbaPrincipal('terceirizado')}>Convite terceirizado</TabsTrigger>
          </TabsList>

          <TabsContent value="colaboradores" className="mt-5">
            <div className="space-y-4">
              {usuariosErro ? (
                <div className="px-5 py-3 rounded-lg text-sm font-medium bg-red-50 text-red-700 border border-red-200">
                  {usuariosErro}
                </div>
              ) : null}

              <div className="rounded-xl border border-[#E5E8F0] bg-[#F5F7FB] px-5 py-4 text-sm text-gray-600">
                Configure nível e direitos de cada usuário (ler, gravar e excluir) por módulo.
              </div>

              <div className="bg-white border border-[#E5E8F0] rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[860px] text-sm">
                    <thead className="bg-[#F5F7FB] text-xs uppercase text-gray-500">
                      <tr>
                        <th className="px-4 py-3 text-left font-medium">Usuário</th>
                        <th className="px-4 py-3 text-left font-medium">Perfil</th>
                        <th className="px-4 py-3 text-left font-medium">Nível</th>
                        <th className="px-4 py-3 text-left font-medium">Unidade</th>
                        <th className="px-4 py-3 text-right font-medium">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F3F9]">
                      {usuariosLoading ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-gray-400">
                            Carregando colaboradores...
                          </td>
                        </tr>
                      ) : usuarios.length ? (
                        usuarios.map((usuario) => {
                          const isProprioUsuario = Boolean(session?.email) && normalizarEmail(String(session?.email)) === normalizarEmail(usuario.email);
                          return (
                            <tr key={usuario.email} className="hover:bg-[#F8F9FC]">
                              <td className="px-4 py-3">
                                <div>
                                  <p className="font-medium text-gray-900">{usuario.nome || 'Sem nome'}</p>
                                  <p className="text-xs text-gray-500">{usuario.email}</p>
                                  {usuario.celular ? (
                                    <p className="text-xs text-emerald-700 font-medium mt-0.5">WhatsApp: {usuario.celular}</p>
                                  ) : null}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-gray-700">{roleLabel(usuario.role)}</td>
                              <td className="px-4 py-3 text-gray-700">{usuario.organizationalLevel || '-'}</td>
                              <td className="px-4 py-3 text-gray-700">{unidadeLabel(usuario)}</td>
                              <td className="px-4 py-3 text-right">
                                <div className="inline-flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => abrirConfiguracao(usuario)}
                                    className="inline-flex items-center justify-center rounded-xl border border-[#D7DCEC] bg-white px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-[#F8FAFC]"
                                  >
                                    Configurar
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isProprioUsuario}
                                    title={isProprioUsuario ? 'Você não pode excluir o próprio usuário.' : 'Excluir usuário'}
                                    onClick={() => {
                                      setExcluirUsuario(usuario);
                                      setExcluirErro(null);
                                    }}
                                    className="inline-flex items-center justify-center rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 transition hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed"
                                  >
                                    <svg className="w-4 h-4 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6M1 7h22M9 7V4a1 1 0 011-1h4a1 1 0 011 1v3" />
                                    </svg>
                                    Excluir
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-gray-400">
                            Nenhum colaborador encontrado para esta matriz.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="criar" className="mt-5">
            {erroCarregamento ? (
              <div className="mb-4 px-5 py-3 rounded-lg text-sm font-medium bg-red-50 text-red-700 border border-red-200">
                {erroCarregamento}
              </div>
            ) : null}

            {manualErro ? (
              <div className="mb-4 px-5 py-3 rounded-lg text-sm font-medium bg-red-50 text-red-700 border border-red-200">
                {manualErro}
              </div>
            ) : null}

            {manualFeedback ? (
              <div className="mb-4 px-5 py-3 rounded-lg text-sm font-medium bg-green-50 text-green-700 border border-green-200">
                {manualFeedback}
              </div>
            ) : null}

            {manualCreated ? (
              <div className="mb-4 px-5 py-3 rounded-lg text-sm font-medium bg-[#EEF2FF] text-[#1F3FB7] border border-[#C7D2FE]">
                ID do laboratório: {manualCreated.login} | Usuário: {manualCreated.usuario}
              </div>
            ) : null}

              <form onSubmit={onSubmitManual} className="grid grid-cols-1 lg:grid-cols-2 gap-4">
               <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-4 gap-4">
                <label htmlFor="manual-nome" className="block">
                  <span className="text-sm text-gray-700">Usuário</span>
                  <input
                    id="manual-nome"
                    value={manualForm.nome}
                    onChange={(e) => setManualForm((prev) => ({ ...prev, nome: e.target.value }))}
                    placeholder="ex.: monica"
                    className="mt-1 w-full px-3 py-2.5 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none bg-white text-sm transition"
                    disabled={manualSalvando}
                  />
                </label>

                 <label htmlFor="manual-email" className="block md:col-span-2">
                   <span className="text-sm text-gray-700">E-mail válido</span>
                   <input
                     id="manual-email"
                     type="email"
                     value={manualForm.email}
                     onChange={(e) => setManualForm((prev) => ({ ...prev, email: e.target.value }))}
                     placeholder="ex.: usuario@laboratorio.com"
                     className="mt-1 w-full px-3 py-2.5 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none bg-white text-sm transition"
                     disabled={manualSalvando}
                   />
                   <p className="mt-2 text-xs text-gray-500">
                     Este e-mail será usado como identificador real do usuário no sistema.
                   </p>
                 </label>

                <label htmlFor="manual-celular" className="block">
                  <span className="text-sm text-gray-700">Celular / WhatsApp</span>
                  <input
                    id="manual-celular"
                    type="tel"
                    value={manualForm.celular}
                    onChange={(e) => setManualForm((prev) => ({ ...prev, celular: e.target.value }))}
                    placeholder="(83) 99999-9999"
                    className="mt-1 w-full px-3 py-2.5 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none bg-white text-sm transition"
                    disabled={manualSalvando}
                  />
                  <p className="mt-2 text-xs text-gray-500">
                    Usado para envio de roteiros de coleta.
                  </p>
                </label>

                <div className="block">
                  <label htmlFor="manual-nivel" className="block text-sm text-gray-700">Nível</label>
                  <select
                    id="manual-nivel"
                    value={manualForm.nivel}
                    onChange={(e) => {
                      const novoNivel = e.target.value;
                      setManualForm((prev) => {
                        let novaUnidade = prev.unidadeSlug;
                        if (nivelExigeUnidade(novoNivel, levelRules)) {
                          if (!novaUnidade || novaUnidade === MATRIZ_UNIDADE_VALUE) {
                            const primeiraUnidade = unidades.find((u) => u.slug !== MATRIZ_UNIDADE_VALUE);
                            if (primeiraUnidade) novaUnidade = primeiraUnidade.slug;
                          }
                        }
                        return { ...prev, nivel: novoNivel, unidadeSlug: novaUnidade };
                      });
                    }}
                    className="mt-1 w-full px-3 py-2.5 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none bg-white text-sm transition"
                    disabled={manualSalvando}
                  >
                    <option value="">Selecione</option>
                    {niveisOrganizacionais.map((nivel) => (
                      <option key={nivel} value={nivel}>
                        {nivel}
                      </option>
                    ))}
                  </select>
                  {manualForm.nivel ? (
                    <p className="mt-2 text-xs text-gray-500">
                      Perfil do sistema: <span className="font-semibold text-gray-700">{roleLabel(rolePorNivel(manualForm.nivel, levelRules))}</span>
                      {nivelExigeUnidade(manualForm.nivel, levelRules) ? (
                        <span className="block mt-1 font-medium text-amber-700">
                          ⚠️ Este nível exige vínculo com uma unidade (não a Matriz). O usuário será direcionado ao dashboard da unidade ao fazer login.
                        </span>
                      ) : null}
                    </p>
                  ) : null}
                  <p className="mt-2 text-xs text-[#3558C8]">As permissões iniciais do usuário serão aplicadas automaticamente conforme o nível selecionado.</p>
                </div>

                <div className="block">
                  <label htmlFor="manual-unidade" className="block text-sm text-gray-700">Unidade</label>
                  <select
                    id="manual-unidade"
                    value={manualForm.unidadeSlug}
                    onChange={(e) => setManualForm((prev) => ({ ...prev, unidadeSlug: e.target.value }))}
                    className="mt-1 w-full px-3 py-2.5 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none bg-white text-sm transition"
                    disabled={loading || manualSalvando}
                  >
                    {loading ? <option value="">Carregando...</option> : null}
                    {!loading && !unidades.length ? <option value="">Nenhuma unidade cadastrada</option> : null}
                    {!loading
                      ? unidades
                          .filter((unidade) => {
                            if (nivelExigeUnidade(manualForm.nivel, levelRules)) {
                              return unidade.slug !== MATRIZ_UNIDADE_VALUE;
                            }
                            return true;
                          })
                          .map((unidade) => (
                            <option key={unidade.slug} value={unidade.slug}>
                              {unidade.slug === MATRIZ_UNIDADE_VALUE ? unidade.nome : `${unidade.nome} (${unidade.slug})`}
                            </option>
                          ))
                      : null}
                  </select>
                  {nivelExigeUnidade(manualForm.nivel, levelRules) ? (
                    <p className="mt-1 text-xs text-indigo-600 font-medium">
                      O usuário estará vinculado ao dashboard da unidade selecionada.
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="block">
                <label htmlFor="manual-senha" className="block text-sm text-gray-700">Senha</label>
                <div className="mt-1 relative">
                  <input
                    id="manual-senha"
                    type={showSenha ? 'text' : 'password'}
                    value={manualForm.senha}
                    onChange={(e) => setManualForm((prev) => ({ ...prev, senha: e.target.value }))}
                    className="w-full pr-10 px-3 py-2.5 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none bg-white text-sm transition"
                    disabled={manualSalvando}
                  />
                  <button
                    type="button"
                    onClick={() => setShowSenha((value) => !value)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition"
                  >
                    <IconEye open={showSenha} />
                  </button>
                </div>
              </div>

              <div className="block">
                <label htmlFor="manual-confirmar-senha" className="block text-sm text-gray-700">Confirmar senha</label>
                <div className="mt-1 relative">
                  <input
                    id="manual-confirmar-senha"
                    type={showConfirmarSenha ? 'text' : 'password'}
                    value={manualForm.confirmarSenha}
                    onChange={(e) => setManualForm((prev) => ({ ...prev, confirmarSenha: e.target.value }))}
                    className="w-full pr-10 px-3 py-2.5 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none bg-white text-sm transition"
                    disabled={manualSalvando}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmarSenha((value) => !value)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition"
                  >
                    <IconEye open={showConfirmarSenha} />
                  </button>
                </div>
              </div>

              <div className="lg:col-span-2">
                <div className="rounded-xl border border-[#E5E8F0] bg-[#F5F7FB] p-4">
                  <p className="text-sm text-gray-700 font-medium mb-3">Requisitos de senha</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {rules.map((rule) => (
                      <div key={rule.label} className="flex items-center gap-2 text-sm text-gray-600">
                        <RuleIcon ok={rule.ok} />
                        <span>{rule.label}</span>
                      </div>
                    ))}
                    <div className="flex items-center gap-2 text-sm text-gray-600">
                      <RuleIcon ok={confirmarOk} />
                      <span>As senhas coincidem</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  className="px-4 py-2.5 rounded-lg border border-[#E5E8F0] text-gray-600 hover:text-gray-800 hover:bg-[#F5F7FB] transition text-sm"
                  onClick={carregarUnidades}
                  disabled={loading || manualSalvando}
                >
                  Atualizar unidades
                </button>
                <button
                  type="submit"
                  disabled={manualSalvando}
                  className="px-5 py-2.5 rounded-lg bg-[#4169E1] text-white hover:bg-[#3357CC] transition text-sm font-medium disabled:opacity-60"
                >
                  {manualSalvando ? 'Criando...' : 'Criar usuário'}
                </button>
              </div>
            </form>
          </TabsContent>

          <TabsContent value="terceirizado" className="mt-5">
            {erroCarregamento ? (
              <div className="mb-4 px-5 py-3 rounded-lg text-sm font-medium bg-red-50 text-red-700 border border-red-200">
                {erroCarregamento}
              </div>
            ) : null}

            {inviteErro ? (
              <div className="mb-4 px-5 py-3 rounded-lg text-sm font-medium bg-red-50 text-red-700 border border-red-200">
                {inviteErro}
              </div>
            ) : null}

            {inviteFeedback ? (
              <div className="mb-4 px-5 py-3 rounded-lg text-sm font-medium bg-green-50 text-green-700 border border-green-200">
                {inviteFeedback}
              </div>
            ) : null}

            {inviteCreated ? (
              <div className="mb-4 px-5 py-3 rounded-lg text-sm font-medium bg-[#EEF2FF] text-[#1F3FB7] border border-[#C7D2FE]">
                Convite enviado para {inviteCreated.email} na unidade {inviteCreated.unidadeNome}. Validade: {inviteCreated.expiresAt}
              </div>
            ) : null}

            <form onSubmit={onSubmitInvite} className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-sm text-gray-700">Unidade laboratorial</span>
                <select
                  value={inviteForm.unidadeSlug}
                  onChange={(e) => setInviteForm((prev) => ({ ...prev, unidadeSlug: e.target.value }))}
                  className="mt-1 w-full px-3 py-2.5 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none bg-white text-sm transition"
                  disabled={loading || inviteSalvando}
                >
                  {loading ? <option value="">Carregando...</option> : null}
                  {!loading && !unidades.length ? <option value="">Nenhuma unidade cadastrada</option> : null}
                  {!loading
                    ? unidades.map((unidade) => (
                        <option key={unidade.slug} value={unidade.slug}>
                          {unidade.slug === MATRIZ_UNIDADE_VALUE ? unidade.nome : `${unidade.nome} (${unidade.slug})`}
                        </option>
                      ))
                    : null}
                </select>
              </label>

              <label className="block">
                <span className="text-sm text-gray-700">E-mail do novo usuário</span>
                <input
                  type="email"
                  value={inviteForm.email}
                  onChange={(e) => setInviteForm((prev) => ({ ...prev, email: e.target.value }))}
                  placeholder="ex.: usuario@laboratorio.com"
                  className="mt-1 w-full px-3 py-2.5 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none bg-white text-sm transition"
                  disabled={inviteSalvando}
                />
              </label>

              <div className="lg:col-span-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  className="px-4 py-2.5 rounded-lg border border-[#E5E8F0] text-gray-600 hover:text-gray-800 hover:bg-[#F5F7FB] transition text-sm"
                  onClick={carregarUnidades}
                  disabled={loading || inviteSalvando}
                >
                  Atualizar unidades
                </button>
                <button
                  type="submit"
                  disabled={inviteSalvando}
                  className="px-5 py-2.5 rounded-lg bg-[#4169E1] text-white hover:bg-[#3357CC] transition text-sm font-medium disabled:opacity-60"
                >
                  {inviteSalvando ? 'Enviando convite...' : 'Enviar convite'}
                </button>
              </div>
            </form>
          </TabsContent>

        </Tabs>
        )}
      </div>

      <Dialog open={permissoesModalAberto} onOpenChange={setPermissoesModalAberto}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Permissões do Colaborador</DialogTitle>
            <DialogDescription>
              {configUsuario
                ? `Defina as permissões de acesso específicas para ${configUsuario.nome || 'o colaborador'} (${configUsuario.email}).`
                : 'Defina as permissões de acesso específicas para este colaborador.'}
            </DialogDescription>
          </DialogHeader>

          {configErro ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
              {configErro}
            </div>
          ) : null}

          <div className="space-y-5 py-2">
            {/* Permissão Especial: Envio de Caixas no Mesmo Dia */}
            <div className="rounded-xl border border-[#E5E8F0] p-4 bg-[#F8FAFC]">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-gray-900 flex items-center gap-2">
                    <span>Permitir envio de caixa do mesmo dia</span>
                    {configCanSendSameDayBox ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                        Liberado
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                        Restrito a dias anteriores
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-500">
                    Quando desativado, o colaborador só poderá enviar caixas com datas referentes aos dias anteriores à data atual.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                  <input
                    type="checkbox"
                    aria-label="Permitir envio de caixa do mesmo dia"
                    checked={configCanSendSameDayBox}
                    onChange={(e) => setConfigCanSendSameDayBox(e.target.checked)}
                    disabled={configSalvando}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#3558C8]"></div>
                </label>
              </div>
            </div>

            <div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Permissões por Módulo
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next: DireitosPorModulo = {};
                      DIREITOS_CATEGORIAS.forEach((cat) => {
                        cat.modulos.forEach((m) => {
                          next[m.key] = { read: true, write: true, delete: true };
                        });
                      });
                      setConfigDireitos(next);
                    }}
                    disabled={configSalvando}
                    className="text-xs text-[#3558C8] hover:underline font-medium disabled:opacity-60"
                  >
                    Marcar Todas
                  </button>
                  <span className="text-gray-300">•</span>
                  <button
                    type="button"
                    onClick={() => {
                      const next: DireitosPorModulo = {};
                      DIREITOS_CATEGORIAS.forEach((cat) => {
                        cat.modulos.forEach((m) => {
                          next[m.key] = { read: true, write: false, delete: false };
                        });
                      });
                      setConfigDireitos(next);
                    }}
                    disabled={configSalvando}
                    className="text-xs text-[#3558C8] hover:underline font-medium disabled:opacity-60"
                  >
                    Apenas Leitura
                  </button>
                  <span className="text-gray-300">•</span>
                  <button
                    type="button"
                    onClick={() => {
                      const next: DireitosPorModulo = {};
                      DIREITOS_CATEGORIAS.forEach((cat) => {
                        cat.modulos.forEach((m) => {
                          next[m.key] = { read: false, write: false, delete: false };
                        });
                      });
                      setConfigDireitos(next);
                    }}
                    disabled={configSalvando}
                    className="text-xs text-gray-500 hover:underline font-medium disabled:opacity-60"
                  >
                    Desmarcar Todas
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-[#E5E8F0] overflow-hidden bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] border-b border-[#E5E8F0] text-gray-600 font-semibold">
                    <tr>
                      <th className="px-4 py-3">Módulo</th>
                      <th className="px-3 py-3 text-center">Leitura</th>
                      <th className="px-3 py-3 text-center">Escrita</th>
                      <th className="px-3 py-3 text-center">Exclusão</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E8F0]">
                    {DIREITOS_CATEGORIAS.flatMap((categoria) =>
                      categoria.modulos.map((modulo) => {
                        const current = configDireitos[modulo.key] || defaultDireito();
                        return (
                          <tr key={modulo.key} className="hover:bg-[#F8FAFC] transition-colors">
                            <td className="px-4 py-2.5 font-medium text-gray-800">
                              {modulo.label}
                              <span className="ml-2 text-[10px] text-gray-400 font-normal">({categoria.label})</span>
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <input
                                type="checkbox"
                                checked={current.read}
                                onChange={(e) => atualizarDireito(modulo.key, 'read', e.target.checked)}
                                className="h-4 w-4 rounded border-gray-300 text-[#3558C8] focus:ring-[#3558C8]"
                                disabled={configSalvando}
                              />
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <input
                                type="checkbox"
                                checked={current.write}
                                onChange={(e) => atualizarDireito(modulo.key, 'write', e.target.checked)}
                                className="h-4 w-4 rounded border-gray-300 text-[#3558C8] focus:ring-[#3558C8]"
                                disabled={configSalvando}
                              />
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <input
                                type="checkbox"
                                checked={current.delete}
                                onChange={(e) => atualizarDireito(modulo.key, 'delete', e.target.checked)}
                                className="h-4 w-4 rounded border-gray-300 text-[#3558C8] focus:ring-[#3558C8]"
                                disabled={configSalvando}
                              />
                            </td>
                          </tr>
                        );
                      }),
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <DialogFooter>
            <button
              type="button"
              onClick={() => setPermissoesModalAberto(false)}
              className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
              disabled={configSalvando}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={salvarConfiguracao}
              className="rounded-xl bg-[#3558C8] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#2947AA] disabled:opacity-60"
              disabled={configSalvando}
            >
              {configSalvando ? 'Salvando...' : 'Salvar Permissões'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(excluirUsuario)}
        onOpenChange={(open) => {
          if (!open && !excluirSalvando) setExcluirUsuario(null);
        }}
      >
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Excluir colaborador</DialogTitle>
            <DialogDescription>
              {excluirUsuario
                ? `Você está prestes a excluir "${excluirUsuario.nome || excluirUsuario.email}" (${excluirUsuario.email}). Esta ação não pode ser desfeita e o login deixa de funcionar imediatamente.`
                : 'Confirme a exclusão do colaborador.'}
            </DialogDescription>
          </DialogHeader>
          {excluirErro ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
              {excluirErro}
            </div>
          ) : null}
          <DialogFooter>
            <button
              type="button"
              onClick={() => setExcluirUsuario(null)}
              disabled={excluirSalvando}
              className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={confirmarExclusaoUsuario}
              disabled={excluirSalvando}
              className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 transition disabled:opacity-60"
            >
              {excluirSalvando ? 'Excluindo...' : 'Sim, excluir usuário'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
