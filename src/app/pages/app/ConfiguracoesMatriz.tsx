import { useState, useEffect, useMemo } from 'react';
import {
  buscarMinhaMatrizConfiguracao,
  salvarMinhaMatrizConfiguracao,
  atualizarMinhaSenha,
  obterLogoMatrizSalvaLocal,
  salvarLogoMatrizSalvaLocal,
} from '../../utils/matrizConfiguracoesApi';
import { getSession, setSession } from '../../utils/session';
import { hasModuleAccess } from '../../utils/accessControl';
import ConfiguracoesTabsNav from '../../components/ConfiguracoesTabsNav';
import ConfiguracoesAcessoRestrito from '../../components/ConfiguracoesAcessoRestrito';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import {
  DEFAULT_ORGANIZATIONAL_LEVELS,
  normalizeOrganizationalLevels,
  getOrganizationalLevelPermissions,
  getOrganizationalLevelPermissionsMap,
  saveOrganizationalLevelPermissions,
  removeOrganizationalLevelPermissions,
  saveUserPermissionsOverride,
  syncPermissionsConfigFromCloud,
  type OrganizationalLevelRulesMap,
  normalizeOrganizationalLevelRules,
  getOrganizationalLevelRulesMap,
  setOrganizationalLevelRulesMap,
  saveOrganizationalLevelRule,
  removeOrganizationalLevelRule,
  isOrganizationalLevelUnitOnly,
} from '../../utils/organizationalLevels';

const inputClassName =
  'mt-1 w-full rounded-xl border border-[#D0D5DD] bg-white px-3 py-2.5 min-h-[44px] text-sm text-[#101828] outline-none transition focus:border-[#2952F3] focus:ring-2 focus:ring-[#2952F3]/20';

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

const MODULOS_DISPONIVEIS = [
  { key: 'pacientes', label: 'Pacientes', categoria: 'Atendimento / Clínica' },
  { key: 'agenda', label: 'Agenda', categoria: 'Atendimento / Clínica' },
  { key: 'exames', label: 'Exames', categoria: 'Atendimento / Clínica' },
  { key: 'laudos', label: 'Laudos', categoria: 'Atendimento / Clínica' },
  { key: 'amostras', label: 'Amostras', categoria: 'Atendimento / Clínica' },
  { key: 'coleta', label: 'Coleta', categoria: 'Atendimento / Clínica' },
  { key: 'triagem-coletas', label: 'Triagem de Coletas', categoria: 'Atendimento / Clínica' },
  { key: 'equipamentos', label: 'Equipamentos', categoria: 'Operação' },
  { key: 'cotacao', label: 'Cotação', categoria: 'Operação' },
  { key: 'estoque', label: 'Estoque', categoria: 'Operação' },
  { key: 'solicitacoes', label: 'Solicitações', categoria: 'Operação' },
  { key: 'relatorios', label: 'Relatórios', categoria: 'Gestão' },
  { key: 'financeiro', label: 'Financeiro', categoria: 'Gestão' },
  { key: 'configuracoes', label: 'Configurações', categoria: 'Gestão' },
];

