import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import {
  ConviteLaboratorioResumo,
  criarConviteLaboratorio,
  enviarLinkResetSenhaMatriz,
  excluirMatrizAdmin,
  gerarSenhaTemporariaMatriz,
  listarMatrizesAdmin,
  MatrizAdminResumo,
} from '../utils/adminMatrizesApi';
import { formatarErro } from '../utils/formatarErro';
import { setSession } from '../utils/session';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from '../components/ui/sidebar';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../components/ui/alert-dialog';
import { Button } from '../components/ui/button';

const adminMenu = [
  {
    key: 'inicio',
    label: 'Início',
    path: '/dashboard-admin',
    iconPath:
      'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
  },
  {
    key: 'criar-laboratorio',
    label: 'Convidar gestor',
    path: '/dashboard-admin?tab=criar',
    iconPath:
      'M12 4v16m8-8H4',
  },
  {
    key: 'matrizes',
    label: 'Matrizes cadastradas',
    path: '/dashboard-admin?tab=matrizes',
    iconPath:
      'M4 6h16M4 10h16M4 14h16M4 18h16',
  },
];

const APP_NAME = 'NF System - Controle e Estoque';

const normalizeCnpj = (value: string) => String(value || '').replace(/\D/g, '');
const formatCnpj = (value: string) => {
  const d = normalizeCnpj(value).slice(0, 14);
  const p1 = d.slice(0, 2);
  const p2 = d.slice(2, 5);
  const p3 = d.slice(5, 8);
  const p4 = d.slice(8, 12);
  const p5 = d.slice(12, 14);
  let out = p1;
  if (p2) out += `.${p2}`;
  if (p3) out += `.${p3}`;
  if (p4) out += `/${p4}`;
  if (p5) out += `-${p5}`;
  return out;
};

const Icon = ({ path }: { path: string }) => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={path} />
  </svg>
);

