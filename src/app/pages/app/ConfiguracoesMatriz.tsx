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
import { DEFAULT_ORGANIZATIONAL_LEVELS, normalizeOrganizationalLevels } from '../../utils/organizationalLevels';

const inputClassName =
  'mt-1 w-full rounded-xl border border-[#D0D5DD] bg-white px-3 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#2952F3] focus:ring-2 focus:ring-[#2952F3]/20';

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
        const MAX_DIM = 400;
        let width = img.width;
        let height = img.height;

        if (width > MAX_DIM || height > MAX_DIM) {
          if (width > height) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressedDataUrl = canvas.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.88);
          salvarLogoMatrizSalvaLocal(compressedDataUrl);
          setForm((prev) => ({ ...prev, logoUrl: compressedDataUrl }));
        } else {
          salvarLogoMatrizSalvaLocal(srcUrl);
          setForm((prev) => ({ ...prev, logoUrl: srcUrl }));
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
  };

  const [novoNivel, setNovoNivel] = useState('');
  const [nivelExcluir, setNivelExcluir] = useState<string | null>(null);
  const [excluirEtapa, setExcluirEtapa] = useState(1);
  const [excluirConfirmacao, setExcluirConfirmacao] = useState('');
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
        const matriz = await buscarMinhaMatrizConfiguracao();
        const niveles = normalizeOrganizationalLevels((matriz as any)?.organizationalLevels);
        setForm({
          nome: matriz.nome || '',
          cidade: matriz.cidade || '',
          cnpj: matriz.cnpj || '',
          gestorNome: matriz.gestorNome || '',
          logoUrl: (matriz as any)?.logoUrl || (matriz as any)?.logo_url || obterLogoMatrizSalvaLocal() || '',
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

      const matriz = await salvarMinhaMatrizConfiguracao(form);
      const niveles = normalizeOrganizationalLevels((matriz as any)?.organizationalLevels);
      const finalLogo = (matriz as any)?.logoUrl || (matriz as any)?.logo_url || form.logoUrl || obterLogoMatrizSalvaLocal() || '';
      if (finalLogo) {
        salvarLogoMatrizSalvaLocal(finalLogo);
      }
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

  const adicionarNivel = () => {
    const text = String(novoNivel || '').trim();
    if (!text) return;
    setForm((prev) => {
      const current = normalizeOrganizationalLevels(prev.organizationalLevels);
      const next = normalizeOrganizationalLevels([...current, text]);
      return { ...prev, organizationalLevels: next };
    });
    setNovoNivel('');
  };

  const abrirExcluirNivel = (nivel: string) => {
    setNivelExcluir(nivel);
    setExcluirEtapa(1);
    setExcluirConfirmacao('');
  };

  const fecharExcluirNivel = () => {
    setNivelExcluir(null);
    setExcluirEtapa(1);
    setExcluirConfirmacao('');
  };

  const confirmarExcluirNivel = () => {
    if (!nivelExcluir) return;
    if (excluirEtapa === 1) {
      setExcluirEtapa(2);
      return;
    }
    if (excluirEtapa === 2) {
      if (String(excluirConfirmacao || '').trim().toLowerCase() !== String(nivelExcluir || '').trim().toLowerCase()) {
        return;
      }
      setExcluirEtapa(3);
      return;
    }
    setForm((prev) => ({
      ...prev,
      organizationalLevels: normalizeOrganizationalLevels(prev.organizationalLevels).filter(
        (item) => item.trim().toLowerCase() !== String(nivelExcluir || '').trim().toLowerCase(),
      ),
    }));
    fecharExcluirNivel();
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
    <div className="space-y-5">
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
        <TabsList className="h-auto flex-wrap justify-start rounded-2xl border border-[#E5E8F0] bg-white p-2">
          <TabsTrigger value="dados" className="rounded-xl px-4 py-2 text-sm">Dados da matriz</TabsTrigger>
          <TabsTrigger value="senha" className="rounded-xl px-4 py-2 text-sm">Minha senha</TabsTrigger>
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
                        <div className="relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-[#D7DCEC] bg-white shadow-sm transition hover:border-[#3558C8]">
                          {form.logoUrl ? (
                            <img src={form.logoUrl} alt="Logo da matriz" className="h-full w-full object-contain p-1" />
                          ) : (
                            <div className="flex flex-col items-center justify-center text-center p-2">
                              <span className="text-2xl font-extrabold text-[#3558C8]">
                                {String(form.nome || 'M').charAt(0).toUpperCase()}
                              </span>
                              <span className="text-[10px] font-medium text-gray-400 uppercase tracking-wider">Sem logo</span>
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
                              <div className="text-sm font-medium text-gray-900">{nivel}</div>
                              <button
                                type="button"
                                onClick={() => abrirExcluirNivel(nivel)}
                                disabled={loading || saving || !canEditSettings}
                                className="inline-flex items-center justify-center rounded-xl border border-[#E5E8F0] bg-white px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-[#F8FAFC] disabled:opacity-60"
                              >
                                Excluir
                              </button>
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
                        <div className="mb-4 flex items-center justify-center p-3 rounded-2xl border border-[#E5E8F0] bg-[#F8FAFC]">
                          <img src={form.logoUrl} alt="Logo da matriz" className="max-h-16 object-contain" />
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
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Excluir nível organizacional</DialogTitle>
            <DialogDescription>
              {nivelExcluir ? `Nível selecionado: ${nivelExcluir}` : 'Selecione um nível para excluir.'}
            </DialogDescription>
          </DialogHeader>

          {nivelExcluir ? (
            <div className="space-y-3 text-sm text-gray-700">
              {excluirEtapa === 1 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800">
                  Confirme se deseja excluir este nível. Isso remove o nível da lista, mas não altera colaboradores já cadastrados.
                </div>
              ) : null}

              {excluirEtapa === 2 ? (
                <div className="space-y-2">
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800">
                    Digite exatamente o nome do nível para confirmar a exclusão.
                  </div>
                  <input
                    value={excluirConfirmacao}
                    onChange={(e) => setExcluirConfirmacao(e.target.value)}
                    className={inputClassName}
                    placeholder={nivelExcluir}
                    disabled={saving}
                  />
                </div>
              ) : null}

              {excluirEtapa === 3 ? (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-red-700">
                  Última confirmação: ao prosseguir, o nível será removido da lista.
                </div>
              ) : null}
            </div>
          ) : null}

          <DialogFooter>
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
              disabled={
                saving ||
                !nivelExcluir ||
                (excluirEtapa === 2 &&
                  String(excluirConfirmacao || '').trim().toLowerCase() !== String(nivelExcluir || '').trim().toLowerCase())
              }
            >
              {excluirEtapa === 1 ? 'Continuar' : excluirEtapa === 2 ? 'Continuar' : 'Excluir'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