export default function ConfiguracoesMatriz() {
  const session = getSession();
  const canReadSettings = hasModuleAccess(session, 'configuracoes', 'read');
  const canEditSettings = hasModuleAccess(session, 'configuracoes', 'write');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [abaInterna, setAbaInterna] = useState<'dados' | 'senha'>(canReadSettings ? 'dados' : 'senha');
  const [meta, setMeta] = useState<{ slug: string; codigo: string; gestorEmail: string; createdAt?: string }>({
    slug: '',
    codigo: '',
    gestorEmail: '',
  });
  const [form, setForm] = useState({
    nome: '',
    cidade: '',
    cnpj: '',
    gestorNome: '',
    logoUrl: obterLogoMatrizSalvaLocal(),
    organizationalLevels: [] as string[],
  });

  const [novoNivel, setNovoNivel] = useState('');
  const [nivelExcluir, setNivelExcluir] = useState<string | null>(null);
  const [organizationalLevelRules, setOrganizationalLevelRules] = useState<OrganizationalLevelRulesMap>({});

  const [modalNivelAberto, setModalNivelAberto] = useState(false);
  const [nomeNivelModal, setNomeNivelModal] = useState('');
  const [nomeNivelOriginalModal, setNomeNivelOriginalModal] = useState<string | null>(null);
  const [unitOnlyNivelModal, setUnitOnlyNivelModal] = useState(false);
  const [permissoesNivelModal, setPermissoesNivelModal] = useState<Record<string, { read: boolean; write: boolean; delete: boolean }>>({});

  const abrirModalNovoNivel = () => {
    const text = String(novoNivel || '').trim();
    setNomeNivelModal(text);
    setNomeNivelOriginalModal(null);
    setUnitOnlyNivelModal(false);
    const initialPerms: Record<string, { read: boolean; write: boolean; delete: boolean }> = {};
    MODULOS_DISPONIVEIS.forEach((m) => {
      initialPerms[m.key] = { read: true, write: false, delete: false };
    });
    setPermissoesNivelModal(initialPerms);
    setModalNivelAberto(true);
  };

  const abrirModalEditarPermissoesNivel = (nivel: string) => {
    setNomeNivelModal(nivel);
    setNomeNivelOriginalModal(nivel);
    setUnitOnlyNivelModal(isOrganizationalLevelUnitOnly(nivel, organizationalLevelRules));
    const salvos = getOrganizationalLevelPermissions(nivel);
    const initialPerms: Record<string, { read: boolean; write: boolean; delete: boolean }> = {};
    MODULOS_DISPONIVEIS.forEach((m) => {
      initialPerms[m.key] = salvos
        ? salvos[m.key]
          ? { ...salvos[m.key] }
          : { read: false, write: false, delete: false }
        : { read: true, write: false, delete: false };
    });
    setPermissoesNivelModal(initialPerms);
    setModalNivelAberto(true);
  };

  const salvarModalNivelPermissoes = async () => {
    const nomeLimpo = String(nomeNivelModal || '').trim();
    if (!nomeLimpo) return;

    saveOrganizationalLevelPermissions(nomeLimpo, permissoesNivelModal);

    const newKey = nomeLimpo.toLowerCase();
    const nextRules: OrganizationalLevelRulesMap = { ...organizationalLevelRules };
    if (nomeNivelOriginalModal && nomeNivelOriginalModal.trim().toLowerCase() !== newKey) {
      delete nextRules[nomeNivelOriginalModal.trim().toLowerCase()];
      removeOrganizationalLevelRule(nomeNivelOriginalModal);
    }
    nextRules[newKey] = { unitOnly: unitOnlyNivelModal };
    saveOrganizationalLevelRule(nomeLimpo, { unitOnly: unitOnlyNivelModal });
    setOrganizationalLevelRules(nextRules);

    try {
      const rawUsers = localStorage.getItem('labstock.equipe.usuarios.cache');
      if (rawUsers) {
        const parsedUsers = JSON.parse(rawUsers);
        if (Array.isArray(parsedUsers)) {
          const targetLevels = new Set([
            nomeLimpo.toLowerCase(),
            ...(nomeNivelOriginalModal ? [nomeNivelOriginalModal.trim().toLowerCase()] : []),
          ]);
          for (const u of parsedUsers) {
            const uLevel = String(u?.organizationalLevel || '').trim().toLowerCase();
            if (u?.email && targetLevels.has(uLevel)) {
              saveUserPermissionsOverride(u.email, permissoesNivelModal);
            }
          }
        }
      }
    } catch {
      // silencioso
    }

    const current = normalizeOrganizationalLevels(form.organizationalLevels);
    let next: string[];
    if (nomeNivelOriginalModal && current.includes(nomeNivelOriginalModal)) {
      next = current.map((item) => (item === nomeNivelOriginalModal ? nomeLimpo : item));
      if (nomeNivelOriginalModal.toLowerCase() !== nomeLimpo.toLowerCase()) {
        removeOrganizationalLevelPermissions(nomeNivelOriginalModal);
      }
    } else {
      next = normalizeOrganizationalLevels([...current, nomeLimpo]);
    }

    setForm((prev) => ({ ...prev, organizationalLevels: next }));
    setNovoNivel('');
    setModalNivelAberto(false);

    if (canEditSettings) {
      try {
        setSaving(true);
        const payload = {
          ...form,
          organizationalLevels: next,
          organizationalLevelRules: nextRules,
          organizationalLevelPermissions: getOrganizationalLevelPermissionsMap(),
          updatedLevelPermission: {
            levelName: nomeLimpo,
            ...(nomeNivelOriginalModal ? { previousLevelName: nomeNivelOriginalModal } : {}),
            permissions: permissoesNivelModal,
          },
        };
        const matriz = await salvarMinhaMatrizConfiguracao(payload);
        const niveles = normalizeOrganizationalLevels((matriz as any)?.organizationalLevels);
        const returnedRules = normalizeOrganizationalLevelRules((matriz as any)?.organizationalLevelRules);
        if (Object.keys(returnedRules).length > 0) {
          setOrganizationalLevelRules(returnedRules);
          setOrganizationalLevelRulesMap({ ...getOrganizationalLevelRulesMap(), ...returnedRules });
        }
        setForm((prev) => ({
          ...prev,
          organizationalLevels: niveles,
        }));
        setSuccess(`Classificação "${nomeLimpo}" salva com sucesso.`);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Não foi possível salvar a classificação.');
      } finally {
        setSaving(false);
      }
    } else {
      setSuccess(`Permissões da classificação "${nomeLimpo}" salvas com sucesso.`);
    }
  };

  const alterarPermissaoModuloModal = (moduloKey: string, campo: 'read' | 'write' | 'delete', valor: boolean) => {
    setPermissoesNivelModal((prev) => ({
      ...prev,
      [moduloKey]: {
        ...(prev[moduloKey] || { read: false, write: false, delete: false }),
        [campo]: valor,
      },
    }));
  };

  const marcarTodasPermissoesModal = (tipo: 'todas' | 'leitura' | 'nenhuma') => {
    setPermissoesNivelModal(() => {
      const next: Record<string, { read: boolean; write: boolean; delete: boolean }> = {};
      MODULOS_DISPONIVEIS.forEach((m) => {
        if (tipo === 'todas') next[m.key] = { read: true, write: true, delete: true };
        else if (tipo === 'leitura') next[m.key] = { read: true, write: false, delete: false };
        else next[m.key] = { read: false, write: false, delete: false };
      });
      return next;
    });
  };

  const adicionarNivel = () => {
    abrirModalNovoNivel();
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setError('A imagem deve ter no máximo 5MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const srcUrl = event.target?.result;
      if (typeof srcUrl !== 'string') return;

      const img = new Image();
      img.onload = () => {
        const size = Math.min(img.width, img.height);
        const startX = (img.width - size) / 2;
        const startY = (img.height - size) / 2;
        const TARGET_SIZE = Math.min(size, 400);

        const canvas = document.createElement('canvas');
        canvas.width = TARGET_SIZE;
        canvas.height = TARGET_SIZE;
        const ctx = canvas.getContext('2d');
        const novaLogoUrl = ctx
          ? (() => {
              ctx.drawImage(img, startX, startY, size, size, 0, 0, TARGET_SIZE, TARGET_SIZE);
              return canvas.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.9);
            })()
          : srcUrl;

        salvarLogoMatrizSalvaLocal(novaLogoUrl);
        setForm((prev) => ({ ...prev, logoUrl: novaLogoUrl }));

        const currentSession = getSession();
        if (currentSession) {
          setSession({ ...currentSession, matrizLogoUrl: novaLogoUrl });
        }

        if (canEditSettings && form.nome && form.cnpj) {
          salvarMinhaMatrizConfiguracao({
            ...form,
            logoUrl: novaLogoUrl,
          })
            .then(() => {
              setSuccess('Foto da matriz atualizada com sucesso.');
            })
            .catch(() => {
              // Silencioso - já está salvo no localStorage e formulário
            });
        }
      };
      img.onerror = () => {
        salvarLogoMatrizSalvaLocal(srcUrl);
        setForm((prev) => ({ ...prev, logoUrl: srcUrl }));
      };
      img.src = srcUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleRemoverLogo = () => {
    salvarLogoMatrizSalvaLocal('');
    setForm((prev) => ({ ...prev, logoUrl: '' }));

    const currentSession = getSession();
    if (currentSession) {
      setSession({ ...currentSession, matrizLogoUrl: '' });
    }

    if (canEditSettings && form.nome && form.cnpj) {
      salvarMinhaMatrizConfiguracao({
        ...form,
        logoUrl: '',
      })
        .then(() => {
          setSuccess('Foto da matriz removida com sucesso.');
        })
        .catch(() => {
          // Silencioso
        });
    }
  };

  const [salvandoSenha, setSalvandoSenha] = useState(false);
  const [senhaErro, setSenhaErro] = useState<string | null>(null);
  const [senhaFeedback, setSenhaFeedback] = useState<string | null>(null);
  const [showSenhaAtual, setShowSenhaAtual] = useState(false);
  const [showNovaSenha, setShowNovaSenha] = useState(false);
  const [showConfirmarSenha, setShowConfirmarSenha] = useState(false);
  const [senhaForm, setSenhaForm] = useState({
    senhaAtual: '',
    novaSenha: '',
    confirmarSenha: '',
  });

  const niveisPadrao = useMemo(() => DEFAULT_ORGANIZATIONAL_LEVELS.slice(), []);
  const novaSenha = String(senhaForm.novaSenha || '');
  const confirmarNovaSenha = String(senhaForm.confirmarSenha || '');
  const regrasSenha = useMemo(
    () => [
      { label: 'Pelo menos 8 caracteres', ok: novaSenha.length >= 8 },
      { label: 'Pelo menos uma letra maiúscula', ok: /[A-Z]/.test(novaSenha) },
      { label: 'Pelo menos uma letra minúscula', ok: /[a-z]/.test(novaSenha) },
      { label: 'Pelo menos um número', ok: /\d/.test(novaSenha) },
      { label: 'Pelo menos um caractere especial', ok: /[^A-Za-z0-9]/.test(novaSenha) },
    ],
    [novaSenha],
  );
  const senhaOk = regrasSenha.every((regra) => regra.ok);
  const confirmarSenhaOk = Boolean(confirmarNovaSenha) && confirmarNovaSenha === novaSenha;

  useEffect(() => {
    if (!canReadSettings) {
      setLoading(false);
      return;
    }

    const carregar = async () => {
      try {
        setLoading(true);
        setError(null);
        await syncPermissionsConfigFromCloud().catch(() => false);
        const matriz = await buscarMinhaMatrizConfiguracao();
        const niveles = normalizeOrganizationalLevels((matriz as any)?.organizationalLevels);
        const serverRules = normalizeOrganizationalLevelRules((matriz as any)?.organizationalLevelRules);
        if (Object.keys(serverRules).length > 0) {
          setOrganizationalLevelRulesMap({ ...getOrganizationalLevelRulesMap(), ...serverRules });
          setOrganizationalLevelRules(serverRules);
        } else {
          setOrganizationalLevelRules(getOrganizationalLevelRulesMap());
        }
        setForm({
          nome: matriz.nome || '',
          cidade: matriz.cidade || '',
          cnpj: matriz.cnpj || '',
          gestorNome: matriz.gestorNome || '',
          logoUrl: typeof matriz.logoUrl === 'string' ? matriz.logoUrl : (matriz as any)?.logo_url || obterLogoMatrizSalvaLocal() || '',
          organizationalLevels: niveles.length ? niveles : niveisPadrao,
        });
        setMeta({
          slug: matriz.slug || '',
          codigo: matriz.codigo || '',
          gestorEmail: matriz.gestorEmail || '',
          createdAt: matriz.createdAt,
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Não foi possível carregar as configurações da matriz.');
      } finally {
        setLoading(false);
      }
    };

    void carregar();
  }, [canReadSettings, niveisPadrao]);

  useEffect(() => {
    if (!canReadSettings && abaInterna === 'dados') {
      setAbaInterna('senha');
    }
  }, [abaInterna, canReadSettings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !canEditSettings) return;

    try {
      setSaving(true);
      setError(null);
      setSuccess(null);

      const payload = Object.keys(organizationalLevelRules).length > 0
        ? { ...form, organizationalLevelRules }
        : form;
      const matriz = await salvarMinhaMatrizConfiguracao(payload);
      const niveles = normalizeOrganizationalLevels((matriz as any)?.organizationalLevels);
      const returnedRules = normalizeOrganizationalLevelRules((matriz as any)?.organizationalLevelRules);
      if (Object.keys(returnedRules).length > 0) {
        setOrganizationalLevelRules(returnedRules);
        setOrganizationalLevelRulesMap({ ...getOrganizationalLevelRulesMap(), ...returnedRules });
      }
      const finalLogo = typeof matriz.logoUrl === 'string' ? matriz.logoUrl : form.logoUrl;
      salvarLogoMatrizSalvaLocal(finalLogo);
      setForm({
        nome: matriz.nome || '',
        cidade: matriz.cidade || '',
        cnpj: matriz.cnpj || '',
        gestorNome: matriz.gestorNome || '',
        logoUrl: finalLogo,
        organizationalLevels: niveles.length ? niveles : form.organizationalLevels,
      });
      setMeta((prev) => ({
        ...prev,
        slug: matriz.slug || prev.slug,
        codigo: matriz.codigo || prev.codigo,
        gestorEmail: matriz.gestorEmail || prev.gestorEmail,
        createdAt: matriz.createdAt || prev.createdAt,
      }));

      const currentSession = getSession();
      if (currentSession) {
        setSession({
          ...currentSession,
          nome: matriz.gestorNome || currentSession.nome,
          matrizNome: matriz.nome || currentSession.matrizNome,
          matrizGestorNome: matriz.gestorNome || currentSession.matrizGestorNome,
          matrizLogoUrl: finalLogo || currentSession.matrizLogoUrl,
        });
      }

      setSuccess('Configurações da matriz atualizadas com sucesso.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar as configurações da matriz.');
    } finally {
      setSaving(false);
    }
  };

  const abrirExcluirNivel = (nivel: string) => {
    setNivelExcluir(nivel);
  };

  const fecharExcluirNivel = () => {
    setNivelExcluir(null);
  };

  const confirmarExcluirNivel = async () => {
    if (!nivelExcluir) return;

    const nivelAlvo = nivelExcluir;
    const nivelKey = String(nivelAlvo || '').trim().toLowerCase();
    const nextLevels = normalizeOrganizationalLevels(form.organizationalLevels).filter(
      (item) => item.trim().toLowerCase() !== nivelKey,
    );

    removeOrganizationalLevelPermissions(nivelAlvo);
    removeOrganizationalLevelRule(nivelAlvo);
    const nextRules = { ...organizationalLevelRules };
    const hadRule = nivelKey in nextRules;
    delete nextRules[nivelKey];
    setOrganizationalLevelRules(nextRules);
    setForm((prev) => ({
      ...prev,
      organizationalLevels: nextLevels,
    }));
    fecharExcluirNivel();

    if (canEditSettings) {
      try {
        setSaving(true);
        const payload = {
          ...form,
          organizationalLevels: nextLevels,
          ...(hadRule || Object.keys(nextRules).length > 0 ? { organizationalLevelRules: nextRules } : {}),
        };
        const matriz = await salvarMinhaMatrizConfiguracao(payload);
        const niveles = normalizeOrganizationalLevels((matriz as any)?.organizationalLevels);
        setForm((prev) => ({
          ...prev,
          organizationalLevels: niveles,
        }));
        setSuccess(`Classificação "${nivelAlvo}" excluída com sucesso.`);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Não foi possível salvar a exclusão do nível.');
      } finally {
        setSaving(false);
      }
    }
  };

  const handleSubmitSenha = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvandoSenha) return;

    if (!String(senhaForm.senhaAtual || '').trim()) {
      setSenhaErro('Informe a senha atual.');
      return;
    }
    if (!senhaOk) {
      setSenhaErro('A nova senha não atende aos requisitos mínimos.');
      return;
    }
    if (!confirmarSenhaOk) {
      setSenhaErro('As senhas não coincidem.');
      return;
    }

    try {
      setSalvandoSenha(true);
      setSenhaErro(null);
      setSenhaFeedback(null);
      await atualizarMinhaSenha({
        senhaAtual: senhaForm.senhaAtual,
        novaSenha: senhaForm.novaSenha,
      });
      setSenhaFeedback('Sua senha foi atualizada com sucesso.');
      setSenhaForm({
        senhaAtual: '',
        novaSenha: '',
        confirmarSenha: '',
      });
    } catch (e) {
      setSenhaErro(e instanceof Error ? e.message : 'Não foi possível atualizar a sua senha.');
    } finally {
      setSalvandoSenha(false);
    }
  };

  return (
    <div className="space-y-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-2">
          <div className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Configurações da matriz</div>
          <h1 className="text-2xl font-semibold text-gray-900">Dados principais do laboratório</h1>
          <p className="text-sm leading-6 text-gray-500">
            Atualize as informações centrais da matriz, como nome, cidade, CNPJ e responsável principal.
          </p>
        </div>
      </div>

      <ConfiguracoesTabsNav value="matriz" />
      <Tabs value={abaInterna} onValueChange={(value) => setAbaInterna(value as 'dados' | 'senha')} className="space-y-4">
        <TabsList className="h-auto flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar justify-start rounded-2xl border border-[#E5E8F0] bg-white p-2">
          <TabsTrigger value="dados" className="rounded-xl px-4 py-2.5 min-h-[40px] text-xs sm:text-sm font-semibold">Dados da matriz</TabsTrigger>
          <TabsTrigger value="senha" className="rounded-xl px-4 py-2.5 min-h-[40px] text-xs sm:text-sm font-semibold">Minha senha</TabsTrigger>
        </TabsList>

        <TabsContent value="dados" className="space-y-4">
          {canReadSettings ? (
            <>
              {error ? (
                <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                  {error}
                </div>
              ) : null}

              {success ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
                  {success}
                </div>
              ) : null}

              {!canEditSettings ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">
                  Seu perfil pode consultar os dados da matriz, mas está em modo somente leitura para esta área.
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.2fr_0.8fr]">
                <form onSubmit={handleSubmit} className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {/* Seção de Logo / Foto da Matriz */}
                    <div className="md:col-span-2 rounded-2xl border border-[#E5E8F0] bg-[#F8FAFC] p-5">
                      <div className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Identificação visual</div>
                      <div className="mt-1 text-sm font-semibold text-gray-900">Logo / Foto da matriz</div>
                      <p className="mt-1 text-xs text-gray-500">
                        Insira a marca ou logotipo oficial da matriz para personalização e relatórios do sistema.
                      </p>

                      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
                        <div className="relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#D7DCEC] bg-white shadow-sm ring-4 ring-[#EEF2FF] transition hover:border-[#3558C8]">
                          {form.logoUrl ? (
                            <img src={form.logoUrl} alt="Logo da matriz" className="h-full w-full rounded-full object-cover object-center" />
                          ) : (
                            <div className="flex flex-col items-center justify-center text-center p-2">
                              <span className="text-2xl font-extrabold text-[#3558C8]">
                                {String(form.nome || 'M').charAt(0).toUpperCase()}
                              </span>
                              <span className="text-[9px] font-medium text-gray-400 uppercase tracking-wider">Sem foto</span>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-col gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <label className={`inline-flex cursor-pointer items-center justify-center rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] px-4 py-2.5 text-sm font-medium text-[#3558C8] transition hover:bg-[#E0E7FF] ${loading || saving || !canEditSettings ? 'pointer-events-none opacity-60' : ''}`}>
                              <span>{form.logoUrl ? 'Alterar imagem' : 'Carregar imagem'}</span>
                              <input
                                type="file"
                                accept="image/png, image/jpeg, image/webp, image/svg+xml"
                                onChange={handleLogoUpload}
                                disabled={loading || saving || !canEditSettings}
                                className="hidden"
                              />
                            </label>

                            {form.logoUrl ? (
                              <button
                                type="button"
                                onClick={handleRemoverLogo}
                                disabled={loading || saving || !canEditSettings}
                                className="inline-flex items-center justify-center rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-600 transition hover:bg-red-100 disabled:opacity-60"
                              >
                                Remover
                              </button>
                            ) : null}
                          </div>
                          <span className="text-xs text-gray-400">
                            Formatos aceitos: PNG, JPG, WEBP ou SVG (máx. 3MB).
                          </span>
                        </div>
                      </div>
                    </div>

                    <label className="block md:col-span-2">
                      <span className="text-sm font-medium text-gray-700">Nome da matriz</span>
                      <input
                        value={form.nome}
                        onChange={(e) => setForm((prev) => ({ ...prev, nome: e.target.value }))}
                        className={inputClassName}
                        placeholder="Nome principal do laboratório"
                        disabled={loading || saving || !canEditSettings}
                      />
                    </label>

                    <label className="block">
                      <span className="text-sm font-medium text-gray-700">Cidade</span>
                      <input
                        value={form.cidade}
                        onChange={(e) => setForm((prev) => ({ ...prev, cidade: e.target.value }))}
                        className={inputClassName}
                        placeholder="Cidade da matriz"
                        disabled={loading || saving || !canEditSettings}
                      />
                    </label>

                    <label className="block">
                      <span className="text-sm font-medium text-gray-700">CNPJ</span>
                      <input
                        value={form.cnpj}
                        onChange={(e) => setForm((prev) => ({ ...prev, cnpj: e.target.value }))}
                        className={inputClassName}
                        placeholder="00.000.000/0000-00"
                        disabled={loading || saving || !canEditSettings}
                      />
                    </label>

                    <label className="block md:col-span-2">
                      <span className="text-sm font-medium text-gray-700">Responsável principal</span>
                      <input
                        value={form.gestorNome}
                        onChange={(e) => setForm((prev) => ({ ...prev, gestorNome: e.target.value }))}
                        className={inputClassName}
                        placeholder="Nome do gestor responsável"
                        disabled={loading || saving || !canEditSettings}
                      />
                    </label>

                    <div className="md:col-span-2 rounded-2xl border border-[#E5E8F0] bg-[#F8FAFC] p-5">
                      <div className="flex flex-col gap-2">
                        <div className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Classificação organizacional</div>
                        <div className="text-sm font-medium text-gray-900">Níveis disponíveis</div>
                        <div className="text-sm text-gray-500">
                          Estes níveis aparecem na equipe para atribuir hierarquia e sugerir permissões automáticas. Excluir um nível não altera colaboradores já cadastrados.
                        </div>
                      </div>

                      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
                        <input
                          value={novoNivel}
                          onChange={(e) => setNovoNivel(e.target.value)}
                          className={inputClassName}
                          placeholder="Adicionar novo nível..."
                          disabled={loading || saving || !canEditSettings}
                        />
                        <button
                          type="button"
                          onClick={adicionarNivel}
                          disabled={loading || saving || !canEditSettings || !String(novoNivel || '').trim()}
                          className="rounded-xl bg-[#3558C8] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#2947AA] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          Adicionar
                        </button>
                      </div>

                      <div className="mt-4 space-y-2">
                        {normalizeOrganizationalLevels(form.organizationalLevels).length ? (
                          normalizeOrganizationalLevels(form.organizationalLevels).map((nivel) => (
                            <div
                              key={nivel}
                              className="flex flex-col gap-2 rounded-xl border border-[#E5E8F0] bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-medium text-gray-900">{nivel}</span>
                                {getOrganizationalLevelPermissions(nivel) ? (
                                  <span className="rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-[10px] font-semibold text-[#3558C8]">
                                    Permissões personalizadas
                                  </span>
                                ) : null}
                                {isOrganizationalLevelUnitOnly(nivel, organizationalLevelRules) ? (
                                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                    Unicamente de uma unidade
                                  </span>
                                ) : null}
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => abrirModalEditarPermissoesNivel(nivel)}
                                  disabled={loading || saving || !canEditSettings}
                                  className="inline-flex items-center justify-center rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] px-3 py-2 text-xs font-medium text-[#3558C8] transition hover:bg-[#E0E7FF] disabled:opacity-60"
                                >
                                  Permissões
                                </button>
                                <button
                                  type="button"
                                  onClick={() => abrirExcluirNivel(nivel)}
                                  disabled={loading || saving || !canEditSettings}
                                  className="inline-flex items-center justify-center rounded-xl border border-[#E5E8F0] bg-white px-3 py-2 text-xs font-medium text-gray-700 transition hover:bg-[#F8FAFC] disabled:opacity-60"
                                >
                                  Excluir
                                </button>
                              </div>
                            </div>
                          ))
                        ) : (
                          <div className="rounded-xl border border-dashed border-[#D7DCEC] bg-white px-4 py-3 text-sm text-gray-600">
                            Nenhum nível cadastrado.
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 flex items-center justify-end gap-3">
                    <button
                      type="submit"
                      disabled={loading || saving || !canEditSettings}
                      className="rounded-xl bg-[#3558C8] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#2947AA] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {saving ? 'Salvando...' : 'Salvar alterações'}
                    </button>
                  </div>
                </form>

                <div className="space-y-4">
                  <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm">
                    <div className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Identificação</div>
                    <div className="mt-4 space-y-3 text-sm text-gray-600">
                      {form.logoUrl ? (
                        <div className="mb-4 flex items-center justify-center">
                          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#DCE5FF] bg-white shadow-sm ring-4 ring-[#F0F4FF]">
                            <img src={form.logoUrl} alt="Logo da matriz" className="h-full w-full rounded-full object-cover object-center" />
                          </div>
                        </div>
                      ) : null}
                      <div>
                        <div className="text-xs uppercase tracking-[0.12em] text-gray-400">Código</div>
                        <div className="mt-1 font-medium text-gray-900">{meta.codigo || '—'}</div>
                      </div>
                      <div>
                        <div className="text-xs uppercase tracking-[0.12em] text-gray-400">Slug</div>
                        <div className="mt-1 font-medium text-gray-900">{meta.slug || '—'}</div>
                      </div>
                      <div>
                        <div className="text-xs uppercase tracking-[0.12em] text-gray-400">E-mail do gestor</div>
                        <div className="mt-1 font-medium text-gray-900 break-all">{meta.gestorEmail || '—'}</div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm">
                    <div className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Observações</div>
                    <div className="mt-4 space-y-3 text-sm leading-6 text-gray-600">
                      <p>Essas configurações atualizam a identificação principal da matriz em todo o módulo operacional.</p>
                      <p>O código e o slug continuam fixos para preservar os acessos e integrações já existentes.</p>
                      <p>Depois de salvar, o nome da matriz também é refletido na sessão atual do gestor.</p>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <ConfiguracoesAcessoRestrito descricao="O seu perfil atual não possui permissão para consultar os dados principais do laboratório, como nome da matriz, cidade, CNPJ e responsável principal." />
          )}
        </TabsContent>

        <TabsContent value="senha" className="space-y-4">
          {senhaErro ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
              {senhaErro}
            </div>
          ) : null}
          {senhaFeedback ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
              {senhaFeedback}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_0.8fr]">
            <form onSubmit={handleSubmitSenha} className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm space-y-4">
              <div>
                <div className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Minha senha</div>
                <h2 className="mt-2 text-lg font-semibold text-gray-900">Redefinir a própria senha</h2>
                <p className="mt-2 text-sm leading-6 text-gray-500">
                  Atualize sua senha de acesso ao sistema com segurança. Esta aba fica disponível para qualquer usuário autenticado.
                </p>
              </div>

              <label className="block">
                <span className="text-sm font-medium text-gray-700">Senha atual</span>
                <div className="mt-1 relative">
                  <input
                    type={showSenhaAtual ? 'text' : 'password'}
                    value={senhaForm.senhaAtual}
                    onChange={(e) => setSenhaForm((prev) => ({ ...prev, senhaAtual: e.target.value }))}
                    className={`${inputClassName} pr-10 mt-0`}
                    placeholder="Digite sua senha atual"
                    disabled={salvandoSenha}
                  />
                  <button
                    type="button"
                    onClick={() => setShowSenhaAtual((value) => !value)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition"
                    aria-label={showSenhaAtual ? 'Ocultar senha atual' : 'Mostrar senha atual'}
                  >
                    <IconEye open={showSenhaAtual} />
                  </button>
                </div>
              </label>

              <label className="block">
                <span className="text-sm font-medium text-gray-700">Nova senha</span>
                <div className="mt-1 relative">
                  <input
                    type={showNovaSenha ? 'text' : 'password'}
                    value={senhaForm.novaSenha}
                    onChange={(e) => setSenhaForm((prev) => ({ ...prev, novaSenha: e.target.value }))}
                    className={`${inputClassName} pr-10 mt-0`}
                    placeholder="Digite a nova senha"
                    disabled={salvandoSenha}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNovaSenha((value) => !value)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition"
                    aria-label={showNovaSenha ? 'Ocultar nova senha' : 'Mostrar nova senha'}
                  >
                    <IconEye open={showNovaSenha} />
                  </button>
                </div>
              </label>

              <label className="block">
                <span className="text-sm font-medium text-gray-700">Confirmar nova senha</span>
                <div className="mt-1 relative">
                  <input
                    type={showConfirmarSenha ? 'text' : 'password'}
                    value={senhaForm.confirmarSenha}
                    onChange={(e) => setSenhaForm((prev) => ({ ...prev, confirmarSenha: e.target.value }))}
                    className={`${inputClassName} pr-10 mt-0`}
                    placeholder="Repita a nova senha"
                    disabled={salvandoSenha}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmarSenha((value) => !value)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition"
                    aria-label={showConfirmarSenha ? 'Ocultar confirmação de senha' : 'Mostrar confirmação de senha'}
                  >
                    <IconEye open={showConfirmarSenha} />
                  </button>
                </div>
              </label>

              <div className="rounded-2xl border border-[#E5E8F0] bg-[#F8FAFC] p-5">
                <p className="text-sm font-medium text-gray-700 mb-3">Requisitos da senha</p>
                <div className="grid grid-cols-1 gap-2">
                  {regrasSenha.map((regra) => (
                    <div key={regra.label} className="flex items-center gap-2 text-sm text-gray-600">
                      <RuleIcon ok={regra.ok} />
                      <span>{regra.label}</span>
                    </div>
                  ))}
                  <div className="flex items-center gap-2 text-sm text-gray-600">
                    <RuleIcon ok={confirmarSenhaOk} />
                    <span>As senhas coincidem</span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={salvandoSenha}
                  className="rounded-xl bg-[#3558C8] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#2947AA] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {salvandoSenha ? 'Salvando nova senha...' : 'Salvar nova senha'}
                </button>
              </div>
            </form>

            <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm">
              <div className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Acesso pessoal</div>
              <div className="mt-4 space-y-3 text-sm leading-6 text-gray-600">
                <p>Usuário atual: <span className="font-medium text-gray-900">{session?.nome || '—'}</span></p>
                <p>E-mail: <span className="font-medium text-gray-900 break-all">{session?.email || '—'}</span></p>
                <p>Use sua senha atual para confirmar a alteração e garantir a segurança do acesso.</p>
                <p>Depois de salvar, a nova senha passa a valer no próximo login.</p>
              </div>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(nivelExcluir)} onOpenChange={(open) => (!open ? fecharExcluirNivel() : null)}>
        <DialogContent className="sm:max-w-xl rounded-3xl max-h-[92dvh] overflow-hidden p-0 gap-0 flex flex-col">
          <DialogHeader className="px-6 pt-6 pb-4 pr-12 border-b border-[#F1F3F9] shrink-0">
            <DialogTitle>Excluir nível organizacional</DialogTitle>
            <DialogDescription>
              {nivelExcluir ? `Nível selecionado: ${nivelExcluir}` : 'Selecione um nível para excluir.'}
            </DialogDescription>
          </DialogHeader>

          {nivelExcluir ? (
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3 text-sm text-gray-700">
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-red-700">
                Tem certeza que deseja excluir o nível <strong>"{nivelExcluir}"</strong>? Isso removerá o nível da lista de opções da matriz. Os colaboradores já cadastrados com esse nível não serão alterados.
              </div>
            </div>
          ) : null}

          <DialogFooter className="px-6 py-4 border-t border-[#F1F3F9] shrink-0 bg-white pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4">
            <button
              type="button"
              onClick={fecharExcluirNivel}
              className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
              disabled={saving}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={confirmarExcluirNivel}
              className="rounded-xl bg-[#C0262D] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#A61F27] disabled:opacity-60"
              disabled={saving || !nivelExcluir}
            >
              {saving ? 'Excluindo...' : 'Excluir Nível'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Permissões da Classificação Organizacional */}
      <Dialog open={modalNivelAberto} onOpenChange={setModalNivelAberto}>
        <DialogContent className="sm:max-w-2xl max-h-[92dvh] overflow-hidden rounded-3xl p-0 gap-0 flex flex-col">
          <DialogHeader className="px-6 pt-6 pb-4 pr-12 border-b border-[#F1F3F9] shrink-0">
            <DialogTitle>Permissões da Classificação Organizacional</DialogTitle>
            <DialogDescription>
              Ajuste o nome do nível e defina as permissões que serão associadas automaticamente aos colaboradores cadastrados neste nível.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1">
                Nome da Classificação Organizacional <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={nomeNivelModal}
                onChange={(e) => setNomeNivelModal(e.target.value)}
                className={inputClassName}
                placeholder="Ex: Supervisor de Qualidade, Biomédico..."
              />
            </div>

            <div className="rounded-xl border border-[#E5E8F0] p-4 bg-[#F8FAFC]">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-gray-900 flex flex-wrap items-center gap-2">
                    <span>Unicamente de uma unidade</span>
                    {unitOnlyNivelModal ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                        Unidade obrigatória
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                        Matriz ou unidade
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-500">
                    Quando marcado, colaboradores deste nível devem ser vinculados unicamente a uma unidade (não à Matriz) e serão direcionados ao dashboard da unidade ao fazer login.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                  <input
                    type="checkbox"
                    aria-label="Unicamente de uma unidade"
                    checked={unitOnlyNivelModal}
                    onChange={(e) => setUnitOnlyNivelModal(e.target.checked)}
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
                    onClick={() => marcarTodasPermissoesModal('todas')}
                    className="text-xs text-[#3558C8] hover:underline font-medium"
                  >
                    Marcar Todas
                  </button>
                  <span className="text-gray-300">•</span>
                  <button
                    type="button"
                    onClick={() => marcarTodasPermissoesModal('leitura')}
                    className="text-xs text-[#3558C8] hover:underline font-medium"
                  >
                    Apenas Leitura
                  </button>
                  <span className="text-gray-300">•</span>
                  <button
                    type="button"
                    onClick={() => marcarTodasPermissoesModal('nenhuma')}
                    className="text-xs text-gray-500 hover:underline font-medium"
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
                    {MODULOS_DISPONIVEIS.map((modulo) => {
                      const rawPerm = permissoesNivelModal?.[modulo.key];
                      const perm = (rawPerm && typeof rawPerm === 'object') ? rawPerm : { read: false, write: false, delete: false };
                      return (
                        <tr key={modulo.key} className="hover:bg-[#F8FAFC] transition-colors">
                          <td className="px-4 py-2.5 font-medium text-gray-800">
                            {modulo.label}
                            <span className="ml-2 text-[10px] text-gray-400 font-normal">({modulo.categoria})</span>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={perm.read}
                              onChange={(e) => alterarPermissaoModuloModal(modulo.key, 'read', e.target.checked)}
                              className="h-4 w-4 rounded border-gray-300 text-[#3558C8] focus:ring-[#3558C8]"
                            />
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={perm.write}
                              onChange={(e) => alterarPermissaoModuloModal(modulo.key, 'write', e.target.checked)}
                              className="h-4 w-4 rounded border-gray-300 text-[#3558C8] focus:ring-[#3558C8]"
                            />
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={perm.delete}
                              onChange={(e) => alterarPermissaoModuloModal(modulo.key, 'delete', e.target.checked)}
                              className="h-4 w-4 rounded border-gray-300 text-[#3558C8] focus:ring-[#3558C8]"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <DialogFooter className="px-6 py-4 border-t border-[#F1F3F9] shrink-0 bg-white pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4">
            <button
              type="button"
              onClick={() => setModalNivelAberto(false)}
              className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={salvarModalNivelPermissoes}
              disabled={!String(nomeNivelModal || '').trim()}
              className="rounded-xl bg-[#3558C8] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#2947AA] disabled:opacity-60"
            >
              Salvar Classificação e Permissões
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