export default function DashboardAdmin() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const tab = String(searchParams.get('tab') || '').trim();
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [matrizes, setMatrizes] = useState<MatrizAdminResumo[]>([]);
  const [excluindoSlug, setExcluindoSlug] = useState<string>('');
  const [acaoMatrizSlug, setAcaoMatrizSlug] = useState<string>('');
  const [matrizParaExcluir, setMatrizParaExcluir] = useState<MatrizAdminResumo | null>(null);
  const [emailConvite, setEmailConvite] = useState('');
  const [conviteGerado, setConviteGerado] = useState<ConviteLaboratorioResumo | null>(null);
  const [senhaTemporaria, setSenhaTemporaria] = useState<{
    matrizNome: string;
    gestorEmail: string;
    temporaryPassword: string;
  } | null>(null);

  const carregar = async () => {
    try {
      setLoading(true);
      setErro(null);
      const data = await listarMatrizesAdmin();
      setMatrizes(data);
    } catch (e) {
      const msg = formatarErro(e);
      if (msg !== 'Não foi possível carregar as matrizes.') {
        setErro(msg);
      }
      setMatrizes([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    carregar();
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => {
      setFeedback(null);
    }, 6000);
    return () => window.clearTimeout(t);
  }, [feedback]);

  const handleSair = () => {
    setSession(null);
    navigate('/', { replace: true });
  };

  const handleExcluirMatriz = async () => {
    if (excluindoSlug || !matrizParaExcluir) return;
    const nome = String(matrizParaExcluir?.nome || '').trim() || 'este laboratório';
    try {
      setExcluindoSlug(matrizParaExcluir.slug);
      setErro(null);
      setFeedback(null);
      await excluirMatrizAdmin(matrizParaExcluir.slug);
      setFeedback(`Laboratório ${nome} excluído com sucesso.`);
      setMatrizParaExcluir(null);
      await carregar();
    } catch (e) {
      setErro(formatarErro(e));
    } finally {
      setExcluindoSlug('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvando) return;
    const email = String(emailConvite || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setErro('Informe um e-mail válido.');
      return;
    }

    try {
      setSalvando(true);
      setErro(null);
      setFeedback(null);
      setConviteGerado(null);

      const convite = await criarConviteLaboratorio(email);
      setEmailConvite('');
      setConviteGerado(convite);
      setFeedback(
        convite.emailSent
          ? `Convite enviado com sucesso para ${email}.`
          : `Convite criado para ${email}, mas o envio automático do e-mail está indisponível no momento.`,
      );
    } catch (e) {
      setErro(formatarErro(e));
    } finally {
      setSalvando(false);
    }
  };

  const handleCopiarLinkConvite = async () => {
    if (!conviteGerado?.inviteUrl) return;
    try {
      await navigator.clipboard.writeText(conviteGerado.inviteUrl);
      setFeedback('Link do convite copiado com sucesso.');
    } catch {
      setErro('Não foi possível copiar o link do convite automaticamente.');
    }
  };

  const handleGerarSenhaTemporaria = async (matriz: MatrizAdminResumo) => {
    if (acaoMatrizSlug) return;
    try {
      setAcaoMatrizSlug(matriz.slug);
      setErro(null);
      setFeedback(null);
      const reset = await gerarSenhaTemporariaMatriz(matriz.slug);
      setSenhaTemporaria({
        matrizNome: reset.matrizNome,
        gestorEmail: reset.gestorEmail,
        temporaryPassword: reset.temporaryPassword,
      });
      setFeedback(`Senha temporária gerada para ${reset.gestorEmail}.`);
    } catch (e) {
      setErro(formatarErro(e));
    } finally {
      setAcaoMatrizSlug('');
    }
  };

  const handleEnviarLinkReset = async (matriz: MatrizAdminResumo) => {
    if (acaoMatrizSlug) return;
    try {
      setAcaoMatrizSlug(matriz.slug);
      setErro(null);
      setFeedback(null);
      const convite = await enviarLinkResetSenhaMatriz(matriz.slug);
      setFeedback(`Link seguro de redefinição enviado para ${convite.gestorEmail}.`);
    } catch (e) {
      setErro(formatarErro(e));
    } finally {
      setAcaoMatrizSlug('');
    }
  };

  return (
    <AlertDialog
      open={Boolean(matrizParaExcluir)}
      onOpenChange={(open) => {
        if (!open && !excluindoSlug) setMatrizParaExcluir(null);
      }}
    >
      <SidebarProvider>
        <Sidebar collapsible="offcanvas">
        <SidebarHeader>
          <div className="flex items-center gap-2 px-2 py-1.5">
            <div className="w-8 h-8 rounded-lg bg-[#4169E1] text-white flex items-center justify-center shrink-0">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{APP_NAME}</div>
              <div className="text-xs text-muted-foreground truncate">Painel exclusivo do administrador</div>
            </div>
          </div>
        </SidebarHeader>

        <SidebarContent>
          <SidebarMenu>
            {adminMenu.map((item) => {
              const current = `${location.pathname}${location.search}`;
              const active = current === item.path || (item.key === 'inicio' && location.pathname === '/dashboard-admin' && !location.search);

              return (
                <SidebarMenuItem key={item.key}>
                  <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
                    <Link to={item.path} className="flex items-center gap-2">
                      <Icon path={item.iconPath} />
                      <span>{item.label}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarContent>

        <SidebarFooter>
          <div className="px-2 py-1.5 space-y-2">
            <div className="rounded-md border bg-background px-3 py-2">
              <div className="text-xs text-muted-foreground">Sessão</div>
              <div className="text-sm font-medium truncate">Administrador</div>
              <div className="text-xs text-muted-foreground truncate">admin@lab.com</div>
            </div>
            <Button variant="outline" className="w-full justify-start" onClick={handleSair}>
              Sair
            </Button>
          </div>
        </SidebarFooter>
        </Sidebar>

        <SidebarInset>
        <header className="h-14 border-b bg-background flex items-center gap-3 px-4">
          <SidebarTrigger />
          <div className="min-w-0">
            <div className="text-sm font-medium truncate">Dashboard</div>
          </div>
        </header>

        <div className="p-4 sm:p-6 bg-[#F5F7FB] min-h-[calc(100vh-56px)]">
          <div className="max-w-6xl mx-auto space-y-5">
            {erro && (
              <div className="px-5 py-3 rounded-xl text-sm font-medium bg-red-50 text-red-700 border border-red-200">
                {erro}
              </div>
            )}

            {feedback && (
              <div className="px-5 py-3 rounded-xl text-sm font-medium bg-green-50 text-green-700 border border-green-200">
                {feedback}
              </div>
            )}

            {senhaTemporaria ? (
              <div className="px-5 py-4 rounded-xl text-sm border border-amber-200 bg-amber-50 text-amber-900">
                <div className="font-semibold">Senha temporária exibida apenas uma vez</div>
                <div className="mt-2">Matriz: {senhaTemporaria.matrizNome}</div>
                <div>E-mail do gestor: {senhaTemporaria.gestorEmail}</div>
                <div className="mt-2">
                  Nova senha temporária: <span className="font-mono font-semibold">{senhaTemporaria.temporaryPassword}</span>
                </div>
                <div className="mt-2 text-xs text-amber-800">
                  Copie agora e compartilhe de forma segura. Após sair desta tela, essa senha não poderá ser consultada novamente.
                </div>
              </div>
            ) : null}

            {tab !== 'criar' && tab !== 'matrizes' ? (
              <div className="bg-white border border-[#E5E8F0] rounded-2xl p-6 shadow-sm">
                <div className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-[#EEF2FF] text-[#4169E1] mb-4">
                  Administração do site
                </div>
                <h1 className="text-2xl font-semibold text-gray-900">Dashboard</h1>

                <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-3">
                  <Link
                    to="/dashboard-admin?tab=criar"
                    className="bg-white border border-[#E5E8F0] rounded-2xl p-6 shadow-sm hover:border-[#4169E1]/30 hover:shadow-md transition block"
                  >
                    <div className="w-11 h-11 rounded-xl bg-[#EEF2FF] text-[#4169E1] flex items-center justify-center mb-4">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                      </svg>
                    </div>
                    <h2 className="text-base font-semibold text-gray-900">Convidar gestor</h2>
                    <p className="text-sm text-gray-500 mt-2">Envia um acesso protegido para o gestor concluir o cadastro do laboratório.</p>
                  </Link>

                  <Link
                    to="/dashboard-admin?tab=matrizes"
                    className="bg-white border border-[#E5E8F0] rounded-2xl p-6 shadow-sm hover:border-[#4169E1]/30 hover:shadow-md transition block"
                  >
                    <div className="w-11 h-11 rounded-xl bg-[#EEF2FF] text-[#4169E1] flex items-center justify-center mb-4">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                      </svg>
                    </div>
                    <h2 className="text-base font-semibold text-gray-900">Matrizes cadastradas</h2>
                    <p className="text-sm text-gray-500 mt-2">Lista os laboratórios e seus gestores masters.</p>
                  </Link>
                </div>
              </div>
            ) : null}

            {tab === 'matrizes' ? (
              <div className="bg-white border border-[#E5E8F0] rounded-2xl p-5 shadow-sm">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <div>
                    <h2 className="text-gray-900 font-semibold">Matrizes cadastradas</h2>
                    <p className="text-xs text-gray-500 mt-1">{matrizes.length} laboratórios vinculados a gestores</p>
                  </div>
                  <button
                    type="button"
                    onClick={carregar}
                    className="px-3 py-2 text-xs font-medium rounded-lg border border-[#E5E8F0] hover:bg-[#F5F7FB] text-gray-700 transition"
                  >
                    Atualizar
                  </button>
                </div>

                <div className="space-y-3">
                  {loading ? (
                    <div className="py-12 text-center text-sm text-gray-400">Carregando matrizes...</div>
                  ) : matrizes.length === 0 ? (
                    <div className="py-12 text-center text-sm text-gray-400">Nenhuma matriz cadastrada ainda.</div>
                  ) : (
                    matrizes.map((matriz) => (
                      <div key={matriz.id} className="border border-[#E5E8F0] rounded-xl p-4 bg-[#FCFDFF]">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-start gap-3 flex-1 min-w-0">
                            <div className="w-10 h-10 bg-[#EEF2FF] rounded-lg flex items-center justify-center shrink-0">
                              <svg className="w-5 h-5 text-[#4169E1]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-2 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                              </svg>
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-semibold text-gray-900">{matriz.nome}</div>
                              <div className="text-xs text-gray-500 mt-1">{matriz.cidade}</div>
                              {matriz.codigo ? (
                                <div className="text-xs text-gray-700 mt-2">
                                  <span className="font-medium">ID:</span> {matriz.codigo}
                                </div>
                              ) : null}
                              {matriz.cnpj ? (
                                <div className="text-xs text-gray-700 mt-1">
                                  <span className="font-medium">CNPJ:</span> {formatCnpj(matriz.cnpj)}
                                </div>
                              ) : null}
                              <div className="text-xs text-[#4169E1] mt-1">{matriz.slug}</div>
                              <div className="mt-3 text-xs text-gray-600">
                                <span className="font-medium text-gray-700">Gestor:</span> {matriz.gestorNome}
                              </div>
                              {matriz.gestorEmail ? (
                                <div className="text-xs text-gray-500 mt-1">
                                  <span className="font-medium text-gray-700">E-mail:</span> {matriz.gestorEmail}
                                </div>
                              ) : null}
                              {matriz.codigo ? (
                                <div className="text-xs text-gray-500 mt-1">
                                  <span className="font-medium text-gray-700">Acesso:</span> {matriz.codigo}
                                </div>
                              ) : null}
                            </div>
                          </div>
                          <div className="shrink-0 flex flex-col gap-2">
                            <button
                              type="button"
                              onClick={() => handleGerarSenhaTemporaria(matriz)}
                              disabled={Boolean(acaoMatrizSlug) || Boolean(excluindoSlug)}
                              className="px-3 py-2 text-xs font-medium rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50 disabled:opacity-60 disabled:cursor-not-allowed transition"
                            >
                              {acaoMatrizSlug === matriz.slug ? 'Processando...' : 'Gerar senha temporária'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEnviarLinkReset(matriz)}
                              disabled={Boolean(acaoMatrizSlug) || Boolean(excluindoSlug)}
                              className="px-3 py-2 text-xs font-medium rounded-lg border border-[#C7D2FE] text-[#3357CC] hover:bg-[#EEF2FF] disabled:opacity-60 disabled:cursor-not-allowed transition"
                            >
                              {acaoMatrizSlug === matriz.slug ? 'Processando...' : 'Enviar link de redefinição'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setMatrizParaExcluir(matriz)}
                              disabled={Boolean(excluindoSlug) || Boolean(acaoMatrizSlug)}
                              className="px-3 py-2 text-xs font-medium rounded-lg border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-60 disabled:cursor-not-allowed transition"
                            >
                              {excluindoSlug === matriz.slug ? 'Excluindo...' : 'Excluir'}
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : null}

            {tab === 'criar' ? (
              <div className="bg-white border border-[#E5E8F0] rounded-2xl p-5 shadow-sm max-w-2xl">
                <div className="mb-4">
                  <h2 className="text-gray-900 font-semibold">Convite para cadastro de laboratório</h2>
                  <p className="text-sm text-gray-500 mt-1">
                    Informe o e-mail do gestor para enviar automaticamente o link seguro de cadastro.
                  </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-3">
                  <div>
                    <label className="block text-sm text-gray-600 mb-1.5">E-mail do gestor</label>
                    <input
                      type="email"
                      value={emailConvite}
                      onChange={(e) => setEmailConvite(e.target.value)}
                      className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg bg-[#F5F7FB] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                      placeholder="gestor@laboratorio.com"
                      required
                    />
                  </div>

                  <div className="rounded-lg border border-[#E5E8F0] bg-[#F8FAFC] p-4 text-sm text-gray-600">
                    Será gerado um convite com acesso individual para a tela <span className="font-medium text-gray-800">Cadastro de laboratório</span>, permitindo que o gestor conclua o preenchimento das informações de forma segura e com maior proteção dos dados.
                  </div>

                  {conviteGerado ? (
                    <div
                      className={`rounded-lg border p-4 text-sm ${
                        conviteGerado.emailSent
                          ? 'border-green-200 bg-green-50 text-green-800'
                          : 'border-amber-200 bg-amber-50 text-amber-900'
                      }`}
                    >
                      <div className="font-medium">
                        {conviteGerado.emailSent
                          ? 'Convite criado e e-mail enviado.'
                          : 'Convite criado, mas o envio automático do e-mail falhou.'}
                      </div>
                      {!conviteGerado.emailSent && conviteGerado.emailError ? (
                        <div className="mt-2 text-xs">
                          Motivo informado pelo serviço de e-mail: {conviteGerado.emailError}
                        </div>
                      ) : null}
                      {conviteGerado.inviteUrl ? (
                        <div className="mt-3 space-y-3">
                          <div className="rounded-md border border-current/10 bg-white/70 px-3 py-2 break-all text-xs">
                            {conviteGerado.inviteUrl}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={handleCopiarLinkConvite}
                              className="px-3 py-2 rounded-lg border border-current/20 bg-white/70 hover:bg-white transition text-xs font-medium"
                            >
                              Copiar link
                            </button>
                            <a
                              href={conviteGerado.inviteUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="px-3 py-2 rounded-lg border border-current/20 bg-white/70 hover:bg-white transition text-xs font-medium"
                            >
                              Abrir link
                            </a>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={salvando}
                    className="w-full px-4 py-3 bg-[#4169E1] hover:bg-[#3558C8] disabled:opacity-70 text-white rounded-lg text-sm font-medium transition"
                  >
                    {salvando ? 'Enviando...' : 'Enviar'}
                  </button>
                </form>
              </div>
            ) : null}
          </div>
        </div>
        </SidebarInset>
      </SidebarProvider>

      <AlertDialogContent className="border-red-100">
        <AlertDialogHeader>
          <AlertDialogTitle>Confirmar exclusão do laboratório</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-3">
              <p>
                Tem certeza que deseja excluir{' '}
                <span className="font-semibold text-foreground">
                  {matrizParaExcluir?.nome}
                  {matrizParaExcluir?.codigo ? ` (ID ${matrizParaExcluir.codigo})` : ''}
                </span>
                ?
              </p>
              <p>
                Esta ação removerá o laboratório da lista de matrizes cadastradas.
              </p>
              <p className="font-medium text-red-600">Essa operação não poderá ser desfeita.</p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={Boolean(excluindoSlug)}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            onClick={handleExcluirMatriz}
            className="bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-200"
          >
            {excluindoSlug ? 'Excluindo...' : 'Excluir laboratório'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
