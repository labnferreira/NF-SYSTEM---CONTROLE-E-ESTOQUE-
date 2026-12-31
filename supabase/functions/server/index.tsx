/// <reference path="./jsr-modules.d.ts" />
import { Hono } from "jsr:@hono/hono@4.12.27";
import { cors } from "jsr:@hono/hono@4.12.27/cors";
import { logger } from "jsr:@hono/hono@4.12.27/logger";
import { createKvStore, createNamespacedKvStore, KvStore } from "./kv_store.tsx";
import { criarMapaEstoqueDisponivel, validarLimiteSolicitacao } from "./limite_solicitacao.ts";
import { canTransitionStatus, parsePrincipal, requireRole, requireUnidadeSlug } from "./authz.ts";
import { StockAuditItem, writeAudit } from "./audit.ts";
import { deleteProject, provisionProjectForTenant } from "./supabase_mgmt.ts";
import {
  estoqueCatalogoKey,
  estoqueConfiguracaoKey,
  normalizeEstoqueClassificacao,
  normalizeEstoqueConfigItem,
  normalizeEstoqueGrupo,
  validateEstoqueClassificacoes,
  validateEstoqueConfigItems,
  validateEstoqueGrupos,
} from "./estoque_config.ts";
import { createPasswordHash, hashOpaqueToken, isLegacyPasswordHash, verifyPasswordHash } from "./passwords.ts";
import {
  buildGestorPasswordResetEmail,
  buildThirdPartyInviteEmail,
  generateTemporaryPassword,
  isInviteExpired,
  validateAccessUsername,
} from "./third_party_invites.ts";
import { fetchWithTimeout, parseJsonSafe, readTextSafe } from "./http_utils.ts";
import { reservarNumerosCotacao } from "./cotacao_numeracao.ts";
import {
  COLETA_CONFIG_PUBLIC_GLOBAL_KEY,
  coletaConfigKey,
  coletaConfigPublicKey,
  formatarMensagemCodigoForaPadraoServer,
  isCodigoEtiquetaValidoServer,
  normalizarConfiguracaoColetaServer,
  validarConfiguracaoColetaServer,
} from "./coleta_config.ts";
import {
  validateAndNormalizeFinanceiroExpense,
  validateAndNormalizeStockBatch,
  validateAndNormalizeStockProduct,
} from "./payload_validators.ts";
import {
  converterPdfParaDocx,
  obterStatusConvertApi,
  ConvertApiError,
} from "./convertapi.ts";
import {
  geminiGenerateContent,
  geminiGetEmbedding,
  getGeminiApiKey,
  GeminiApiError,
} from "./gemini_client.ts";
import {
  classificarItensEmLote,
  ItemEntradaXml,
} from "./grupos_ia/classificador.ts";
import {
  registrarFeedbackMemoria,
} from "./grupos_ia/memoria.ts";
import {
  removerAcentosELimpar,
} from "./grupos_ia/normalizador.ts";
import {
  pontuarCompatibilidadeGrupo,
} from "./grupos_ia/regras.ts";
import {
  obterMetricasIaTenant,
  registrarAuditoriaIa,
} from "./grupos_ia/metricas.ts";
import {
  enviarNotificacaoCentralizada,
  getVapidPublicKey,
  listarNotificacoesUsuario,
  marcarNotificacoesLidas,
  processarAlarmesColetas30Min,
  salvarInscricaoPush,
} from "./notificacoes_push.ts";
import {
  extrairEtiquetasLotePdfComIa,
  listarAlertasPendentesParaUnidadeUsuario,
  listarAlertasPorMatriz,
  marcarAlertaComoCiente,
  salvarENotificarAlertaUnidade,
} from "./conferencia_pdf_triagem.ts";


const app = new Hono();

app.use("*", logger());

const hubKv = createKvStore();
const kvCache = new Map<string, KvStore>();
const normalizeEmail = (email: string) => String(email || "").trim().toLowerCase();
const emailKey = (email: string) => `usuario:${normalizeEmail(email)}`;
const normalizeName = (v: string) =>
  String(v || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
const firstName = (v: string) => normalizeName(v).split(/\s+/).filter(Boolean)[0] || "";
const normalizeSlug = (value: string) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const fallbackTenantNamespace = (matrizSlug: string) => `tenant:${normalizeSlug(matrizSlug)}:`;

const deny = async (c: any, reason: string) => {
  const actor = parsePrincipal(c.req.raw.headers);
  await writeAudit({ type: "access_denied", path: c.req.path, method: c.req.method, reason, actor }, hubKv);
  return c.json({ error: "Acesso não autorizado" }, 403);
};

app.use(
  "*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization", "apikey", "x-user-role", "x-user-email", "x-user-name", "x-unidade-slug", "x-matriz-slug", "x-matriz-codigo", "x-cron-secret"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

app.options("*", (c: any) => c.text("", 204));

// ── Health ────────────────────────────────────────────────────────────────────
app.get("/server/health", (c: any) => {
  return c.json({ status: "ok" });
});

// ── Worklab Vision IA (Gemini 2.5 Flash) ──────────────────────────────────────
app.post("/server/agenda/worklab-ia", async (c: any) => {
  try {
    const body = await c.req.json();
    const imageBase64 = String(body?.imageBase64 || body?.image || "").trim();
    const mimeType = String(body?.mimeType || "image/jpeg").trim();

    if (!imageBase64) {
      return c.json({ error: "Imagem não fornecida (imageBase64 vazio)." }, 400);
    }

    const { processarPrintComGemini } = await import("./worklab_vision.ts");
    const dados = await processarPrintComGemini(imageBase64, mimeType);
    return c.json({ sucesso: true, dados });
  } catch (err: any) {
    return c.json({ error: err?.message || String(err) }, 500);
  }
});
const matrizKey = (slug: string) => `matriz:${normalizeSlug(slug)}`;
const matrizCodigoKey = (codigo: string) => `matrizCodigo:${String(codigo || "").trim()}`;
const matrizCnpjKey = (cnpj: string) => `matrizCnpj:${String(cnpj || "").trim()}`;
const cotacaoFornecedoresKey = (matrizSlug: string) => `cotacaoFornecedores:${normalizeSlug(matrizSlug)}`;
const cotacaoEspecificacoesKey = (matrizSlug: string) => `cotacaoEspecificacoes:${normalizeSlug(matrizSlug)}`;
const cotacaoNumeracaoKey = (matrizSlug: string) => `cotacaoNumeracao:${normalizeSlug(matrizSlug)}`;
const cotacaoBibliotecaKey = (matrizSlug: string) => `cotacaoBiblioteca:${normalizeSlug(matrizSlug)}`;
const loginKey = (login: string) => `login:${String(login || "").trim()}`;
const loginUserKey = (codigo: string, nome: string) => `login:${String(codigo || "").trim()}:${firstName(nome)}`;
const unidadeKey = (slug: string) => `unidade:${normalizeSlug(slug)}`;
const laboratorioInviteKey = (token: string) => `laboratorioInvite:${String(token || "").trim()}`;
const terceiroInviteKey = (tokenHash: string) => `terceiroInvite:${String(tokenHash || "").trim()}`;
const terceiroInviteEmailKey = (matrizSlug: string, email: string) =>
  `terceiroInviteEmail:${normalizeSlug(matrizSlug)}:${normalizeEmail(email)}`;
const gestorResetInviteKey = (tokenHash: string) => `gestorResetInvite:${String(tokenHash || "").trim()}`;
const gestorResetInviteEmailKey = (matrizSlug: string, email: string) =>
  `gestorResetInviteEmail:${normalizeSlug(matrizSlug)}:${normalizeEmail(email)}`;

const getTenantKvByMatrizSlug = async (matrizSlug: string): Promise<KvStore | null> => {
  const matriz = await hubKv.get(matrizKey(matrizSlug));
  const tenant = matriz?.tenant;
  const projectRef = String(tenant?.projectRef || "").trim();
  const url = String(tenant?.url || "").trim();
  const serviceRoleKey = String(tenant?.serviceRoleKey || "").trim();
  if (!projectRef || !url || !serviceRoleKey) {
    const namespace = String(matriz?.tenantNamespace || "").trim();
    if (!namespace) return null;
    const cacheKey = `hub:${namespace}`;
    const cachedFallback = kvCache.get(cacheKey);
    if (cachedFallback) return cachedFallback;
    const fallbackStore = createNamespacedKvStore(hubKv, namespace);
    kvCache.set(cacheKey, fallbackStore);
    return fallbackStore;
  }
  const cached = kvCache.get(projectRef);
  if (cached) return cached;
  const store = createKvStore({ url, serviceRoleKey });
  kvCache.set(projectRef, store);
  return store;
};

const getTenantKvForActor = async (actor: any): Promise<KvStore> => {
  const actorEmail = normalizeEmail(String(actor?.email || ""));
  const actorMatrizSlug = normalizeSlug(String(actor?.matrizSlug || ""));
  if (!actorEmail && !actorMatrizSlug) return hubKv;

  const user = actorEmail ? await hubKv.get(emailKey(actorEmail)) : null;
  const matrizSlug = String(user?.matrizSlug || actorMatrizSlug || "").trim();
  if (!matrizSlug) return hubKv;
  const store = await getTenantKvByMatrizSlug(matrizSlug);
  return store ?? hubKv;
};
const normalizeCrudPermission = (value: any) => ({
  read: Boolean(value?.read),
  write: Boolean(value?.write),
  delete: Boolean(value?.delete),
});
const mergeCrudPermission = (current: any, next: any) => ({
  read: Boolean(current?.read || next?.read),
  write: Boolean(current?.write || next?.write),
  delete: Boolean(current?.delete || next?.delete),
});
const mapLegacyRightKey = (key: string) => {
  switch (key) {
    case "clinica":
      return ["pacientes", "agenda", "exames", "laudos"];
    case "rastreabilidade":
      return ["amostras"];
    case "estoque-config":
      return ["estoque"];
    case "config-equipe":
      return ["configuracoes"];
    case "integracoes":
      return ["equipamentos"];
    default:
      return [key];
  }
};
const normalizeRights = (value: any) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const entries = Object.entries(value as Record<string, any>);
  const result: Record<string, ReturnType<typeof normalizeCrudPermission>> = {};
  for (const [key, item] of entries) {
    const normalizedKey = normalizeSlug(String(key || "").replace(/_/g, "-"));
    if (!normalizedKey) continue;
    const normalizedPermission = normalizeCrudPermission(item);
    for (const mappedKey of mapLegacyRightKey(normalizedKey)) {
      result[mappedKey] = mergeCrudPermission(result[mappedKey], normalizedPermission);
    }
  }
  return result;
};
const normalizePermissions = (value: any) => ({
  manageStock: Boolean(value?.manageStock),
  canSendSameDayBox: Boolean(value?.canSendSameDayBox),
  rights: normalizeRights(value?.rights),
});
const RIGHTS_KEYS = [
  "pacientes",
  "agenda",
  "exames",
  "laudos",
  "equipamentos",
  "relatorios",
  "amostras",
  "coleta",
  "financeiro",
  "cotacao",
  "estoque",
  "solicitacoes",
  "configuracoes",
];
const crudPermission = (read = false, write = false, del = false) => ({ read, write, delete: del });
const buildRightsFromOrganizationalLevel = (level: string) => {
  const value = String(level || "").trim().toLowerCase();
  const rights: Record<string, ReturnType<typeof normalizeCrudPermission>> = {};
  const apply = (keys: string[], permission: ReturnType<typeof normalizeCrudPermission>) => {
    for (const key of keys) {
      rights[key] = normalizeCrudPermission(permission);
    }
  };

  if (!value) return rights;

  if (value.includes("direção") || value.includes("direcao") || value.includes("sócios") || value.includes("socios") || value.includes("gerente geral")) {
    apply(RIGHTS_KEYS, crudPermission(true, true, true));
    return rights;
  }

  if (value.includes("gestor de qualidade") || value.includes("supervisor de qualidade")) {
    apply(["exames", "laudos", "amostras", "coleta", "relatorios"], crudPermission(true, true, true));
    apply(["estoque", "configuracoes"], crudPermission(true, true, false));
    apply(["cotacao", "financeiro", "equipamentos"], crudPermission(true, false, false));
    return rights;
  }

  if (value.includes("coordenador do setor técnico") || value.includes("analista de nível superior") || value.includes("analista de nivel superior")) {
    apply(["exames", "laudos", "amostras", "coleta"], crudPermission(true, true, false));
    apply(["estoque", "equipamentos"], crudPermission(true, true, false));
    apply(["relatorios", "cotacao", "solicitacoes"], crudPermission(true, false, false));
    return rights;
  }

  if (value.includes("técnico de lab") || value.includes("tecnico de lab") || value.includes("técnico de análises clínicas") || value.includes("tecnico de analises clinicas") || value.includes("aux. de laboratório") || value.includes("aux. de laboratorio") || value.includes("técnico de unidade") || value.includes("tecnico de unidade")) {
    apply(["exames", "laudos", "amostras", "coleta"], crudPermission(true, true, false));
    apply(["estoque", "equipamentos", "solicitacoes"], crudPermission(true, false, false));
    return rights;
  }

  if (value.includes("técnico de informática") || value.includes("tecnico de informatica")) {
    apply(["equipamentos", "configuracoes"], crudPermission(true, true, true));
    apply(["relatorios", "estoque"], crudPermission(true, false, false));
    return rights;
  }

  if (value.includes("tesoureiro")) {
    apply(["financeiro"], crudPermission(true, true, true));
    apply(["relatorios"], crudPermission(true, true, false));
    apply(["cotacao"], crudPermission(true, false, false));
    return rights;
  }

  if (value.includes("técnico administrativo") || value.includes("tecnico administrativo")) {
    apply(["financeiro", "cotacao", "solicitacoes"], crudPermission(true, true, false));
    apply(["relatorios", "pacientes", "agenda", "estoque"], crudPermission(true, false, false));
    return rights;
  }

  if (value.includes("representante comercial")) {
    apply(["cotacao"], crudPermission(true, true, false));
    apply(["relatorios", "solicitacoes", "financeiro"], crudPermission(true, false, false));
    return rights;
  }

  if (value.includes("recepcionista")) {
    apply(["pacientes", "agenda", "solicitacoes"], crudPermission(true, true, false));
    apply(["exames", "laudos", "cotacao"], crudPermission(true, false, false));
    return rights;
  }

  if (value.includes("aux. de serviços gerais") || value.includes("aux. de servicos gerais")) {
    apply(["estoque", "equipamentos"], crudPermission(true, false, false));
    return rights;
  }

  return rights;
};
const normalizeOrganizationalLevelRules = (value: unknown) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {} as Record<string, { unitOnly: boolean }>;
  const result: Record<string, { unitOnly: boolean }> = {};
  for (const [rawKey, rawRule] of Object.entries(value as Record<string, any>)) {
    const key = String(rawKey || "").trim().toLowerCase();
    if (!key) continue;
    if (rawRule && typeof rawRule === "object" && typeof rawRule.unitOnly === "boolean") {
      result[key] = { unitOnly: Boolean(rawRule.unitOnly) };
    }
  }
  return result;
};
const KV_LEVEL_PERMISSIONS_KEY = "global:config:organizational_level_permissions";
const KV_USER_PERMISSIONS_KEY = "global:config:user_permissions_override";
const normalizeOrganizationalLevelPermissionsMap = (value: unknown) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {} as Record<string, Record<string, ReturnType<typeof normalizeCrudPermission>>>;
  }
  const result: Record<string, Record<string, ReturnType<typeof normalizeCrudPermission>>> = {};
  for (const [rawLevel, rawRights] of Object.entries(value as Record<string, any>)) {
    const levelKey = String(rawLevel || "").trim().toLowerCase();
    if (!levelKey || !rawRights || typeof rawRights !== "object" || Array.isArray(rawRights)) continue;
    result[levelKey] = normalizeRights(rawRights);
  }
  return result;
};
const loadCloudPermissionConfigs = async () => {
  const [levelPermsRaw, userOverridesRaw] = await Promise.all([
    hubKv.get(KV_LEVEL_PERMISSIONS_KEY).catch(() => null),
    hubKv.get(KV_USER_PERMISSIONS_KEY).catch(() => null),
  ]);
  return {
    levelPermsMap: normalizeOrganizationalLevelPermissionsMap(levelPermsRaw),
    userOverridesMap: normalizeOrganizationalLevelPermissionsMap(userOverridesRaw),
  };
};
const resolveEffectiveUserPermissions = async (
  user: any,
  preloaded?: {
    levelPermsMap?: Record<string, Record<string, ReturnType<typeof normalizeCrudPermission>>>;
    userOverridesMap?: Record<string, Record<string, ReturnType<typeof normalizeCrudPermission>>>;
    matrizBySlug?: Map<string, any>;
  },
) => {
  const basePermissions = normalizePermissions(user?.permissions);
  const email = normalizeEmail(String(user?.email || ""));
  const levelKey = String(user?.organizationalLevel || "").trim().toLowerCase();
  const configs = preloaded?.levelPermsMap && preloaded?.userOverridesMap
    ? { levelPermsMap: preloaded.levelPermsMap, userOverridesMap: preloaded.userOverridesMap }
    : await loadCloudPermissionConfigs();

  let matrizLevelPerms: Record<string, Record<string, ReturnType<typeof normalizeCrudPermission>>> = {};
  const matrizSlug = normalizeSlug(String(user?.matrizSlug || ""));
  if (matrizSlug && levelKey) {
    let matrizObj = preloaded?.matrizBySlug?.get(matrizSlug);
    if (matrizObj === undefined) {
      matrizObj = await getMatrizBySlug(matrizSlug).catch(() => null);
      preloaded?.matrizBySlug?.set(matrizSlug, matrizObj);
    }
    matrizLevelPerms = normalizeOrganizationalLevelPermissionsMap((matrizObj as any)?.organizationalLevelPermissions);
  }

  const userOverride = email ? configs.userOverridesMap[email] : undefined;
  const hasUserOverride = Boolean(userOverride && Object.keys(userOverride).length > 0);
  const hasCustomServerUserOverride = Boolean((user?.permissions as any)?.isCustomOverride && Object.keys(basePermissions.rights).length > 0);
  const customLevelRights = levelKey
    ? (matrizLevelPerms[levelKey] || configs.levelPermsMap[levelKey])
    : undefined;
  const hasCustomLevelRights = Boolean(customLevelRights && Object.keys(customLevelRights).length > 0);
  const hasStoredUserRights = Object.keys(basePermissions.rights).length > 0;

  let resolvedRights: Record<string, ReturnType<typeof normalizeCrudPermission>>;
  if (hasCustomServerUserOverride) {
    resolvedRights = basePermissions.rights;
  } else if (hasUserOverride) {
    resolvedRights = userOverride!;
  } else if (hasCustomLevelRights) {
    resolvedRights = customLevelRights!;
  } else if (hasStoredUserRights) {
    resolvedRights = basePermissions.rights;
  } else {
    resolvedRights = buildRightsFromOrganizationalLevel(String(user?.organizationalLevel || ""));
  }

  const estoqueRight = resolvedRights["estoque"];
  const manageStock = Boolean(
    estoqueRight
      ? (estoqueRight.write || estoqueRight.delete)
      : (basePermissions.manageStock || resolvedRights?.["estoque-config"]?.write),
  );

  return {
    manageStock,
    canSendSameDayBox: basePermissions.canSendSameDayBox,
    rights: resolvedRights,
  };
};
const buildPermissionsFromOrganizationalLevel = async (level: string, matrizConfig?: any) => {
  const levelKey = String(level || "").trim().toLowerCase();
  const matrizLevelPerms = normalizeOrganizationalLevelPermissionsMap((matrizConfig as any)?.organizationalLevelPermissions);
  const { levelPermsMap } = await loadCloudPermissionConfigs();
  const customRights = levelKey ? (matrizLevelPerms[levelKey] || levelPermsMap[levelKey]) : undefined;
  const rights = customRights && Object.keys(customRights).length > 0
    ? customRights
    : buildRightsFromOrganizationalLevel(level);
  return {
    manageStock: Boolean(rights["estoque"]?.write || rights["estoque"]?.delete || rights["estoque-config"]?.write),
    rights,
  };
};
const getActorUser = async (actor: any) => {
  const actorEmail = normalizeEmail(String(actor?.email || ""));
  if (!actorEmail) return null;
  return await hubKv.get(emailKey(actorEmail));
};
const getActorMatrizSlug = async (actor: any) => {
  const actorUser = await getActorUser(actor);
  return normalizeSlug(String(actorUser?.matrizSlug || actor?.matrizSlug || ""));
};
const canManageStock = async (actor: any) => {
  if (actor?.role === "gestor" || actor?.role === "admin") return true;
  const actorUser = await getActorUser(actor);
  const effective = await resolveEffectiveUserPermissions(actorUser);
  if (effective.manageStock || effective.rights?.estoque?.write || effective.rights?.estoque?.delete) return true;
  return await canAccessModule(actor, "estoque", "write");
};
const canAccessModule = async (
  actor: any,
  moduleKey: string,
  action: "read" | "write" | "delete" = "read",
) => {
  if (actor?.role === "gestor" || actor?.role === "admin") return true;
  if (!["admin", "auditoria", "tecnico", "recepcao", "unidade"].includes(String(actor?.role || ""))) {
    return false;
  }
  const actorUser = await getActorUser(actor);
  const effective = await resolveEffectiveUserPermissions(actorUser);
  const normalizedKey = normalizeSlug(String(moduleKey || "").replace(/_/g, "-"));

  const resolvedRight = effective.rights?.[normalizedKey];
  if (resolvedRight) {
    if (action === "delete") return Boolean(resolvedRight.delete);
    if (action === "write") return Boolean(resolvedRight.write || resolvedRight.delete);
    return Boolean(resolvedRight.read || resolvedRight.write || resolvedRight.delete);
  }

  if (normalizedKey === "estoque" && action === "write" && effective.manageStock) {
    return true;
  }

  // Fallback padrão de leitura por role
  const roleFallback: Record<string, string[]> = {
    auditoria: ["inicio", "estoque", "solicitacoes", "configuracoes"],
    tecnico: ["inicio", "exames", "laudos", "equipamentos", "configuracoes"],
    recepcao: ["inicio", "pacientes", "agenda", "configuracoes"],
    unidade: ["inicio", "configuracoes", "solicitacoes"],
  };
  if (action === "read") {
    return Boolean(roleFallback[String(actor?.role || "")]?.includes(normalizedKey));
  }
  return false;
};

const canAccessConfiguracoesMatriz = async (
  actor: any,
  action: "read" | "write" = "read",
) => canAccessModule(actor, "configuracoes", action);
const normalizeAccessKey = (value: string) => String(value || "").replace(/\D/g, "").slice(0, 44);
const decodeBase64Utf8 = (value: string) => {
  try {
    const bin = atob(String(value || "").replace(/\s+/g, ""));
    const bytes = Uint8Array.from(bin, (char) => char.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return "";
  }
};
const maybeXml = (value: unknown) => {
  const text = String(value || "").trim();
  if (!text) return "";
  if (text.startsWith("<")) return text;
  const decoded = decodeBase64Utf8(text).trim();
  return decoded.startsWith("<") ? decoded : "";
};
const extractXmlFromProviderPayload = (payload: any): string => {
  const candidates = [
    payload?.xml,
    payload?.documento,
    payload?.document,
    payload?.data?.xml,
    payload?.data?.documento,
    payload?.envio?.documento,
    payload?.response?.xml,
    payload?.response?.documento,
    payload?.xml_base64,
    payload?.documento_base64,
    payload?.data?.xml_base64,
    payload?.data?.documento_base64,
    payload?.envio?.documento_base64,
    payload?.envio?.documentoBase64,
  ];
  for (const candidate of candidates) {
    const xml = maybeXml(candidate);
    if (xml) return xml;
  }
  return "";
};
const parseProviderExtraBody = () => {
  const raw = String(Deno.env.get("NFE_XML_PROVIDER_EXTRA_BODY_JSON") || "").trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};
const fetchNfeXmlByAccessKey = async (args: { chaveAcesso: string; actor: any }) => {
  const providerUrl =
    String(Deno.env.get("NFE_XML_PROVIDER_URL") || "").trim() ||
    "https://consultadanfe.com/api/v1/consulta";
  const providerMethod = String(Deno.env.get("NFE_XML_PROVIDER_METHOD") || "POST").trim().toUpperCase() === "GET"
    ? "GET"
    : "POST";
  const chaveField = String(Deno.env.get("NFE_XML_PROVIDER_CHAVE_FIELD") || "chave").trim() || "chave";
  const cnpjField = String(Deno.env.get("NFE_XML_PROVIDER_CNPJ_FIELD") || "").trim();
  const authToken = String(Deno.env.get("NFE_XML_PROVIDER_TOKEN") || "").trim();
  const apiKey = String(Deno.env.get("NFE_XML_PROVIDER_API_KEY") || "").trim();
  const timeoutMs = Math.max(3000, Number(Deno.env.get("NFE_XML_PROVIDER_TIMEOUT_MS") || 15000) || 15000);
  const extraBody = parseProviderExtraBody();
  const actorMatrizSlug = await getActorMatrizSlug(args.actor);
  const matriz = actorMatrizSlug ? await hubKv.get(matrizKey(actorMatrizSlug)) : null;
  const cnpj = normalizeCnpj(String(Deno.env.get("NFE_XML_PROVIDER_CNPJ") || matriz?.cnpj || ""));
  const headers: Record<string, string> = {
    "Accept": "application/json, text/plain, application/xml, text/xml",
  };
  if (authToken) headers["Authorization"] = `Bearer ${authToken}`;
  if (apiKey) headers["api-key"] = apiKey;

  const body: Record<string, unknown> = { ...extraBody, [chaveField]: args.chaveAcesso };
  if (cnpjField && cnpj) body[cnpjField] = cnpj;

  let url = providerUrl;
  const init: RequestInit = { method: providerMethod, headers };
  if (providerMethod === "GET") {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(body)) {
      if (value === undefined || value === null) continue;
      params.set(key, String(value));
    }
    url = `${providerUrl}${providerUrl.includes("?") ? "&" : "?"}${params.toString()}`;
  } else {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  const res = await fetchWithTimeout(url, init, { timeoutMs, label: "NFE_XML_PROVIDER" });
  const contentType = String(res.headers.get("content-type") || "").toLowerCase();

  if (!res.ok) {
    const errorBody = contentType.includes("json")
      ? JSON.stringify(await parseJsonSafe<any>(res, {}))
      : await readTextSafe(res);
    throw new Error(`Falha ao consultar a NF-e no provedor externo (${res.status}). ${String(errorBody || "").slice(0, 240)}`);
  }

  if (contentType.includes("xml") || contentType.includes("text/plain")) {
    const text = (await readTextSafe(res)).trim();
    const xml = maybeXml(text);
    if (xml) return { xml, provider: providerUrl };
  }

  const payload = await parseJsonSafe<any>(res, {});
  const xml = extractXmlFromProviderPayload(payload);
  if (!xml) {
    throw new Error("O provedor externo respondeu, mas não retornou um XML utilizável para a chave informada.");
  }
  return { xml, provider: providerUrl };
};
const toStockAuditItem = (item: any): StockAuditItem => ({
  id: item?.id ? String(item.id) : undefined,
  codigo: item?.codigo ? String(item.codigo) : undefined,
  nome: item?.nome ? String(item.nome) : undefined,
  classificacao: item?.classificacao ? String(item.classificacao) : undefined,
  quantidade:
    item?.quantidade !== undefined && Number.isFinite(Number(item.quantidade))
      ? Number(item.quantidade)
      : item?.qtdDisponivel !== undefined && Number.isFinite(Number(item.qtdDisponivel))
        ? Number(item.qtdDisponivel)
        : undefined,
  quantidadeEstoque:
    item?.quantidadeEstoque !== undefined && Number.isFinite(Number(item.quantidadeEstoque))
      ? Number(item.quantidadeEstoque)
      : undefined,
  unidade: item?.unidade ? String(item.unidade) : undefined,
  lote: item?.lote ? String(item.lote) : undefined,
  validade: item?.validade ? String(item.validade) : undefined,
  quantidadeAnterior:
    item?.quantidadeAnterior !== undefined && Number.isFinite(Number(item.quantidadeAnterior))
      ? Number(item.quantidadeAnterior)
      : undefined,
  quantidadeAtual:
    item?.quantidadeAtual !== undefined && Number.isFinite(Number(item.quantidadeAtual))
      ? Number(item.quantidadeAtual)
      : undefined,
  saldoConfirmado:
    item?.saldoConfirmado !== undefined && Number.isFinite(Number(item.saldoConfirmado))
      ? Number(item.saldoConfirmado)
      : undefined,
  verificadoServidor: Boolean(item?.verificadoServidor),
  idAnterior: item?.idAnterior ? String(item.idAnterior) : undefined,
  codigoAnterior: item?.codigoAnterior ? String(item.codigoAnterior) : undefined,
  loteAnterior: item?.loteAnterior ? String(item.loteAnterior) : undefined,
});
const sanitizeStockAuditItems = (items: any) => {
  if (!items) return [];
  let parsed = items;
  if (typeof items === "string") {
    const trimmed = items.trim();
    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        return [{ nome: trimmed }];
      }
    } else {
      return [{ nome: trimmed }];
    }
  }
  if (!Array.isArray(parsed) && typeof parsed === "object") {
    parsed = Object.values(parsed);
  }
  return Array.isArray(parsed)
    ? parsed.map((item) => toStockAuditItem(item)).slice(0, 200)
    : [];
};

const listStockAuditEvents = async (
  store: KvStore,
  opts?: { scope?: "matriz" | "unidade"; unidadeSlug?: string },
) => {
  const entries = await store.getByPrefix("audit:");
  return entries
    .map((entry: any) => {
      try {
        return typeof entry === "string" ? JSON.parse(entry) : entry;
      } catch {
        return entry;
      }
    })
    .filter((event: any) => String(event?.type || "").startsWith("estoque_"))
    .map((event: any) => ({
      ...event,
      itens: sanitizeStockAuditItems(event?.itens),
    }))
    .filter((event: any) => {
      const eventScope = String(event?.scope || "matriz");
      if (opts?.scope && eventScope !== opts.scope) return false;
      if (opts?.unidadeSlug && String(event?.unidadeSlug || "") !== opts.unidadeSlug) return false;
      return true;
    })
    .sort((a: any, b: any) => String(b?.at || "").localeCompare(String(a?.at || "")));
};
const writeStockAuditFromMeta = async (args: {
  store: KvStore;
  actor: any;
  auditMeta: any;
  scope: "matriz" | "unidade";
  unidadeSlug?: string;
}) => {
  const type = String(args.auditMeta?.type || "").trim();
  if (!type) return;
  const itens = sanitizeStockAuditItems(args.auditMeta?.itens);
  if (type === "entrada") {
    await writeAudit(
      {
        type: "estoque_entrada_registrada",
        scope: args.scope,
        unidadeSlug: args.unidadeSlug,
        totalProdutos: Math.max(0, Number(args.auditMeta?.totalProdutos || itens.length || 0)),
        totalItensConsolidado:
          args.auditMeta?.totalItensConsolidado !== undefined
            ? Number(args.auditMeta.totalItensConsolidado)
            : undefined,
        fornecedor: args.auditMeta?.fornecedor ? String(args.auditMeta.fornecedor) : undefined,
        verificadoServidor: Boolean(args.auditMeta?.verificadoServidor),
        itens,
        actor: args.actor,
      },
      args.store,
    );
    return;
  }
  if (type === "movimentacao") {
    await writeAudit(
      {
        type: "estoque_movimentacao_registrada",
        scope: args.scope,
        unidadeSlug: args.unidadeSlug,
        movimento: args.auditMeta?.movimento === "saida"
          ? "saida"
          : args.auditMeta?.movimento === "ajuste"
            ? "ajuste"
            : args.auditMeta?.movimento === "transferencia"
              ? "transferencia"
              : "entrada",
        produtoId: String(args.auditMeta?.produtoId || itens[0]?.id || ""),
        quantidade: Number(args.auditMeta?.quantidade || 0),
        quantidadeAnterior: Number(args.auditMeta?.quantidadeAnterior || 0),
        quantidadeAtual: Number(args.auditMeta?.quantidadeAtual || 0),
        verificadoServidor: Boolean(args.auditMeta?.verificadoServidor),
        justificativa: args.auditMeta?.justificativa ? String(args.auditMeta.justificativa) : undefined,
        itens,
        actor: args.actor,
      },
      args.store,
    );
    return;
  }
  if (type === "inventario") {
    await writeAudit(
      {
        type: "estoque_lote_atualizado",
        scope: args.scope,
        unidadeSlug: args.unidadeSlug,
        origem: args.auditMeta?.origem === "edicao_lote" ? "edicao_lote" : "inventario",
        totalProdutos: Math.max(0, Number(args.auditMeta?.totalProdutos || itens.length || 0)),
        itens,
        actor: args.actor,
      },
      args.store,
    );
  }
};
const getMatrizBySlug = async (slug: string) => {
  const raw = await hubKv.get(matrizKey(slug));
  if (!raw) return null;
  try {
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return raw;
  }
};
const getUnidadeBySlug = async (store: KvStore, slug: string) => {
  const raw = await store.get(unidadeKey(slug));
  if (!raw) return null;
  try {
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return raw;
  }
};
const unidadeStockPrefix = (unidade: any) => `eu:${String(unidade?.id || "").trim()}:`;
const isValidEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email));
const isStrongPassword = (password: string) => /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(String(password || ""));
const normalizeCnpj = (value: string) => String(value || "").replace(/\D/g, "");
const normalizePhone = (value: string) => String(value || "").replace(/[^\d()+\-\s]/g, "").trim();
const normalizeStringList = (value: unknown) =>
  Array.from(
    new Set(
      (Array.isArray(value) ? value : [])
        .map((item) => String(item || "").trim())
        .filter(Boolean),
    ),
  );
const normalizeCotacaoFornecedor = (input: any, updatedAt: string) => ({
  id: String(input?.id || crypto.randomUUID()).trim(),
  nome: String(input?.nome || "").trim(),
  cnpj: normalizeCnpj(String(input?.cnpj || "")),
  responsavel: String(input?.responsavel || "").trim(),
  telefone: normalizePhone(String(input?.telefone || "")),
  email: normalizeEmail(String(input?.email || "")),
  observacoes: String(input?.observacoes || "").trim(),
  grupoIds: normalizeStringList(input?.grupoIds),
  layoutPdfConfig: input?.layoutPdfConfig && typeof input.layoutPdfConfig === 'object' ? input.layoutPdfConfig : null,
  createdAt: String(input?.createdAt || updatedAt),
  updatedAt,
});
const normalizeCotacaoSubgrupoGrupo = (input: any) => ({
  id: String(input?.id || crypto.randomUUID()).trim(),
  nome: String(input?.nome || "").trim(),
  descricao: String(input?.descricao || "").trim(),
  estoqueMinimo: Number(input?.estoqueMinimo || 0),
  totalAtual: Number(input?.totalAtual || 0),
  unidade: String(input?.unidade || "UN").trim() || "UN",
  itensRelacionados: Number(input?.itensRelacionados || 0),
  status: (["ok", "proximo", "baixo", "zerado"].includes(String(input?.status || "")) ? String(input?.status || "") : "ok") as
    | "ok"
    | "proximo"
    | "baixo"
    | "zerado",
});
const normalizeCotacaoSubgrupo = (input: any, updatedAt: string) => ({
  id: String(input?.id || crypto.randomUUID()).trim(),
  nome: String(input?.nome || "").trim() || "Subgrupo",
  grupos: (Array.isArray(input?.grupos) ? input.grupos : [])
    .map((grupo: any) => normalizeCotacaoSubgrupoGrupo(grupo))
    .filter((grupo: any) => String(grupo?.id || "").trim() && String(grupo?.nome || "").trim()),
  createdAt: String(input?.createdAt || updatedAt),
  updatedAt,
});
const validateCotacaoSubgrupos = (value: unknown) => {
  const subgrupos = Array.isArray(value) ? value : [];
  if (subgrupos.length > 500) return "Quantidade de subgrupos acima do permitido.";
  for (const item of subgrupos) {
    const nome = String((item as any)?.nome || "").trim();
    if (nome.length > 120) return "O nome do subgrupo deve ter no máximo 120 caracteres.";
    const grupos = Array.isArray((item as any)?.grupos) ? (item as any).grupos : [];
    if (grupos.length === 0) return "Cada subgrupo precisa ter pelo menos um grupo selecionado.";
    if (grupos.length > 500) return "Quantidade de grupos por subgrupo acima do permitido.";
  }
  return "";
};
const validateCotacaoFornecedor = (input: any) => {
  const nome = String(input?.nome || "").trim();
  if (nome.length < 2 || nome.length > 120) return "Informe o nome da empresa com 2 a 120 caracteres.";
  const cnpj = normalizeCnpj(String(input?.cnpj || ""));
  if (cnpj && !isValidCnpj(cnpj)) return "CNPJ inválido.";
  const email = normalizeEmail(String(input?.email || ""));
  if (email && !isValidEmail(email)) return "E-mail inválido.";
  const responsavel = String(input?.responsavel || "").trim();
  if (responsavel.length > 120) return "O responsável deve ter no máximo 120 caracteres.";
  const telefone = normalizePhone(String(input?.telefone || ""));
  if (telefone.length > 30) return "O telefone deve ter no máximo 30 caracteres.";
  const observacoes = String(input?.observacoes || "").trim();
  if (observacoes.length > 1000) return "As observações devem ter no máximo 1000 caracteres.";
  const grupoIds = normalizeStringList(input?.grupoIds);
  if (grupoIds.length > 1000) return "Quantidade de grupos vinculados acima do permitido (máx 1000).";
  return "";
};
const OPENAI_TIMEOUT_MS = 20000;
const getOpenAiApiKey = () =>
  String(
    Deno.env.get("CIRCLELABS_OPENAI_API_KEY") ||
    Deno.env.get("OPENAI_API_KEY") ||
    "",
  ).trim();
const getOpenAiModel = () =>
  String(
    Deno.env.get("CIRCLELABS_OPENAI_MODEL") ||
    Deno.env.get("OPENAI_MODEL") ||
    "gpt-4.1-mini",
  ).trim();
const extractJsonObject = (value: string) => {
  const text = String(value || "").trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch { }
  const fenced = text.match(/```json\s*([\s\S]*?)```/i)?.[1] || text.match(/```\s*([\s\S]*?)```/i)?.[1] || "";
  if (fenced) {
    try {
      return JSON.parse(fenced.trim());
    } catch { }
  }
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch { }
  }
  return null;
};
const normalizeCotacaoFinalItemExtraido = (input: any) => ({
  id: String(input?.id || crypto.randomUUID()).trim(),
  nomeProduto: String(input?.nomeProduto || input?.nome || "").trim(),
  fabricante: String(input?.fabricante || "").trim(),
  quantidade: String(input?.quantidade || "").trim(),
  unidade: String(input?.unidade || input?.un || "").trim(),
  valorUnitario: String(input?.valorUnitario || input?.vlUnit || "").trim(),
  desconto: String(input?.desconto || input?.desc || "").trim(),
  valorTotal: String(input?.valorTotal || input?.vlTot || "").trim(),
  selecionado: Boolean(input?.selecionado ?? true),
});
const normalizarTextoComparavelCotacaoFinal = (value: string) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
const preencherComparavelCotacaoFinal = (value: string) => String(value || "").replace(/\s+/g, "").trim();
const descricaoComparavelCotacaoFinal = (item: ReturnType<typeof normalizeCotacaoFinalItemExtraido>) =>
  normalizarTextoComparavelCotacaoFinal([item.nomeProduto, item.fabricante].filter(Boolean).join(" "));
const itensCotacaoFinalParecemDuplicados = (
  atual: ReturnType<typeof normalizeCotacaoFinalItemExtraido>,
  candidato: ReturnType<typeof normalizeCotacaoFinalItemExtraido>,
) => {
  const descricaoAtual = descricaoComparavelCotacaoFinal(atual);
  const descricaoCandidata = descricaoComparavelCotacaoFinal(candidato);
  if (!descricaoAtual || !descricaoCandidata) return false;

  const quantidadeAtual = preencherComparavelCotacaoFinal(atual.quantidade);
  const quantidadeCandidata = preencherComparavelCotacaoFinal(candidato.quantidade);
  const unidadeAtual = normalizarTextoComparavelCotacaoFinal(atual.unidade);
  const unidadeCandidata = normalizarTextoComparavelCotacaoFinal(candidato.unidade);
  const unitarioAtual = preencherComparavelCotacaoFinal(atual.valorUnitario);
  const unitarioCandidato = preencherComparavelCotacaoFinal(candidato.valorUnitario);
  const totalAtual = preencherComparavelCotacaoFinal(atual.valorTotal);
  const totalCandidato = preencherComparavelCotacaoFinal(candidato.valorTotal);

  const mesmaEstrutura =
    (!quantidadeAtual || !quantidadeCandidata || quantidadeAtual === quantidadeCandidata) &&
    (!unidadeAtual || !unidadeCandidata || unidadeAtual === unidadeCandidata) &&
    ((!unitarioAtual || !unitarioCandidato || unitarioAtual === unitarioCandidato) ||
      (!totalAtual || !totalCandidato || totalAtual === totalCandidato));

  if (!mesmaEstrutura) return false;
  return (
    descricaoAtual === descricaoCandidata ||
    descricaoAtual.includes(descricaoCandidata) ||
    descricaoCandidata.includes(descricaoAtual)
  );
};
const pontuarItemCotacaoFinal = (item: ReturnType<typeof normalizeCotacaoFinalItemExtraido>) =>
  [
    item.nomeProduto,
    item.fabricante,
    item.quantidade,
    item.unidade,
    item.valorUnitario,
    item.desconto,
    item.valorTotal,
  ].reduce((acc, value) => acc + (String(value || "").trim() ? 1 : 0), 0) + descricaoComparavelCotacaoFinal(item).length / 1000;
const deduplicarItensCotacaoFinalExtraidos = (items: Array<ReturnType<typeof normalizeCotacaoFinalItemExtraido>>) => {
  const resultado: Array<ReturnType<typeof normalizeCotacaoFinalItemExtraido>> = [];

  for (const item of items) {
    const duplicadoIndex = resultado.findIndex((atual) => itensCotacaoFinalParecemDuplicados(atual, item));
    if (duplicadoIndex >= 0) {
      if (pontuarItemCotacaoFinal(item) > pontuarItemCotacaoFinal(resultado[duplicadoIndex])) {
        resultado[duplicadoIndex] = item;
      }
      continue;
    }
    resultado.push(item);
  }

  return resultado;
};
const extrairItensCotacaoComOpenAi = async (input: { textoExtraido: string; nomesEsperados: string[] }) => {
  const apiKey = getOpenAiApiKey();
  if (!apiKey) throw new Error("Configuração da API de IA não encontrada (OPENAI_API_KEY).");

  const model = getOpenAiModel();
  const textoSanitizado = String(input.textoExtraido || "")
    .replace(/[^\S\r\n]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const textoParaAnalise = textoSanitizado.slice(0, 28000);
  const prompt = [
    "Você recebe o texto bruto de um PDF de cotação/pedido de fornecedor em português.",
    "Analise o documento de forma exaustiva para recuperar TODOS os itens cotados, mesmo quando o PDF vier em modelos/tabelas/layouts diferentes.",
    "Os layouts podem variar MUITO: colunas em ordem diferente, cabeçalhos repetidos em cada página, descrições quebradas em múltiplas linhas, fabricante em coluna própria ou embutido na descrição, códigos antes do nome, campos ausentes, valores desalinhados, PDFs com tabelas gráficas, listas ou mesmo sem tabela explícita.",
    "Reconstrua a tabela final de itens SEM PERDER LINHAS por causa da formatação. Se uma descrição continuar na linha seguinte sem novos valores (quantidade/unidade/preços), una à linha anterior. Se quantidade, unidade, desconto ou valores estiverem separados em outra linha da mesma mercadoria, associe ao item correto mais próximo (acima ou na mesma página).",
    "REGRA ABSOLUTA DE REJEIÇÃO DE RUÍDOS (nunca transforme em item):",
    "- NÃO crie itens para: cabeçalhos repetidos, rodapés, subtotais, totais gerais, total geral, total bruto, total líquido, total de itens, total da nota, total do pedido, frete, seguro, ICMS, IPI, PIS, COFINS, ST, IR, CSLL, base de cálculo, alíquotas, descontos globais, outras despesas, outros acréscimos.",
    "- NÃO crie itens para: observações, dados do fornecedor, razão social, CNPJ, endereço, bairro, cidade, UF, CEP, telefones, e-mail, site, Instagram, Facebook, WhatsApp, vendedor, comprador, destinatário, emitente, solicitante, autorizado por.",
    "- NÃO crie itens para: prazo de entrega, validade da proposta, condição de pagamento, forma de pagamento, pix, boleto, TED, DOC, dados bancários, agência, conta corrente.",
    "- NÃO crie itens para: assinaturas, atenciosamente, obrigado, obrigada, agradecimentos, voltar, cancelar, confirmar, salvar, enviar, baixar, imprimir, exportar, botões ou avisos.",
    "- NÃO crie itens para: número do pedido, número da NF, chave de acesso NF-e, série, natureza da operação, finalidade, modalidade do frete, retirada no local, entrega, tipo de entrega, confirmação de pedido, garantia, política de privacidade, termos de uso, horário de atendimento, inscrição estadual/municipal.",
    "- NÃO crie itens para: número de páginas (página 1 de 2 etc), 'itens selecionados X', 'campanha(s) por grupos', textos de ajuda/instrução como 'compre valor por unidade', 'vincule grupos iguais', 'certifique-se de', 'por favor', 'atenciosamente'.",
    "- NÃO crie itens para: linhas que NÃO contenham pelo menos um indício de produto: ou um nome de produto identificável, ou valores (preço unitário/total), ou quantidade. Se for uma linha solta com uma palavra genérica (assinatura, conferente, garantia, contrato, pix, email, site, etc) ignore.",
    "Não invente itens nem valores ausentes. Se algum campo não existir com segurança, devolva string VAZIA para aquele campo (não coloque 0, '0', '0,00' ou '-').",
    "Preserve a ordem original dos itens no documento e não repita linhas duplicadas por quebra de página ou por variações de leitura.",
    "O número de itens retornados deve corresponder ao número real de linhas de PRODUTOS/SERVIÇOS da cotação/pedido. Não force mais itens que o existente nem menos.",
    "Nunca transforme código solto, continuação de descrição, linha de observação, subtotal, imposto, % IPI ou bloco de totais em um novo item.",
    "Nunca divida uma mesma linha cotada em dois itens. Se houver dúvida entre criar um novo item ou complementar a linha anterior, complemente a linha anterior (una na descrição ou no campo respectivo).",
    "REGRAS DOS CAMPOS (preserve sempre como TEXTO, sem converter números):",
    "- nomeProduto: nome/descrição do item SEM o fabricante quando o fabricante for separado. Se o fabricante estiver embutido no nome, pode manter. Remova códigos de item longos, números sequenciais (item 1, 1., 01) do início. Remova informações de lote, validade, CNPJ do nome do produto quando for ruído.",
    "- fabricante: marca/laboratório/fabricante/fornecedor. Se não existir, deixe vazio.",
    "- quantidade: número ou string com quantidade (ex: '1', '2', '10', '1,5', '0,5'). Se não houver, deixe vazio.",
    "- unidade: UN, CX, KT, PC, RL, FR, BB, LT, ML, GR, KG, M, CM, MM, GAL, POT, SACH, TUB, JGO, PR, DZ, AMP, FLACON, BLISTER, BLS, CAR, CAT, CA, etc. Se não houver, tente inferir; senão deixe vazio.",
    "- valorUnitario: preço unitário (ex: '1,46', '1.460,00', '12.580,5000'). Preserve a formatação do PDF.",
    "- desconto: % de desconto ou valor. Pode ser 0%, '0,00', '0,00%', ou vazio. Preserve.",
    "- valorTotal: total da linha (quantidade × unitário). Preserve a formatação do PDF.",
    "Retorne uma lista JSON de itens com as chaves: nomeProduto, fabricante, quantidade, unidade, valorUnitario, desconto, valorTotal.",
    "Retorne SOMENTE JSON no formato {\"itens\":[...]} SEM blocos de markdown, sem frases introdutórias, sem ```json, sem comentários.",
    "Mantenha os valores textuais como aparecem no documento, inclusive vírgulas, pontos e zeros à esquerda.",
    "Cada item deve representar exatamente uma linha cotada do fornecedor/pedido.",
    input.nomesEsperados.length > 0 ? `Use esta lista de itens esperados como APOIO para identificar produtos semelhantes (NÃO invente valores, só reforce o match): ${input.nomesEsperados.join(" | ")}` : "",
    `Texto do PDF:\n${textoParaAnalise}`,
  ].filter(Boolean).join("\n\n");

  const res = await fetchWithTimeout("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: "Você é um extrator de tabelas de cotação. Responda somente JSON válido.",
        },
        {
          role: "user",
          content: prompt,
        },
      ],
    }),
  }, {
    timeoutMs: OPENAI_TIMEOUT_MS,
    label: "openai",
  });

  const payload = await parseJsonSafe<any>(res, {});
  if (!res.ok) {
    throw new Error(String(payload?.error?.message || payload?.error || `Falha na OpenAI (${res.status}).`));
  }

  const content = String(payload?.choices?.[0]?.message?.content || "").trim();
  const parsed = extractJsonObject(content);
  const itens = deduplicarItensCotacaoFinalExtraidos((Array.isArray(parsed?.itens) ? parsed.itens : [])
    .map((item: any) => normalizeCotacaoFinalItemExtraido(item))
    .filter((item: any) => item.nomeProduto || item.fabricante || item.quantidade || item.valorUnitario || item.valorTotal));

  if (itens.length === 0) {
    throw new Error("A IA não retornou itens utilizáveis para esta cotação.");
  }

  return { itens, model, provider: "openai" };
};
const isValidCnpj = (value: string) => {
  const cnpj = normalizeCnpj(value);
  if (cnpj.length !== 14) return false;
  if (/^(\d)\1+$/.test(cnpj)) return false;
  const calc = (base: string, weights: number[]) => {
    let sum = 0;
    for (let i = 0; i < weights.length; i++) sum += Number(base[i] || 0) * weights[i];
    const mod = sum % 11;
    return mod < 2 ? 0 : 11 - mod;
  };
  const d1 = calc(cnpj.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = calc(cnpj.slice(0, 12) + String(d1), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return cnpj === cnpj.slice(0, 12) + String(d1) + String(d2);
};
const random4Digits = () => {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 10000;
  return String(n).padStart(4, "0");
};
const generateUniqueMatrizCodigo = async () => {
  for (let i = 0; i < 200; i++) {
    const code = random4Digits();
    const exists = await hubKv.get(matrizCodigoKey(code));
    if (!exists) return code;
  }
  throw new Error("Não foi possível gerar um código único de 4 dígitos para a matriz.");
};
const generateInviteToken = () => crypto.randomUUID().replace(/-/g, "");
const TERCEIRO_INVITE_TTL_MS = 1000 * 60 * 60 * 24;
const getAppBaseUrl = (origin?: string | null) => {
  const configured = String(
    Deno.env.get("CIRCLELABS_APP_URL") ||
    Deno.env.get("APP_URL") ||
    Deno.env.get("SITE_URL") ||
    "",
  ).trim();
  const base = configured || String(origin || "").trim();
  if (!base) throw new Error("Configuração de URL pública do app não encontrada.");
  return base.replace(/\/+$/, "");
};
const EMAIL_TIMEOUT_MS = 12000;
const LEGACY_API_TIMEOUT_MS = 8000;
const BARCODE_TIMEOUT_MS = 5000;
const FINANCEIRO_PROXY_TIMEOUT_MS = 15000;
const FINANCEIRO_PROXY_MAX_BYTES = 256 * 1024;
const sendEmail = async (input: { to: string; subject: string; text: string; html: string }) => {
  const apiKey = String(
    Deno.env.get("CIRCLELABS_RESEND_API_KEY") ||
    Deno.env.get("RESEND_API_KEY") ||
    "",
  ).trim();
  const from = String(
    Deno.env.get("CIRCLELABS_EMAIL_FROM") ||
    Deno.env.get("EMAIL_FROM") ||
    "",
  ).trim();

  if (!apiKey) throw new Error("Configuração de envio de e-mail não encontrada (CIRCLELABS_RESEND_API_KEY/RESEND_API_KEY).");
  if (!from) throw new Error("Configuração do remetente não encontrada (CIRCLELABS_EMAIL_FROM/EMAIL_FROM).");

  const res = await fetchWithTimeout("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject: input.subject,
      text: input.text,
      html: input.html,
    }),
  }, {
    timeoutMs: EMAIL_TIMEOUT_MS,
    label: "serviço de e-mail",
  });

  if (!res.ok) {
    const body = await readTextSafe(res);
    throw new Error(body || `Falha ao enviar e-mail (HTTP ${res.status}).`);
  }

  return await parseJsonSafe<Record<string, unknown>>(res, {});
};
const sendInviteEmail = async (input: { to: string; inviteUrl: string }) => {
  const subject = "Convite para cadastro de laboratório";
  const text =
    `Olá,\n\n` +
    `Você recebeu um convite para concluir o cadastro do laboratório na CircleLABs.\n\n` +
    `Acesse o link abaixo para preencher os dados:\n${input.inviteUrl}\n\n` +
    `Este link é individual e ajuda a proteger os dados dos usuários.\n`;
  const html =
    `<p>Olá,</p>` +
    `<p>Você recebeu um convite para concluir o cadastro do laboratório na <strong>CircleLABs</strong>.</p>` +
    `<p><a href="${input.inviteUrl}">Clique aqui para preencher os dados do laboratório</a></p>` +
    `<p>Este link é individual e ajuda a proteger os dados dos usuários.</p>`;
  return await sendEmail({ to: input.to, subject, text, html });
};
const MATRIZ_UNIDADE_VALUE = "__matriz__";
const isMatrizUnidadeSelection = (value: string) => normalizeSlug(value) === normalizeSlug(MATRIZ_UNIDADE_VALUE);
const listUnidades = async (store: KvStore) => {
  const entries = await store.getByPrefix("unidade:");
  return entries
    .map((e: any) => {
      try {
        return typeof e === "string" ? JSON.parse(e) : e;
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a: any, b: any) => String(a?.nome || "").localeCompare(String(b?.nome || "")));
};
const listMatrizes = async () => {
  const entries = await hubKv.getByPrefix("matriz:");
  return entries
    .map((e: any) => {
      try {
        return typeof e === "string" ? JSON.parse(e) : e;
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a: any, b: any) => String(a?.nome || "").localeCompare(String(b?.nome || "")));
};
const syncUsersFromMatrizUpdate = async (args: {
  matrizSlug: string;
  matrizNome: string;
  gestorEmail?: string;
  gestorNome?: string;
}) => {
  const usuarios = (await hubKv.getByPrefix("usuario:"))
    .map((entry: any) => {
      try {
        return typeof entry === "string" ? JSON.parse(entry) : entry;
      } catch {
        return entry;
      }
    })
    .filter((user: any) => String(user?.matrizSlug || "").trim() === args.matrizSlug);

  for (const user of usuarios) {
    const email = normalizeEmail(String(user?.email || ""));
    if (!email) continue;
    const atualizado = {
      ...user,
      matrizNome: args.matrizNome,
      nome:
        args.gestorEmail &&
          args.gestorNome &&
          email === normalizeEmail(args.gestorEmail) &&
          String(user?.role || "") === "gestor"
          ? args.gestorNome
          : user?.nome,
      updatedAt: new Date().toISOString(),
    };
    await hubKv.set(emailKey(email), atualizado);
  }
};
const getGestorUsuarioByMatriz = async (matriz: any) => {
  const email = normalizeEmail(String(matriz?.gestorEmail || ""));
  if (!email) return null;
  const usuario = await hubKv.get(emailKey(email));
  return usuario || null;
};

const createMatrizWithGestor = async (input: {
  nomeLaboratorio: string;
  cidade: string;
  cnpj: string;
  gestorNome: string;
  senha: string;
  email?: string;
  slug?: string;
  actor?: any;
}) => {
  const nomeLaboratorio = String(input?.nomeLaboratorio || "").trim();
  const cidade = String(input?.cidade || "").trim();
  const cnpj = normalizeCnpj(input?.cnpj || "");
  const gestorNome = String(input?.gestorNome || "").trim();
  const emailInput = normalizeEmail(input?.email || "");
  const senha = String(input?.senha || "");
  let slug = normalizeSlug(input?.slug || nomeLaboratorio);

  if (nomeLaboratorio.length < 3 || nomeLaboratorio.length > 100) {
    throw new Error("Nome do laboratório inválido.");
  }
  if (!cidade || cidade.length < 2) {
    throw new Error("Cidade da matriz inválida.");
  }
  if (!isValidCnpj(cnpj)) {
    throw new Error("CNPJ inválido.");
  }
  if (gestorNome.length < 3 || gestorNome.length > 100) {
    throw new Error("Nome do gestor inválido.");
  }
  if (!slug || slug.length < 3) {
    throw new Error("Slug inválido para a matriz.");
  }
  if (!isStrongPassword(senha)) {
    throw new Error("Senha fora do padrão exigido.");
  }
  if (emailInput && !isValidEmail(emailInput)) {
    throw new Error("E-mail inválido.");
  }

  for (let i = 0; i < 50; i++) {
    const attempt = i === 0 ? slug : `${slug}-${i + 1}`;
    const matrizExistente = await getMatrizBySlug(attempt);
    if (!matrizExistente) {
      slug = attempt;
      break;
    }
    if (i === 49) {
      throw new Error("Não foi possível gerar um slug único para a matriz.");
    }
  }

  const cnpjExistente = await hubKv.get(matrizCnpjKey(cnpj));
  if (cnpjExistente) {
    throw new Error("Já existe um laboratório cadastrado com este CNPJ.");
  }

  const id = crypto.randomUUID();
  const codigo = await generateUniqueMatrizCodigo();
  const createdAt = new Date().toISOString();
  const email = emailInput && isValidEmail(emailInput) ? emailInput : `gestor+${codigo}@circlelabs.local`;

  const usuarioExistente = await hubKv.get(emailKey(email));
  if (usuarioExistente) {
    throw new Error("Já existe um acesso usando este login.");
  }
  const loginExistente = await hubKv.get(loginKey(codigo));
  if (loginExistente) {
    throw new Error("Já existe um acesso usando este código.");
  }

  const organizationId = String(
    Deno.env.get("CIRCLELABS_ORG_ID") ||
    Deno.env.get("ORG_ID") ||
    Deno.env.get("SUPABASE_ORG_ID") ||
    "",
  ).trim();
  const region = String(
    Deno.env.get("CIRCLELABS_REGION") ||
    Deno.env.get("REGION") ||
    Deno.env.get("SUPABASE_REGION") ||
    "sa-east-1",
  ).trim();
  let provisioned: Awaited<ReturnType<typeof provisionProjectForTenant>> | null = null;
  let tenantNamespace: string | undefined;
  try {
    if (!organizationId) {
      throw new Error("Configuração de provisionamento (CIRCLELABS_ORG_ID/ORG_ID) não encontrada.");
    }
    provisioned = await provisionProjectForTenant({
      organizationId,
      name: `circlelabs-${codigo}-${slug}`,
      region,
    });
  } catch (err) {
    tenantNamespace = fallbackTenantNamespace(slug);
    console.error(`[matriz] Provisionamento dedicado indisponível para ${slug}; usando namespace isolado no hubKv.`, err);
  }

  const matriz = {
    id,
    slug,
    codigo,
    nome: nomeLaboratorio,
    cidade,
    cnpj,
    gestorNome,
    gestorEmail: email,
    createdAt,
    tipo: "matriz",
    tenant: provisioned || undefined,
    tenantNamespace: tenantNamespace || undefined,
  };
  const usuario = {
    nome: gestorNome,
    email,
    role: "gestor",
    matrizId: id,
    matrizSlug: slug,
    matrizNome: nomeLaboratorio,
    matrizCodigo: codigo,
    permissions: { manageStock: true },
    passwordHash: await createPasswordHash(senha),
    createdAt,
  };

  await hubKv.set(matrizKey(slug), matriz);
  await hubKv.set(matrizCodigoKey(codigo), { matrizId: id, matrizSlug: slug, createdAt });
  await hubKv.set(matrizCnpjKey(cnpj), { matrizId: id, matrizSlug: slug, createdAt });
  await hubKv.set(loginKey(codigo), { email, createdAt });
  if (firstName(gestorNome)) await hubKv.set(loginUserKey(codigo, gestorNome), { email, createdAt });
  await hubKv.set(emailKey(email), usuario);
  await writeAudit({
    type: "matriz_criada",
    actor: input?.actor,
    matrizSlug: slug,
    email,
  }, hubKv);

  return { matriz, usuario };
};

app.get("/server/usuarios/check-email", async (c) => {
  try {
    const email = normalizeEmail(c.req.query("email") || "");
    if (!email || !isValidEmail(email)) return c.json({ exists: false });
    const existente = await hubKv.get(emailKey(email));
    return c.json({ exists: Boolean(existente) });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/usuarios/register", async (c) => {
  try {
    const body = await c.req.json();
    const nome = String(body?.nome || "").trim();
    const email = normalizeEmail(body?.email || "");
    const senha = String(body?.senha || "");

    if (nome.length < 3 || nome.length > 100) return c.json({ error: "Nome inválido." }, 400);
    if (!isValidEmail(email)) return c.json({ error: "E-mail inválido." }, 400);
    if (!isStrongPassword(senha)) return c.json({ error: "Senha fora do padrão exigido." }, 400);

    const key = emailKey(email);
    const existente = await hubKv.get(key);
    if (existente) return c.json({ error: "E-mail já cadastrado." }, 409);

    const usuario = {
      nome,
      email,
      role: "gestor",
      passwordHash: await createPasswordHash(senha),
      createdAt: new Date().toISOString(),
    };
    await hubKv.set(key, usuario);
    return c.json({ ok: true, user: { nome: usuario.nome, email: usuario.email, role: usuario.role } }, 201);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/usuarios/login", async (c) => {
  try {
    const body = await c.req.json();
    const login = String(body?.login || "").trim();
    const emailRaw = String(body?.email || "").trim();
    const nomeRaw = String(body?.nome || "").trim();
    const identifier = emailRaw || login;
    if (!identifier) return c.json({ error: "Credenciais inválidas." }, 400);
    let email = "";
    if (/^\d{4}$/.test(identifier)) {
      const codigo = String(identifier || "").trim();
      const nomeKey = validateAccessUsername(nomeRaw).username || firstName(nomeRaw);
      if (nomeKey) {
        email = normalizeEmail((await hubKv.get(loginUserKey(codigo, nomeKey)))?.email || "");
      }
      if (!email) {
        email = normalizeEmail((await hubKv.get(loginKey(codigo)))?.email || "");
      }
    } else {
      email = normalizeEmail(identifier);
    }
    const senha = String(body?.senha || "");
    if (!isValidEmail(email) || !senha) return c.json({ error: "Credenciais inválidas." }, 400);

    const usuario = await hubKv.get(emailKey(email));
    if (!usuario?.passwordHash) return c.json({ error: "Credenciais inválidas." }, 401);

    const senhaOk = await verifyPasswordHash(senha, String(usuario.passwordHash || ""));
    if (!senhaOk) return c.json({ error: "Credenciais inválidas." }, 401);
    if (isLegacyPasswordHash(String(usuario.passwordHash || ""))) {
      await hubKv.set(emailKey(email), {
        ...usuario,
        passwordHash: await createPasswordHash(senha),
        updatedAt: new Date().toISOString(),
      });
    }

    if (nomeRaw) {
      const expected = usuario?.username
        ? validateAccessUsername(String(usuario.username || "")).username
        : firstName(String(usuario?.nome || ""));
      const provided = usuario?.username
        ? validateAccessUsername(nomeRaw).username
        : firstName(nomeRaw);
      if (expected && provided && expected !== provided) {
        return c.json({ error: "Credenciais inválidas." }, 401);
      }
    }

    const matrizSlug = String(usuario?.matrizSlug || "").trim();
    const matriz = matrizSlug ? await getMatrizBySlug(matrizSlug) : null;
    const effectivePermissions = await resolveEffectiveUserPermissions(usuario, {
      matrizBySlug: matrizSlug ? new Map([[normalizeSlug(matrizSlug), matriz]]) : undefined,
    });

    return c.json({
      ok: true,
      user: {
        nome: String(usuario.nome || ""),
        email: String(usuario.email || email),
        role: String(usuario.role || "gestor"),
        unidadeSlug: usuario.unidadeSlug ? String(usuario.unidadeSlug) : undefined,
        matrizId: usuario.matrizId ? String(usuario.matrizId) : undefined,
        matrizSlug: usuario.matrizSlug ? String(usuario.matrizSlug) : undefined,
        matrizNome: usuario.matrizNome ? String(usuario.matrizNome) : undefined,
        matrizGestorNome: String(matriz?.gestorNome || ""),
        matrizCodigo: usuario.matrizCodigo ? String(usuario.matrizCodigo) : undefined,
        organizationalLevel: usuario.organizationalLevel ? String(usuario.organizationalLevel) : undefined,
        permissions: effectivePermissions,
      },
    });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/admin/matrizes", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['admin']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const matrizes = await listMatrizes();
    return c.json({ matrizes });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/admin/matrizes", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['admin']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const body = await c.req.json();
    const { matriz, usuario } = await createMatrizWithGestor({
      nomeLaboratorio: body?.nomeLaboratorio,
      cidade: body?.cidade,
      cnpj: body?.cnpj,
      gestorNome: body?.gestorNome,
      senha: body?.senha,
      email: body?.email,
      slug: body?.slug,
      actor,
    });

    return c.json({ ok: true, matriz, usuario: { nome: usuario.nome, email: usuario.email, role: usuario.role } }, 201);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status =
      /inválido|não encontrada/i.test(message) ? 400 :
        /já existe|único/i.test(message) ? 409 :
          500;
    return c.json({ error: message }, status as any);
  }
});

app.get("/server/matriz/me", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'tecnico', 'recepcao', 'auditoria', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);
  if (!(await canAccessConfiguracoesMatriz(actor, "read"))) return deny(c, "matrix_settings_read_not_allowed");
  try {
    const actorUser = await getActorUser(actor);
    const matrizSlug = normalizeSlug(String(actorUser?.matrizSlug || actor?.matrizSlug || ""));
    if (!matrizSlug) return c.json({ error: "Matriz não identificada." }, 400);

    const matriz = await getMatrizBySlug(matrizSlug);
    if (!matriz) return c.json({ error: "Matriz não encontrada." }, 404);

    return c.json({
      matriz: {
        id: String(matriz?.id || ''),
        slug: String(matriz?.slug || ''),
        codigo: String(matriz?.codigo || ''),
        nome: String(matriz?.nome || ''),
        cidade: String(matriz?.cidade || ''),
        cnpj: String(matriz?.cnpj || ''),
        gestorNome: String(actorUser?.nome || matriz?.gestorNome || ''),
        gestorEmail: String(actorUser?.email || matriz?.gestorEmail || ''),
        logoUrl: String((matriz as any)?.logoUrl || ''),
        organizationalLevels: Array.isArray((matriz as any)?.organizationalLevels)
          ? (matriz as any).organizationalLevels.map((item: any) => String(item || '').trim()).filter(Boolean)
          : [],
        organizationalLevelRules: normalizeOrganizationalLevelRules((matriz as any)?.organizationalLevelRules),
        organizationalLevelPermissions: normalizeOrganizationalLevelPermissionsMap((matriz as any)?.organizationalLevelPermissions),
        createdAt: matriz?.createdAt ? String(matriz.createdAt) : undefined,
      },
    });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/matriz/contexto", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'tecnico', 'recepcao', 'auditoria', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const actorUser = await getActorUser(actor);
    const matrizSlug = normalizeSlug(String(actorUser?.matrizSlug || actor?.matrizSlug || ""));
    if (!matrizSlug) return c.json({ error: "Matriz não identificada." }, 400);

    const matriz = await getMatrizBySlug(matrizSlug);
    if (!matriz) return c.json({ error: "Matriz não encontrada." }, 404);

    return c.json({
      matriz: {
        slug: String(matriz?.slug || matrizSlug),
        codigo: String(matriz?.codigo || actorUser?.matrizCodigo || actor?.matrizCodigo || ""),
        nome: String(matriz?.nome || actorUser?.matrizNome || ""),
        gestorNome: String(matriz?.gestorNome || actorUser?.nome || ""),
        logoUrl: String((matriz as any)?.logoUrl || ""),
      },
    });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.put("/server/matriz/me", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'tecnico', 'recepcao', 'auditoria', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);
  if (!(await canAccessConfiguracoesMatriz(actor, "write"))) return deny(c, "matrix_settings_write_not_allowed");
  try {
    const actorUser = await getActorUser(actor);
    const matrizSlug = normalizeSlug(String(actorUser?.matrizSlug || actor?.matrizSlug || ""));
    if (!matrizSlug) return c.json({ error: "Matriz não identificada." }, 400);

    const matrizAtual = await getMatrizBySlug(matrizSlug);
    if (!matrizAtual) return c.json({ error: "Matriz não encontrada." }, 404);

    const body = await c.req.json();
    const nome = String(body?.nome || "").trim();
    const cidade = String(body?.cidade || "").trim();
    const cnpj = normalizeCnpj(String(body?.cnpj || ""));
    const gestorNome = String(body?.gestorNome || "").trim();
    const logoUrl = typeof body?.logoUrl === 'string' ? body.logoUrl.trim() : String((matrizAtual as any)?.logoUrl || '');
    const organizationalLevelsRaw = body?.organizationalLevels;
    const organizationalLevels = Array.isArray(organizationalLevelsRaw)
      ? Array.from(
        new Map(
          organizationalLevelsRaw
            .map((item: any) => String(item || '').trim())
            .filter(Boolean)
            .map((item: string) => [item.toLowerCase(), item]),
        ).values(),
      )
      : null;
    const organizationalLevelRules = body?.organizationalLevelRules !== undefined
      ? normalizeOrganizationalLevelRules(body.organizationalLevelRules)
      : null;
    const organizationalLevelPermissions = body?.organizationalLevelPermissions !== undefined
      ? normalizeOrganizationalLevelPermissionsMap(body.organizationalLevelPermissions)
      : null;
    const updatedLevelPermission = body?.updatedLevelPermission && typeof body.updatedLevelPermission === "object"
      ? {
          levelName: String(body.updatedLevelPermission.levelName || "").trim(),
          previousLevelName: String(body.updatedLevelPermission.previousLevelName || "").trim(),
          permissions: normalizeRights(body.updatedLevelPermission.permissions),
        }
      : null;

    if (nome.length < 3 || nome.length > 100) return c.json({ error: "Nome da matriz inválido." }, 400);
    if (!cidade || cidade.length < 2) return c.json({ error: "Cidade inválida." }, 400);
    if (!isValidCnpj(cnpj)) return c.json({ error: "CNPJ inválido." }, 400);
    if (gestorNome.length < 3 || gestorNome.length > 100) return c.json({ error: "Nome do gestor inválido." }, 400);
    if (organizationalLevels) {
      if (organizationalLevels.length === 0) return c.json({ error: "Informe pelo menos um nível organizacional." }, 400);
      if (organizationalLevels.length > 60) return c.json({ error: "Limite excedido: máximo de 60 níveis organizacionais." }, 400);
      for (const nivel of organizationalLevels) {
        if (nivel.length < 2 || nivel.length > 80) {
          return c.json({ error: "Existe um nível organizacional inválido (tamanho fora do padrão)." }, 400);
        }
      }
    }

    const cnpjAtual = normalizeCnpj(String(matrizAtual?.cnpj || ""));
    if (cnpj !== cnpjAtual) {
      const cnpjExistente = await hubKv.get(matrizCnpjKey(cnpj));
      if (cnpjExistente && String(cnpjExistente?.matrizSlug || "").trim() !== matrizSlug) {
        return c.json({ error: "Já existe uma matriz com este CNPJ." }, 409);
      }
    }

    const matrizAtualizada = {
      ...matrizAtual,
      nome,
      cidade,
      cnpj,
      gestorNome,
      logoUrl,
      organizationalLevels: organizationalLevels ?? (matrizAtual as any)?.organizationalLevels ?? [],
      organizationalLevelRules: organizationalLevelRules ?? normalizeOrganizationalLevelRules((matrizAtual as any)?.organizationalLevelRules),
      organizationalLevelPermissions:
        organizationalLevelPermissions ??
        normalizeOrganizationalLevelPermissionsMap((matrizAtual as any)?.organizationalLevelPermissions),
      updatedAt: new Date().toISOString(),
    };

    await hubKv.set(matrizKey(matrizSlug), matrizAtualizada);
    if (organizationalLevelPermissions) {
      const existingGlobalLevels = normalizeOrganizationalLevelPermissionsMap(
        await hubKv.get(KV_LEVEL_PERMISSIONS_KEY).catch(() => null),
      );
      await hubKv.set(KV_LEVEL_PERMISSIONS_KEY, {
        ...existingGlobalLevels,
        ...organizationalLevelPermissions,
      });
    }
    if (updatedLevelPermission?.levelName) {
      const targetLevels = new Set([
        updatedLevelPermission.levelName.toLowerCase(),
        ...(updatedLevelPermission.previousLevelName ? [updatedLevelPermission.previousLevelName.toLowerCase()] : []),
      ]);
      const levelRights = updatedLevelPermission.permissions;
      const levelManageStock = Boolean(levelRights?.estoque?.write || levelRights?.estoque?.delete);
      const userEntries = await hubKv.getByPrefix("usuario:").catch(() => []);
      const existingUserOverrides = normalizeOrganizationalLevelPermissionsMap(
        await hubKv.get(KV_USER_PERMISSIONS_KEY).catch(() => null),
      );
      let overridesChanged = false;
      for (const rawEntry of userEntries) {
        const u = typeof rawEntry === "string"
          ? (() => { try { return JSON.parse(rawEntry); } catch { return null; } })()
          : rawEntry;
        if (!u || normalizeSlug(String(u?.matrizSlug || "")) !== matrizSlug) continue;
        if (String(u?.role || "") === "gestor" || String(u?.role || "") === "admin") continue;
        const uLevel = String(u?.organizationalLevel || "").trim().toLowerCase();
        const uEmail = normalizeEmail(String(u?.email || ""));
        if (!uEmail || !targetLevels.has(uLevel)) continue;
        const uAtualizado = {
          ...u,
          organizationalLevel: updatedLevelPermission.levelName,
          permissions: {
            ...normalizePermissions(u?.permissions),
            manageStock: levelManageStock,
            rights: levelRights,
            isCustomOverride: false,
            updatedAt: new Date().toISOString(),
          },
          updatedAt: new Date().toISOString(),
        };
        await hubKv.set(emailKey(uEmail), uAtualizado);
        existingUserOverrides[uEmail] = levelRights;
        overridesChanged = true;
      }
      if (overridesChanged) {
        await hubKv.set(KV_USER_PERMISSIONS_KEY, existingUserOverrides);
      }
    }
    if (cnpj !== cnpjAtual && cnpjAtual) {
      await hubKv.del(matrizCnpjKey(cnpjAtual));
    }
    await hubKv.set(matrizCnpjKey(cnpj), {
      matrizId: matrizAtualizada?.id ? String(matrizAtualizada.id) : undefined,
      matrizSlug,
      createdAt: String(matrizAtualizada?.createdAt || new Date().toISOString()),
    });

    await syncUsersFromMatrizUpdate({
      matrizSlug,
      matrizNome: nome,
      gestorEmail: normalizeEmail(String(actorUser?.email || matrizAtual?.gestorEmail || "")) || undefined,
      gestorNome,
    });

    await writeAudit(
      {
        type: "matriz_atualizada_pelo_gestor",
        actor,
        matrizSlug,
        campos: [
          "nome",
          "cidade",
          "cnpj",
          "gestorNome",
          ...(organizationalLevels ? ["organizationalLevels"] : []),
          ...(organizationalLevelRules ? ["organizationalLevelRules"] : []),
        ],
      },
      hubKv,
    );

    return c.json({
      ok: true,
      matriz: {
        id: String(matrizAtualizada?.id || ''),
        slug: String(matrizAtualizada?.slug || ''),
        codigo: String(matrizAtualizada?.codigo || ''),
        nome,
        cidade,
        cnpj,
        gestorNome,
        gestorEmail: String(actorUser?.email || matrizAtualizada?.gestorEmail || ''),
        logoUrl: String(matrizAtualizada?.logoUrl || ''),
        organizationalLevels: Array.isArray((matrizAtualizada as any)?.organizationalLevels)
          ? (matrizAtualizada as any).organizationalLevels.map((item: any) => String(item || '').trim()).filter(Boolean)
          : [],
        organizationalLevelRules: normalizeOrganizationalLevelRules((matrizAtualizada as any)?.organizationalLevelRules),
        organizationalLevelPermissions: normalizeOrganizationalLevelPermissionsMap((matrizAtualizada as any)?.organizationalLevelPermissions),
        createdAt: matrizAtualizada?.createdAt ? String(matrizAtualizada.createdAt) : undefined,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status =
      /inválido|não encontrada|não identificado/i.test(message) ? 400 :
        /já existe/i.test(message) ? 409 :
          500;
    return c.json({ error: message }, status as any);
  }
});

app.post("/server/admin/laboratorio-convites", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['admin']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const body = await c.req.json();
    const email = normalizeEmail(body?.email || "");
    if (!isValidEmail(email)) return c.json({ error: "E-mail inválido." }, 400);

    const token = generateInviteToken();
    const createdAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString();
    const convite = {
      token,
      email,
      createdAt,
      expiresAt,
      usedAt: null,
      createdBy: normalizeEmail(String(actor?.email || "")) || "admin",
    };
    const inviteUrl = `${getAppBaseUrl(c.req.header("origin"))}/dashboard-admin?tab=criar&convite=${encodeURIComponent(token)}`;
    await hubKv.set(laboratorioInviteKey(token), convite);
    await writeAudit({ type: "laboratorio_convite_criado", actor, email, token }, hubKv);
    try {
      await sendInviteEmail({ to: email, inviteUrl });
      await writeAudit({ type: "laboratorio_convite_enviado", actor, email, token }, hubKv);
      return c.json({ ok: true, convite, inviteUrl, emailSent: true, emailError: null }, 201);
    } catch (mailErr) {
      const emailError = mailErr instanceof Error ? mailErr.message : String(mailErr);
      console.error("[laboratorio-convite] Falha ao enviar e-mail; mantendo convite ativo para uso manual.", emailError);
      await writeAudit({ type: "laboratorio_convite_envio_falhou", actor, email, token, error: emailError }, hubKv);
      return c.json({ ok: true, convite, inviteUrl, emailSent: false, emailError }, 201);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = /inválido/i.test(message) ? 400 : 500;
    return c.json({ error: message }, status as any);
  }
});

app.get("/server/laboratorio-convites/:token", async (c) => {
  try {
    const token = String(c.req.param("token") || "").trim();
    if (!token) return c.json({ error: "Convite inválido." }, 400);
    const convite = await hubKv.get(laboratorioInviteKey(token));
    if (!convite) return c.json({ error: "Convite não encontrado." }, 404);
    if (convite?.usedAt) return c.json({ error: "Convite já utilizado." }, 410);
    if (convite?.expiresAt && new Date(String(convite.expiresAt)).getTime() < Date.now()) {
      return c.json({ error: "Convite expirado." }, 410);
    }
    return c.json({
      ok: true,
      convite: {
        email: String(convite?.email || ""),
        createdAt: String(convite?.createdAt || ""),
        expiresAt: String(convite?.expiresAt || ""),
      },
    });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/laboratorio-convites/:token/concluir", async (c) => {
  try {
    const token = String(c.req.param("token") || "").trim();
    if (!token) return c.json({ error: "Convite inválido." }, 400);
    const convite = await hubKv.get(laboratorioInviteKey(token));
    if (!convite) return c.json({ error: "Convite não encontrado." }, 404);
    if (convite?.usedAt) return c.json({ error: "Convite já utilizado." }, 410);
    if (convite?.expiresAt && new Date(String(convite.expiresAt)).getTime() < Date.now()) {
      return c.json({ error: "Convite expirado." }, 410);
    }

    const body = await c.req.json();
    const { matriz, usuario } = await createMatrizWithGestor({
      nomeLaboratorio: body?.nomeLaboratorio,
      cidade: body?.cidade,
      cnpj: body?.cnpj,
      gestorNome: body?.gestorNome,
      senha: body?.senha,
      email: String(convite?.email || ""),
      slug: body?.slug,
      actor: { role: "invite", email: String(convite?.email || ""), token },
    });

    await hubKv.set(laboratorioInviteKey(token), {
      ...convite,
      usedAt: new Date().toISOString(),
      matrizSlug: matriz.slug,
      matrizCodigo: matriz.codigo,
    });

    return c.json({ ok: true, matriz, usuario: { nome: usuario.nome, email: usuario.email, role: usuario.role } }, 201);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status =
      /inválido|não encontrada/i.test(message) ? 400 :
        /já existe|único/i.test(message) ? 409 :
          500;
    return c.json({ error: message }, status as any);
  }
});

app.post("/server/equipe/convites-terceirizados", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["gestor"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const body = await c.req.json();
    const email = normalizeEmail(body?.email || "");
    const unidadeSelecionada = String(body?.unidadeSlug || "").trim();
    const unidadeSlug = normalizeSlug(unidadeSelecionada || "");
    const isMatriz = isMatrizUnidadeSelection(unidadeSelecionada);
    if (!isValidEmail(email)) return c.json({ error: "E-mail inválido." }, 400);
    if (!isMatriz && !unidadeSlug) return c.json({ error: "Selecione uma unidade válida." }, 400);

    const store = await getTenantKvForActor(actor);
    const unidade = isMatriz ? null : await getUnidadeBySlug(store, unidadeSlug);
    if (!isMatriz && !unidade) return c.json({ error: "Unidade não encontrada." }, 404);
    const unidadeNome = isMatriz ? "Matriz" : String(unidade?.nome || unidadeSlug);
    const unidadeConviteSlug = isMatriz ? MATRIZ_UNIDADE_VALUE : unidadeSlug;

    const actorUser = actor?.email ? await hubKv.get(emailKey(normalizeEmail(String(actor.email)))) : null;
    const matrizSlug = normalizeSlug(String(actorUser?.matrizSlug || actor?.matrizSlug || ""));
    const matrizCodigo = String(actorUser?.matrizCodigo || actor?.matrizCodigo || "").trim();
    if (!matrizSlug || !/^\d{4}$/.test(matrizCodigo)) {
      return c.json({ error: "Laboratório não identificado." }, 400);
    }

    const usuarioExistente = await hubKv.get(emailKey(email));
    if (usuarioExistente) return c.json({ error: "Já existe um acesso usando este e-mail." }, 409);

    const inviteEmailIndexKey = terceiroInviteEmailKey(matrizSlug, email);
    const inviteIndex = await hubKv.get(inviteEmailIndexKey);
    if (inviteIndex?.tokenHash) {
      const inviteEmAberto = await hubKv.get(terceiroInviteKey(String(inviteIndex.tokenHash || "")));
      if (inviteEmAberto && !inviteEmAberto?.usedAt && !isInviteExpired(String(inviteEmAberto?.expiresAt || ""))) {
        return c.json({ error: "Já existe um convite ativo para este e-mail." }, 409);
      }
    }

    const token = generateInviteToken();
    const tokenHash = await hashOpaqueToken(token);
    const createdAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + TERCEIRO_INVITE_TTL_MS).toISOString();
    const convite = {
      tokenHash,
      email,
      unidadeSlug: unidadeConviteSlug,
      unidadeNome,
      matrizId: actorUser?.matrizId ? String(actorUser.matrizId) : undefined,
      matrizSlug,
      matrizNome: actorUser?.matrizNome ? String(actorUser.matrizNome) : undefined,
      matrizCodigo,
      createdAt,
      expiresAt,
      usedAt: null,
      createdBy: normalizeEmail(String(actor?.email || "")) || "gestor",
    };

    await hubKv.set(terceiroInviteKey(tokenHash), convite);
    await hubKv.set(inviteEmailIndexKey, {
      tokenHash,
      email,
      createdAt,
      expiresAt,
      usedAt: null,
    });
    await writeAudit({ type: "terceiro_convite_criado", actor, email, unidadeSlug: isMatriz ? undefined : unidadeSlug }, store);

    try {
      const inviteUrl = `${getAppBaseUrl(c.req.header("origin"))}/cadastro-senha?convite=${encodeURIComponent(token)}`;
      const emailContent = buildThirdPartyInviteEmail({
        inviteUrl,
        unidadeNome,
        expiresAt,
      });
      await sendEmail({ to: email, ...emailContent });
      await writeAudit({ type: "terceiro_convite_enviado", actor, email, unidadeSlug: isMatriz ? undefined : unidadeSlug }, store);
    } catch (mailErr) {
      await hubKv.del(terceiroInviteKey(tokenHash));
      await hubKv.del(inviteEmailIndexKey);
      throw mailErr;
    }

    return c.json({
      ok: true,
      convite: {
        email,
        unidadeSlug: unidadeConviteSlug,
        unidadeNome,
        expiresAt,
      },
    }, 201);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status =
      /inválido|não encontrada/i.test(message) ? 400 :
        /já existe/i.test(message) ? 409 :
          500;
    return c.json({ error: message }, status as any);
  }
});

app.put("/server/usuarios/minha-senha", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["admin", "gestor", "auditoria", "tecnico", "recepcao", "unidade"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const actorEmail = normalizeEmail(String(actor?.email || ""));
    if (!actorEmail) return c.json({ error: "Usuário não identificado." }, 400);

    const body = await c.req.json();
    const senhaAtual = String(body?.senhaAtual || "");
    const novaSenha = String(body?.novaSenha || "");
    if (!senhaAtual) return c.json({ error: "Informe a senha atual." }, 400);
    if (!isStrongPassword(novaSenha)) return c.json({ error: "Senha fora do padrão exigido." }, 400);
    if (senhaAtual === novaSenha) return c.json({ error: "A nova senha deve ser diferente da atual." }, 400);

    const usuario = await hubKv.get(emailKey(actorEmail));
    if (!usuario?.passwordHash) return c.json({ error: "Usuário não encontrado." }, 404);

    const senhaAtualOk = await verifyPasswordHash(senhaAtual, String(usuario.passwordHash || ""));
    if (!senhaAtualOk) return c.json({ error: "A senha atual está incorreta." }, 401);

    await hubKv.set(emailKey(actorEmail), {
      ...usuario,
      passwordHash: await createPasswordHash(novaSenha),
      passwordResetAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    return c.json({ ok: true });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/equipe/usuarios", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["gestor"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const matrizSlug = await getActorMatrizSlug(actor);
    if (!matrizSlug) return c.json({ usuarios: [] });

    const entries = await hubKv.getByPrefix("usuario:");
    const configs = await loadCloudPermissionConfigs();
    const matrizObj = await getMatrizBySlug(matrizSlug).catch(() => null);
    const matrizBySlug = new Map([[normalizeSlug(matrizSlug), matrizObj]]);
    const filteredUsers = entries
      .map((entry: any) => {
        try {
          return typeof entry === "string" ? JSON.parse(entry) : entry;
        } catch {
          return entry;
        }
      })
      .filter((user: any) => String(user?.matrizSlug || "").trim() === matrizSlug)
      .sort((a: any, b: any) => String(a?.nome || "").localeCompare(String(b?.nome || "")));

    const usuarios = await Promise.all(
      filteredUsers.map(async (user: any) => ({
        nome: String(user?.nome || ""),
        email: String(user?.email || ""),
        celular: user?.celular ? String(user.celular) : (user?.telefone ? String(user.telefone) : undefined),
        role: String(user?.role || ""),
        unidadeSlug: user?.unidadeSlug ? String(user.unidadeSlug) : undefined,
        organizationalLevel: user?.organizationalLevel ? String(user.organizationalLevel) : undefined,
        permissions: await resolveEffectiveUserPermissions(user, { ...configs, matrizBySlug }),
      })),
    );

    return c.json({ usuarios });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.put("/server/equipe/usuarios/:email/permissoes/estoque", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["gestor"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const encodedEmail = String(c.req.param("email") || "").trim();
    const email = normalizeEmail(decodeURIComponent(encodedEmail));
    if (!isValidEmail(email)) return c.json({ error: "E-mail inválido." }, 400);

    const usuario = await hubKv.get(emailKey(email));
    if (!usuario) return c.json({ error: "Usuário não encontrado." }, 404);

    const actorMatrizSlug = await getActorMatrizSlug(actor);
    const userMatrizSlug = normalizeSlug(String(usuario?.matrizSlug || ""));
    if (!actorMatrizSlug || actorMatrizSlug !== userMatrizSlug) {
      return c.json({ error: "Usuário não pertence à sua matriz." }, 403);
    }

    if (String(usuario?.role || "") === "gestor") {
      return c.json({
        ok: true,
        usuario: {
          nome: String(usuario?.nome || ""),
          email,
          role: "gestor",
          unidadeSlug: usuario?.unidadeSlug ? String(usuario.unidadeSlug) : undefined,
          permissions: { manageStock: true },
        },
      });
    }

    const body = await c.req.json();
    const manageStock = Boolean(body?.manageStock);
    const existingPerms = normalizePermissions(usuario?.permissions);
    const nextRights = {
      ...existingPerms.rights,
      estoque: {
        read: Boolean(existingPerms.rights?.estoque?.read || manageStock),
        write: manageStock,
        delete: Boolean(existingPerms.rights?.estoque?.delete && manageStock),
      },
    };
    const atualizado = {
      ...usuario,
      permissions: {
        ...existingPerms,
        manageStock,
        rights: nextRights,
        isCustomOverride: true,
        updatedAt: new Date().toISOString(),
      },
      updatedAt: new Date().toISOString(),
    };

    await hubKv.set(emailKey(email), atualizado);
    const existingOverrides = normalizeOrganizationalLevelPermissionsMap(
      await hubKv.get(KV_USER_PERMISSIONS_KEY).catch(() => null),
    );
    await hubKv.set(KV_USER_PERMISSIONS_KEY, {
      ...existingOverrides,
      [email]: nextRights,
    });
    const store = await getTenantKvForActor(actor);
    await writeAudit({ type: "usuario_permissao_estoque_atualizada", actor, email, manageStock }, store);

    return c.json({
      ok: true,
      usuario: {
        nome: String(atualizado?.nome || ""),
        email,
        role: String(atualizado?.role || ""),
        unidadeSlug: atualizado?.unidadeSlug ? String(atualizado.unidadeSlug) : undefined,
        organizationalLevel: atualizado?.organizationalLevel ? String(atualizado.organizationalLevel) : undefined,
        permissions: normalizePermissions(atualizado?.permissions),
      },
    });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.put("/server/equipe/usuarios/:email/permissoes", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["gestor"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const encodedEmail = String(c.req.param("email") || "").trim();
    const email = normalizeEmail(decodeURIComponent(encodedEmail));
    if (!isValidEmail(email)) return c.json({ error: "E-mail inválido." }, 400);

    const usuario = await hubKv.get(emailKey(email));
    if (!usuario) return c.json({ error: "Usuário não encontrado." }, 404);

    const actorMatrizSlug = await getActorMatrizSlug(actor);
    const userMatrizSlug = normalizeSlug(String(usuario?.matrizSlug || ""));
    if (!actorMatrizSlug || actorMatrizSlug !== userMatrizSlug) {
      return c.json({ error: "Usuário não pertence à sua matriz." }, 403);
    }

    const body = await c.req.json();
    const organizationalLevel = String(body?.organizationalLevel || "").trim();
    const hasCelularField = body?.celular !== undefined || body?.telefone !== undefined;
    const celularNormalizado = hasCelularField
      ? String(body?.celular ?? body?.telefone ?? "").trim()
      : undefined;
    const rights = normalizeRights(body?.rights);
    const manageStock = Boolean(body?.manageStock || rights?.estoque?.write || rights?.estoque?.delete);
    const canSendSameDayBox = body?.canSendSameDayBox !== undefined ? Boolean(body?.canSendSameDayBox) : undefined;

    const atualizado = {
      ...usuario,
      ...(hasCelularField ? { celular: celularNormalizado || undefined, telefone: celularNormalizado || undefined } : {}),
      organizationalLevel: organizationalLevel || undefined,
      permissions: {
        ...normalizePermissions(usuario?.permissions),
        manageStock,
        ...(canSendSameDayBox !== undefined ? { canSendSameDayBox } : {}),
        rights,
        isCustomOverride: true,
        updatedAt: new Date().toISOString(),
      },
      updatedAt: new Date().toISOString(),
    };

    await hubKv.set(emailKey(email), atualizado);
    const existingOverrides = normalizeOrganizationalLevelPermissionsMap(
      await hubKv.get(KV_USER_PERMISSIONS_KEY).catch(() => null),
    );
    await hubKv.set(KV_USER_PERMISSIONS_KEY, {
      ...existingOverrides,
      [email]: rights,
    });

    const actorUser = await getActorUser(actor);
    const codigo = String(usuario?.matrizCodigo || actorUser?.matrizCodigo || "").trim();
    const nomeKey = firstName(String(usuario?.nome || usuario?.username || ""));
    if (codigo && nomeKey) {
      await hubKv.set(loginUserKey(codigo, nomeKey), { email });
    }

    const store = await getTenantKvForActor(actor);
    await writeAudit(
      { type: "usuario_permissoes_atualizadas", actor, email, manageStock, organizationalLevel },
      store,
    );

    return c.json({
      ok: true,
      usuario: {
        nome: String(atualizado?.nome || ""),
        email,
        celular: atualizado?.celular ? String(atualizado.celular) : (atualizado?.telefone ? String(atualizado.telefone) : undefined),
        role: String(atualizado?.role || ""),
        unidadeSlug: atualizado?.unidadeSlug ? String(atualizado.unidadeSlug) : undefined,
        organizationalLevel: atualizado?.organizationalLevel ? String(atualizado.organizationalLevel) : undefined,
        permissions: normalizePermissions(atualizado?.permissions),
      },
    });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.put("/server/equipe/usuarios/:email/senha", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["gestor"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const encodedEmail = String(c.req.param("email") || "").trim();
    const email = normalizeEmail(decodeURIComponent(encodedEmail));
    if (!isValidEmail(email)) return c.json({ error: "E-mail inválido." }, 400);

    const usuario = await hubKv.get(emailKey(email));
    if (!usuario) return c.json({ error: "Usuário não encontrado." }, 404);

    const actorMatrizSlug = await getActorMatrizSlug(actor);
    const userMatrizSlug = normalizeSlug(String(usuario?.matrizSlug || ""));
    if (!actorMatrizSlug || actorMatrizSlug !== userMatrizSlug) {
      return c.json({ error: "Usuário não pertence à sua matriz." }, 403);
    }

    const body = await c.req.json();
    const novaSenha = String(body?.senha || "");
    if (!novaSenha || novaSenha.length < 6) {
      return c.json({ error: "A senha deve conter no mínimo 6 caracteres." }, 400);
    }

    const passwordHash = await createPasswordHash(novaSenha);
    const atualizado = {
      ...usuario,
      passwordHash,
      passwordResetAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await hubKv.set(emailKey(email), atualizado);

    // Assegura que o mapeamento de login codigo:nome funcione
    const actorUser = await getActorUser(actor);
    const codigo = String(usuario?.matrizCodigo || actorUser?.matrizCodigo || "").trim();
    const nomeKey = firstName(String(usuario?.nome || usuario?.username || ""));
    if (codigo && nomeKey) {
      await hubKv.set(loginUserKey(codigo, nomeKey), { email });
    }

    const store = await getTenantKvForActor(actor);
    await writeAudit({ type: "usuario_senha_redefinida_gestor", actor, email }, store);

    return c.json({ ok: true });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.delete("/server/equipe/usuarios/:email", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["gestor"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const encodedEmail = String(c.req.param("email") || "").trim();
    const email = normalizeEmail(decodeURIComponent(encodedEmail));
    if (!isValidEmail(email)) return c.json({ error: "E-mail inválido." }, 400);

    const usuario = await hubKv.get(emailKey(email));
    if (!usuario) return c.json({ error: "Usuário não encontrado." }, 404);

    const actorMatrizSlug = await getActorMatrizSlug(actor);
    const userMatrizSlug = normalizeSlug(String(usuario?.matrizSlug || ""));
    if (!actorMatrizSlug || actorMatrizSlug !== userMatrizSlug) {
      return c.json({ error: "Usuário não pertence à sua matriz." }, 403);
    }

    const actorEmail = actor?.email ? normalizeEmail(String(actor.email)) : "";
    if (actorEmail && actorEmail === email) {
      return c.json({ error: "Você não pode excluir o próprio usuário." }, 409);
    }

    const codigo = String(usuario?.matrizCodigo || "").trim();
    const nomeKey = firstName(String(usuario?.nome || usuario?.username || ""));
    await hubKv.del(emailKey(email));
    if (codigo && nomeKey) {
      const loginMapKey = loginUserKey(codigo, nomeKey);
      const existingLogin = await hubKv.get(loginMapKey);
      if (existingLogin && normalizeEmail(String((existingLogin as any)?.email || "")) === email) {
        await hubKv.del(loginMapKey);
      }
    }

    const store = await getTenantKvForActor(actor);
    await writeAudit({ type: "usuario_excluido", actor, email }, store);

    return c.json({ ok: true, email });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/equipe/usuarios/excluir", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["gestor"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const body = await c.req.json().catch(() => ({} as any));
    const email = normalizeEmail(String(body?.email || ""));
    if (!isValidEmail(email)) return c.json({ error: "E-mail inválido." }, 400);

    const usuario = await hubKv.get(emailKey(email));
    if (!usuario) return c.json({ error: "Usuário não encontrado." }, 404);

    const actorMatrizSlug = await getActorMatrizSlug(actor);
    const userMatrizSlug = normalizeSlug(String(usuario?.matrizSlug || ""));
    if (!actorMatrizSlug || actorMatrizSlug !== userMatrizSlug) {
      return c.json({ error: "Usuário não pertence à sua matriz." }, 403);
    }

    const actorEmail = actor?.email ? normalizeEmail(String(actor.email)) : "";
    if (actorEmail && actorEmail === email) {
      return c.json({ error: "Você não pode excluir o próprio usuário." }, 409);
    }

    const codigo = String(usuario?.matrizCodigo || "").trim();
    const nomeKey = firstName(String(usuario?.nome || usuario?.username || ""));
    await hubKv.del(emailKey(email));
    if (codigo && nomeKey) {
      const loginMapKey = loginUserKey(codigo, nomeKey);
      const existingLogin = await hubKv.get(loginMapKey);
      if (existingLogin && normalizeEmail(String((existingLogin as any)?.email || "")) === email) {
        await hubKv.del(loginMapKey);
      }
    }

    const store = await getTenantKvForActor(actor);
    await writeAudit({ type: "usuario_excluido", actor, email }, store);

    return c.json({ ok: true, email });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/equipe/convites-terceirizados/:token", async (c) => {
  try {
    const token = String(c.req.param("token") || "").trim();
    if (!token) return c.json({ error: "Convite inválido." }, 400);

    const tokenHash = await hashOpaqueToken(token);
    const convite = await hubKv.get(terceiroInviteKey(tokenHash));
    if (!convite) return c.json({ error: "Convite não encontrado." }, 404);
    if (convite?.usedAt) return c.json({ error: "Convite já utilizado." }, 410);
    if (isInviteExpired(String(convite?.expiresAt || ""))) return c.json({ error: "Convite expirado." }, 410);

    return c.json({
      ok: true,
      convite: {
        email: String(convite?.email || ""),
        unidadeSlug: String(convite?.unidadeSlug || ""),
        unidadeNome: String(convite?.unidadeNome || ""),
        createdAt: String(convite?.createdAt || ""),
        expiresAt: String(convite?.expiresAt || ""),
      },
    });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/equipe/convites-terceirizados/:token/concluir", async (c) => {
  try {
    const token = String(c.req.param("token") || "").trim();
    if (!token) return c.json({ error: "Convite inválido." }, 400);

    const tokenHash = await hashOpaqueToken(token);
    const convite = await hubKv.get(terceiroInviteKey(tokenHash));
    if (!convite) return c.json({ error: "Convite não encontrado." }, 404);
    if (convite?.usedAt) return c.json({ error: "Convite já utilizado." }, 410);
    if (isInviteExpired(String(convite?.expiresAt || ""))) return c.json({ error: "Convite expirado." }, 410);

    const body = await c.req.json();
    const usernameValidation = validateAccessUsername(String(body?.usuario || ""));
    if (!usernameValidation.ok) return c.json({ error: usernameValidation.error }, 400);
    const senha = String(body?.senha || "");
    if (!isStrongPassword(senha)) return c.json({ error: "Senha fora do padrão exigido." }, 400);

    const usuarioExistente = await hubKv.get(emailKey(String(convite?.email || "")));
    if (usuarioExistente) return c.json({ error: "Este convite já foi convertido em um acesso." }, 409);

    const matrizSlug = String(convite?.matrizSlug || "").trim();
    const matrizCodigo = String(convite?.matrizCodigo || "").trim();
    if (!matrizSlug || !/^\d{4}$/.test(matrizCodigo)) {
      return c.json({ error: "Laboratório não identificado." }, 400);
    }

    const store = await getTenantKvByMatrizSlug(matrizSlug);
    if (!store) return c.json({ error: "Laboratório não encontrado." }, 404);

    const unidadeConviteSlug = String(convite?.unidadeSlug || "").trim();
    const isMatriz = isMatrizUnidadeSelection(unidadeConviteSlug);
    const unidadeSlug = isMatriz ? "" : normalizeSlug(unidadeConviteSlug);
    const unidade = isMatriz ? null : await getUnidadeBySlug(store, unidadeSlug);
    if (!isMatriz && !unidade) return c.json({ error: "Unidade não encontrada." }, 404);

    const loginMapKey = loginUserKey(matrizCodigo, usernameValidation.username);
    const loginExistente = await hubKv.get(loginMapKey);
    if (loginExistente) return c.json({ error: "Já existe um usuário com este login neste laboratório." }, 409);

    const createdAt = new Date().toISOString();
    const usuario = {
      nome: usernameValidation.username,
      username: usernameValidation.username,
      email: normalizeEmail(String(convite?.email || "")),
      role: "unidade",
      unidadeSlug: unidadeSlug || undefined,
      matrizId: convite?.matrizId ? String(convite.matrizId) : undefined,
      matrizSlug,
      matrizNome: convite?.matrizNome ? String(convite.matrizNome) : undefined,
      matrizCodigo,
      permissions: { manageStock: false },
      passwordHash: await createPasswordHash(senha),
      createdAt,
      invitedAt: convite?.createdAt ? String(convite.createdAt) : undefined,
      activatedAt: createdAt,
    };

    await hubKv.set(emailKey(usuario.email), usuario);
    await hubKv.set(loginMapKey, { email: usuario.email, createdAt });
    await hubKv.set(terceiroInviteKey(tokenHash), {
      ...convite,
      usedAt: createdAt,
      username: usernameValidation.username,
    });
    await hubKv.set(terceiroInviteEmailKey(matrizSlug, usuario.email), {
      tokenHash,
      email: usuario.email,
      createdAt: String(convite?.createdAt || createdAt),
      expiresAt: String(convite?.expiresAt || createdAt),
      usedAt: createdAt,
    });
    await writeAudit({
      type: "terceiro_convite_concluido",
      email: usuario.email,
      unidadeSlug: unidadeSlug || undefined,
      matrizSlug,
      username: usernameValidation.username,
    }, store);

    return c.json({
      ok: true,
      user: {
        email: usuario.email,
        unidadeSlug: unidadeSlug || undefined,
        login: matrizCodigo,
        usuario: usernameValidation.username,
      },
    }, 201);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status =
      /inválido|não encontrada/i.test(message) ? 400 :
        /já existe/i.test(message) ? 409 :
          500;
    return c.json({ error: message }, status as any);
  }
});

app.post("/server/admin/matrizes/:slug/reset-password-temp", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["admin"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const slug = normalizeSlug(c.req.param("slug"));
    if (!slug) return c.json({ error: "Slug da matriz é obrigatório." }, 400);

    const matriz = await getMatrizBySlug(slug);
    if (!matriz) return c.json({ error: "Laboratório não encontrado." }, 404);

    const gestor = await getGestorUsuarioByMatriz(matriz);
    if (!gestor?.email) return c.json({ error: "Gestor não encontrado para esta matriz." }, 404);

    const temporaryPassword = generateTemporaryPassword();
    const updatedAt = new Date().toISOString();
    await hubKv.set(emailKey(String(gestor.email || "")), {
      ...gestor,
      passwordHash: await createPasswordHash(temporaryPassword),
      updatedAt,
      temporaryPasswordIssuedAt: updatedAt,
    });
    await writeAudit({
      type: "matriz_senha_temporaria_gerada",
      actor,
      matrizSlug: slug,
      gestorEmail: String(gestor.email || ""),
    }, hubKv);

    return c.json({
      ok: true,
      reset: {
        temporaryPassword,
        gestorEmail: String(gestor.email || ""),
        matrizSlug: slug,
        matrizNome: String(matriz?.nome || ""),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = /obrigatório|não encontrado/i.test(message) ? 400 : 500;
    return c.json({ error: message }, status as any);
  }
});

app.post("/server/admin/matrizes/:slug/reset-password-link", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["admin"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const slug = normalizeSlug(c.req.param("slug"));
    if (!slug) return c.json({ error: "Slug da matriz é obrigatório." }, 400);

    const matriz = await getMatrizBySlug(slug);
    if (!matriz) return c.json({ error: "Laboratório não encontrado." }, 404);

    const gestor = await getGestorUsuarioByMatriz(matriz);
    const email = normalizeEmail(String(gestor?.email || matriz?.gestorEmail || ""));
    if (!email) return c.json({ error: "Gestor não encontrado para esta matriz." }, 404);

    const indexKey = gestorResetInviteEmailKey(slug, email);
    const resetIndex = await hubKv.get(indexKey);
    if (resetIndex?.tokenHash) {
      const resetEmAberto = await hubKv.get(gestorResetInviteKey(String(resetIndex.tokenHash || "")));
      if (resetEmAberto && !resetEmAberto?.usedAt && !isInviteExpired(String(resetEmAberto?.expiresAt || ""))) {
        return c.json({ error: "Ja existe um link de redefinicao ativo para este gestor." }, 409);
      }
    }

    const token = generateInviteToken();
    const tokenHash = await hashOpaqueToken(token);
    const createdAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + TERCEIRO_INVITE_TTL_MS).toISOString();
    const convite = {
      tokenHash,
      email,
      matrizSlug: slug,
      matrizNome: String(matriz?.nome || ""),
      matrizCodigo: String(matriz?.codigo || ""),
      createdAt,
      expiresAt,
      usedAt: null,
      createdBy: normalizeEmail(String(actor?.email || "")) || "admin",
    };

    await hubKv.set(gestorResetInviteKey(tokenHash), convite);
    await hubKv.set(indexKey, {
      tokenHash,
      email,
      createdAt,
      expiresAt,
      usedAt: null,
    });
    await writeAudit({
      type: "matriz_link_reset_senha_criado",
      actor,
      matrizSlug: slug,
      gestorEmail: email,
    }, hubKv);

    try {
      const inviteUrl = `${getAppBaseUrl(c.req.header("origin"))}/redefinir-senha-gestor?convite=${encodeURIComponent(token)}`;
      const emailContent = buildGestorPasswordResetEmail({
        inviteUrl,
        laboratorioNome: String(matriz?.nome || ""),
        expiresAt,
      });
      await sendEmail({ to: email, ...emailContent });
      await writeAudit({
        type: "matriz_link_reset_senha_enviado",
        actor,
        matrizSlug: slug,
        gestorEmail: email,
      }, hubKv);
    } catch (mailErr) {
      await hubKv.del(gestorResetInviteKey(tokenHash));
      await hubKv.del(indexKey);
      throw mailErr;
    }

    return c.json({
      ok: true,
      convite: {
        gestorEmail: email,
        matrizSlug: slug,
        matrizNome: String(matriz?.nome || ""),
        expiresAt,
      },
    }, 201);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status =
      /obrigatório|inválido|não encontrado/i.test(message) ? 400 :
        /existe/i.test(message) ? 409 :
          500;
    return c.json({ error: message }, status as any);
  }
});

app.post("/server/usuarios/forgot-password-link", async (c) => {
  try {
    const body = await c.req.json();
    const codigo = String(body?.login || "").trim();
    const usuarioInformado = String(body?.usuario || "").trim();
    const email = normalizeEmail(String(body?.email || ""));

    if (!/^\d{4}$/.test(codigo)) return c.json({ error: "Informe um ID de laboratório válido." }, 400);
    if (!usuarioInformado || firstName(usuarioInformado).length < 2) {
      return c.json({ error: "Informe um usuário válido." }, 400);
    }
    if (!isValidEmail(email)) return c.json({ error: "Informe um e-mail válido." }, 400);

    const matrizIndex = await hubKv.get(matrizCodigoKey(codigo));
    const matrizSlug = normalizeSlug(String(matrizIndex?.matrizSlug || ""));
    if (!matrizSlug) return c.json({ error: "Laboratório não encontrado." }, 404);

    const matriz = await getMatrizBySlug(matrizSlug);
    if (!matriz) return c.json({ error: "Laboratório não encontrado." }, 404);

    const loginMap = await hubKv.get(loginUserKey(codigo, usuarioInformado));
    const loginEmail = normalizeEmail(String(loginMap?.email || ""));
    if (!loginEmail) {
      return c.json({ error: "Não encontramos esse usuário para o laboratório informado." }, 404);
    }
    if (loginEmail !== email) {
      return c.json({ error: "O e-mail informado não corresponde a este usuário." }, 400);
    }

    const usuario = await hubKv.get(emailKey(email));
    if (!usuario) return c.json({ error: "Usuário não encontrado." }, 404);
    if (String(usuario?.matrizCodigo || "").trim() !== codigo) {
      return c.json({ error: "O usuário informado não pertence a este laboratório." }, 400);
    }

    const indexKey = gestorResetInviteEmailKey(matrizSlug, email);
    const resetIndex = await hubKv.get(indexKey);
    if (resetIndex?.tokenHash) {
      const resetEmAberto = await hubKv.get(gestorResetInviteKey(String(resetIndex.tokenHash || "")));
      if (resetEmAberto && !resetEmAberto?.usedAt && !isInviteExpired(String(resetEmAberto?.expiresAt || ""))) {
        return c.json({ error: "Já existe um link de redefinição ativo para este usuário." }, 409);
      }
    }

    const token = generateInviteToken();
    const tokenHash = await hashOpaqueToken(token);
    const createdAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + TERCEIRO_INVITE_TTL_MS).toISOString();
    const convite = {
      tokenHash,
      email,
      matrizSlug,
      matrizNome: String(matriz?.nome || usuario?.matrizNome || ""),
      matrizCodigo: codigo,
      createdAt,
      expiresAt,
      usedAt: null,
      createdBy: "self-service",
    };

    await hubKv.set(gestorResetInviteKey(tokenHash), convite);
    await hubKv.set(indexKey, {
      tokenHash,
      email,
      createdAt,
      expiresAt,
      usedAt: null,
    });
    await writeAudit({
      type: "usuario_link_reset_senha_solicitado",
      actor: { role: "public", email, name: usuarioInformado },
      matrizSlug,
      gestorEmail: email,
    }, hubKv);

    try {
      const inviteUrl = `${getAppBaseUrl(c.req.header("origin"))}/redefinir-senha-gestor?convite=${encodeURIComponent(token)}`;
      const emailContent = buildGestorPasswordResetEmail({
        inviteUrl,
        laboratorioNome: String(matriz?.nome || usuario?.matrizNome || ""),
        expiresAt,
      });
      await sendEmail({ to: email, ...emailContent });
    } catch (mailErr) {
      await hubKv.del(gestorResetInviteKey(tokenHash));
      await hubKv.del(indexKey);
      throw mailErr;
    }

    return c.json({
      ok: true,
      convite: {
        email,
        matrizSlug,
        matrizNome: String(matriz?.nome || usuario?.matrizNome || ""),
        matrizCodigo: codigo,
        expiresAt,
      },
    }, 201);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = /válido|corresponde|encontrado|laboratório|usuário/i.test(message) ? 400 : 500;
    return c.json({ error: message }, status as any);
  }
});

app.get("/server/gestor-reset-senha/:token", async (c) => {
  try {
    const token = String(c.req.param("token") || "").trim();
    if (!token) return c.json({ error: "Convite inválido." }, 400);

    const tokenHash = await hashOpaqueToken(token);
    const convite = await hubKv.get(gestorResetInviteKey(tokenHash));
    if (!convite) return c.json({ error: "Convite não encontrado." }, 404);
    if (convite?.usedAt) return c.json({ error: "Convite já utilizado." }, 410);
    if (isInviteExpired(String(convite?.expiresAt || ""))) return c.json({ error: "Convite expirado." }, 410);

    return c.json({
      ok: true,
      convite: {
        email: String(convite?.email || ""),
        matrizSlug: String(convite?.matrizSlug || ""),
        matrizNome: String(convite?.matrizNome || ""),
        matrizCodigo: String(convite?.matrizCodigo || ""),
        createdAt: String(convite?.createdAt || ""),
        expiresAt: String(convite?.expiresAt || ""),
      },
    });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/gestor-reset-senha/:token/concluir", async (c) => {
  try {
    const token = String(c.req.param("token") || "").trim();
    if (!token) return c.json({ error: "Convite inválido." }, 400);

    const tokenHash = await hashOpaqueToken(token);
    const convite = await hubKv.get(gestorResetInviteKey(tokenHash));
    if (!convite) return c.json({ error: "Convite não encontrado." }, 404);
    if (convite?.usedAt) return c.json({ error: "Convite já utilizado." }, 410);
    if (isInviteExpired(String(convite?.expiresAt || ""))) return c.json({ error: "Convite expirado." }, 410);

    const body = await c.req.json();
    const senha = String(body?.senha || "");
    if (!isStrongPassword(senha)) return c.json({ error: "Senha fora do padrão exigido." }, 400);

    const email = normalizeEmail(String(convite?.email || ""));
    const gestor = await hubKv.get(emailKey(email));
    if (!gestor) return c.json({ error: "Gestor não encontrado." }, 404);

    const updatedAt = new Date().toISOString();
    await hubKv.set(emailKey(email), {
      ...gestor,
      passwordHash: await createPasswordHash(senha),
      updatedAt,
      passwordResetAt: updatedAt,
    });
    await hubKv.set(gestorResetInviteKey(tokenHash), {
      ...convite,
      usedAt: updatedAt,
    });
    await hubKv.set(gestorResetInviteEmailKey(String(convite?.matrizSlug || ""), email), {
      tokenHash,
      email,
      createdAt: String(convite?.createdAt || updatedAt),
      expiresAt: String(convite?.expiresAt || updatedAt),
      usedAt: updatedAt,
    });
    await writeAudit({
      type: "matriz_link_reset_senha_concluido",
      matrizSlug: String(convite?.matrizSlug || ""),
      gestorEmail: email,
    }, hubKv);

    return c.json({
      ok: true,
      user: {
        email,
        matrizSlug: String(convite?.matrizSlug || ""),
        matrizNome: String(convite?.matrizNome || ""),
        matrizCodigo: String(convite?.matrizCodigo || ""),
      },
    }, 201);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status =
      /inválido|não encontrado/i.test(message) ? 400 :
        500;
    return c.json({ error: message }, status as any);
  }
});

app.delete("/server/admin/matrizes/:slug", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['admin']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const slug = normalizeSlug(c.req.param("slug"));
    if (!slug) return c.json({ error: "Slug da matriz é obrigatório." }, 400);

    const matriz = await getMatrizBySlug(slug);
    if (!matriz) return c.json({ error: "Laboratório não encontrado." }, 404);

    const projectRef = String(matriz?.tenant?.projectRef || "").trim();
    const emailsRemover = (await hubKv.getByPrefix("usuario:"))
      .map((entry: any) => {
        try {
          return typeof entry === "string" ? JSON.parse(entry) : entry;
        } catch {
          return entry;
        }
      })
      .filter((user: any) => String(user?.matrizSlug || "").trim() === slug)
      .map((user: any) => normalizeEmail(String(user?.email || "")))
      .filter(Boolean);

    const removals: Promise<any>[] = [
      hubKv.del(matrizKey(slug)),
    ];
    if (matriz?.codigo) removals.push(hubKv.del(matrizCodigoKey(String(matriz.codigo))));
    if (matriz?.cnpj) removals.push(hubKv.del(matrizCnpjKey(String(matriz.cnpj))));
    if (matriz?.codigo) removals.push(hubKv.del(loginKey(String(matriz.codigo))));
    if (matriz?.codigo) removals.push(hubKv.delByPrefix(`login:${String(matriz.codigo)}:`) as any);
    for (const email of emailsRemover) {
      removals.push(hubKv.del(emailKey(email)));
    }
    await Promise.all(removals);

    if (projectRef) {
      try {
        await deleteProject({ projectRef });
      } catch (err) {
        console.error("[admin/matrizes] Falha ao excluir projeto do tenant:", err);
      }
    }

    await writeAudit({ type: "matriz_excluida", matrizSlug: slug, projectRef: projectRef || undefined, actor }, hubKv);
    return c.json({ ok: true });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

const amostrasEventKey = (id: string) => `amostras:event:${String(id || "").trim()}`;
const listAmostrasEvents = async (store: KvStore) => {
  const entries = await store.getByPrefix("amostras:event:");
  return entries
    .map((e: any) => {
      try {
        return typeof e === "string" ? JSON.parse(e) : e;
      } catch {
        return e;
      }
    })
    .filter(Boolean);
};
const isoDate = (d = new Date()) => d.toISOString().slice(0, 10);
const getAmostrasActorContext = async (actor: any, store: KvStore) => {
  const email = normalizeEmail(String(actor?.email || ""));
  const actorUser = email ? await hubKv.get(emailKey(email)) : null;
  const matrizSlug = normalizeSlug(String(actorUser?.matrizSlug || actor?.matrizSlug || ""));
  const unidadeSlug = normalizeSlug(String(actorUser?.unidadeSlug || actor?.unidadeSlug || ""));
  const unidade = unidadeSlug ? await getUnidadeBySlug(store, unidadeSlug) : null;
  return {
    email,
    actorUser,
    matrizSlug,
    unidadeSlug,
    unidade,
  };
};

app.get("/server/coleta/config", async (c) => {
  try {
    const actor = parsePrincipal(c.req.raw.headers);
    const queryMatriz = normalizeSlug(String(c.req.query("matriz") || ""));
    let cfgRaw: any = null;

    if (actor && (actor.email || actor.matrizSlug)) {
      const matrizSlug = (await getActorMatrizSlug(actor)) || queryMatriz || "default";
      const store = await getTenantKvForActor(actor);
      cfgRaw = await store.get(coletaConfigKey(matrizSlug));
      if (!cfgRaw) {
        cfgRaw = await hubKv.get(coletaConfigPublicKey(matrizSlug));
      }
    } else if (queryMatriz) {
      cfgRaw = await hubKv.get(coletaConfigPublicKey(queryMatriz));
      if (!cfgRaw) {
        const mStore = await getTenantKvByMatrizSlug(queryMatriz);
        if (mStore) {
          cfgRaw = await mStore.get(coletaConfigKey(queryMatriz));
        }
      }
    }

    if (!cfgRaw) {
      cfgRaw = await hubKv.get(COLETA_CONFIG_PUBLIC_GLOBAL_KEY);
    }

    const config = normalizarConfiguracaoColetaServer(cfgRaw);
    return c.json({ sucesso: true, config });
  } catch (err: any) {
    return c.json({ error: String(err?.message || err) }, 500);
  }
});

app.put("/server/coleta/config", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const temAcesso =
    Boolean(actor && (actor.role === "gestor" || actor.role === "admin")) ||
    (await canAccessModule(actor, "coleta", "write"));
  if (!temAcesso) {
    return deny(c, "Sem permissão de escrita na configuração de coleta.");
  }

  try {
    const body = await c.req.json().catch(() => ({}));
    const erroValidacao = validarConfiguracaoColetaServer(body);
    if (erroValidacao) {
      return c.json({ error: erroValidacao }, 400);
    }

    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";
    const store = await getTenantKvForActor(actor);
    const actorUser = await getActorUser(actor);
    const config = normalizarConfiguracaoColetaServer({
      ...body,
      atualizadoEm: new Date().toISOString(),
      atualizadoPor: String(actorUser?.nome || actor?.name || actor?.email || "Gestor"),
    });

    await store.set(coletaConfigKey(matrizSlug), config);
    await hubKv.set(coletaConfigPublicKey(matrizSlug), config);
    await hubKv.set(COLETA_CONFIG_PUBLIC_GLOBAL_KEY, config);

    await writeAudit(
      {
        type: "coleta_config_salva",
        actor,
        matrizSlug,
        regras: config.regras.length,
      },
      store,
    );

    return c.json({ sucesso: true, config });
  } catch (err: any) {
    return c.json({ error: String(err?.message || err) }, 500);
  }
});

app.get("/server/amostras/me", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["gestor", "tecnico", "recepcao", "auditoria", "unidade"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const { email, actorUser, unidade, unidadeSlug } = await getAmostrasActorContext(actor, store);
    if (!email) return c.json({ error: "Usuário não identificado." }, 401);

    const usuario = actorUser || {
      email,
      nome: String(actor?.name || actor?.email || ""),
      role: String(actor?.role || "gestor"),
      unidadeSlug: unidadeSlug || undefined,
    };

    return c.json({
      id: String(usuario?.email || email),
      username: String(usuario?.email || email),
      full_name: String(usuario?.nome || ""),
      role: String(usuario?.role || actor?.role || "gestor"),
      active: true,
      unit_id: unidade?.id ? String(unidade.id) : null,
      permissions: normalizePermissions(usuario?.permissions),
    });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/amostras/units", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["gestor", "tecnico", "recepcao", "auditoria", "unidade"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const { unidadeSlug } = await getAmostrasActorContext(actor, store);
    const unidadesBase =
      actor?.role === "unidade" && unidadeSlug
        ? [await getUnidadeBySlug(store, unidadeSlug)].filter(Boolean)
        : await listUnidades(store);
    const unidades = Array.isArray(unidadesBase) ? unidadesBase : [];
    const units = unidades.map((u: any) => ({
      id: String(u?.id || ""),
      name: String(u?.nome || u?.name || ""),
      code: String(u?.slug || ""),
      address: u?.cidade ? String(u.cidade) : null,
      active: true,
    }));
    return c.json(units);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/amostras/users", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["gestor", "tecnico", "recepcao", "auditoria"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const { matrizSlug } = await getAmostrasActorContext(actor, store);
    if (!matrizSlug) return c.json([]);

    const entries = await hubKv.getByPrefix("usuario:");
    const users = entries
      .map((e: any) => {
        try {
          return typeof e === "string" ? JSON.parse(e) : e;
        } catch {
          return e;
        }
      })
      .filter((u: any) => u && String(u?.matrizSlug || "").trim() === matrizSlug)
      .map((u: any, idx: number) => ({
        id: String(u?.email || idx),
        username: String(u?.email || ""),
        full_name: u?.nome ? String(u.nome) : null,
        role: String(u?.role || ""),
        active: true,
        unit_id: u?.unidadeSlug ? String(u.unidadeSlug) : null,
      }));

    return c.json(users);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/amostras/samples/send-dates", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["gestor", "tecnico", "recepcao", "auditoria", "unidade"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const { unidade } = await getAmostrasActorContext(actor, store);
    const actorUnitId = actor?.role === "unidade" && unidade?.id ? String(unidade.id) : "";
    const events = await listAmostrasEvents(store);
    const map = new Map<string, number>();
    for (const e of events) {
      if (actorUnitId && String(e?.unit_id || "") !== actorUnitId) continue;
      const d = String(e?.send_date || "").trim() || (e?.event_timestamp ? String(e.event_timestamp).slice(0, 10) : "");
      if (!d) continue;
      map.set(d, (map.get(d) || 0) + 1);
    }
    const out = Array.from(map.entries())
      .map(([send_date, count]) => ({ send_date, count }))
      .sort((a, b) => String(b.send_date).localeCompare(String(a.send_date)));
    return c.json(out);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/amostras/samples/events", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["gestor", "tecnico", "recepcao", "auditoria", "unidade"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const events = await listAmostrasEvents(store);
    const { unidade } = await getAmostrasActorContext(actor, store);
    const actorUnitId = actor?.role === "unidade" && unidade?.id ? String(unidade.id) : "";

    const unitId = String(c.req.query("unit_id") || "").trim();
    const eventType = String(c.req.query("event_type") || "").trim();
    const start = String(c.req.query("start_date") || "").trim();
    const end = String(c.req.query("end_date") || "").trim();

    const filtered = events
      .filter((e: any) => {
        if (actorUnitId && String(e?.unit_id || "") !== actorUnitId) return false;
        if (unitId && String(e?.unit_id || "") !== unitId) return false;
        if (eventType && String(e?.event_type || "") !== eventType) return false;

        const ts = String(e?.event_timestamp || "").trim();
        const day = String(e?.send_date || "").trim() || (ts ? ts.slice(0, 10) : "");
        if (start && day && day < start) return false;
        if (end && day && day > end) return false;
        return true;
      })
      .sort((a: any, b: any) => String(b?.event_timestamp || "").localeCompare(String(a?.event_timestamp || "")));

    return c.json(filtered);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/amostras/samples/discrepancies", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["gestor", "tecnico", "recepcao", "auditoria", "unidade"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const events = await listAmostrasEvents(store);
    const { unidade } = await getAmostrasActorContext(actor, store);
    const actorUnitId = actor?.role === "unidade" && unidade?.id ? String(unidade.id) : "";

    const unitId = String(c.req.query("unit_id") || "").trim();
    const start = String(c.req.query("start_date") || "").trim();
    const end = String(c.req.query("end_date") || "").trim();

    const inRange = (e: any) => {
      const ts = String(e?.event_timestamp || "").trim();
      const day = String(e?.send_date || "").trim() || (ts ? ts.slice(0, 10) : "");
      if (start && day && day < start) return false;
      if (end && day && day > end) return false;
      return true;
    };

    const counts = new Map<string, { unit_id: string; barcode: string; sent: number; received: number }>();
    for (const event of events) {
      if (!event) continue;
      if (actorUnitId && String(event?.unit_id || "") !== actorUnitId) continue;
      if (unitId && String(event?.unit_id || "") !== unitId) continue;
      if (!inRange(event)) continue;
      if (event.barcode === "__BOX__") continue;
      const barcode = String(event.barcode || "").trim();
      if (!barcode) continue;

      const eventUnitId = String(event.unit_id || "unidade");
      const key = `${eventUnitId}____${barcode}`;
      const cur = counts.get(key) || { unit_id: eventUnitId, barcode, sent: 0, received: 0 };
      if (event.event_type === "sent") cur.sent += 1;
      if (event.event_type === "received") cur.received += 1;
      counts.set(key, cur);
    }
    const discrepancies = [];
    for (const cur of counts.values()) {
      if (cur.sent > cur.received) {
        discrepancies.push({
          unit_id: cur.unit_id,
          barcode: cur.barcode,
          sent_count: cur.sent,
          received_count: cur.received,
          pending: cur.sent - cur.received,
        });
      }
    }
    return c.json(discrepancies);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/amostras/samples/batch", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["gestor", "tecnico", "recepcao", "unidade"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const body = await c.req.json().catch(() => ({}));
    const event_type = String(body?.event_type || "").trim();
    const now = new Date().toISOString();
    const send_date = String(body?.send_date || "").trim() || now.slice(0, 10);
    const send_time = String(body?.send_time || "").trim() || now.slice(11, 16);
    const { email: actorEmail, actorUser, matrizSlug, unidade } = await getAmostrasActorContext(actor, store);
    const unit_id = actor?.role === "unidade" && unidade?.id
      ? String(unidade.id)
      : String(body?.unit_id || "").trim();
    const barcodes = Array.isArray(body?.barcodes)
      ? body.barcodes.map((b: any) => String(b || "").trim()).filter(Boolean)
      : [];
    const box_status = body?.box_status !== undefined && body?.box_status !== null ? String(body.box_status) : null;
    if (!unit_id) return c.json({ error: "unit_id obrigatório." }, 400);
    if (event_type !== "sent" && event_type !== "received") return c.json({ error: "event_type inválido." }, 400);
    if (barcodes.length === 0) return c.json({ error: "barcodes deve ser um array não vazio." }, 400);

    if (event_type === "sent") {
      const mSlug = matrizSlug || "default";
      const cfgRaw =
        (await store.get(coletaConfigKey(mSlug))) ||
        (await hubKv.get(coletaConfigPublicKey(mSlug))) ||
        (await hubKv.get(COLETA_CONFIG_PUBLIC_GLOBAL_KEY));
      const coletaConfig = normalizarConfiguracaoColetaServer(cfgRaw);
      const codigosInvalidos = barcodes.filter(
        (b: string) => b !== "__BOX__" && !isCodigoEtiquetaValidoServer(b, coletaConfig),
      );
      if (codigosInvalidos.length > 0) {
        return c.json(
          { error: formatarMensagemCodigoForaPadraoServer(codigosInvalidos, coletaConfig) },
          400,
        );
      }
    }

    const todayDate = now.slice(0, 10);
    if (send_date > todayDate) {
      return c.json({ error: "Não é permitido registrar envio de caixas ou amostras com data futura." }, 400);
    }

    const unidades = await listUnidades(store);
    const unidadeRegistro = unidades.find((u: any) => String(u?.id || "") === unit_id || String(u?.slug || "") === unit_id || String(u?.codigo || "") === unit_id) || null;
    const unit_name = unidadeRegistro ? String(unidadeRegistro?.nome || "") : null;

    const isUnidadeMatch = (evUnitId: any, evUnitName: any) => {
      const uIdStr = String(unit_id).toLowerCase().trim();
      const evUIdStr = String(evUnitId || "").toLowerCase().trim();
      const evUNameStr = String(evUnitName || "").toLowerCase().trim();
      if (evUIdStr && evUIdStr === uIdStr) return true;
      if (unidadeRegistro) {
        if (unidadeRegistro.id && evUIdStr === String(unidadeRegistro.id).toLowerCase()) return true;
        if (unidadeRegistro.slug && evUIdStr === String(unidadeRegistro.slug).toLowerCase()) return true;
        if (unidadeRegistro.codigo && evUIdStr === String(unidadeRegistro.codigo).toLowerCase()) return true;
        if (unidadeRegistro.nome && evUNameStr && evUNameStr === String(unidadeRegistro.nome).toLowerCase()) return true;
      }
      return false;
    };

    const isGestorOuAdmin = actor?.role === "gestor" || actor?.role === "admin";
    const podeMesmoDia = isGestorOuAdmin || Boolean(actorUser?.permissions?.canSendSameDayBox);
    if (!podeMesmoDia && event_type === "sent" && box_status && box_status.includes("ref:")) {
      const refMatch = box_status.match(/ref:([^|]+)/);
      if (refMatch && refMatch[1]) {
        const refDates = refMatch[1].split(",");
        for (const rd of refDates) {
          if (rd.trim() && rd.trim() >= todayDate) {
            return c.json({ error: "O seu usuário não possui permissão para enviar caixa referente ao mesmo dia. Selecione apenas dias anteriores." }, 403);
          }
        }
      }
    }

    const isAppend = Boolean(body?.is_append || body?.allow_append);

    if (event_type === "sent") {
      const existingEvents = await listAmostrasEvents(store);
      const jaEnviou = existingEvents.some((ev: any) => {
        if (!ev || ev.event_type !== "sent") return false;
        if (!isUnidadeMatch(ev.unit_id, ev.unit_name)) return false;
        const evSendDate = String(ev.send_date || "").trim();
        return evSendDate === send_date;
      });
      if (jaEnviou && !isAppend) {
        return c.json({ error: "Esta unidade já enviou o lote desta data. Não é permitido enviar mais de um lote por dia." }, 400);
      }

      if (box_status && box_status.includes("ref:")) {
        const refMatch = box_status.match(/ref:([^|]+)/);
        if (refMatch && refMatch[1]) {
          const refDates = refMatch[1].split(",").map((d) => d.trim()).filter(Boolean);
          const uniqueRefDates = new Set(refDates);
          if (uniqueRefDates.size !== refDates.length) {
            return c.json({ error: "Não é permitido enviar caixas com datas repetidas no mesmo lote." }, 400);
          }

          for (const ev of existingEvents) {
            if (!ev || ev.event_type !== "sent" || !ev.box_status) continue;
            const evTokens = String(ev.box_status).split("|").map((t) => t.trim());
            if (!evTokens.includes("sent")) continue;
            if (!isUnidadeMatch(ev.unit_id, ev.unit_name)) continue;
            // Quando é append no mesmo lote/data, permite manter as datas já pertencentes a este próprio lote
            if (isAppend && String(ev.send_date || "").trim() === send_date) continue;

            const evRefMatch = String(ev.box_status).match(/ref:([^|]+)/);
            if (evRefMatch && evRefMatch[1]) {
              const evRefDates = evRefMatch[1].split(",").map((d) => d.trim()).filter(Boolean);
              for (const rd of refDates) {
                if (evRefDates.includes(rd)) {
                  return c.json({ error: `O caixa referente à data ${rd} já foi enviado anteriormente por esta unidade.` }, 400);
                }
              }
            }
          }
        }
      }
    }

    let batch_id = String(body?.batch_id || "");
    if (!batch_id && isAppend) {
      const existingEvents = await listAmostrasEvents(store);
      const evComBatch = existingEvents.find((ev: any) =>
        ev?.event_type === "sent" &&
        isUnidadeMatch(ev.unit_id, ev.unit_name) &&
        String(ev.send_date || "").trim() === send_date &&
        ev.batch_id
      );
      batch_id = evComBatch?.batch_id || `lote_${unit_id}_${send_date}`;
    } else if (!batch_id) {
      batch_id = `lote_${unit_id}_${send_date}`;
    }

    let barcodesParaGravar = barcodes;
    if (isAppend) {
      const existingEvents = await listAmostrasEvents(store);
      const codigosJaEnviados = new Set(
        existingEvents
          .filter((ev: any) =>
            ev?.event_type === "sent" &&
            isUnidadeMatch(ev.unit_id, ev.unit_name) &&
            String(ev.send_date || "").trim() === send_date
          )
          .map((ev: any) => String(ev.barcode || "").trim())
      );
      const isAtualizacaoCaixa = Boolean(box_status && barcodes.includes("__BOX__"));
      barcodesParaGravar = barcodes.filter(
        (b: string) => (isAtualizacaoCaixa && b === "__BOX__") || !codigosJaEnviados.has(b)
      );
      if (barcodesParaGravar.length === 0) {
        return c.json({ error: "Todas as amostras informadas já constam como enviadas neste lote." }, 400);
      }
    }

    const user_name = actorUser?.nome ? String(actorUser.nome) : String(actor?.name || actorEmail);

    const out = [];
    for (const barcode of barcodesParaGravar) {
      const id = crypto.randomUUID();
      const event = {
        id,
        batch_id,
        unit_id,
        barcode,
        event_type,
        send_date,
        send_time,
        event_timestamp: now,
        user_id: actorEmail || null,
        unit_name,
        user_name,
        box_status: body?.box_status ?? null,
        send_temperature: body?.send_temperature ? String(body.send_temperature).trim() : null,
      };
      out.push(event);
      await store.set(amostrasEventKey(id), event);
    }

    return c.json(out);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.delete("/server/amostras/samples", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["gestor", "tecnico", "recepcao", "unidade"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const body = await c.req.json().catch(() => ({}));
    const { unidade } = await getAmostrasActorContext(actor, store);
    const unit_id = actor?.role === "unidade" && unidade?.id
      ? String(unidade.id)
      : String(body?.unit_id || "").trim();
    const barcode = String(body?.barcode || "").trim();
    const send_date = String(body?.send_date || "").trim();

    if (!unit_id) return c.json({ error: "unit_id obrigatório." }, 400);
    if (!barcode) return c.json({ error: "barcode obrigatório." }, 400);
    if (!send_date) return c.json({ error: "send_date obrigatório." }, 400);

    const events = await listAmostrasEvents(store);
    const matches = events.filter((event: any) => {
      const eventUnitId = String(event?.unit_id || "").trim();
      const eventBarcode = String(event?.barcode || "").trim();
      const ts = String(event?.event_timestamp || "").trim();
      const eventDay = String(event?.send_date || "").trim() || (ts ? ts.slice(0, 10) : "");
      return eventUnitId === unit_id && eventBarcode === barcode && eventDay === send_date;
    });

    if (!matches.length) return c.json({ deleted: 0 });

    await Promise.all(
      matches.map((event: any) => store.del(amostrasEventKey(String(event?.id || ""))))
    );

    return c.json({ deleted: matches.length });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

type FinanceiroCatalogos = {
  custo: string[];
  fonte_financeira: string[];
  unidade: string[];
  tipo: string[];
  forma_pagamento: string[];
};

type FinanceiroDespesa = {
  id: number;
  data_transacao?: string | null;
  custo?: string | null;
  fonte_financeira?: string | null;
  unidade?: string | null;
  tipo?: string | null;
  descricao?: string | null;
  valor?: number | null;
  competencia?: string | null;
  vencimento?: string | null;
  data_pagamento?: string | null;
  forma_pagamento?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type FinanceiroRegraImportacao = {
  id: string;
  palavra_chave: string;
  custo?: string | null;
  fonte_financeira?: string | null;
  unidade?: string | null;
  tipo?: string | null;
  forma_pagamento?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type FinanceiroIngestResult = {
  data_transacao?: string | null;
  custo?: string | null;
  fonte_financeira?: string | null;
  unidade?: string | null;
  tipo?: string | null;
  descricao?: string | null;
  valor?: number | null;
  competencia?: string | null;
  vencimento?: string | null;
  data_pagamento?: string | null;
  forma_pagamento?: string | null;
};

const emptyToNull = (value: unknown) => {
  const text = String(value || "").trim();
  return text || null;
};

const normalizeFinanceiroDate = (value: unknown) => {
  const text = String(value || "").trim();
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const br = text.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/);
  if (br) {
    const [, d, m, y] = br;
    const fullYear = y.length === 2 ? (parseInt(y, 10) > 60 ? `19${y}` : `20${y}`) : y;
    return `${fullYear}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  const isoMonth = text.match(/^(\d{4})-(\d{2})$/);
  if (isoMonth) return `${isoMonth[1]}-${isoMonth[2]}-01`;
  const brSemAno = text.match(/^(\d{1,2})[\/\-\.](\d{1,2})$/);
  if (brSemAno) {
    const [, d, m] = brSemAno;
    const currentYear = new Date().getFullYear();
    return `${currentYear}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  return null;
};

const normalizeFinanceiroCompetencia = (value: unknown, fallbackDate?: string | null) => {
  const text = String(value || "").trim();
  if (/^\d{4}-\d{2}$/.test(text)) return text;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text.slice(0, 7);
  const br = text.match(/^(\d{1,2})[\/\-](\d{4})$/);
  if (br) {
    const [, m, y] = br;
    return `${y}-${m.padStart(2, "0")}`;
  }
  const fallback = normalizeFinanceiroDate(fallbackDate);
  return fallback ? fallback.slice(0, 7) : null;
};

const parseFinanceiroNumber = (value: unknown) => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const text = String(value || "").trim();
  if (!text) return null;
  const normalized = text.includes(",") && text.includes(".")
    ? text.replace(/\./g, "").replace(",", ".")
    : text.replace(",", ".");
  const parsed = Number(normalized.replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
};

const normalizeFinanceiroFormaPagamento = (value: unknown) => {
  const text = String(value || "").trim();
  if (!text) return null;
  const normalized = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (normalized.includes("pix")) return "PIX";
  if (normalized.includes("boleto")) return "Boleto";
  if (normalized.includes("dinheiro")) return "Dinheiro";
  if (normalized.includes("transfer") || normalized.includes("ted") || normalized.includes("doc")) return "Transferencia";
  if (normalized.includes("debito")) return "Cartao de Debito";
  if (normalized.includes("credito")) return "Cartao de Credito";
  return text;
};

const financeNormalizeText = (value: unknown) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const extractFinanceiroSpecialFileName = (fileName?: string | null) => {
  if (!fileName) return { data: null, valor: null, descricao: null };
  const base = String(fileName).replace(/\.[^.]+$/, "").trim();
  const match =
    base.match(
      /^(?:.*?[_\s-])?(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?\s*[-–—]\s*(?:R\$\s*)?([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{1,2}|[0-9]+,[0-9]{1,2}|[0-9]+(?:\.[0-9]{2})?|\d+)(?:(?:\s*[-–—]\s*|\s+)([a-zA-ZÀ-ÿ].*?))?(?:\s*\([0-9a-zA-Z\s]+\))?$/i,
    ) ||
    base.match(
      /^(?:.*?[_\s-])?(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))\s*[-–—]\s*(?:R\$\s*)?([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{1,2}|[0-9]+,[0-9]{1,2}|[0-9]+(?:\.[0-9]{2})?|\d+)(?:(?:\s*[-–—]\s*|\s+)([a-zA-ZÀ-ÿ].*?))?(?:\s*\([0-9a-zA-Z\s]+\))?$/i,
    ) ||
    base.match(
      /^(?:.*?[_\s-])?(\d{1,2})\/(\d{1,2})()\s*[-–—]\s*(?:R\$\s*)?([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{1,2}|[0-9]+,[0-9]{1,2}|[0-9]+(?:\.[0-9]{2})?|\d+)(?:(?:\s*[-–—]\s*|\s+)([a-zA-ZÀ-ÿ].*?))?(?:\s*\([0-9a-zA-Z\s]+\))?$/i,
    );
  if (match) {
    const [, d, m, y, valStr, desc] = match;
    const currentYear = new Date().getFullYear();
    const fullYear = y ? (y.length === 2 ? (parseInt(y, 10) > 60 ? `19${y}` : `20${y}`) : y) : String(currentYear);
    const data = `${fullYear}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    const valor = parseFinanceiroNumber(valStr);
    return {
      data,
      valor,
      descricao: base,
    };
  }
  return { data: null, valor: null, descricao: base };
};

const extractFinanceiroLabeledDate = (text: string, labels: string[]) => {
  for (const label of labels) {
    const regex = new RegExp(`${label}[^\\d\\r\\n]{0,35}(?:\\r?\\n\\s*)?(\\d{1,2}[\\/\\-\\.]\\d{1,2}[\\/\\-\\.]\\d{2,4}|\\d{4}[\\/\\-\\.]\\d{1,2}[\\/\\-\\.]\\d{1,2})`, "i");
    const match = text.match(regex);
    if (match?.[1]) {
      const normalized = normalizeFinanceiroDate(match[1]);
      if (normalized) return normalized;
    }
  }
  return null;
};

const extractFinanceiroValue = (text: string) => {
  const labeled = text.match(
    /(?:valor\s*(?:da|de|do)?\s*transfer[eê]ncia|valor\s*transferido|valor\s*(?:da|de|do)?\s*pix|valor\s*(?:total)?\s*debitado|valor\s*(?:da|de|do)?\s*pagamento|valor\s*pago|valor\s*total|total\s*(?:a\s*pagar)?|valor\s*l[ií]quido|valor\s*(?:da|de|do)?\s*documento|valor\s*(?:da|de|do)?\s*ted|valor)[^\d\r\n]{0,35}(?:\r?\n\s*)?(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}|\d+\.\d{2})/i,
  );
  if (labeled?.[1]) {
    const val = parseFinanceiroNumber(labeled[1]);
    if (val !== null && val > 0) return val;
  }
  const matches = [...text.matchAll(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}|\d+\.\d{2})/gi)]
    .map((item) => parseFinanceiroNumber(item[1]))
    .filter((item): item is number => item != null && item > 0);
  if (matches.length === 0) return null;
  return matches.sort((a, b) => b - a)[0] ?? null;
};

const extractFinanceiroDescriptionFallback = (text: string, fileName?: string | null) => {
  if (fileName) {
    return String(fileName).replace(/\.[^.]+$/, "").trim();
  }
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const candidate = lines.find((line) => {
    const normalized = financeNormalizeText(line);
    if (normalized.length < 4) return false;
    if (/^\d[\d\s.,/-]*$/.test(line)) return false;
    if (
      /(comprovante|nota fiscal|recibo|pagamento efetuado|autenticacao|codigo de barras|linha digitavel|^data\b|^valor\b|^pagamento\b|^pix\b|^vencimento\b)/i.test(
        normalized,
      )
    ) {
      return false;
    }
    return true;
  });
  if (candidate) return candidate;
  return emptyToNull(String(fileName || "").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
};

const inferFinanceiroFromTextHeuristic = (text: string, fileName?: string | null): FinanceiroIngestResult => {
  const fromFile = extractFinanceiroSpecialFileName(fileName);
  const normalized = financeNormalizeText(text);
  const dataTransacao =
    extractFinanceiroLabeledDate(text, [
      "data da transferencia",
      "data transferencia",
      "data do debito",
      "data de debito",
      "data do pagamento",
      "data de pagamento",
      "data da operacao",
      "data operacao",
      "data da transacao",
      "data transacao",
      "data do pix",
      "data e hora",
      "liquidado em",
      "realizado em",
      "emissao",
      "data",
    ]) ||
    fromFile.data ||
    normalizeFinanceiroDate(text.match(/\b\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}\b/)?.[0] || "");
  const vencimento = extractFinanceiroLabeledDate(text, ["vencimento", "vence em", "data de vencimento"]);
  const dataPagamento = extractFinanceiroLabeledDate(text, ["pagamento", "data pagamento", "pago em"]) || dataTransacao;
  const formaPagamento = normalizeFinanceiroFormaPagamento(
    normalized.includes("pix")
      ? "PIX"
      : normalized.includes("boleto")
        ? "Boleto"
        : normalized.includes("dinheiro")
          ? "Dinheiro"
          : (normalized.includes("transfer") || normalized.includes("ted") || normalized.includes("doc"))
            ? "Transferencia"
            : normalized.includes("credito")
              ? "Cartao de Credito"
              : normalized.includes("debito")
                ? "Cartao de Debito"
                : "",
  );

  const valor = extractFinanceiroValue(text) || fromFile.valor;

  return {
    data_transacao: dataTransacao,
    valor,
    competencia: normalizeFinanceiroCompetencia("", dataTransacao || vencimento || dataPagamento || null),
    vencimento,
    data_pagamento: dataPagamento,
    forma_pagamento: formaPagamento,
    descricao: fileName ? String(fileName).replace(/\.[^.]+$/, "").trim() : (fromFile.descricao || extractFinanceiroDescriptionFallback(text, fileName)),
  };
};

const normalizeFinanceiroIngestResult = (input: any, fallback: FinanceiroIngestResult = {}, fileName?: string | null): FinanceiroIngestResult => {
  const dataTransacao = normalizeFinanceiroDate(input?.data_transacao || input?.dataTransacao || fallback.data_transacao);
  const vencimento = normalizeFinanceiroDate(input?.vencimento || fallback.vencimento);
  const dataPagamento = normalizeFinanceiroDate(input?.data_pagamento || input?.dataPagamento || fallback.data_pagamento);
  const fileCleanDesc = fileName ? String(fileName).replace(/\.[^.]+$/, "").trim() : null;
  return {
    data_transacao: dataTransacao,
    custo: emptyToNull(input?.custo ?? fallback.custo),
    fonte_financeira: emptyToNull(input?.fonte_financeira ?? input?.fonteFinanceira ?? fallback.fonte_financeira),
    unidade: emptyToNull(input?.unidade ?? fallback.unidade),
    tipo: emptyToNull(input?.tipo ?? fallback.tipo),
    descricao: fileCleanDesc || emptyToNull(input?.descricao ?? fallback.descricao),
    valor: parseFinanceiroNumber(input?.valor ?? fallback.valor),
    competencia: normalizeFinanceiroCompetencia(
      input?.competencia ?? fallback.competencia,
      dataTransacao || vencimento || dataPagamento || fallback.data_transacao || null,
    ),
    vencimento,
    data_pagamento: dataPagamento,
    forma_pagamento: normalizeFinanceiroFormaPagamento(input?.forma_pagamento ?? input?.formaPagamento ?? fallback.forma_pagamento),
  };
};

const hasUsefulFinanceiroIngestData = (input: FinanceiroIngestResult) =>
  Boolean(
    input.data_transacao ||
    input.descricao ||
    input.valor != null ||
    input.vencimento ||
    input.data_pagamento ||
    input.forma_pagamento ||
    input.tipo ||
    input.unidade ||
    input.custo ||
    input.fonte_financeira,
  );

const uint8ToBase64 = (bytes: Uint8Array) => {
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
};

const extractFinanceiroWithOpenAi = async (input: {
  texto?: string;
  imageBytes?: Uint8Array;
  mimeType?: string | null;
  fileName?: string | null;
}) => {
  const apiKey = getOpenAiApiKey();
  if (!apiKey) throw new Error("Configuração da API de IA não encontrada (OPENAI_API_KEY).");

  const model = getOpenAiModel();
  const prompt = [
    "Você é um extrator de despesas financeiras em português do Brasil.",
    "Extraia somente os campos que estiverem explícitos no conteúdo.",
    "Não invente categorias internas como custo, unidade ou tipo quando isso não aparecer claramente.",
    "Quando houver datas, normalize para YYYY-MM-DD.",
    "Quando houver competência mensal, normalize para YYYY-MM.",
    "Quando houver valor monetário, devolva número decimal sem símbolo de moeda.",
    "Para forma_pagamento, prefira: PIX, Boleto, Dinheiro, Cartao de Credito, Cartao de Debito, Transferencia.",
    "Retorne somente JSON válido neste formato:",
    '{"data_transacao":null,"competencia":null,"vencimento":null,"data_pagamento":null,"valor":null,"descricao":null,"tipo":null,"custo":null,"unidade":null,"fonte_financeira":null,"forma_pagamento":null}',
    input.fileName ? `Nome do arquivo: ${input.fileName}` : "",
  ].filter(Boolean).join("\n");

  const content = input.imageBytes
    ? [
      { type: "text", text: prompt },
      {
        type: "image_url",
        image_url: {
          url: `data:${input.mimeType || "image/png"};base64,${uint8ToBase64(input.imageBytes)}`,
        },
      },
    ]
    : `${prompt}\n\nConteúdo do documento:\n${String(input.texto || "").slice(0, 24000)}`;

  const res = await fetchWithTimeout("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: "Você extrai campos financeiros e responde somente JSON válido.",
        },
        {
          role: "user",
          content,
        },
      ],
    }),
  }, {
    timeoutMs: OPENAI_TIMEOUT_MS,
    label: "openai financeiro",
  });

  const payload = await parseJsonSafe<any>(res, {});
  if (!res.ok) {
    throw new Error(String(payload?.error?.message || payload?.error || `Falha na OpenAI (${res.status}).`));
  }

  const rawContent = String(payload?.choices?.[0]?.message?.content || "").trim();
  const parsed = extractJsonObject(rawContent);
  return normalizeFinanceiroIngestResult(
    parsed,
    inferFinanceiroFromTextHeuristic(input.texto || "", input.fileName),
    input.fileName,
  );
};

const extractFinanceiroWithGemini = async (input: {
  texto?: string;
  imageBytes?: Uint8Array;
  mimeType?: string | null;
  fileName?: string | null;
}) => {
  const prompt = [
    "Você é um extrator de dados de despesas financeiras em português do Brasil.",
    "Analise o comprovante, recibo, boleto ou texto e extraia os campos com a máxima fidelidade.",
    "Quando houver datas, normalize para o formato YYYY-MM-DD.",
    "Quando houver competência mensal, normalize para YYYY-MM.",
    "Quando houver valor monetário, devolva número decimal sem símbolo de moeda (ex: 1500.50).",
    "Para forma_pagamento, prefira: PIX, Boleto, Dinheiro, Cartao de Credito, Cartao de Debito, Transferencia.",
    "Retorne somente JSON válido neste formato:",
    '{"data_transacao":null,"competencia":null,"vencimento":null,"data_pagamento":null,"valor":null,"descricao":null,"tipo":null,"custo":null,"unidade":null,"fonte_financeira":null,"forma_pagamento":null}',
    input.fileName ? `Nome do arquivo original: ${input.fileName}` : "",
    input.texto ? `Conteúdo do documento:\n${String(input.texto).slice(0, 24000)}` : "",
  ].filter(Boolean).join("\n");

  const media = input.imageBytes
    ? {
      mimeType: input.mimeType || "image/png",
      dataBase64: uint8ToBase64(input.imageBytes),
    }
    : undefined;

  const res = await geminiGenerateContent(prompt, {
    model: 'gemini-2.0-flash',
    responseMimeType: "application/json",
    temperature: 0.1,
    maxOutputTokens: 600,
    media,
    timeoutMs: 12000,
  });

  const parsed = (res.parsedJson as any) || extractJsonObject(res.text);
  return normalizeFinanceiroIngestResult(
    parsed,
    inferFinanceiroFromTextHeuristic(input.texto || "", input.fileName),
    input.fileName,
  );
};

const FINANCEIRO_TEMPLATE: FinanceiroCatalogos = {
  custo: [],
  fonte_financeira: [],
  unidade: [],
  tipo: [],
  forma_pagamento: [],
};

const financeiroMetaKey = () => "financeiro:meta";
const financeiroCatalogosKey = () => "financeiro:catalogos";
const financeiroExpenseKey = (id: number) => `financeiro:expense:${id}`;
const financeiroRegraImportacaoKey = (id: string) => `financeiro:import_rule:${id}`;
const generateFinanceiroExpenseId = async (store: KvStore, meta: any) => {
  const base = Math.max(Number(meta?.nextId || 1), Date.now() * 1000);
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const random = crypto.getRandomValues(new Uint32Array(1))[0] % 1000;
    const id = base + random + attempt;
    const existing = await store.get(financeiroExpenseKey(id));
    if (!existing) return id;
  }
  return Date.now() * 1000 + Math.floor(Math.random() * 1000);
};
const getFinanceiroLegacyBase = () =>
  String(
    Deno.env.get("FINANCEIRO_LEGACY_API_BASE") ||
    Deno.env.get("CIRCLELABS_FINANCEIRO_LEGACY_API_BASE") ||
    "https://controle-despesas-pi.vercel.app/api",
  ).replace(/\/+$/, "");

const loadFinanceiroDespesas = async (store: KvStore): Promise<FinanceiroDespesa[]> => {
  const entries = await store.getByPrefix("financeiro:expense:");
  return entries
    .map((e: any) => {
      try {
        return typeof e === "string" ? JSON.parse(e) : e;
      } catch {
        return e;
      }
    })
    .filter(Boolean)
    .sort((a: FinanceiroDespesa, b: FinanceiroDespesa) => Number(b?.id || 0) - Number(a?.id || 0));
};

const loadFinanceiroRegrasImportacao = async (store: KvStore): Promise<FinanceiroRegraImportacao[]> => {
  const entries = await store.getByPrefix("financeiro:import_rule:");
  return entries
    .map((entry: any) => {
      try {
        return typeof entry === "string" ? JSON.parse(entry) : entry;
      } catch {
        return entry;
      }
    })
    .filter(Boolean)
    .sort((a: FinanceiroRegraImportacao, b: FinanceiroRegraImportacao) =>
      String(a?.palavra_chave || "").localeCompare(String(b?.palavra_chave || ""), "pt-BR"),
    );
};

const UNIDADES_OFICIAIS_LISTA = [
  "Brejinho",
  "Cacimba de Areia",
  "Catingueira",
  "Conceição",
  "Condado",
  "DETRAN",
  "Jatobá",
  "Matriz",
  "PM Areia de Baraúna",
  "PM Brejinho",
  "PM Salgadinho",
  "Rodoshoping",
  "S. José de Espinharas",
  "S. José do Sabugi",
  "Santa Terezinha",
  "São José do Egito",
  "Serra Negra",
  "Teixeira",
  "Tuparetama",
  "Vista Serrana",
];

const normalizarUnidadeOficialServer = (nomeRaw?: string | null, descRaw?: string | null): string => {
  const raw = String(nomeRaw || "").trim();
  const desc = String(descRaw || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const norm = raw.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^(unidade|posto|laboratorio)\s+/g, "");

  if (!norm && !desc) return "Matriz";
  if (norm.includes("cacimba")) return "Cacimba de Areia";
  if (norm.includes("catingueira")) return "Catingueira";
  if (norm.includes("conceicao")) return "Conceição";
  if (norm.includes("condado")) return "Condado";
  if (norm.includes("detran")) return "DETRAN";
  if (norm.includes("jatob")) return "Jatobá";
  if (norm.includes("rodo") || norm.includes("shopping")) return "Rodoshoping";
  if (norm.includes("salgadinho")) return "PM Salgadinho";
  if (norm.includes("espinharas")) return "S. José de Espinharas";
  if (norm.includes("sabugi")) return "S. José do Sabugi";
  if (norm.includes("egito")) return "São José do Egito";
  if (norm.includes("terezinha") || norm.includes("teresinha")) return "Santa Terezinha";
  if (norm.includes("serra negra") || norm.includes("serranegra")) return "Serra Negra";
  if (norm.includes("vista serrana") || norm.includes("vistaserrana") || (norm.includes("vista") && norm.includes("serrana")))
    return "Vista Serrana";
  if (norm.includes("pm brejinho")) return "PM Brejinho";
  if (norm.includes("brejinho")) return "Brejinho";
  if (norm.includes("barauna") || norm.includes("areia")) return "PM Areia de Baraúna";
  if (norm.includes("teixeira") || norm.includes("desterro")) return "Teixeira";
  if (norm.includes("tuparetama")) return "Tuparetama";
  if (norm.includes("gertrudes")) return "Matriz";
  if (
    norm.includes("matriz") ||
    norm.includes("patos") ||
    norm.includes("nferreira") ||
    norm.includes("multipel") ||
    norm.includes("casa")
  ) {
    return "Matriz";
  }

  if (desc) {
    if (desc.includes("cacimba")) return "Cacimba de Areia";
    if (desc.includes("catingueira")) return "Catingueira";
    if (desc.includes("conceicao")) return "Conceição";
    if (desc.includes("condado")) return "Condado";
    if (desc.includes("detran")) return "DETRAN";
    if (desc.includes("jatoba")) return "Jatobá";
    if (desc.includes("rodo")) return "Rodoshoping";
    if (desc.includes("espinharas")) return "S. José de Espinharas";
    if (desc.includes("sabugi")) return "S. José do Sabugi";
    if (desc.includes("egito")) return "São José do Egito";
    if (desc.includes("teixeira")) return "Teixeira";
    if (desc.includes("terezinha")) return "Santa Terezinha";
    if (desc.includes("brejinho")) return "Brejinho";
    if (desc.includes("tuparetama")) return "Tuparetama";
  }

  const match = UNIDADES_OFICIAIS_LISTA.find(
    (u) => u.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") === norm,
  );
  return match || "Matriz";
};

const sortUniqueStrings = (values: (string | null | undefined)[]) =>
  Array.from(new Set(values.map((v) => String(v || "").trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b));

const mergeFinanceiroCatalogos = (base: FinanceiroCatalogos, extras?: Partial<FinanceiroCatalogos>): FinanceiroCatalogos => ({
  custo: sortUniqueStrings([...(base?.custo || []), ...((extras?.custo || []) as string[])]),
  fonte_financeira: sortUniqueStrings([...(base?.fonte_financeira || []), ...((extras?.fonte_financeira || []) as string[])]),
  unidade: UNIDADES_OFICIAIS_LISTA,
  tipo: sortUniqueStrings([...(base?.tipo || []), ...((extras?.tipo || []) as string[])]),
  forma_pagamento: sortUniqueStrings([...(base?.forma_pagamento || []), ...((extras?.forma_pagamento || []) as string[])]),
});

const fetchLegacyFinanceiroCatalogos = async (): Promise<FinanceiroCatalogos> => {
  try {
    const res = await fetchWithTimeout(`${getFinanceiroLegacyBase()}/catalogs`, undefined, {
      timeoutMs: LEGACY_API_TIMEOUT_MS,
      label: "catálogos financeiros legados",
    });
    if (!res.ok) return FINANCEIRO_TEMPLATE;
    const data = await parseJsonSafe(res, {});
    return mergeFinanceiroCatalogos(FINANCEIRO_TEMPLATE, data || {});
  } catch {
    return FINANCEIRO_TEMPLATE;
  }
};

const fetchLegacyFinanceiroDespesas = async (): Promise<FinanceiroDespesa[]> => {
  try {
    const res = await fetchWithTimeout(`${getFinanceiroLegacyBase()}/expenses`, undefined, {
      timeoutMs: LEGACY_API_TIMEOUT_MS,
      label: "despesas financeiras legadas",
    });
    if (!res.ok) return [];
    const data = await parseJsonSafe(res, []);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
};

const ensureFinanceiroInitialized = async (store: KvStore, actor: any) => {
  const meta = await store.get(financeiroMetaKey());
  if (meta?.initialized) return meta;

  const actorEmail = normalizeEmail(String(actor?.email || ""));
  const actorUser = actorEmail ? await hubKv.get(emailKey(actorEmail)) : null;
  const isBase2908 = String(actorUser?.matrizCodigo || "").trim() === "2908";

  const templateCatalogos = await fetchLegacyFinanceiroCatalogos();
  let despesas: FinanceiroDespesa[] = [];
  if (isBase2908) {
    despesas = await fetchLegacyFinanceiroDespesas();
  }

  const mergedCatalogos = mergeFinanceiroCatalogos(templateCatalogos, {
    custo: despesas.map((d) => d?.custo || ""),
    fonte_financeira: despesas.map((d) => d?.fonte_financeira || ""),
    unidade: despesas.map((d) => d?.unidade || ""),
    tipo: despesas.map((d) => d?.tipo || ""),
    forma_pagamento: despesas.map((d) => d?.forma_pagamento || ""),
  });

  await store.set(financeiroCatalogosKey(), mergedCatalogos);
  for (const raw of despesas) {
    const id = Number(raw?.id || 0);
    if (!id) continue;
    await store.set(financeiroExpenseKey(id), {
      ...raw,
      id,
      valor: raw?.valor == null ? null : Number(raw.valor),
      created_at: raw?.created_at || new Date().toISOString(),
      updated_at: raw?.updated_at || raw?.created_at || new Date().toISOString(),
    });
  }

  const nextId = despesas.reduce((max, item) => Math.max(max, Number(item?.id || 0)), 0) + 1;
  const nextMeta = {
    initialized: true,
    initializedAt: new Date().toISOString(),
    importedLegacyBase: isBase2908,
    nextId,
  };
  await store.set(financeiroMetaKey(), nextMeta);
  return nextMeta;
};

const loadFinanceiroCatalogos = async (store: KvStore, actor: any): Promise<FinanceiroCatalogos> => {
  await ensureFinanceiroInitialized(store, actor);
  const saved = (await store.get(financeiroCatalogosKey())) || FINANCEIRO_TEMPLATE;
  return {
    ...mergeFinanceiroCatalogos(saved),
    unidade: UNIDADES_OFICIAIS_LISTA,
  };
};

const saveFinanceiroCatalogos = async (store: KvStore, actor: any, patch: Partial<FinanceiroCatalogos>) => {
  const current = await loadFinanceiroCatalogos(store, actor);
  const patchClean = { ...patch };
  delete patchClean.unidade;
  const merged = mergeFinanceiroCatalogos(current, patchClean);
  merged.unidade = UNIDADES_OFICIAIS_LISTA;
  await store.set(financeiroCatalogosKey(), merged);
  return merged;
};

const replaceFinanceiroCatalogos = async (store: KvStore, actor: any, payload: Partial<FinanceiroCatalogos>) => {
  await ensureFinanceiroInitialized(store, actor);
  const normalized: FinanceiroCatalogos = {
    custo: sortUniqueStrings(payload?.custo || []),
    fonte_financeira: sortUniqueStrings(payload?.fonte_financeira || []),
    unidade: UNIDADES_OFICIAIS_LISTA,
    tipo: sortUniqueStrings(payload?.tipo || []),
    forma_pagamento: sortUniqueStrings(payload?.forma_pagamento || []),
  };
  await store.set(financeiroCatalogosKey(), normalized);
  return normalized;
};

const normalizeFinanceiroRegraImportacao = (body: any) => {
  const palavra_chave = String(body?.palavra_chave || "").trim();
  if (!palavra_chave) return { ok: false as const, error: "Informe a palavra-chave da regra." };
  return {
    ok: true as const,
    value: {
      palavra_chave,
      custo: String(body?.custo || "").trim() || null,
      fonte_financeira: String(body?.fonte_financeira || "").trim() || null,
      unidade: String(body?.unidade || "").trim() || null,
      tipo: String(body?.tipo || "").trim() || null,
      forma_pagamento: String(body?.forma_pagamento || "").trim() || null,
    },
  };
};

const proxyFinanceiroIngest = async (path: string, req: Request) => {
  const headers = new Headers();
  const contentType = req.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const bodyBuffer = await req.arrayBuffer();
  const bodyBytes = bodyBuffer.byteLength;
  if (bodyBytes > FINANCEIRO_PROXY_MAX_BYTES) {
    throw new Error("Payload excede o limite permitido para ingestão financeira.");
  }
  const body = bodyBytes > 0 ? new Uint8Array(bodyBuffer) : undefined;
  const res = await fetchWithTimeout(`${getFinanceiroLegacyBase()}${path}`, {
    method: "POST",
    headers,
    body,
  }, {
    timeoutMs: FINANCEIRO_PROXY_TIMEOUT_MS,
    label: "proxy financeiro legado",
  });
  const text = await readTextSafe(res);
  if (!res.ok && /FUNCTION_INVOCATION_FAILED|A server error has occurred/i.test(text || "")) {
    if (path === "/ingest/pdf") {
      return {
        ok: false,
        status: 503,
        text:
          "O serviço de leitura automática de PDF está temporariamente indisponível. Tente novamente em instantes ou use a análise por texto/imagem.",
      };
    }
    if (path === "/ingest/image") {
      return {
        ok: false,
        status: 503,
        text:
          "O serviço de leitura automática de imagem está temporariamente indisponível. Tente novamente em instantes ou use a análise por texto.",
      };
    }
  }
  return { ok: res.ok, status: res.status, text };
};

app.get("/server/financeiro/catalogs", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "read"))) return deny(c, "financeiro_read_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const catalogos = await loadFinanceiroCatalogos(store, actor);
    return c.json(catalogos);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.put("/server/financeiro/catalogs", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "write"))) return deny(c, "financeiro_write_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const body = await c.req.json();
    const catalogos = await replaceFinanceiroCatalogos(store, actor, body || {});
    return c.json(catalogos);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/financeiro/catalogs/rename", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "write"))) return deny(c, "financeiro_write_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    await ensureFinanceiroInitialized(store, actor);
    const body = await c.req.json();
    const key = String(body?.key || "").trim() as "tipo" | "custo" | "fonte_financeira" | "forma_pagamento" | "unidade";
    const oldValue = String(body?.oldValue || "").trim();
    const newValue = String(body?.newValue || "").trim();

    if (!key || !["tipo", "custo", "fonte_financeira", "forma_pagamento", "unidade"].includes(key)) {
      return c.json({ error: "Campo de catálogo inválido." }, 400);
    }
    if (!oldValue || !newValue) {
      return c.json({ error: "Valores antigo e novo são obrigatórios." }, 400);
    }

    const normCompare = (str?: string | null) =>
      String(str || "")
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");

    const oldNorm = normCompare(oldValue);

    // 1. Atualizar despesas que possuem o valor antigo
    const despesas = await loadFinanceiroDespesas(store);
    const despesasParaAtualizar = despesas.filter((d: any) => {
      return normCompare(d?.[key]) === oldNorm;
    });

    if (despesasParaAtualizar.length > 0) {
      const now = new Date().toISOString();
      const keysToUpdate: string[] = [];
      const valuesToUpdate: any[] = [];
      for (const d of despesasParaAtualizar) {
        d[key] = key === "unidade" ? normalizarUnidadeOficialServer(newValue, d.descricao) : newValue;
        d.updated_at = now;
        keysToUpdate.push(financeiroExpenseKey(d.id));
        valuesToUpdate.push(d);
      }
      const BATCH_SIZE = 100;
      for (let i = 0; i < keysToUpdate.length; i += BATCH_SIZE) {
        await store.mset(
          keysToUpdate.slice(i, i + BATCH_SIZE),
          valuesToUpdate.slice(i, i + BATCH_SIZE),
        );
      }
    }

    // 2. Atualizar regras de importação que referenciam o valor antigo
    const regras = await loadFinanceiroRegrasImportacao(store);
    let regrasAtualizadas = 0;
    for (const r of regras) {
      if (normCompare((r as any)?.[key]) === oldNorm) {
        (r as any)[key] = key === "unidade" ? normalizarUnidadeOficialServer(newValue) : newValue;
        (r as any).updated_at = new Date().toISOString();
        await store.set(financeiroRegraImportacaoKey(r.id), r);
        regrasAtualizadas++;
      }
    }

    // 3. Atualizar o catálogo
    const currentCatalogos = await loadFinanceiroCatalogos(store, actor);
    if (key !== "unidade") {
      const currentList = currentCatalogos[key] || [];
      const updatedList = currentList.map((item) => {
        return normCompare(item) === oldNorm ? newValue : item;
      });
      currentCatalogos[key] = sortUniqueStrings(updatedList);
      await store.set(financeiroCatalogosKey(), currentCatalogos);
    }

    return c.json({
      ok: true,
      despesasAtualizadas: despesasParaAtualizar.length,
      regrasAtualizadas,
      catalogos: currentCatalogos,
    });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/financeiro/expenses", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "read"))) return deny(c, "financeiro_read_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    await ensureFinanceiroInitialized(store, actor);
    const query = String(c.req.query("descricao") || "").trim().toLowerCase();
    const items = (await loadFinanceiroDespesas(store)).filter((item) =>
      !query || String(item?.descricao || "").toLowerCase().includes(query),
    );
    return c.json(items);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/financeiro/expenses", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "write"))) return deny(c, "financeiro_write_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const meta = await ensureFinanceiroInitialized(store, actor);
    const body = await c.req.json();
    const normalized = validateAndNormalizeFinanceiroExpense(body);
    if (!normalized.ok) return c.json({ error: normalized.error }, 400);
    const id = await generateFinanceiroExpenseId(store, meta);
    const now = new Date().toISOString();
    const payload: FinanceiroDespesa = {
      id,
      data_transacao: normalized.value.data_transacao ?? null,
      custo: normalized.value.custo ?? null,
      fonte_financeira: normalized.value.fonte_financeira ?? null,
      unidade: normalized.value.unidade
        ? normalizarUnidadeOficialServer(normalized.value.unidade, normalized.value.descricao)
        : null,
      tipo: normalized.value.tipo ?? null,
      descricao: normalized.value.descricao ?? null,
      valor: normalized.value.valor ?? null,
      competencia: normalized.value.competencia ?? null,
      vencimento: normalized.value.vencimento ?? null,
      data_pagamento: normalized.value.data_pagamento ?? null,
      forma_pagamento: normalized.value.forma_pagamento ?? null,
      created_at: now,
      updated_at: now,
    };
    await store.set(financeiroExpenseKey(id), payload);
    await store.set(financeiroMetaKey(), {
      ...meta,
      initialized: true,
      nextId: Math.max(Number(meta?.nextId || 1), id + 1),
    });
    await saveFinanceiroCatalogos(store, actor, {
      custo: [payload.custo || ""],
      fonte_financeira: [payload.fonte_financeira || ""],
      unidade: [payload.unidade || ""],
      tipo: [payload.tipo || ""],
      forma_pagamento: [payload.forma_pagamento || ""],
    });
    return c.json({ id }, 201);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.delete("/server/financeiro/expenses/:id", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "delete"))) return deny(c, "financeiro_delete_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const id = Number(c.req.param("id"));
    if (!id) return c.json({ error: "ID inválido." }, 400);
    await store.del(financeiroExpenseKey(id));
    return c.json({ deleted: 1 });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.put("/server/financeiro/expenses/:id", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "write"))) return deny(c, "financeiro_write_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const id = Number(c.req.param("id"));
    if (!id) return c.json({ error: "ID inválido." }, 400);
    const current = await store.get(financeiroExpenseKey(id));
    if (!current) return c.json({ error: "Despesa não encontrada." }, 404);
    const body = await c.req.json();
    const normalized = validateAndNormalizeFinanceiroExpense(body, { partial: true });
    if (!normalized.ok) return c.json({ error: normalized.error }, 400);
    const next: FinanceiroDespesa = {
      ...current,
      ...normalized.value,
      id,
      unidade: normalized.value.unidade
        ? normalizarUnidadeOficialServer(normalized.value.unidade, normalized.value.descricao || current?.descricao)
        : current?.unidade ?? null,
      valor: normalized.value.valor == null ? current?.valor ?? null : normalized.value.valor,
      updated_at: new Date().toISOString(),
    };
    await store.set(financeiroExpenseKey(id), next);
    await saveFinanceiroCatalogos(store, actor, {
      custo: [next.custo || ""],
      fonte_financeira: [next.fonte_financeira || ""],
      unidade: [next.unidade || ""],
      tipo: [next.tipo || ""],
      forma_pagamento: [next.forma_pagamento || ""],
    });
    return c.json({ updated: 1 });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/financeiro/import-rules", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "read"))) return deny(c, "financeiro_read_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    await ensureFinanceiroInitialized(store, actor);
    const regras = await loadFinanceiroRegrasImportacao(store);
    return c.json(regras);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/financeiro/import-rules", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "write"))) return deny(c, "financeiro_write_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    await ensureFinanceiroInitialized(store, actor);
    const body = await c.req.json();
    const normalized = normalizeFinanceiroRegraImportacao(body);
    if (!normalized.ok) return c.json({ error: normalized.error }, 400);
    const now = new Date().toISOString();
    const regra: FinanceiroRegraImportacao = {
      id: crypto.randomUUID(),
      ...normalized.value,
      created_at: now,
      updated_at: now,
    };
    await store.set(financeiroRegraImportacaoKey(regra.id), regra);
    return c.json(regra, 201);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.put("/server/financeiro/import-rules/:id", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "write"))) return deny(c, "financeiro_write_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const id = String(c.req.param("id") || "").trim();
    if (!id) return c.json({ error: "ID inválido." }, 400);
    const current = await store.get(financeiroRegraImportacaoKey(id));
    if (!current) return c.json({ error: "Regra não encontrada." }, 404);
    const body = await c.req.json();
    const normalized = normalizeFinanceiroRegraImportacao(body);
    if (!normalized.ok) return c.json({ error: normalized.error }, 400);
    const regra: FinanceiroRegraImportacao = {
      ...current,
      ...normalized.value,
      id,
      updated_at: new Date().toISOString(),
    };
    await store.set(financeiroRegraImportacaoKey(id), regra);
    return c.json(regra);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.delete("/server/financeiro/import-rules/:id", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "delete"))) return deny(c, "financeiro_delete_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const id = String(c.req.param("id") || "").trim();
    if (!id) return c.json({ error: "ID inválido." }, 400);
    await store.del(financeiroRegraImportacaoKey(id));
    return c.json({ deleted: 1 });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/financeiro/ingest/text", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "write"))) return deny(c, "financeiro_write_not_allowed");
  try {
    const body = await c.req.json().catch(() => ({}));
    const texto = String(body?.texto || "").trim();
    if (!texto) return c.json({ error: "Informe um texto para análise." }, 400);
    const fallback = inferFinanceiroFromTextHeuristic(texto, String(body?.nome_arquivo || ""));
    let result = fallback;
    try {
      if (getGeminiApiKey()) {
        result = await extractFinanceiroWithGemini({
          texto,
          fileName: String(body?.nome_arquivo || ""),
        });
      } else if (getOpenAiApiKey()) {
        result = await extractFinanceiroWithOpenAi({
          texto,
          fileName: String(body?.nome_arquivo || ""),
        });
      }
    } catch (error) {
      if (!hasUsefulFinanceiroIngestData(fallback)) throw error;
    }
    if (!hasUsefulFinanceiroIngestData(result)) {
      return c.json({ error: "Não foi possível extrair dados utilizáveis do texto informado." }, 422);
    }
    if (body?.nome_arquivo) {
      result.descricao = String(body.nome_arquivo).replace(/\.[^.]+$/, "").trim();
    }
    return c.json(result);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/financeiro/ingest/pdf", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "write"))) return deny(c, "financeiro_write_not_allowed");
  try {
    return c.json(
      {
        error:
          "A leitura de PDF agora é feita internamente no aplicativo. Atualize a página e envie o PDF novamente.",
      },
      409,
    );
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/financeiro/ingest/image", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "write"))) return deny(c, "financeiro_write_not_allowed");
  try {
    if (!getGeminiApiKey() && !getOpenAiApiKey()) {
      return c.json(
        {
          error:
            "A leitura de imagem do serviço interno precisa da GEMINI_API_KEY ou OPENAI_API_KEY configurada no projeto Supabase.",
        },
        503,
      );
    }
    const formData = await c.req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return c.json({ error: "Envie uma imagem válida para análise." }, 400);
    }
    if (!String(file.type || "").startsWith("image/")) {
      return c.json({ error: "O arquivo enviado não é uma imagem suportada." }, 400);
    }
    const buffer = new Uint8Array(await file.arrayBuffer());
    const maxBytes = 8 * 1024 * 1024;
    if (buffer.byteLength > maxBytes) {
      return c.json({ error: "A imagem excede o limite de 8 MB para análise." }, 400);
    }

    let result: FinanceiroIngestResult;
    if (getGeminiApiKey()) {
      result = await extractFinanceiroWithGemini({
        imageBytes: buffer,
        mimeType: file.type,
        fileName: file.name,
      });
    } else {
      result = await extractFinanceiroWithOpenAi({
        imageBytes: buffer,
        mimeType: file.type,
        fileName: file.name,
      });
    }

    if (!hasUsefulFinanceiroIngestData(result)) {
      return c.json({ error: "Não foi possível extrair dados utilizáveis da imagem enviada." }, 422);
    }
    result.descricao = file.name.replace(/\.[^.]+$/, "").trim();
    return c.json(result);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

// ==================== FINANCEIRO: CAIXAS DIÁRIOS & EXCLUSÕES ====================
const financeiroCaixaDiarioKey = (id: string) => `financeiro:caixa_diario:${id}`;
const financeiroCaixasExcluidosKey = () => `financeiro:caixas_excluidos`;

app.get("/server/financeiro/caixas-diarios", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "read"))) return deny(c, "financeiro_read_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const entries = await store.getByPrefix("financeiro:caixa_diario:");
    const itemsRaw = entries
      .map((e: any) => {
        try {
          return typeof e === "string" ? JSON.parse(e) : e;
        } catch {
          return e;
        }
      })
      .filter(Boolean);

    const vistos = new Map<string, any>();
    for (const item of itemsRaw) {
      if (item && item.id) {
        vistos.set(item.id, item);
      }
    }

    // Deduplica também por chave de negócio (mesma origemPendenteId ou mesma unidade + data + responsável)
    const porNegocio = new Map<string, any>();
    for (const item of vistos.values()) {
      const chaveNegocio = item.origemPendenteId
        ? `origem:${item.origemPendenteId}`
        : `cx:${String(item.unidadeNome || '').trim().toLowerCase()}:${String(item.dataCaixa || '').trim()}:${String(item.responsavel || '').trim().toLowerCase()}`;
      const anterior = porNegocio.get(chaveNegocio);
      if (!anterior) {
        porNegocio.set(chaveNegocio, item);
      } else {
        const dAnt = String(anterior.updated_at || anterior.created_at || '');
        const dItem = String(item.updated_at || item.created_at || '');
        if (dItem >= dAnt) {
          porNegocio.set(chaveNegocio, item);
        }
      }
    }

    const items = Array.from(porNegocio.values()).sort((a: any, b: any) =>
      String(b.dataCaixa || b.created_at || "").localeCompare(String(a.dataCaixa || a.created_at || ""))
    );

    const excluidosRaw = await store.get(financeiroCaixasExcluidosKey());
    const excluidos = Array.isArray(excluidosRaw) ? excluidosRaw : [];

    return c.json({ items, excluidos });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/financeiro/caixas-diarios", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "write"))) return deny(c, "financeiro_write_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const body = await c.req.json();
    const now = new Date().toISOString();
    const unidadeNome = String(body.unidadeNome || "Matriz").trim();
    const dataCaixa = String(body.dataCaixa || now.slice(0, 10)).trim();

    let id = String(body.id || `cx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);

    let parsedExisting: any = null;
    let existingRaw = await store.get(financeiroCaixaDiarioKey(id));
    if (existingRaw) {
      try {
        parsedExisting = typeof existingRaw === "string" ? JSON.parse(existingRaw) : existingRaw;
      } catch { }
    }

    // Se for inserção com ID gerado automaticamente, checa se já existe registro com mesma origemPendenteId ou mesma unidade+data+responsavel
    if (!parsedExisting && (!body.id || String(body.id).startsWith("cx-"))) {
      const responsavelAlvo = String(body.responsavel || "Operador").trim().toLowerCase();
      const todosEntries = await store.getByPrefix("financeiro:caixa_diario:");
      for (const ent of todosEntries) {
        try {
          const item = typeof ent === "string" ? JSON.parse(ent) : ent;
          if (!item) continue;
          const matchOrigem = body.origemPendenteId && item.origemPendenteId && String(item.origemPendenteId).trim() === String(body.origemPendenteId).trim();
          const matchUnidadeDataResp =
            String(item.unidadeNome || "").trim().toLowerCase() === unidadeNome.toLowerCase() &&
            String(item.dataCaixa || "").trim() === dataCaixa &&
            String(item.responsavel || "").trim().toLowerCase() === responsavelAlvo;
          if (matchOrigem || matchUnidadeDataResp) {
            id = item.id;
            parsedExisting = item;
            break;
          }
        } catch { }
      }
    }

    const payload = {
      id,
      unidadeNome,
      unidadeSlug: body.unidadeSlug ? String(body.unidadeSlug).trim() : parsedExisting?.unidadeSlug,
      dataCaixa,
      dataRecebimento: String(body.dataRecebimento || now.slice(0, 10)).trim(),
      valorDinheiro: Number(body.valorDinheiro) || 0,
      valorPix: Number(body.valorPix) || 0,
      valorDebito: Number(body.valorDebito) || 0,
      valorCredito: Number(body.valorCredito) || 0,
      valorEnvioCaixa: Number(body.valorEnvioCaixa) || 0,
      valorSaida: Number(body.valorSaida) || 0,
      valorOutros: Number(body.valorOutros) || 0,
      valorTotal: Number(body.valorTotal) || 0,
      status: body.status === "pendente" || body.status === "divergente" ? body.status : "conferido",
      responsavel: String(body.responsavel || "Operador").trim(),
      observacoes: body.observacoes ? String(body.observacoes).trim() : undefined,
      origemPendenteId: body.origemPendenteId ? String(body.origemPendenteId).trim() : parsedExisting?.origemPendenteId,
      created_at: parsedExisting?.created_at || body.created_at || now,
      updated_at: now,
    };

    await store.set(financeiroCaixaDiarioKey(id), payload);
    return c.json(payload, 201);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.delete("/server/financeiro/caixas-diarios/:id", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "delete"))) return deny(c, "financeiro_delete_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const id = String(c.req.param("id"));
    if (!id) return c.json({ error: "ID inválido." }, 400);

    const qUnidadeNome = String(c.req.query("unidadeNome") || "").trim();
    const qDataCaixa = String(c.req.query("dataCaixa") || "").trim();

    const existing = await store.get(financeiroCaixaDiarioKey(id));
    await store.del(financeiroCaixaDiarioKey(id));

    const finalUnidadeNome = existing?.unidadeNome || qUnidadeNome;
    const finalDataCaixa = existing?.dataCaixa || qDataCaixa;

    const excluidosRaw = await store.get(financeiroCaixasExcluidosKey());
    const excluidos = Array.isArray(excluidosRaw) ? excluidosRaw : [];

    if (finalUnidadeNome && finalDataCaixa) {
      const itemExclusao = {
        id,
        unidadeNome: finalUnidadeNome,
        dataCaixa: finalDataCaixa,
        deletedAt: new Date().toISOString(),
      };
      if (
        !excluidos.some(
          (e: any) =>
            e.id === id ||
            (String(e.unidadeNome || "").toLowerCase() === finalUnidadeNome.toLowerCase() &&
              String(e.dataCaixa || "") === finalDataCaixa)
        )
      ) {
        excluidos.push(itemExclusao);
        await store.set(financeiroCaixasExcluidosKey(), excluidos);
      }
    }

    return c.json({ deleted: true, id, excluidos });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/financeiro/caixas-excluidos", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "delete"))) return deny(c, "financeiro_delete_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const body = await c.req.json().catch(() => ({}));
    const excluidosRaw = await store.get(financeiroCaixasExcluidosKey());
    const excluidos = Array.isArray(excluidosRaw) ? excluidosRaw : [];

    const rawList = Array.isArray(body) ? body : (Array.isArray(body?.items) ? body.items : [body]);
    const now = new Date().toISOString();

    for (const raw of rawList) {
      if (!raw) continue;
      const id = String(raw.id || `ex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
      const unidadeNome = String(raw.unidadeNome || "").trim();
      const dataCaixa = String(raw.dataCaixa || "").trim();
      if (unidadeNome && dataCaixa) {
        if (
          !excluidos.some(
            (e: any) =>
              e.id === id ||
              (String(e.unidadeNome || "").toLowerCase() === unidadeNome.toLowerCase() &&
                String(e.dataCaixa || "") === dataCaixa)
          )
        ) {
          excluidos.push({ id, unidadeNome, dataCaixa, deletedAt: now });
        }
      }
    }

    await store.set(financeiroCaixasExcluidosKey(), excluidos);
    return c.json({ excluidos });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

// ==================== FINANCEIRO: DASHBOARD EXECUTIVO CONFIG & PROJETOS ROI ====================
const financeiroDashboardConfigKey = () => `financeiro:dashboard_executivo_config`;
const financeiroProjetosRoiKey = () => `financeiro:dashboard_projetos_roi`;

app.get("/server/financeiro/dashboard-config", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "read"))) return deny(c, "financeiro_read_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const config = await store.get(financeiroDashboardConfigKey());
    const projetosRaw = await store.get(financeiroProjetosRoiKey());
    const projetosRoi = Array.isArray(projetosRaw)
      ? projetosRaw
      : Array.isArray(config?.projetosRoi)
        ? config.projetosRoi
        : [];
    return c.json({
      ...(config && typeof config === "object" ? config : {}),
      projetosRoi,
    });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.put("/server/financeiro/dashboard-config", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "write"))) return deny(c, "financeiro_write_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const body = await c.req.json().catch(() => ({}));
    const now = new Date().toISOString();
    const projetosRoi = Array.isArray(body?.projetosRoi) ? body.projetosRoi : undefined;
    const atual = (await store.get(financeiroDashboardConfigKey())) || {};
    const payload = {
      ...atual,
      ...(body && typeof body === "object" ? body : {}),
      updatedAt: now,
    };
    await store.set(financeiroDashboardConfigKey(), payload);
    if (projetosRoi) {
      await store.set(financeiroProjetosRoiKey(), projetosRoi);
    }
    return c.json(payload);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/financeiro/projetos-roi", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "read"))) return deny(c, "financeiro_read_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const raw = await store.get(financeiroProjetosRoiKey());
    return c.json({ items: Array.isArray(raw) ? raw : [] });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/financeiro/projetos-roi", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "write"))) return deny(c, "financeiro_write_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const body = await c.req.json().catch(() => ({}));
    const raw = await store.get(financeiroProjetosRoiKey());
    const lista = Array.isArray(raw) ? [...raw] : [];
    const now = new Date().toISOString();
    const item = {
      id: String(body?.id || `roi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
      nome: String(body?.nome || "").trim(),
      categoria: String(body?.categoria || "Equipamento").trim(),
      unidadeNome: String(body?.unidadeNome || "Matriz").trim(),
      valorInvestido: Number(body?.valorInvestido) || 0,
      retornoAcumulado: Number(body?.retornoAcumulado) || 0,
      dataInicio: String(body?.dataInicio || now.slice(0, 10)).trim(),
      dataFim: body?.dataFim ? String(body.dataFim).trim() : undefined,
      status: ["ativo", "concluido", "planejado", "pausado"].includes(String(body?.status))
        ? body.status
        : "ativo",
      observacoes: body?.observacoes ? String(body.observacoes).trim() : undefined,
      createdAt: body?.createdAt || now,
      updatedAt: now,
    };
    if (!item.nome) return c.json({ error: "Nome do projeto é obrigatório." }, 400);
    const idx = lista.findIndex((p: any) => p?.id === item.id);
    if (idx >= 0) lista[idx] = item;
    else lista.unshift(item);
    await store.set(financeiroProjetosRoiKey(), lista);
    return c.json(item, 201);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.put("/server/financeiro/projetos-roi/:id", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "write"))) return deny(c, "financeiro_write_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const id = String(c.req.param("id") || "").trim();
    const body = await c.req.json().catch(() => ({}));
    const raw = await store.get(financeiroProjetosRoiKey());
    const lista = Array.isArray(raw) ? [...raw] : [];
    const idx = lista.findIndex((p: any) => p?.id === id);
    if (idx < 0) return c.json({ error: "Projeto ROI não encontrado." }, 404);
    const atualizado = {
      ...lista[idx],
      ...body,
      id,
      valorInvestido: body?.valorInvestido != null ? Number(body.valorInvestido) || 0 : lista[idx].valorInvestido,
      retornoAcumulado: body?.retornoAcumulado != null ? Number(body.retornoAcumulado) || 0 : lista[idx].retornoAcumulado,
      updatedAt: new Date().toISOString(),
    };
    lista[idx] = atualizado;
    await store.set(financeiroProjetosRoiKey(), lista);
    return c.json(atualizado);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.delete("/server/financeiro/projetos-roi/:id", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "financeiro", "delete"))) return deny(c, "financeiro_delete_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const id = String(c.req.param("id") || "").trim();
    const raw = await store.get(financeiroProjetosRoiKey());
    const lista = Array.isArray(raw) ? raw.filter((p: any) => p?.id !== id) : [];
    await store.set(financeiroProjetosRoiKey(), lista);
    return c.json({ deleted: true, id });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/unidades", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  const canRead =
    actor.role === "gestor" ||
    actor.role === "admin" ||
    (await canAccessModule(actor, "configuracoes", "read")) ||
    (await canAccessModule(actor, "financeiro", "read")) ||
    (await canAccessModule(actor, "estoque", "read")) ||
    (await canAccessModule(actor, "solicitacoes", "read"));
  if (!canRead) return deny(c, "unidades_read_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const unidades = await listUnidades(store);
    return c.json({ unidades });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/unidades/:slug", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const slug = normalizeSlug(c.req.param("slug"));
  if (!slug) return c.json({ error: "Slug inválido." }, 400);
  if (actor?.role !== 'gestor') {
    const authUn = requireUnidadeSlug(actor, slug);
    if (!authUn.ok) return deny(c, authUn.reason);
  }
  try {
    const store = await getTenantKvForActor(actor);
    const unidade = await store.get(unidadeKey(slug));
    if (!unidade) return c.json({ error: "Unidade não encontrada." }, 404);
    return c.json({ unidade });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.put("/server/unidades/:slug", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const slug = normalizeSlug(c.req.param("slug"));
    if (!slug) return c.json({ error: "Slug inválido." }, 400);

    const store = await getTenantKvForActor(actor);
    const unidadeAtual = await getUnidadeBySlug(store, slug);
    if (!unidadeAtual) return c.json({ error: "Unidade não encontrada." }, 404);

    const body = await c.req.json();
    const nome = String(body?.nome || "").trim();
    const cidade = String(body?.cidade || "").trim();
    const estado = String(body?.estado || "").trim().toUpperCase();

    if (nome.length < 3 || nome.length > 100) return c.json({ error: "Nome da unidade inválido." }, 400);
    if (!cidade || cidade.length < 2) return c.json({ error: "Cidade da unidade inválida." }, 400);
    if (!estado || estado.length !== 2) return c.json({ error: "Estado da unidade inválido." }, 400);

    const unidade = {
      ...unidadeAtual,
      nome,
      cidade,
      estado,
    };

    await store.set(unidadeKey(slug), unidade);
    await writeAudit({ type: "unidade_atualizada", unidadeSlug: slug, actor }, store);

    return c.json({ ok: true, unidade });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.delete("/server/unidades/:slug", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const slug = normalizeSlug(c.req.param("slug"));
    if (!slug) return c.json({ error: "Slug inválido." }, 400);

    const store = await getTenantKvForActor(actor);
    const unidade = await getUnidadeBySlug(store, slug);
    if (!unidade) return c.json({ error: "Unidade não encontrada." }, 404);

    const usuariosVinculados = (await hubKv.getByPrefix("usuario:"))
      .map((entry: any) => {
        try {
          return typeof entry === "string" ? JSON.parse(entry) : entry;
        } catch {
          return entry;
        }
      })
      .filter((user: any) => String(user?.unidadeSlug || "").trim() === slug);
    const estoqueVinculado = await store.getByPrefix(unidadeStockPrefix(unidade));
    const solicitacoesVinculadas = (await store.getByPrefix("sol:"))
      .map((entry: any) => {
        try {
          return typeof entry === "string" ? JSON.parse(entry) : entry;
        } catch {
          return entry;
        }
      })
      .filter((solicitacao: any) => String(solicitacao?.unidadeSlug || "").trim() === slug);

    const bloqueios: string[] = [];
    if (usuariosVinculados.length) bloqueios.push(`${usuariosVinculados.length} usuário(s)`);
    if (estoqueVinculado.length) bloqueios.push(`${estoqueVinculado.length} item(ns) no estoque`);
    if (solicitacoesVinculadas.length) bloqueios.push(`${solicitacoesVinculadas.length} solicitação(ões)`);
    if (bloqueios.length) {
      return c.json({
        error: `Não é possível excluir a unidade porque existem vínculos ativos: ${bloqueios.join(", ")}.`,
      }, 409);
    }

    const removals: Promise<any>[] = [store.del(unidadeKey(slug))];
    const unidadeId = String(unidade?.id || "").trim();
    if (unidadeId) removals.push(store.del(estoqueConfiguracaoKey(unidadeId)));
    await Promise.all(removals);

    await writeAudit({ type: "unidade_excluida", unidadeSlug: slug, actor }, store);
    return c.json({ ok: true });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/unidades", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const body = await c.req.json();
    const nome = String(body?.nome || "").trim();
    const cidade = String(body?.cidade || "").trim();
    const estado = String(body?.estado || "").trim().toUpperCase();
    let slug = normalizeSlug(body?.slug || nome);

    if (nome.length < 3 || nome.length > 100) return c.json({ error: "Nome da unidade inválido." }, 400);
    if (!cidade || cidade.length < 2) return c.json({ error: "Cidade da unidade inválida." }, 400);
    if (!estado || estado.length !== 2) return c.json({ error: "Estado da unidade inválido." }, 400);
    if (!slug || slug.length < 3) return c.json({ error: "Slug inválido para a unidade." }, 400);

    for (let i = 0; i < 50; i++) {
      const attempt = i === 0 ? slug : `${slug}-${i + 1}`;
      const unidadeExistente = await store.get(unidadeKey(attempt));
      if (!unidadeExistente) {
        slug = attempt;
        break;
      }
      if (i === 49) return c.json({ error: "Não foi possível gerar um slug único para a unidade." }, 409);
    }

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const unidade = {
      id,
      slug,
      nome,
      cidade,
      estado,
      createdAt,
    };

    await store.set(unidadeKey(slug), unidade);
    await writeAudit({ type: "unidade_criada", unidadeSlug: slug, actor }, store);

    return c.json({ ok: true, unidade }, 201);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/unidades/:slug/usuarios", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ["gestor"]);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const slug = normalizeSlug(c.req.param("slug"));
    if (!slug) return c.json({ error: "Slug inválido." }, 400);
    const store = await getTenantKvForActor(actor);
    const isMatriz = isMatrizUnidadeSelection(slug);
    const unidade = isMatriz ? null : await getUnidadeBySlug(store, slug);
    if (!isMatriz && !unidade) return c.json({ error: "Unidade não encontrada." }, 404);

    const body = await c.req.json();
    const nome = String(body?.nome || "").trim();
    const email = normalizeEmail(String(body?.email || ""));
    const celular = String(body?.celular || body?.telefone || "").trim();
    const senha = String(body?.senha || "");
    const initialRole = String(body?.role || "unidade").trim() || "unidade";
    const organizationalLevel = String(body?.organizationalLevel || "").trim();
    const actorUser = actor?.email ? await hubKv.get(emailKey(String(actor.email))) : null;
    const matrizConfig = actorUser?.matrizSlug ? await getMatrizBySlug(String(actorUser.matrizSlug)) : null;
    const matrizLevelRules = normalizeOrganizationalLevelRules((matrizConfig as any)?.organizationalLevelRules);
    const levelKey = organizationalLevel.trim().toLowerCase();
    const explicitRule = levelKey ? matrizLevelRules[levelKey] : undefined;
    const isNivelUnidade =
      explicitRule && typeof explicitRule.unitOnly === "boolean"
        ? explicitRule.unitOnly
        : /t[eé]cnico\s+de\s+unidade/i.test(organizationalLevel);
    const role = isNivelUnidade ? "unidade" : initialRole;
    if (nome.length < 2 || nome.length > 100) return c.json({ error: "Nome inválido." }, 400);
    if (!isValidEmail(email)) return c.json({ error: "Informe um e-mail válido." }, 400);
    if (!isStrongPassword(senha)) return c.json({ error: "Senha fora do padrão exigido." }, 400);
    if (!["gestor", "tecnico", "recepcao", "auditoria", "unidade"].includes(role)) {
      return c.json({ error: "Perfil inválido." }, 400);
    }
    if (isMatriz && isNivelUnidade) {
      return c.json({ error: "Este perfil precisa estar vinculado a uma unidade (não a Matriz)." }, 400);
    }

    const codigo = String(actorUser?.matrizCodigo || "").trim();
    if (!/^\d{4}$/.test(codigo)) return c.json({ error: "Laboratório não identificado." }, 400);

    const nomeKey = firstName(nome);
    if (!nomeKey) return c.json({ error: "Nome inválido." }, 400);

    const loginMapKey = loginUserKey(codigo, nomeKey);
    const loginExistente = await hubKv.get(loginMapKey);
    if (loginExistente) return c.json({ error: "Já existe um usuário com este login neste laboratório." }, 409);
    const usuarioExistente = await hubKv.get(emailKey(email));
    if (usuarioExistente) return c.json({ error: "Já existe um usuário com este e-mail." }, 409);

    const createdAt = new Date().toISOString();
    const permissions = await buildPermissionsFromOrganizationalLevel(organizationalLevel, matrizConfig);
    const usuario = {
      nome,
      email,
      ...(celular ? { celular, telefone: celular } : {}),
      role,
      unidadeSlug: isMatriz ? undefined : slug,
      matrizId: actorUser?.matrizId,
      matrizSlug: actorUser?.matrizSlug,
      matrizNome: actorUser?.matrizNome,
      matrizCodigo: codigo,
      organizationalLevel: organizationalLevel || undefined,
      permissions,
      passwordHash: await createPasswordHash(senha),
      createdAt,
    };

    await hubKv.set(emailKey(email), usuario);
    await hubKv.set(loginMapKey, { email, createdAt });
    await writeAudit({ type: "usuario_unidade_criado", actor, unidadeSlug: isMatriz ? undefined : slug, email }, store);

    return c.json({ ok: true, user: { nome, unidadeSlug: isMatriz ? undefined : slug, login: codigo, usuario: nomeKey } }, 201);
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

const mapCategoria = (value: string) => {
  const normalized = normalizeName(value);
  if (!normalized) return "Sem categoria";
  if (normalized.includes("food") || normalized.includes("bebida") || normalized.includes("alimento")) return "Alimentos";
  if (normalized.includes("cosmetic") || normalized.includes("higiene") || normalized.includes("beauty")) return "Higiene";
  if (normalized.includes("medicine") || normalized.includes("saude") || normalized.includes("health")) return "Saúde";
  return String(value || "").trim().slice(0, 80) || "Sem categoria";
};

const mapCategoriaOFF = (tags: string[]) => {
  const text = Array.isArray(tags)
    ? tags.map((item) => String(item || "").replace(/^[a-z]{2}:/i, "")).join(" ")
    : "";
  return mapCategoria(text);
};

// ── GET /barcode/lookup?code=XXXXXXX ─────────────────────────────────────────
// Consulta informações de um produto pelo código de barras (EAN/UPC).
// Fluxo:
//   1. Verifica cache KV
//   2. Tenta UPCItemDB (free trial)
//   3. Tenta Open Food Facts
//   4. Retorna dados encontrados ou not_found
// ─────────────────────────────────────────────────────────────────────────────
app.get("/server/barcode/lookup", async (c) => {
  const code = (c.req.query("code") ?? "").trim().replace(/\D/g, "");

  if (code.length < 8) {
    return c.json({ found: false, error: "Código inválido (mínimo 8 dígitos)." }, 400);
  }

  // ── 1. Cache ──────────────────────────────────────────────────────────────
  const cacheKey = `barcode:${code}`;
  try {
    const cached = await hubKv.get(cacheKey);
    if (cached) {
      console.log(`[barcode] Cache hit: ${code}`);
      return c.json({ found: true, source: "cache", ...JSON.parse(cached) });
    }
  } catch (_) { /* ignora erro de cache */ }

  // ── 2. UPCItemDB ──────────────────────────────────────────────────────────
  try {
    console.log(`[barcode] Consultando UPCItemDB: ${code}`);
    const res = await fetchWithTimeout(`https://api.upcitemdb.com/prod/trial/lookup?upc=${code}`, {
      headers: { "Accept": "application/json" },
    }, {
      timeoutMs: BARCODE_TIMEOUT_MS,
      label: "UPCItemDB",
    });

    if (res.ok) {
      const data = await parseJsonSafe<any>(res, {});
      if (data?.items?.length > 0) {
        const item = data.items[0];
        const product = {
          nome: item.title ?? item.brand ?? "",
          marca: item.brand ?? "",
          descricao: item.description ?? "",
          categoria: mapCategoria(item.category ?? ""),
          imagem: item.images?.[0] ?? null,
        };
        console.log(`[barcode] UPCItemDB OK: "${product.nome}"`);
        // Salva no cache por 30 dias
        await hubKv.set(cacheKey, JSON.stringify(product));
        return c.json({ found: true, source: "upcitemdb", ...product });
      }
    }
  } catch (err) {
    console.log(`[barcode] UPCItemDB erro: ${err}`);
  }

  // ── 3. Open Food Facts ────────────────────────────────────────────────────
  try {
    console.log(`[barcode] Consultando Open Food Facts: ${code}`);
    const res = await fetchWithTimeout(`https://world.openfoodfacts.org/api/v0/product/${code}.json`, {
      headers: { "Accept": "application/json", "User-Agent": "LabStock/1.0" },
    }, {
      timeoutMs: BARCODE_TIMEOUT_MS,
      label: "Open Food Facts",
    });

    if (res.ok) {
      const data = await parseJsonSafe<any>(res, {});
      if (data?.status === 1 && data?.product) {
        const p = data.product;
        const nome = p.product_name_pt || p.product_name || p.generic_name || p.brands || "";
        if (nome) {
          const product = {
            nome,
            marca: p.brands ?? "",
            descricao: p.generic_name ?? "",
            categoria: mapCategoriaOFF(p.categories_tags ?? []),
            imagem: p.image_front_url ?? null,
          };
          console.log(`[barcode] Open Food Facts OK: "${product.nome}"`);
          await hubKv.set(cacheKey, JSON.stringify(product));
          return c.json({ found: true, source: "openfoodfacts", ...product });
        }
      }
    }
  } catch (err) {
    console.log(`[barcode] Open Food Facts erro: ${err}`);
  }

  // ── 4. Not found ──────────────────────────────────────────────────────────
  console.log(`[barcode] Produto não encontrado: ${code}`);
  return c.json({ found: false, code });
});

// ── POST /barcode/salvar ──────────────────────────────────────────────────────
// Salva um produto identificado manualmente no cache para futuras leituras.
app.post("/server/barcode/salvar", async (c) => {
  try {
    const body = await c.req.json();
    const code = (body?.code ?? "").trim().replace(/\D/g, "");
    if (code.length < 8) return c.json({ error: "Código inválido." }, 400);

    const product = {
      nome: body.nome ?? "",
      marca: body.marca ?? "",
      descricao: body.descricao ?? "",
      categoria: body.categoria ?? "",
      imagem: body.imagem ?? null,
    };

    const cacheKey = `barcode:${code}`;
    await hubKv.set(cacheKey, JSON.stringify(product));
    console.log(`[barcode] Produto salvo manualmente: ${code} → "${product.nome}"`);
    return c.json({ ok: true });
  } catch (err) {
    console.log(`[barcode] Erro ao salvar: ${err}`);
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/nfe/xml-por-chave", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canManageStock(actor))) return deny(c, "stock_permission_required");

  try {
    const body = await c.req.json();
    const chaveAcesso = normalizeAccessKey(String(body?.chaveAcesso || ""));
    if (chaveAcesso.length !== 44) {
      return c.json({ error: "Chave de acesso inválida. Informe os 44 dígitos da NF-e." }, 400);
    }

    const result = await fetchNfeXmlByAccessKey({ chaveAcesso, actor });
    return c.json({
      ok: true,
      chaveAcesso,
      provider: result.provider,
      xml: result.xml,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Não foi possível obter o XML da NF-e.";
    return c.json({ error: message }, 502);
  }
});

// ── GET /produtos ─────────────────────────────────────────────────────────────
// Lista todos os produtos cadastrados no estoque central
app.get("/server/produtos", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const entries = await store.getByPrefix("produto:");
    const produtos = entries
      .map((e) => {
        try {
          // getByPrefix retorna os valores diretamente do JSONB
          return typeof e === 'string' ? JSON.parse(e) : e;
        } catch {
          return null;
        }
      })
      .filter(Boolean);
    console.log(`[produtos] Carregados ${produtos.length} produtos`);
    return c.json({ produtos, permissions: { canManageStock: await canManageStock(actor) } });
  } catch (err) {
    console.log(`[produtos] Erro ao listar: ${err}`);
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/catalogo", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const entries = await store.getByPrefix("produto:");
    const produtos = entries
      .map((e) => {
        try {
          const p = typeof e === 'string' ? JSON.parse(e) : e;
          if (!p) return null;
          const qtdPorApresentacao = Number(p?.nfeDetails?.qtdPorApresentacao || 0) || 0;
          const unidadesPorConteudo = p?.nfeDetails?.unidadesPorConteudo ? String(p.nfeDetails.unidadesPorConteudo) : undefined;
          const qtdDisponivel = Number(p.qtdDisponivel || 0) || 0;
          const totalPorItem = qtdPorApresentacao ? qtdDisponivel * qtdPorApresentacao : 0;
          return {
            id: String(p.id || ''),
            codigo: String(p.codigo || ''),
            nome: String(p.nome || ''),
            unidade: String(p.unidade || ''),
            qtdDisponivel,
            classificacao: p.classificacao ? String(p.classificacao) : undefined,
            validade: p.validade ? String(p.validade) : undefined,
            qtdPorApresentacao: qtdPorApresentacao || undefined,
            unidadesPorConteudo,
            totalPorItem: totalPorItem || undefined,
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean);
    return c.json({ produtos });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/estoque-configuracoes/:slug", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const slug = normalizeSlug(c.req.param("slug"));
    if (!slug) return c.json({ error: "Slug inválido." }, 400);
    const store = await getTenantKvForActor(actor);
    const unidade = await getUnidadeBySlug(store, slug);
    if (!unidade) return c.json({ error: "Unidade não encontrada." }, 404);

    const configuracao =
      await store.get(estoqueConfiguracaoKey(String(unidade?.id || ""))) ||
      {
        unidadeSlug: slug,
        unidadeNome: String(unidade?.nome || slug),
        updatedAt: null,
        itens: [],
      };

    return c.json({ configuracao });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/estoque-configuracoes", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const matrizSlug = await getActorMatrizSlug(actor);
    if (!matrizSlug) return c.json({ error: "Laboratório não identificado." }, 400);

    const configuracao =
      await store.get(estoqueCatalogoKey(matrizSlug)) ||
      {
        matrizSlug,
        updatedAt: null,
        itens: [],
        grupos: [],
        classificacoes: [],
      };

    return c.json({ configuracao, permissions: { canManageStock: await canManageStock(actor) } });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.put("/server/estoque-configuracoes", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);
  if (!(await canManageStock(actor))) return deny(c, "stock_manage_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const matrizSlug = await getActorMatrizSlug(actor);
    if (!matrizSlug) return c.json({ error: "Laboratório não identificado." }, 400);

    const body = await c.req.json();
    const itens = Array.isArray(body?.itens) ? body.itens : [];
    const grupos = Array.isArray(body?.grupos) ? body.grupos : [];
    const classificacoes = Array.isArray(body?.classificacoes) ? body.classificacoes : [];
    const validationError =
      validateEstoqueConfigItems(itens) ||
      validateEstoqueGrupos(grupos) ||
      validateEstoqueClassificacoes(classificacoes);
    if (validationError) return c.json({ error: validationError }, 400);

    const updatedAt = new Date().toISOString();
    const configExistente = await store.get(estoqueCatalogoKey(matrizSlug));
    const gruposExistentes = Array.isArray(configExistente?.grupos) ? configExistente.grupos : [];
    const gruposNormalizados = grupos.map((grupo: any) => {
      const existente = gruposExistentes.find((g: any) => g.id === grupo.id);
      const palavrasEnviadas = grupo.palavrasChave;
      const palavrasFinais = palavrasEnviadas !== undefined ? palavrasEnviadas : existente?.palavrasChave;
      const origensEnviadas = grupo.gruposUnificadosOrigem;
      const origensFinais = origensEnviadas !== undefined ? origensEnviadas : existente?.gruposUnificadosOrigem;
      return normalizeEstoqueGrupo(
        { ...grupo, palavrasChave: palavrasFinais, gruposUnificadosOrigem: origensFinais },
        updatedAt,
      );
    });
    const grupoIds = new Set(gruposNormalizados.map((grupo: any) => String(grupo.id || "")));
    const classificacoesNormalizadas = classificacoes.map((classificacao: string) =>
      normalizeEstoqueClassificacao(classificacao),
    );
    const classificacoesSet = new Set(classificacoesNormalizadas.map((classificacao: string) => classificacao.toLowerCase()));
    const itensNormalizados = itens.map((item: any) => normalizeEstoqueConfigItem(item, updatedAt));
    const grupoComClassificacaoInvalida = gruposNormalizados.find(
      (grupo: any) =>
        grupo.classificacao &&
        !classificacoesSet.has(String(grupo.classificacao || "").trim().toLowerCase()),
    );
    if (grupoComClassificacaoInvalida) {
      return c.json({ error: "Existe grupo vinculado a uma classificação inexistente." }, 400);
    }
    const itemComGrupoInvalido = itensNormalizados.find((item: any) => item.grupoId && !grupoIds.has(String(item.grupoId)));
    if (itemComGrupoInvalido) {
      return c.json({ error: "Existe item vinculado a um grupo inexistente." }, 400);
    }
    const itemComClassificacaoInvalida = itensNormalizados.find(
      (item: any) =>
        item.classificacao &&
        !classificacoesSet.has(String(item.classificacao || "").trim().toLowerCase()),
    );
    if (itemComClassificacaoInvalida) {
      return c.json({ error: "Existe item vinculado a uma classificação inexistente." }, 400);
    }

    const configuracao = {
      matrizSlug,
      updatedAt,
      itens: itensNormalizados,
      grupos: gruposNormalizados,
      classificacoes: classificacoesNormalizadas,
    };

    await store.set(estoqueCatalogoKey(matrizSlug), configuracao);
    await writeAudit({
      type: "estoque_catalogo_salvo",
      actor,
      matrizSlug,
      itens: configuracao.itens.length,
      grupos: configuracao.grupos.length,
      classificacoes: configuracao.classificacoes.length,
    }, store);

    return c.json({ ok: true, configuracao, permissions: { canManageStock: true } });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.put("/server/estoque-configuracoes/:slug", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const slug = normalizeSlug(c.req.param("slug"));
    if (!slug) return c.json({ error: "Slug inválido." }, 400);
    const store = await getTenantKvForActor(actor);
    const unidade = await getUnidadeBySlug(store, slug);
    if (!unidade) return c.json({ error: "Unidade não encontrada." }, 404);

    const body = await c.req.json();
    const itens = Array.isArray(body?.itens) ? body.itens : [];
    const validationError = validateEstoqueConfigItems(itens);
    if (validationError) return c.json({ error: validationError }, 400);

    const updatedAt = new Date().toISOString();
    const configuracao = {
      unidadeSlug: slug,
      unidadeNome: String(unidade?.nome || slug),
      updatedAt,
      itens: itens.map((item: any) => normalizeEstoqueConfigItem(item, updatedAt)),
    };

    await store.set(estoqueConfiguracaoKey(String(unidade?.id || "")), configuracao);
    await writeAudit({ type: "estoque_configuracoes_salvas", actor, unidadeSlug: slug, itens: configuracao.itens.length }, store);

    return c.json({ ok: true, configuracao });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/cotacao/fornecedores", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const matrizSlug = await getActorMatrizSlug(actor);
    if (!matrizSlug) return c.json({ error: "Laboratório não identificado." }, 400);

    const fornecedoresSalvos = await store.get(cotacaoFornecedoresKey(matrizSlug));
    const fornecedores = (Array.isArray(fornecedoresSalvos) ? fornecedoresSalvos : [])
      .map((item: any) => normalizeCotacaoFornecedor(item, String(item?.updatedAt || new Date().toISOString())))
      .sort((a: any, b: any) => String(a?.nome || "").localeCompare(String(b?.nome || ""), "pt-BR"));

    return c.json({ fornecedores, permissions: { canManageStock: await canManageStock(actor) } });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/cotacao/fornecedores", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao']);
  if (!auth.ok) return deny(c, auth.reason);
  if (!(await canManageStock(actor))) return deny(c, "stock_manage_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const matrizSlug = await getActorMatrizSlug(actor);
    if (!matrizSlug) return c.json({ error: "Laboratório não identificado." }, 400);

    const body = await c.req.json();
    const validationError = validateCotacaoFornecedor(body);
    if (validationError) return c.json({ error: validationError }, 400);

    const updatedAt = new Date().toISOString();
    const fornecedor = normalizeCotacaoFornecedor(body, updatedAt);
    const configuracao = await store.get(estoqueCatalogoKey(matrizSlug));
    const grupoIdsValidos = new Set((Array.isArray(configuracao?.grupos) ? configuracao.grupos : []).map((grupo: any) => String(grupo?.id || "").trim()));
    const grupoInvalido = fornecedor.grupoIds.find((grupoId: string) => !grupoIdsValidos.has(String(grupoId || "").trim()));
    if (grupoInvalido) return c.json({ error: "Existe grupo vinculado inexistente no cadastro do fornecedor." }, 400);

    const fornecedoresSalvos = await store.get(cotacaoFornecedoresKey(matrizSlug));
    const fornecedores = Array.isArray(fornecedoresSalvos) ? fornecedoresSalvos : [];
    const duplicado = fornecedores.find((item: any) => normalizeCnpj(String(item?.cnpj || "")) && normalizeCnpj(String(item?.cnpj || "")) === fornecedor.cnpj);
    if (fornecedor.cnpj && duplicado) return c.json({ error: "Já existe uma empresa cadastrada com este CNPJ." }, 400);

    const next = [...fornecedores, fornecedor].sort((a: any, b: any) => String(a?.nome || "").localeCompare(String(b?.nome || ""), "pt-BR"));
    await store.set(cotacaoFornecedoresKey(matrizSlug), next);
    await writeAudit({
      type: "cotacao_fornecedor_criado",
      actor,
      matrizSlug,
      fornecedorId: fornecedor.id,
      nome: fornecedor.nome,
      grupos: fornecedor.grupoIds.length,
    }, store);

    return c.json({ ok: true, fornecedor, fornecedores: next, permissions: { canManageStock: true } });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.put("/server/cotacao/fornecedores/:id", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao']);
  if (!auth.ok) return deny(c, auth.reason);
  if (!(await canManageStock(actor))) return deny(c, "stock_manage_not_allowed");
  try {
    const fornecedorId = String(c.req.param("id") || "").trim();
    if (!fornecedorId) return c.json({ error: "Fornecedor inválido." }, 400);

    const store = await getTenantKvForActor(actor);
    const matrizSlug = await getActorMatrizSlug(actor);
    if (!matrizSlug) return c.json({ error: "Laboratório não identificado." }, 400);

    const body = await c.req.json();
    const validationError = validateCotacaoFornecedor(body);
    if (validationError) return c.json({ error: validationError }, 400);

    const fornecedoresSalvos = await store.get(cotacaoFornecedoresKey(matrizSlug));
    const fornecedores = Array.isArray(fornecedoresSalvos) ? fornecedoresSalvos : [];
    const atual = fornecedores.find((item: any) => String(item?.id || "").trim() === fornecedorId);
    if (!atual) return c.json({ error: "Fornecedor não encontrado." }, 404);

    const updatedAt = new Date().toISOString();
    const fornecedor = normalizeCotacaoFornecedor({ ...body, id: fornecedorId, createdAt: atual.createdAt || updatedAt }, updatedAt);
    const configuracao = await store.get(estoqueCatalogoKey(matrizSlug));
    const grupoIdsValidos = new Set((Array.isArray(configuracao?.grupos) ? configuracao.grupos : []).map((grupo: any) => String(grupo?.id || "").trim()));
    const grupoInvalido = fornecedor.grupoIds.find((grupoId: string) => !grupoIdsValidos.has(String(grupoId || "").trim()));
    if (grupoInvalido) return c.json({ error: "Existe grupo vinculado inexistente no cadastro do fornecedor." }, 400);

    const duplicado = fornecedores.find(
      (item: any) =>
        String(item?.id || "").trim() !== fornecedorId &&
        normalizeCnpj(String(item?.cnpj || "")) &&
        normalizeCnpj(String(item?.cnpj || "")) === fornecedor.cnpj,
    );
    if (fornecedor.cnpj && duplicado) return c.json({ error: "Já existe uma empresa cadastrada com este CNPJ." }, 400);

    const next = fornecedores
      .map((item: any) => String(item?.id || "").trim() === fornecedorId ? fornecedor : item)
      .sort((a: any, b: any) => String(a?.nome || "").localeCompare(String(b?.nome || ""), "pt-BR"));
    await store.set(cotacaoFornecedoresKey(matrizSlug), next);
    await writeAudit({
      type: "cotacao_fornecedor_atualizado",
      actor,
      matrizSlug,
      fornecedorId,
      nome: fornecedor.nome,
      grupos: fornecedor.grupoIds.length,
    }, store);

    return c.json({ ok: true, fornecedor, fornecedores: next, permissions: { canManageStock: true } });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.delete("/server/cotacao/fornecedores/:id", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao']);
  if (!auth.ok) return deny(c, auth.reason);
  if (!(await canManageStock(actor))) return deny(c, "stock_manage_not_allowed");
  try {
    const fornecedorId = String(c.req.param("id") || "").trim();
    if (!fornecedorId) return c.json({ error: "Fornecedor inválido." }, 400);

    const store = await getTenantKvForActor(actor);
    const matrizSlug = await getActorMatrizSlug(actor);
    if (!matrizSlug) return c.json({ error: "Laboratório não identificado." }, 400);

    const fornecedoresSalvos = await store.get(cotacaoFornecedoresKey(matrizSlug));
    const fornecedores = Array.isArray(fornecedoresSalvos) ? fornecedoresSalvos : [];
    const atual = fornecedores.find((item: any) => String(item?.id || "").trim() === fornecedorId);
    if (!atual) return c.json({ error: "Fornecedor não encontrado." }, 404);

    const next = fornecedores.filter((item: any) => String(item?.id || "").trim() !== fornecedorId);
    await store.set(cotacaoFornecedoresKey(matrizSlug), next);
    await writeAudit({
      type: "cotacao_fornecedor_excluido",
      actor,
      matrizSlug,
      fornecedorId,
      nome: String(atual?.nome || ""),
    }, store);

    return c.json({ ok: true, fornecedores: next, permissions: { canManageStock: true } });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/estoque/pedidos-pendentes/notificar-falta", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao']);
  if (!auth.ok) return deny(c, auth.reason);
  if (!(await canManageStock(actor))) return deny(c, "stock_manage_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const matrizSlug = await getActorMatrizSlug(actor);
    if (!matrizSlug) return c.json({ error: "Laboratório não identificado." }, 400);

    const body = await c.req.json();
    const fornecedorId = String(body?.fornecedorId || "").trim();
    const pedidoNome = String(body?.pedidoNome || "").trim();
    const fornecedorNome = String(body?.fornecedorNome || "").trim();
    const itensFaltantes = (Array.isArray(body?.itensFaltantes) ? body.itensFaltantes : [])
      .map((item: any) => ({
        nomeProduto: String(item?.nomeProduto || "").trim(),
        grupo: String(item?.grupo || "").trim(),
        quantidade: String(item?.quantidade || "").trim(),
        unidade: String(item?.unidade || "").trim(),
      }))
      .filter((item: any) => item.nomeProduto || item.grupo);

    if (!fornecedorId) return c.json({ error: "Fornecedor inválido." }, 400);
    if (!pedidoNome) return c.json({ error: "Pedido inválido." }, 400);
    if (!itensFaltantes.length) return c.json({ error: "Nenhum item faltante informado." }, 400);

    const fornecedoresSalvos = await store.get(cotacaoFornecedoresKey(matrizSlug));
    const fornecedores = Array.isArray(fornecedoresSalvos) ? fornecedoresSalvos : [];
    const fornecedor = fornecedores
      .map((item: any) => normalizeCotacaoFornecedor(item, String(item?.updatedAt || new Date().toISOString())))
      .find((item: any) => String(item?.id || "").trim() === fornecedorId);

    if (!fornecedor) return c.json({ error: "Fornecedor não encontrado." }, 404);
    if (!fornecedor.email) {
      return c.json({
        ok: true,
        notificationSent: false,
        recipientEmail: "",
        recipientName: String(fornecedor.responsavel || ""),
      });
    }

    const itensHtml = itensFaltantes
      .map((item: any) => `<li>${item.grupo || item.nomeProduto} - Qtd. ${item.quantidade || "-"} ${item.unidade || ""}</li>`)
      .join("");
    const itensText = itensFaltantes
      .map((item: any) => `- ${item.grupo || item.nomeProduto} | Qtd. ${item.quantidade || "-"} ${item.unidade || ""}`)
      .join("\n");

    await sendEmail({
      to: fornecedor.email,
      subject: `Produtos faltantes no pedido ${pedidoNome}`,
      text:
        `Olá ${String(fornecedor.responsavel || fornecedor.nome || "responsável")},\n\n` +
        `Ao registrar a entrada do pedido "${pedidoNome}" foi identificado que alguns produtos não vieram na remessa.\n\n` +
        `Fornecedor: ${fornecedorNome || fornecedor.nome}\n` +
        `Itens faltantes:\n${itensText}\n\n` +
        `Solicitamos o retorno do representante comercial para tratativa da pendência.\n`,
      html:
        `<p>Olá <strong>${String(fornecedor.responsavel || fornecedor.nome || "responsável")}</strong>,</p>` +
        `<p>Ao registrar a entrada do pedido <strong>${pedidoNome}</strong>, identificamos que alguns produtos não vieram na remessa.</p>` +
        `<p><strong>Fornecedor:</strong> ${fornecedorNome || fornecedor.nome}</p>` +
        `<p><strong>Itens faltantes:</strong></p>` +
        `<ul>${itensHtml}</ul>` +
        `<p>Solicitamos o retorno do representante comercial para tratativa da pendência.</p>`,
    });

    return c.json({
      ok: true,
      notificationSent: true,
      recipientEmail: String(fornecedor.email || ""),
      recipientName: String(fornecedor.responsavel || ""),
    });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/cotacao/especificacoes/subgrupos", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const matrizSlug = await getActorMatrizSlug(actor);
    if (!matrizSlug) return c.json({ error: "Laboratório não identificado." }, 400);

    const subgruposSalvos = await store.get(cotacaoEspecificacoesKey(matrizSlug));
    const subgrupos = (Array.isArray(subgruposSalvos) ? subgruposSalvos : []).map((item: any) =>
      normalizeCotacaoSubgrupo(item, String(item?.updatedAt || new Date().toISOString())),
    );

    return c.json({ subgrupos });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/cotacao/especificacoes/subgrupos", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao']);
  if (!auth.ok) return deny(c, auth.reason);
  if (!(await canManageStock(actor))) return deny(c, "stock_manage_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const matrizSlug = await getActorMatrizSlug(actor);
    if (!matrizSlug) return c.json({ error: "Laboratório não identificado." }, 400);

    const body = await c.req.json();
    const validationError = validateCotacaoSubgrupos(body?.subgrupos);
    if (validationError) return c.json({ error: validationError }, 400);

    const now = new Date().toISOString();
    const subgruposRecebidos = (Array.isArray(body?.subgrupos) ? body.subgrupos : []).map((item: any) =>
      normalizeCotacaoSubgrupo(item, now),
    );

    const subgruposSalvos = await store.get(cotacaoEspecificacoesKey(matrizSlug));
    const atuais = (Array.isArray(subgruposSalvos) ? subgruposSalvos : []).map((item: any) =>
      normalizeCotacaoSubgrupo(item, String(item?.updatedAt || now)),
    );
    const idsAtuais = new Set(atuais.map((item: any) => String(item?.id || "").trim()));
    const novos = subgruposRecebidos.filter((item: any) => !idsAtuais.has(String(item?.id || "").trim()));
    const next = [...atuais, ...novos];

    await store.set(cotacaoEspecificacoesKey(matrizSlug), next);
    await writeAudit({
      type: "cotacao_especificacoes_subgrupos_anexados",
      actor,
      matrizSlug,
      subgrupos: novos.length,
    }, store);

    return c.json({ ok: true, subgrupos: next });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.put("/server/cotacao/especificacoes/subgrupos", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao']);
  if (!auth.ok) return deny(c, auth.reason);
  if (!(await canManageStock(actor))) return deny(c, "stock_manage_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const matrizSlug = await getActorMatrizSlug(actor);
    if (!matrizSlug) return c.json({ error: "Laboratório não identificado." }, 400);

    const body = await c.req.json();
    const validationError = validateCotacaoSubgrupos(body?.subgrupos);
    if (validationError) return c.json({ error: validationError }, 400);

    const now = new Date().toISOString();
    const next = (Array.isArray(body?.subgrupos) ? body.subgrupos : []).map((item: any) =>
      normalizeCotacaoSubgrupo(item, now),
    );

    await store.set(cotacaoEspecificacoesKey(matrizSlug), next);
    await writeAudit({
      type: "cotacao_especificacoes_subgrupos_substituidos",
      actor,
      matrizSlug,
      subgrupos: next.length,
    }, store);

    return c.json({ ok: true, subgrupos: next });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/cotacao/pdfs/numeracao/reservar", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao']);
  if (!auth.ok) return deny(c, auth.reason);
  if (!(await canManageStock(actor))) return deny(c, "stock_manage_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const matrizSlug = await getActorMatrizSlug(actor);
    if (!matrizSlug) return c.json({ error: "Laboratório não identificado." }, 400);

    const body = await c.req.json().catch(() => ({}));
    const quantidade = Math.max(1, Math.trunc(Number(body?.quantidade || 1) || 1));
    const metaAtual = await store.get(cotacaoNumeracaoKey(matrizSlug));
    const now = new Date().toISOString();
    const reserva = reservarNumerosCotacao(metaAtual, quantidade, now);

    await store.set(cotacaoNumeracaoKey(matrizSlug), reserva.meta);
    await writeAudit({
      type: "cotacao_numeracao_reservada",
      actor,
      matrizSlug,
      quantidade,
      ultimoNumero: reserva.meta.lastNumeroReservado,
    }, store);

    return c.json({
      ok: true,
      numeros: reserva.numeros,
      ultimoNumero: reserva.meta.lastNumeroReservado,
      proximoNumero: reserva.meta.nextNumero,
    });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/cotacao/biblioteca", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const matrizSlug = await getActorMatrizSlug(actor);
    if (!matrizSlug) return c.json({ error: "Laboratório não identificado." }, 400);

    const items = await store.get(cotacaoBibliotecaKey(matrizSlug));
    return c.json({ ok: true, items: Array.isArray(items) ? items : [] });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.put("/server/cotacao/biblioteca", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const matrizSlug = await getActorMatrizSlug(actor);
    if (!matrizSlug) return c.json({ error: "Laboratório não identificado." }, 400);

    const body = await c.req.json().catch(() => ({}));
    const items = Array.isArray(body?.items) ? body.items : [];
    await store.set(cotacaoBibliotecaKey(matrizSlug), items);

    return c.json({ ok: true, items });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/cotacao/biblioteca", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const matrizSlug = await getActorMatrizSlug(actor);
    if (!matrizSlug) return c.json({ error: "Laboratório não identificado." }, 400);

    const body = await c.req.json().catch(() => ({}));
    const recebidos = Array.isArray(body?.items) ? body.items : body?.item ? [body.item] : [];
    const salvos = await store.get(cotacaoBibliotecaKey(matrizSlug));
    const atuais = Array.isArray(salvos) ? salvos : [];

    const mapa = new Map<string, any>();
    for (const item of atuais) {
      if (item?.id) mapa.set(item.id, item);
    }
    for (const item of recebidos) {
      if (item?.id) mapa.set(item.id, item);
    }
    const next = Array.from(mapa.values());
    await store.set(cotacaoBibliotecaKey(matrizSlug), next);

    return c.json({ ok: true, items: next });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.delete("/server/cotacao/biblioteca/:id", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const matrizSlug = await getActorMatrizSlug(actor);
    if (!matrizSlug) return c.json({ error: "Laboratório não identificado." }, 400);

    const id = c.req.param("id");
    const salvos = await store.get(cotacaoBibliotecaKey(matrizSlug));
    const atuais = Array.isArray(salvos) ? salvos : [];
    const next = atuais.filter((item: any) => item?.id !== id);
    await store.set(cotacaoBibliotecaKey(matrizSlug), next);

    return c.json({ ok: true, items: next });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/cotacao/final/extrair-itens", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const body = await c.req.json();
    const textoExtraido = String(body?.textoExtraido || "").trim();
    const nomesEsperados = normalizeStringList(body?.nomesEsperados).slice(0, 100);
    if (textoExtraido.length < 20) {
      return c.json({ error: "Texto insuficiente para a extração assistida por IA." }, 400);
    }
    if (!getOpenAiApiKey()) {
      return c.json({ error: "API de IA não configurada no servidor.", configured: false, provider: "openai" }, 503);
    }

    const result = await extrairItensCotacaoComOpenAi({ textoExtraido, nomesEsperados });
    return c.json({ ok: true, itens: result.itens, provider: result.provider, model: result.model, configured: true });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

// Endpoint PÚBLICO para extração de PDF com IA — não requer sessão/autenticação.
// Segurança: rate limit por IP + limite de tokens + OPENAI_API_KEY secret.
const RATE_LIMIT_PUBLIC_IA = new Map<string, { count: number; resetTs: number }>();
app.post("/server/cotacao/final/extrair-itens-public", async (c) => {
  try {
    // Rate limit leve: 10 requisições por IP a cada 60 segundos (evita abusos sem impactar UX).
    const ip = String(
      c.req.header("x-forwarded-for") ||
      c.req.header("x-real-ip") ||
      c.req.raw.headers.get("cf-connecting-ip") ||
      `anon-${Math.floor(Math.random() * 1_000_000)}`,
    ).split(",")[0].trim();
    const agora = Date.now();
    const WINDOW_MS = 60 * 1000;
    const MAX = 15;
    const estado = RATE_LIMIT_PUBLIC_IA.get(ip) || { count: 0, resetTs: agora + WINDOW_MS };
    if (estado.resetTs < agora) {
      estado.count = 0;
      estado.resetTs = agora + WINDOW_MS;
    }
    estado.count += 1;
    RATE_LIMIT_PUBLIC_IA.set(ip, estado);
    if (estado.count > MAX) {
      return c.json(
        {
          error: "Muitas requisições. Aguarde um momento e tente novamente.",
          configured: Boolean(getOpenAiApiKey()),
          itens: [],
        },
        429,
      );
    }

    const body = await c.req.json();
    const textoExtraido = String(body?.textoExtraido || "").trim();
    const nomesEsperados = normalizeStringList(body?.nomesEsperados).slice(0, 100);
    if (textoExtraido.length < 20) {
      return c.json(
        {
          error: "Texto insuficiente para extração assistida por IA.",
          configured: Boolean(getOpenAiApiKey()),
          itens: [],
        },
        400,
      );
    }
    if (!getOpenAiApiKey()) {
      return c.json(
        {
          error: "API de IA não configurada no servidor.",
          configured: false,
          provider: "openai",
          itens: [],
        },
        503,
      );
    }

    const result = await extrairItensCotacaoComOpenAi({ textoExtraido, nomesEsperados });
    return c.json({
      ok: true,
      itens: result.itens,
      provider: result.provider || "openai",
      model: result.model,
      configured: true,
      charsRecebidos: textoExtraido.length,
    });
  } catch (err) {
    return c.json(
      {
        error: err instanceof Error ? err.message : String(err),
        configured: Boolean(getOpenAiApiKey()),
        itens: [],
      },
      500,
    );
  }
});

// ── ConvertAPI: status + PDF → DOCX ──────────────────────────────────────────
// Rate limit para conversão de documentos (mais caro que IA).
const RATE_LIMIT_CONVERTAPI = new Map<string, { count: number; resetTs: number }>();

app.get("/server/pdf/convertapi-status", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao']);
  const status = obterStatusConvertApi();
  return c.json({
    ok: true,
    configurado: status.configurado,
    autenticado: auth.ok,
    motivo: auth.ok ? undefined : auth.reason,
  });
});

app.post("/server/pdf/converter-docx", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao']);
  if (!auth.ok) return deny(c, auth.reason);

  try {
    // Rate limit: 10 conversões por IP a cada 60 segundos.
    const ip = String(
      c.req.header("x-forwarded-for") ||
      c.req.header("x-real-ip") ||
      c.req.raw.headers.get("cf-connecting-ip") ||
      `anon-${Math.floor(Math.random() * 1_000_000)}`,
    ).split(",")[0].trim();
    const agora = Date.now();
    const WINDOW_MS = 60 * 1000;
    const MAX = 10;
    const estado = RATE_LIMIT_CONVERTAPI.get(ip) || { count: 0, resetTs: agora + WINDOW_MS };
    if (estado.resetTs < agora) {
      estado.count = 0;
      estado.resetTs = agora + WINDOW_MS;
    }
    estado.count += 1;
    RATE_LIMIT_CONVERTAPI.set(ip, estado);
    if (estado.count > MAX) {
      return c.json(
        {
          error: "Muitas conversões solicitadas. Aguarde um momento e tente novamente.",
          ok: false,
          code: "RATE_LIMIT",
        },
        429,
      );
    }

    const statusConvert = obterStatusConvertApi();
    if (!statusConvert.configurado) {
      return c.json(
        {
          ok: false,
          code: "MISSING_SECRET",
          error: "ConvertAPI não configurada no servidor (adicione CONVERTAPI_SECRET).",
        },
        503,
      );
    }

    // ── Parse de entrada: multipart OU JSON com base64 ────────────────────
    let fileBytes: Uint8Array | null = null;
    let fileName = '';
    let contentType: string | undefined;
    const maxSizeMb = Math.max(1, Math.min(100, Number(c.req.query('maxSizeMb') || 50) || 50));
    const timeoutMs = Math.max(30_000, Math.min(600_000, Number(c.req.query('timeoutMs') || 180_000) || 180_000));
    const maxRetries = Math.max(0, Math.min(6, Number(c.req.query('maxRetries') || 3) || 3));

    const contentTypeHeader = String(c.req.header('content-type') || '').toLowerCase();
    if (contentTypeHeader.includes('multipart/form-data')) {
      try {
        const formData = await c.req.formData();
        const file = formData.get('File') || formData.get('file') || formData.get('pdf');
        if (file && (file as Blob).arrayBuffer) {
          const blob = file as Blob;
          fileBytes = new Uint8Array(await blob.arrayBuffer());
          fileName = String((file as File).name || 'documento.pdf').trim() || 'documento.pdf';
          contentType = String(blob.type || 'application/pdf').trim() || undefined;
        }
      } catch (e) {
        return c.json({ ok: false, code: 'INVALID_INPUT', error: 'Falha ao ler multipart/form-data.' }, 400);
      }
    } else {
      const body = await c.req.json().catch(() => ({} as any));
      const b64 = String(body?.pdfBase64 || body?.fileBase64 || body?.base64 || '').trim();
      fileName = String(body?.fileName || body?.nomeArquivo || 'documento.pdf').trim() || 'documento.pdf';
      contentType = String(body?.fileContentType || body?.contentType || 'application/pdf').trim() || undefined;
      if (b64) {
        try {
          const dataUrlMatch = b64.match(/^data:([^;]+);base64,(.*)$/);
          const pureBase64 = dataUrlMatch ? dataUrlMatch[2] : b64;
          if (dataUrlMatch?.[1]) contentType = contentType || dataUrlMatch[1];
          fileBytes = Uint8Array.from(atob(pureBase64), (ch: string) => ch.charCodeAt(0));
        } catch (e) {
          return c.json({ ok: false, code: 'INVALID_INPUT', error: 'Base64 do PDF é inválido.' }, 400);
        }
      }
    }

    if (!fileBytes) {
      return c.json(
        { ok: false, code: 'INVALID_INPUT', error: 'Nenhum PDF enviado. Use multipart (campo File) ou JSON (pdfBase64 + fileName).' },
        400,
      );
    }

    const traceId = String(c.req.header('x-trace-id') || crypto.randomUUID()).trim();
    const resultado = await converterPdfParaDocx({
      fileBytes,
      fileName,
      fileContentType: contentType,
      maxSizeMb,
      timeoutMs,
      maxRetries,
      traceId,
    });

    const base64Saida = btoa(String.fromCharCode(...resultado.fileBytes));
    const downloadUrl =
      `data:${resultado.contentType};base64,${base64Saida}`;

    return c.json({
      ok: true,
      traceId,
      fileName: resultado.fileName,
      fileSize: resultado.fileSize,
      contentType: resultado.contentType,
      conversionTimeMs: resultado.conversionTimeMs,
      retriesUsed: resultado.retriesUsed,
      fileBase64: base64Saida,
      downloadUrl,
    });
  } catch (err: any) {
    const erro =
      err instanceof ConvertApiError
        ? err
        : new ConvertApiError('CONVERSION_FAILED', String(err?.message || err), { cause: err });
    const statusHttp =
      erro.code === 'AUTH_ERROR' ? 401 :
        erro.code === 'RATE_LIMIT' ? 429 :
          erro.code === 'MISSING_SECRET' ? 503 :
            erro.code === 'INVALID_INPUT' || erro.code === 'NOT_PDF' || erro.code === 'PDF_TOO_LARGE' ? 400 :
              erro.code === 'TIMEOUT' || erro.code === 'NETWORK_ERROR' ? 504 :
                502;
    return c.json(
      {
        ok: false,
        code: erro.code,
        error: erro.message,
        traceId: crypto.randomUUID(),
      },
      statusHttp,
    );
  }
});

app.get("/server/estoque-historico", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao']);
  if (!auth.ok) return deny(c, auth.reason);
  try {
    const store = await getTenantKvForActor(actor);
    const eventos = await listStockAuditEvents(store);
    return c.json({ eventos });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

// ── POST /produtos ────────────────────────────────────────────────────────────
// Cria ou atualiza um produto pelo id
app.post("/server/produtos", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);
  if (!(await canManageStock(actor))) return deny(c, "stock_manage_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const normalized = validateAndNormalizeStockProduct(await c.req.json());
    if (!normalized.ok) return c.json({ error: normalized.error }, 400);
    // Armazena o objeto diretamente no JSONB (sem JSON.stringify)
    await store.set(`produto:${normalized.value.id}`, normalized.value);
    console.log(`[produtos] Salvo: ${normalized.value.id} — "${normalized.value.nome}"`);
    return c.json({ ok: true });
  } catch (err) {
    console.log(`[produtos] Erro ao salvar: ${err}`);
    return c.json({ error: `${err}` }, 500);
  }
});

// ── Helper seguro para persistir lote de estoque sem apagar antes de gravar ───
const persistirLoteEstoqueSeguro = async (
  store: KvStore,
  prefix: string,
  produtos: Record<string, unknown>[],
  replace: boolean,
  preservarSaldoServidor = false,
) => {
  // Deduplica por id (mantendo a última ocorrência válida) para evitar erro de upsert duplicado
  const mapaUnicos = new Map<string, Record<string, unknown>>();
  for (const p of produtos) {
    const id = String((p as any)?.id || "").trim();
    if (!id) continue;
    mapaUnicos.set(id, p);
  }
  const deduplicados = Array.from(mapaUnicos.values());

  if (replace && deduplicados.length === 0) {
    await store.delByPrefix(prefix);
    return deduplicados;
  }

  // 1. Grava (upsert) todos os produtos primeiro em lotes maiores (250) para evitar timeouts e perda de dados
  const chunkSize = 250;
  for (let i = 0; i < deduplicados.length; i += chunkSize) {
    const chunk = deduplicados.slice(i, i + chunkSize);
    const keys = chunk.map((p: any) => `${prefix}${p.id}`);
    if (preservarSaldoServidor) {
      await withLockedStockKeys(keys, async () => {
        const atuaisRaw = await Promise.all(keys.map((k) => store.get(k)));
        const chunkPreservado = chunk.map((p: any, idx: number) => {
          const rawAtual = atuaisRaw[idx];
          const atual = typeof rawAtual === "string"
            ? (() => { try { return JSON.parse(rawAtual); } catch { return null; } })()
            : rawAtual;
          if (atual && typeof atual === "object" && Number.isFinite(Number(atual.qtdDisponivel))) {
            return {
              ...p,
              qtdDisponivel: Number(atual.qtdDisponivel),
              qtdReservada: Number.isFinite(Number(atual.qtdReservada))
                ? Number(atual.qtdReservada)
                : Number(p.qtdReservada ?? 0) || 0,
            };
          }
          return p;
        });
        await store.mset(keys, chunkPreservado);
      });
    } else {
      await store.mset(keys, chunk);
    }
  }

  // 2. Se replace=true, remove APENAS as chaves obsoletas que não fazem mais parte da lista
  if (replace && store.listKeysByPrefix) {
    const chavesAtuais = await store.listKeysByPrefix(prefix);
    const chavesValidas = new Set(deduplicados.map((p: any) => `${prefix}${p.id}`));
    const chavesObsoletas = chavesAtuais.filter((k) => !chavesValidas.has(k));
    for (let i = 0; i < chavesObsoletas.length; i += chunkSize) {
      await store.mdel(chavesObsoletas.slice(i, i + chunkSize));
    }
  }

  return deduplicados;
};

// ── POST /produtos/lote ───────────────────────────────────────────────────────
// Salva múltiplos produtos de uma vez usando mset seguro (upsert antes de limpar obsoletos)
app.post("/server/produtos/lote", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);
  if (!(await canManageStock(actor))) return deny(c, "stock_manage_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const normalized = validateAndNormalizeStockBatch(await c.req.json());
    if (!normalized.ok) return c.json({ error: normalized.error }, 400);
    const body = normalized.value;
    const filtrados = body.produtos as Record<string, unknown>[];
    const salvos = await persistirLoteEstoqueSeguro(
      store,
      "produto:",
      filtrados,
      Boolean((body as any)?.replace),
      Boolean((body as any)?.preservarSaldoServidor),
    );
    await writeStockAuditFromMeta({
      store,
      actor,
      auditMeta: body?.audit,
      scope: "matriz",
    });
    console.log(`[produtos/lote] Salvos ${salvos.length} produtos`);
    return c.json({ ok: true, count: salvos.length });
  } catch (err) {
    console.log(`[produtos/lote] Erro: ${err}`);
    return c.json({ error: `Erro ao salvar lote: ${err}` }, 500);
  }
});

class StockMovementError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const stockKeyLocks = new Map<string, Promise<void>>();

const withLockedStockKeys = async <T>(keys: string[], fn: () => Promise<T>): Promise<T> => {
  const uniqueKeys = Array.from(new Set(keys.map((k) => String(k || "").trim()).filter(Boolean))).sort();
  if (uniqueKeys.length === 0) return await fn();

  const acquireChain = async (idx: number): Promise<T> => {
    if (idx >= uniqueKeys.length) return await fn();
    const key = uniqueKeys[idx];
    const prev = stockKeyLocks.get(key) || Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = prev.catch(() => undefined).then(() => current);
    stockKeyLocks.set(key, chained);
    try {
      await prev.catch(() => undefined);
      return await acquireChain(idx + 1);
    } finally {
      release();
      if (stockKeyLocks.get(key) === chained) {
        stockKeyLocks.delete(key);
      }
    }
  };

  return await acquireChain(0);
};

const executarMovimentacaoAtomicaComReafirmacao = async (args: {
  store: KvStore;
  prefix: string;
  operacao: "entrada" | "saida" | "ajuste";
  movimentos: Array<{
    id: string;
    operacao?: "entrada" | "saida" | "ajuste";
    quantidade: number;
    produtoPatch?: Record<string, unknown>;
  }>;
  actor: any;
  auditMeta?: any;
  scope: "matriz" | "unidade";
  unidadeSlug?: string;
}) => {
  const { store, prefix, operacao, movimentos, actor, auditMeta, scope, unidadeSlug } = args;
  if (!Array.isArray(movimentos) || movimentos.length === 0) {
    throw new StockMovementError(400, "Nenhum movimento informado.");
  }

  const normalizados = movimentos.map((mov) => {
    const id = String(mov?.id || "").trim();
    const opItem = String(mov?.operacao || operacao || "").trim().toLowerCase() as "entrada" | "saida" | "ajuste";
    const quantidade = Number(mov?.quantidade);
    if (!id) throw new StockMovementError(400, "id do produto obrigatório na movimentação.");
    if (opItem !== "entrada" && opItem !== "saida" && opItem !== "ajuste") {
      throw new StockMovementError(400, `Operação inválida para produto ${id}.`);
    }
    if (!Number.isFinite(quantidade) || quantidade < 0 || ((opItem === "entrada" || opItem === "saida") && quantidade <= 0)) {
      throw new StockMovementError(400, `Quantidade inválida para produto ${id}.`);
    }
    const patchRaw = mov?.produtoPatch && typeof mov.produtoPatch === "object" ? { ...mov.produtoPatch } : {};
    delete (patchRaw as any).qtdDisponivel;
    return {
      id,
      key: `${prefix}${id}`,
      operacao: opItem,
      quantidade: Number(quantidade.toFixed(4)),
      produtoPatch: { ...patchRaw, id },
    };
  });

  const uniqueKeys = Array.from(new Set(normalizados.map((m) => m.key)));

  return await withLockedStockKeys(uniqueKeys, async () => {
    type ResultadoMov = {
      id: string;
      key: string;
      operacao: "entrada" | "saida" | "ajuste";
      saldoAnterior: number;
      saldoAtual: number;
      saldoConfirmado: number;
      verificado: boolean;
      produto: Record<string, unknown>;
    };

    let resultados: ResultadoMov[] = [];

    // 1. Tenta RPC transacional em lote (lock exclusivo via pg_advisory_xact_lock + FOR UPDATE + reafirmação)
    if (store.rpcMovimentarEstoqueLote) {
      try {
        const resLote = await store.rpcMovimentarEstoqueLote(
          normalizados.map((m) => ({
            key: m.key,
            operacao: m.operacao,
            quantidade: m.quantidade,
            produtoPatch: m.produtoPatch,
          })),
        );
        if (resLote && resLote.ok && Array.isArray(resLote.resultados) && resLote.resultados.length === normalizados.length) {
          resultados = resLote.resultados.map((r, idx) => ({
            id: normalizados[idx].id,
            key: normalizados[idx].key,
            operacao: normalizados[idx].operacao,
            saldoAnterior: Number(r.saldoAnterior || 0),
            saldoAtual: Number(r.saldoAtual || 0),
            saldoConfirmado: Number(r.saldoConfirmado ?? r.saldoAtual ?? 0),
            verificado: Boolean(r.verificado ?? true),
            produto: (r.produto && typeof r.produto === "object" ? r.produto : {}) as Record<string, unknown>,
          }));
        }
      } catch (rpcErr: any) {
        const msg = String(rpcErr?.message || rpcErr || "");
        if (/insuficiente/i.test(msg)) throw new StockMovementError(409, msg);
        if (/não encontrado|obrigatori|inválid/i.test(msg)) throw new StockMovementError(400, msg);
        throw rpcErr;
      }
    }

    // 2. Fallback seguro sob lock exclusivo por chave com pré-validação completa e rollback em caso de erro
    if (resultados.length === 0) {
      const valoresIniciais = await Promise.all(uniqueKeys.map((k) => store.get(k)));
      const estadoOriginalPorKey = new Map<string, Record<string, unknown> | null>();
      const estadoTrabalhoPorKey = new Map<string, Record<string, unknown> | null>();

      uniqueKeys.forEach((key, idx) => {
        const rawVal = valoresIniciais[idx];
        const parsed = typeof rawVal === "string" ? JSON.parse(rawVal) : (rawVal ?? null);
        estadoOriginalPorKey.set(key, parsed ? { ...parsed } : null);
        estadoTrabalhoPorKey.set(key, parsed ? { ...parsed } : null);
      });

      const planoExecucao: Array<{
        id: string;
        key: string;
        operacao: "entrada" | "saida" | "ajuste";
        quantidade: number;
        produtoPatch: Record<string, unknown>;
        saldoAnterior: number;
        saldoAtual: number;
        produtoFinal: Record<string, unknown>;
      }> = [];

      for (const m of normalizados) {
        const atual = estadoTrabalhoPorKey.get(m.key) ?? null;
        if (!atual && m.operacao === "saida") {
          throw new StockMovementError(404, `Produto não encontrado no estoque para saída (${m.id}).`);
        }
        const saldoAnterior = Number(atual?.qtdDisponivel ?? 0) || 0;
        let saldoAtual = saldoAnterior;
        if (m.operacao === "entrada") {
          saldoAtual = Number((saldoAnterior + m.quantidade).toFixed(4));
        } else if (m.operacao === "saida") {
          if (saldoAnterior + 0.0001 < m.quantidade) {
            throw new StockMovementError(
              409,
              `Saldo insuficiente no servidor para "${atual?.nome || m.id}" (disponível: ${saldoAnterior}, solicitado: ${m.quantidade}).`,
            );
          }
          saldoAtual = Number(Math.max(0, saldoAnterior - m.quantidade).toFixed(4));
        } else {
          saldoAtual = Number(Math.max(0, m.quantidade).toFixed(4));
        }

        const produtoCandidate = {
          ...(atual && typeof atual === "object" ? atual : {}),
          ...m.produtoPatch,
          id: m.id,
          qtdDisponivel: saldoAtual,
        };
        const validado = validateAndNormalizeStockProduct(produtoCandidate);
        if (!validado.ok) {
          throw new StockMovementError(400, validado.error);
        }

        estadoTrabalhoPorKey.set(m.key, validado.value);
        planoExecucao.push({
          ...m,
          saldoAnterior,
          saldoAtual,
          produtoFinal: validado.value,
        });
      }

      const chavesAlteradas: string[] = [];
      try {
        for (const step of planoExecucao) {
          let resRpc = null;
          if (store.rpcMovimentarEstoque) {
            resRpc = await store.rpcMovimentarEstoque(step.key, step.operacao, step.quantidade, step.produtoPatch);
          }
          if (resRpc && resRpc.ok) {
            chavesAlteradas.push(step.key);
            resultados.push({
              id: step.id,
              key: step.key,
              operacao: step.operacao,
              saldoAnterior: Number(resRpc.saldoAnterior || 0),
              saldoAtual: Number(resRpc.saldoAtual || 0),
              saldoConfirmado: Number(resRpc.saldoAtual || 0),
              verificado: true,
              produto: resRpc.produto,
            });
          } else {
            await store.set(step.key, step.produtoFinal);
            chavesAlteradas.push(step.key);
            resultados.push({
              id: step.id,
              key: step.key,
              operacao: step.operacao,
              saldoAnterior: step.saldoAnterior,
              saldoAtual: step.saldoAtual,
              saldoConfirmado: step.saldoAtual,
              verificado: true,
              produto: step.produtoFinal,
            });
          }
        }
      } catch (execErr) {
        for (const k of Array.from(new Set(chavesAlteradas))) {
          try {
            const orig = estadoOriginalPorKey.get(k);
            if (orig) await store.set(k, orig);
            else await store.del(k);
          } catch {
            // Melhor esforço no rollback
          }
        }
        throw execErr;
      }
    }

    // 3. Reafirmação final obrigatória direto na base persistida antes de confirmar ao cliente
    const esperadoPorKey = new Map<string, number>();
    for (const res of resultados) {
      esperadoPorKey.set(res.key, Number(res.saldoAtual));
    }

    const persistidosRaw = await Promise.all(uniqueKeys.map((k) => store.get(k)));
    const confirmadoPorKey = new Map<string, Record<string, unknown>>();
    uniqueKeys.forEach((key, idx) => {
      const rawVal = persistidosRaw[idx];
      const parsed = typeof rawVal === "string" ? JSON.parse(rawVal) : rawVal;
      if (!parsed || typeof parsed !== "object") {
        throw new StockMovementError(409, `Falha na reafirmação do estoque: item ${key} não encontrado após gravação.`);
      }
      const saldoPersisted = Number(parsed.qtdDisponivel ?? NaN);
      const saldoEsperado = Number(esperadoPorKey.get(key) ?? NaN);
      if (!Number.isFinite(saldoPersisted) || Math.abs(saldoPersisted - saldoEsperado) > 0.0001) {
        throw new StockMovementError(
          409,
          `Divergência detectada na reafirmação de "${parsed.nome || key}" (esperado: ${saldoEsperado}, encontrado: ${saldoPersisted}).`,
        );
      }
      confirmadoPorKey.set(key, parsed);
    });

    resultados = resultados.map((res) => {
      const prodConfirmado = confirmadoPorKey.get(res.key) || res.produto;
      return {
        ...res,
        saldoConfirmado: Number(prodConfirmado.qtdDisponivel ?? res.saldoAtual),
        verificado: true,
        produto: prodConfirmado,
      };
    });

    // 4. Enriquece a auditoria com os saldos reais confirmados pelo servidor
    if (auditMeta && typeof auditMeta === "object") {
      const resPorId = new Map<string, ResultadoMov>();
      for (const res of resultados) {
        resPorId.set(res.id, res);
      }
      const itensOrig = Array.isArray(auditMeta.itens) ? auditMeta.itens : [];
      const itensAudit = itensOrig.length > 0
        ? itensOrig.map((it: any) => {
            const match = resPorId.get(String(it?.id || "").trim());
            if (!match) return it;
            return {
              ...it,
              quantidadeAnterior: match.saldoAnterior,
              quantidadeAtual: match.saldoAtual,
              saldoConfirmado: match.saldoConfirmado,
              quantidadeEstoque: Number(Math.abs(match.saldoAtual - match.saldoAnterior).toFixed(4)),
              verificadoServidor: true,
            };
          })
        : resultados.map((res) => ({
            id: res.id,
            codigo: String((res.produto as any)?.codigo || ""),
            nome: String((res.produto as any)?.nome || ""),
            classificacao: (res.produto as any)?.classificacao,
            unidade: String((res.produto as any)?.unidade || "UN"),
            lote: String((res.produto as any)?.lote || ""),
            validade: String((res.produto as any)?.validade || ""),
            quantidade: Number(
              normalizados.find((n) => n.id === res.id)?.quantidade ?? Math.abs(res.saldoAtual - res.saldoAnterior),
            ),
            quantidadeEstoque: Number(Math.abs(res.saldoAtual - res.saldoAnterior).toFixed(4)),
            quantidadeAnterior: res.saldoAnterior,
            quantidadeAtual: res.saldoAtual,
            saldoConfirmado: res.saldoConfirmado,
            verificadoServidor: true,
          }));

      await writeStockAuditFromMeta({
        store,
        actor,
        auditMeta: {
          ...auditMeta,
          verificadoServidor: true,
          ...(resultados[0]
            ? {
                produtoId: auditMeta.produtoId || resultados[0].id,
                quantidadeAnterior: resultados[0].saldoAnterior,
                quantidadeAtual: resultados[0].saldoAtual,
              }
            : {}),
          itens: itensAudit,
        },
        scope,
        unidadeSlug,
      });
    }

    return { ok: true, verificado: true, resultados };
  });
};

// ── POST /produtos/movimentar ─────────────────────────────────────────────────
// Movimentação atômica (entrada, saída ou ajuste) com bloqueio exclusivo e reafirmação
app.post("/server/produtos/movimentar", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);
  if (!(await canManageStock(actor))) return deny(c, "stock_manage_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const raw = await c.req.json();
    const operacao = String(raw?.operacao || "").trim().toLowerCase() as "entrada" | "saida" | "ajuste";
    if (operacao !== "entrada" && operacao !== "saida" && operacao !== "ajuste") {
      return c.json({ error: "Operação inválida. Use entrada, saida ou ajuste." }, 400);
    }
    const movimentos = Array.isArray(raw?.movimentos) ? raw.movimentos : [];
    const out = await executarMovimentacaoAtomicaComReafirmacao({
      store,
      prefix: "produto:",
      operacao,
      movimentos,
      actor,
      auditMeta: raw?.audit,
      scope: "matriz",
    });
    return c.json(out);
  } catch (err) {
    console.log(`[produtos/movimentar] Erro: ${err}`);
    if (err instanceof StockMovementError) {
      return c.json({ error: err.message }, err.status as any);
    }
    return c.json({ error: `Erro ao movimentar estoque: ${err instanceof Error ? err.message : String(err)}` }, 500);
  }
});

app.delete("/server/produtos", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);
  if (!(await canManageStock(actor))) return deny(c, "stock_manage_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const produtosAnteriores = await store.getByPrefix("produto:").catch(() => []);
    const itensExcluidosAudit = (Array.isArray(produtosAnteriores) ? produtosAnteriores : [])
      .map((entry: any) => {
        try { return typeof entry === "string" ? JSON.parse(entry) : entry; }
        catch { return null; }
      })
      .filter(Boolean)
      .map((prod: any) => toStockAuditItem(prod));
    const count = await store.delByPrefix("produto:");
    if (itensExcluidosAudit.length > 0) {
      await writeAudit({
        type: "estoque_produto_excluido",
        scope: "matriz",
        produtoId: String(itensExcluidosAudit[0]?.id || ""),
        itens: itensExcluidosAudit,
        actor,
      }, store);
    }
    console.log(`[produtos] Deletados ${count} produtos`);
    return c.json({ ok: true, count });
  } catch (err) {
    console.log(`[produtos] Erro ao deletar por prefixo: ${err}`);
    return c.json({ error: `${err}` }, 500);
  }
});

// ── GET /estoque-unidade/:slug ────────────────────────────────────────────────
// Lista todos os produtos do estoque de uma unidade específica
app.get("/server/estoque-unidade/:slug", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const slug = c.req.param("slug");
  if (actor?.role !== 'gestor' && actor?.role !== 'admin') {
    const authUn = requireUnidadeSlug(actor, slug);
    if (!authUn.ok) return deny(c, authUn.reason);
  }
  try {
    const store = await getTenantKvForActor(actor);
    const unidade = await getUnidadeBySlug(store, slug);
    if (!unidade) return c.json({ error: "Unidade não encontrada." }, 404);
    const entries = await store.getByPrefix(unidadeStockPrefix(unidade));
    const produtos = entries
      .map((e: any) => {
        try { return typeof e === 'string' ? JSON.parse(e) : e; }
        catch { return null; }
      })
      .filter(Boolean);
    const canManage = actor?.role === 'gestor' || actor?.role === 'admin' || actor?.role === 'unidade' || (await canManageStock(actor));
    console.log(`[estoque-unidade] ${slug}: ${produtos.length} produtos`);
    return c.json({ produtos, permissions: { canManageStock: canManage } });
  } catch (err) {
    console.log(`[estoque-unidade] Erro ao listar: ${err}`);
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/estoque-unidade/:slug/historico", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const slug = c.req.param("slug");
  if (actor?.role !== 'gestor' && actor?.role !== 'admin') {
    const authUn = requireUnidadeSlug(actor, slug);
    if (!authUn.ok) return deny(c, authUn.reason);
  }
  try {
    const store = await getTenantKvForActor(actor);
    const eventos = await listStockAuditEvents(store, { scope: "unidade", unidadeSlug: slug });
    return c.json({ eventos });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

// ── POST /estoque-unidade/:slug ───────────────────────────────────────────────
// Salva um produto no estoque de uma unidade
app.post("/server/estoque-unidade/:slug", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const slug = c.req.param("slug");
  const hasStockManage = await canManageStock(actor);
  if (actor?.role !== 'gestor' && actor?.role !== 'admin' && !hasStockManage) {
    const authUn = requireUnidadeSlug(actor, slug);
    if (!authUn.ok) return deny(c, authUn.reason);
  }
  if (actor?.role !== 'gestor' && actor?.role !== 'admin' && actor?.role !== 'unidade' && !hasStockManage) {
    return deny(c, "stock_manage_not_allowed");
  }
  try {
    const store = await getTenantKvForActor(actor);
    const unidade = await getUnidadeBySlug(store, slug);
    if (!unidade) return c.json({ error: "Unidade não encontrada." }, 404);
    const normalized = validateAndNormalizeStockProduct(await c.req.json());
    if (!normalized.ok) return c.json({ error: normalized.error }, 400);
    await store.set(`${unidadeStockPrefix(unidade)}${normalized.value.id}`, normalized.value);
    console.log(`[estoque-unidade] ${slug}: salvo ${normalized.value.id}`);
    return c.json({ ok: true });
  } catch (err) {
    console.log(`[estoque-unidade] Erro ao salvar: ${err}`);
    return c.json({ error: `${err}` }, 500);
  }
});

// ── POST /estoque-unidade/:slug/lote ──────────────────────────────────────────
// Salva múltiplos produtos no estoque de uma unidade
app.post("/server/estoque-unidade/:slug/lote", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const slug = c.req.param("slug");
  const hasStockManage = await canManageStock(actor);
  if (actor?.role !== 'gestor' && actor?.role !== 'admin' && !hasStockManage) {
    const authUn = requireUnidadeSlug(actor, slug);
    if (!authUn.ok) return deny(c, authUn.reason);
  }
  if (actor?.role !== 'gestor' && actor?.role !== 'admin' && actor?.role !== 'unidade' && !hasStockManage) {
    return deny(c, "stock_manage_not_allowed");
  }
  try {
    const store = await getTenantKvForActor(actor);
    const unidade = await getUnidadeBySlug(store, slug);
    if (!unidade) return c.json({ error: "Unidade não encontrada." }, 404);
    const rawBody = await c.req.json();
    const normalized = Array.isArray(rawBody)
      ? validateAndNormalizeStockBatch({ produtos: rawBody })
      : validateAndNormalizeStockBatch(rawBody);
    if (!normalized.ok) return c.json({ error: normalized.error }, 400);
    const body = normalized.value;
    const filtrados = body.produtos as Record<string, unknown>[];
    const salvos = await persistirLoteEstoqueSeguro(
      store,
      unidadeStockPrefix(unidade),
      filtrados,
      Boolean((body as any)?.replace),
      Boolean((body as any)?.preservarSaldoServidor),
    );
    await writeStockAuditFromMeta({
      store,
      actor,
      auditMeta: Array.isArray(rawBody) ? null : body?.audit,
      scope: "unidade",
      unidadeSlug: slug,
    });
    console.log(`[estoque-unidade] ${slug}: lote de ${salvos.length} produtos`);
    return c.json({ ok: true, count: salvos.length });
  } catch (err) {
    console.log(`[estoque-unidade] Erro ao salvar lote: ${err}`);
    return c.json({ error: `Erro ao salvar lote: ${err}` }, 500);
  }
});

// ── POST /estoque-unidade/:slug/movimentar ────────────────────────────────────
// Movimentação atômica (entrada, saída ou ajuste) no estoque de uma unidade com lock e reafirmação
app.post("/server/estoque-unidade/:slug/movimentar", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const slug = c.req.param("slug");
  const hasStockManage = await canManageStock(actor);
  if (actor?.role !== 'gestor' && actor?.role !== 'admin' && !hasStockManage) {
    const authUn = requireUnidadeSlug(actor, slug);
    if (!authUn.ok) return deny(c, authUn.reason);
  }
  if (actor?.role !== 'gestor' && actor?.role !== 'admin' && actor?.role !== 'unidade' && !hasStockManage) {
    return deny(c, "stock_manage_not_allowed");
  }
  try {
    const store = await getTenantKvForActor(actor);
    const unidade = await getUnidadeBySlug(store, slug);
    if (!unidade) return c.json({ error: "Unidade não encontrada." }, 404);
    const raw = await c.req.json();
    const operacao = String(raw?.operacao || "").trim().toLowerCase() as "entrada" | "saida" | "ajuste";
    if (operacao !== "entrada" && operacao !== "saida" && operacao !== "ajuste") {
      return c.json({ error: "Operação inválida. Use entrada, saida ou ajuste." }, 400);
    }
    const movimentos = Array.isArray(raw?.movimentos) ? raw.movimentos : [];
    const out = await executarMovimentacaoAtomicaComReafirmacao({
      store,
      prefix: unidadeStockPrefix(unidade),
      operacao,
      movimentos,
      actor,
      auditMeta: raw?.audit,
      scope: "unidade",
      unidadeSlug: slug,
    });
    return c.json(out);
  } catch (err) {
    console.log(`[estoque-unidade/movimentar] ${slug} Erro: ${err}`);
    if (err instanceof StockMovementError) {
      return c.json({ error: err.message }, err.status as any);
    }
    return c.json({ error: `Erro ao movimentar estoque da unidade: ${err instanceof Error ? err.message : String(err)}` }, 500);
  }
});

app.get("/server/solicitacoes", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "solicitacoes", "read"))) return deny(c, "solicitacoes_read_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const entries = await store.getByPrefix("sol:");
    const solicitacoes = entries
      .map((e: any) => {
        try { return typeof e === "string" ? JSON.parse(e) : e; }
        catch { return null; }
      })
      .filter(Boolean)
      .sort((a: any, b: any) => String(b?.criadaEm || "").localeCompare(String(a?.criadaEm || "")));
    return c.json({ solicitacoes });
  } catch (err) {
    console.log(`[solicitacoes] Erro ao listar: ${err}`);
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/solicitacoes/:id", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "solicitacoes", "read"))) return deny(c, "solicitacoes_read_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const id = c.req.param("id");
    const solicitacao = await store.get(`sol:${id}`);
    if (!solicitacao) return c.json({ error: "Solicitação não encontrada" }, 404);
    if (actor?.role === 'unidade' && actor.unidadeSlug && solicitacao?.unidadeSlug && solicitacao.unidadeSlug !== actor.unidadeSlug) {
      return deny(c, 'unidade_solicitacao_mismatch');
    }
    return c.json({ solicitacao });
  } catch (err) {
    console.log(`[solicitacoes] Erro ao buscar: ${err}`);
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/solicitacoes/migrar-grupo", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canManageStock(actor)) && !(await canAccessModule(actor, "solicitacoes", "write"))) {
    return deny(c, "solicitacoes_write_not_allowed");
  }
  try {
    const store = await getTenantKvForActor(actor);
    const body = await c.req.json().catch(() => ({}));
    const grupoOrigemId = String(body?.grupoOrigemId || "").trim();
    const grupoOrigemNome = String(body?.grupoOrigemNome || "").trim();
    const grupoDestinoId = String(body?.grupoDestinoId || "").trim();
    const grupoDestinoNome = String(body?.grupoDestinoNome || "").trim();
    const grupoDestinoUnidade = String(body?.grupoDestinoUnidade || "").trim();

    if (!grupoOrigemId || !grupoDestinoId || !grupoDestinoNome) {
      return c.json({ error: "Informe grupoOrigemId, grupoDestinoId e grupoDestinoNome." }, 400);
    }

    const norm = (v: string) =>
      String(v || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();

    const origemNomeNorm = norm(grupoOrigemNome);
    const entries = await store.getByPrefix("sol:");
    const solicitacoes = entries
      .map((e: any) => {
        try { return typeof e === "string" ? JSON.parse(e) : e; }
        catch { return null; }
      })
      .filter(Boolean);

    let solicitacoesAtualizadas = 0;
    let itensAtualizados = 0;
    const agoraIso = new Date().toISOString();

    for (const sol of solicitacoes) {
      const status = String(sol?.status || "").trim();
      if (status !== "Pendente" && status !== "Aprovada") continue;
      const itens = Array.isArray(sol?.itens) ? sol.itens : [];
      if (itens.length === 0) continue;

      let mudouSol = false;
      const novosItens = itens.map((it: any) => {
        const rawCod = String(it?.codigo || "").trim();
        const codGrupoId = rawCod.toLowerCase().startsWith("grupo:") ? rawCod.slice(6).trim() : "";
        const bateuId = Boolean(codGrupoId) && codGrupoId === grupoOrigemId;
        const bateuNome = Boolean(origemNomeNorm) && norm(String(it?.produto || "")) === origemNomeNorm;

        if (!bateuId && !bateuNome) return it;

        mudouSol = true;
        itensAtualizados += 1;
        return {
          ...it,
          produto: grupoDestinoNome,
          codigo: `grupo:${grupoDestinoId}`,
          unidade: grupoDestinoUnidade || it?.unidade || "UN",
          grupoOriginalNome: it?.grupoOriginalNome || it?.produto || grupoOrigemNome,
          grupoOriginalCodigo: it?.grupoOriginalCodigo || rawCod || `grupo:${grupoOrigemId}`,
        };
      });

      if (mudouSol) {
        const solAtualizada = {
          ...sol,
          itens: novosItens,
          atualizadaEm: agoraIso,
        };
        await store.set(`sol:${sol.id}`, solAtualizada);
        solicitacoesAtualizadas += 1;
      }
    }

    await writeAudit(
      {
        type: "solicitacoes_grupo_migrado",
        grupoOrigemId,
        grupoOrigemNome,
        grupoDestinoId,
        grupoDestinoNome,
        solicitacoesAtualizadas,
        itensAtualizados,
        actor,
      },
      store,
    );

    return c.json({ ok: true, solicitacoesAtualizadas, itensAtualizados });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/solicitacoes/:slug", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  try {
    const store = await getTenantKvForActor(actor);
    const slug = c.req.param("slug");
    const authUn = requireUnidadeSlug(actor, slug);
    if (!authUn.ok && !(await canAccessModule(actor, "solicitacoes", "write"))) return deny(c, authUn.reason);
    const body = await c.req.json();
    const unidadeNome = String(body?.unidadeNome || slug);
    const itens = Array.isArray(body?.itens) ? body.itens : [];
    if (itens.length === 0) return c.json({ error: "itens deve ser um array não vazio" }, 400);

    const itemInvalido = itens.find((item: any) => {
      const produto = String(item?.produto || "").trim();
      const codigo = String(item?.codigo || "").trim();
      const quantidade = Number(item?.quantidade || 0);
      return !produto || !codigo || !Number.isFinite(quantidade) || quantidade <= 0;
    });
    if (itemInvalido) return c.json({ error: "Todos os itens devem informar produto, código e quantidade maior que 0." }, 400);

    const itensGrupo = itens.filter((item: any) => String(item?.codigo || "").trim().startsWith("grupo:"));
    const itensProduto = itens.filter((item: any) => !String(item?.codigo || "").trim().startsWith("grupo:"));

    if (itensGrupo.length > 0) {
      const matrizSlug = await getActorMatrizSlug(actor);
      if (!matrizSlug) return c.json({ error: "Laboratório não identificado." }, 400);

      const configuracao = await store.get(estoqueCatalogoKey(matrizSlug));
      const grupos = Array.isArray(configuracao?.grupos) ? configuracao.grupos : [];
      const grupoIds = new Set(
        grupos
          .map((grupo: any) => String(grupo?.id || "").trim())
          .filter(Boolean)
          .map((id: string) => `grupo:${id}`),
      );
      const grupoInvalido = itensGrupo.find((item: any) => !grupoIds.has(String(item?.codigo || "").trim()));
      if (grupoInvalido) {
        return c.json({ error: `Grupo personalizado inválido: ${String(grupoInvalido?.produto || "").trim() || "desconhecido"}.` }, 400);
      }
    }

    if (itensProduto.length > 0) {
      const entries = await store.getByPrefix("produto:");
      const produtos = entries
        .map((e) => {
          try {
            return typeof e === "string" ? JSON.parse(e) : e;
          } catch {
            return null;
          }
        })
        .filter(Boolean);
      const estoqueDisponivelMap = criarMapaEstoqueDisponivel(produtos as any);
      const validacao = validarLimiteSolicitacao(itensProduto, estoqueDisponivelMap);
      if (!validacao.ok) return c.json({ error: validacao.message }, 400);
    }

    const id = crypto.randomUUID();
    const solicitacao = {
      id,
      unidadeSlug: slug,
      unidadeNome,
      criadaEm: new Date().toISOString(),
      status: "Pendente",
      itens,
    };

    await store.set(`sol:${id}`, solicitacao);
    await writeAudit({ type: "solicitacao_criada", solicitacaoId: id, unidadeSlug: slug, actor, itens: itens.length }, store);
    console.log(`[solicitacoes] Criada ${id} (${slug}) — ${itens.length} itens`);
    return c.json({ ok: true, id });
  } catch (err) {
    console.log(`[solicitacoes] Erro ao criar: ${err}`);
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/solicitacoes/:id/status", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "solicitacoes", "write"))) return deny(c, "solicitacoes_write_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const id = c.req.param("id");
    const body = await c.req.json();
    const status = String(body?.status || "").trim();
    if (!status) return c.json({ error: "status obrigatório" }, 400);
    if (status === 'Enviada') return c.json({ error: "Use o endpoint /solicitacoes/:id/enviar para processar o envio" }, 400);

    const solicitacao = await store.get(`sol:${id}`);
    if (!solicitacao) return c.json({ error: "Solicitação não encontrada" }, 404);
    const atual = String(solicitacao?.status || '').trim();
    if (!canTransitionStatus(atual, status)) {
      return c.json({ error: `Transição inválida: ${atual} → ${status}` }, 400);
    }

    const atualizado = {
      ...solicitacao,
      status,
      atualizadaEm: new Date().toISOString(),
    };
    await store.set(`sol:${id}`, atualizado);
    await writeAudit({ type: "solicitacao_status", solicitacaoId: id, from: atual, to: status, actor }, store);
    console.log(`[solicitacoes] Status ${id} → ${status}`);
    return c.json({ ok: true });
  } catch (err) {
    console.log(`[solicitacoes] Erro ao atualizar status: ${err}`);
    return c.json({ error: `${err}` }, 500);
  }
});

app.get("/server/solicitacoes-unidade/:slug", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const slug = c.req.param("slug");
  if (actor?.role !== 'gestor' && !(await canAccessModule(actor, "solicitacoes", "read"))) {
    const authUn = requireUnidadeSlug(actor, slug);
    if (!authUn.ok) return deny(c, authUn.reason);
  }
  try {
    const store = await getTenantKvForActor(actor);
    const entries = await store.getByPrefix("sol:");
    const solicitacoes = entries
      .map((e: any) => {
        try { return typeof e === "string" ? JSON.parse(e) : e; }
        catch { return null; }
      })
      .filter(Boolean)
      .filter((s: any) => String(s?.unidadeSlug || '') === slug)
      .sort((a: any, b: any) => String(b?.criadaEm || "").localeCompare(String(a?.criadaEm || "")));
    return c.json({ solicitacoes });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

app.post("/server/solicitacoes/:id/enviar", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  if (!actor) return deny(c, "missing_principal");
  if (!(await canAccessModule(actor, "solicitacoes", "write"))) return deny(c, "solicitacoes_write_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    const selecoesRaw = (body?.selecoes ?? {}) as Record<
      string,
      { produtoId: string; quantidade: number } | Array<{ produtoId: string; quantidade: number }>
    >;

    const solicitacao = await store.get(`sol:${id}`);
    if (!solicitacao) return c.json({ error: "Solicitação não encontrada" }, 404);
    const decisoes = (body?.decisoes ?? solicitacao?.decisoes ?? {}) as Record<
      string,
      { status?: string; justificativa?: string }
    >;
    const statusAtual = String(solicitacao?.status || '').trim();
    if (statusAtual !== 'Aprovada') return c.json({ error: `Solicitação precisa estar Aprovada para enviar. Status atual: ${statusAtual}` }, 400);

    const slug = String(solicitacao?.unidadeSlug || '').trim();
    if (!slug) return c.json({ error: "Solicitação sem unidadeSlug" }, 400);
    const unidade = await getUnidadeBySlug(store, slug);
    if (!unidade) return c.json({ error: "Unidade não encontrada." }, 404);
    const itens = Array.isArray(solicitacao?.itens) ? solicitacao.itens : [];
    if (itens.length === 0) return c.json({ error: "Solicitação sem itens" }, 400);

    const entriesCentral = await store.getByPrefix("produto:");
    const produtosCentral = entriesCentral
      .map((e: any) => {
        try { return typeof e === 'string' ? JSON.parse(e) : e; }
        catch { return null; }
      })
      .filter(Boolean);
    const produtosPorId = new Map<string, any>(produtosCentral.map((p: any) => [String(p.id || ''), p]));

    const normalizarSelecoesItem = (
      raw: { produtoId: string; quantidade: number } | Array<{ produtoId: string; quantidade: number }> | undefined
    ): Array<{ produtoId: string; quantidade: number }> => {
      if (!raw) return [];
      const arr = Array.isArray(raw) ? raw : [raw];
      return arr
        .map((s) => ({
          produtoId: String(s?.produtoId || '').trim(),
          quantidade: Number(s?.quantidade || 0) || 0,
        }))
        .filter((s) => Boolean(s.produtoId) || s.quantidade > 0);
    };

    const itensAprovados = itens.filter((it: any) => {
      const dec = decisoes?.[String(it.id || '')] || solicitacao?.decisoes?.[String(it.id || '')];
      return dec?.status !== 'rejeitado' && it?.status !== 'rejeitado';
    });

    const deduzir: Record<string, number> = {};
    const lotesValidados: Array<{ produtoId: string; quantidade: number }> = [];

    for (const it of itensAprovados) {
      const listaSel = normalizarSelecoesItem(selecoesRaw?.[String(it.id || '')]);
      if (listaSel.length === 0) {
        return c.json({ error: `Seleção obrigatória para: ${it.produto}` }, 400);
      }
      for (const sel of listaSel) {
        if (!sel.produtoId) return c.json({ error: `Seleção obrigatória para: ${it.produto}` }, 400);
        if (sel.quantidade <= 0) return c.json({ error: `Quantidade inválida para: ${it.produto}` }, 400);
        const prod = produtosPorId.get(sel.produtoId);
        if (!prod) return c.json({ error: `Produto do estoque inválido para: ${it.produto}` }, 400);
        deduzir[sel.produtoId] = (deduzir[sel.produtoId] || 0) + sel.quantidade;
        const disp = Number(prod.qtdDisponivel || 0) || 0;
        if (deduzir[sel.produtoId] > Number((disp + 0.0001).toFixed(4))) {
          return c.json({ error: `Quantidade maior que o disponível para: ${it.produto}` }, 400);
        }
        lotesValidados.push(sel);
      }
    }

    const unidadeNomeDestino = String((unidade as any)?.nome || solicitacao?.unidadeNome || slug).trim();
    const totalQtdSolicitacao = Object.values(deduzir).reduce((acc, q) => acc + (Number(q) || 0), 0);
    const itensAuditCentral = Object.entries(deduzir).map(([pid, qtd]) => {
      const p = produtosPorId.get(pid);
      return {
        id: pid,
        codigo: String(p?.codigo || ""),
        nome: String(p?.nome || ""),
        classificacao: p?.classificacao,
        unidade: String(p?.unidade || "UN"),
        lote: String(p?.lote || ""),
        validade: String(p?.validade || ""),
        quantidade: Number(qtd || 0),
      };
    });

    const movimentosCentral = Object.entries(deduzir).map(([pid, qtd]) => ({
      id: pid,
      quantidade: qtd,
    }));
    await executarMovimentacaoAtomicaComReafirmacao({
      store,
      prefix: "produto:",
      operacao: "saida",
      movimentos: movimentosCentral,
      actor,
      auditMeta: {
        type: "movimentacao",
        movimento: "saida",
        quantidade: totalQtdSolicitacao,
        justificativa: `Envio de solicitação (${id}) para a unidade ${unidadeNomeDestino}`,
        itens: itensAuditCentral,
      },
      scope: "matriz",
    });

    const porUnidadeId = new Map<string, { id: string; quantidade: number; produtoPatch: Record<string, unknown> }>();
    for (const sel of lotesValidados) {
      const origem = produtosPorId.get(sel.produtoId);
      const itemId = String(origem?.id || sel.produtoId).trim();
      const prev = porUnidadeId.get(itemId);
      const qtd = Number(sel.quantidade || 0) || 0;
      const { qtdDisponivel: _qtdDisp, ...origemPatch } = (origem || {}) as Record<string, unknown>;
      porUnidadeId.set(itemId, {
        id: itemId,
        quantidade: Number((((prev?.quantidade || 0) + qtd)).toFixed(4)),
        produtoPatch: { ...origemPatch, id: itemId, qtdReservada: 0 },
      });
    }

    const itensAuditUnidade = Array.from(porUnidadeId.values()).map((mov) => {
      const p = produtosPorId.get(mov.id);
      return {
        id: mov.id,
        codigo: String(p?.codigo || ""),
        nome: String(p?.nome || ""),
        classificacao: p?.classificacao,
        unidade: String(p?.unidade || "UN"),
        lote: String(p?.lote || ""),
        validade: String(p?.validade || ""),
        quantidade: mov.quantidade,
      };
    });

    try {
      await executarMovimentacaoAtomicaComReafirmacao({
        store,
        prefix: unidadeStockPrefix(unidade),
        operacao: "entrada",
        movimentos: Array.from(porUnidadeId.values()),
        actor,
        auditMeta: {
          type: "movimentacao",
          movimento: "entrada",
          quantidade: totalQtdSolicitacao,
          justificativa: `Recebimento da solicitação (${id}) enviada pela Matriz`,
          itens: itensAuditUnidade,
        },
        scope: "unidade",
        unidadeSlug: slug,
      });
    } catch (errUnidade) {
      await executarMovimentacaoAtomicaComReafirmacao({
        store,
        prefix: "produto:",
        operacao: "entrada",
        movimentos: movimentosCentral,
        actor,
        auditMeta: {
          type: "movimentacao",
          movimento: "entrada",
          quantidade: totalQtdSolicitacao,
          justificativa: `Estorno automático da solicitação (${id}) por falha ao creditar unidade ${unidadeNomeDestino}`,
          itens: itensAuditCentral,
        },
        scope: "matriz",
      }).catch(() => null);
      throw errUnidade;
    }

    const atualizado = {
      ...solicitacao,
      status: 'Enviada',
      decisoes: Object.keys(decisoes).length > 0 ? decisoes : solicitacao?.decisoes,
      mensagemHistorico:
        typeof body?.mensagemHistorico === 'string' && body.mensagemHistorico.trim()
          ? body.mensagemHistorico.trim()
          : solicitacao?.mensagemHistorico,
      atualizadaEm: new Date().toISOString(),
      enviadaEm: new Date().toISOString(),
      autorizadaPor: actor?.email || undefined,
    };
    await store.set(`sol:${id}`, atualizado);
    await writeAudit({ type: "solicitacao_enviada", solicitacaoId: id, unidadeSlug: slug, actor, itens: itens.length }, store);
    await writeAudit({ type: "solicitacao_status", solicitacaoId: id, from: statusAtual, to: "Enviada", actor }, store);
    return c.json({ ok: true });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

// ── DELETE /produtos/:id ──────────────────────────────────────────────────────
app.delete("/server/produtos/:id", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);
  if (!(await canManageStock(actor))) return deny(c, "stock_manage_not_allowed");
  try {
    const store = await getTenantKvForActor(actor);
    const id = c.req.param("id");
    const produto = await store.get(`produto:${id}`);
    await store.del(`produto:${id}`);
    await writeAudit({
      type: "estoque_produto_excluido",
      scope: "matriz",
      produtoId: id,
      itens: produto ? [toStockAuditItem(produto)] : [],
      actor,
    }, store);
    return c.json({ ok: true });
  } catch (err) {
    return c.json({ error: `${err}` }, 500);
  }
});

// ── ROTAS DE IA / GEMINI (SERVIÇO SEGURO BACKEND) ─────────────────────────────
app.get("/server/ai/status", (c) => {
  const configured = Boolean(getGeminiApiKey());
  return c.json({
    configured,
    provider: "Google Gemini",
    models: {
      generation: "gemini-2.5-flash",
      embedding: "text-embedding-004",
    },
  });
});

app.post("/server/ai/pdf-extract", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);

  try {
    const body = await c.req.json().catch(() => ({}));
    const tipo = String(body?.tipo || 'itens').trim();
    const textoBruto = String(body?.textoBruto || '').trim();

    if (!textoBruto) {
      return c.json({
        sucesso: false,
        itens: [],
        mensagem: "Texto bruto para extração de IA não fornecido.",
      }, 400);
    }

    if (tipo === 'itens') {
      const prompt = `Você é um especialista em extração de dados de cotações e orçamentos farmacêuticos e hospitalares.
Extraia ESTRITAMENTE os itens/produtos da cotação do texto fornecido abaixo (originado de um PDF). 
Ignore cabeçalhos da empresa, totalizadores finais da nota, e informações de rodapé. Foque apenas na tabela de produtos.

Devolva a resposta EXCLUSIVAMENTE como um array JSON válido de objetos, sem formatação markdown (como \`\`\`json) e sem explicações.

Para cada produto encontrado, crie um objeto com exatamente estas chaves:
- "codigo": string (código do produto no fornecedor, se houver, senão "")
- "nomeProduto": string (nome do produto e sua apresentação/miligramagem)
- "fabricante": string (nome da marca ou laboratório, ex: MEDQUIM, EMS, DESCARPACK. Use "" se não encontrar)
- "quantidade": string (apenas os números da quantidade, ex: "100" ou "50")
- "unidade": string (a sigla da unidade de medida, ex: "UN", "CX", "AMP", "FR")
- "valorUnitario": string (apenas o valor numérico em reais, ex: "1.250,50" ou "5,00")
- "valorTotal": string (apenas o valor numérico em reais, ex: "500,00")
- "lote": string (se houver lote indicado na linha, senão "")
- "validade": string (se houver data de validade, senão "")

Texto do PDF:
${textoBruto.substring(0, 30000)}`;

      const { parsedJson, text } = await geminiGenerateContent(prompt, {
        responseMimeType: "application/json",
      });

      const itens = Array.isArray(parsedJson) ? parsedJson : [];
      return c.json({
        sucesso: true,
        itens,
        mensagem: `IA extraiu ${itens.length} itens com sucesso via backend seguro.`,
      });
    }

    if (tipo === 'apoio') {
      const produtos = Array.isArray(body?.produtos) ? body.produtos : [];
      if (produtos.length === 0) {
        return c.json({
          sucesso: true,
          itens: [],
          mensagem: "Nenhum produto enviado para enriquecimento da IA.",
        });
      }

      const prompt = `Você é um especialista em conciliação de dados farmacêuticos e hospitalares.
Abaixo, você tem um texto bruto extraído de um PDF de cotação/orçamento de fornecedor.
Você também receberá uma lista de produtos (em JSON) que foram detectados pelo nosso sistema nesse PDF.

Sua tarefa única é analisar o texto do PDF e retornar, para cada produto da lista, os seguintes campos:
1. "fabricante": O nome da marca, fabricante ou laboratório (ex: EMS, MEDLEY, CRISTALIA, EUROFARMA, BIOLAB, DESCARPACK, etc.). Retorne string vazia "" se não encontrar.
2. "unidadeConteudo": A quantidade por embalagem/unidade comercial (ex: "c/100", "c/50", "10 testes", "100ml", "10 amp", "CX C/100", etc.). Retorne string vazia "" se não encontrar.

Regras importantes:
- Não tente criar novos produtos ou mudar os dados dos produtos existentes.
- A resposta deve ser estritamente um array JSON válido de objetos, contendo exatamente as chaves:
  - "nomeProdutoOriginal": O exato nome do produto que passamos na lista.
  - "fabricante": O fabricante correspondente encontrado no texto do PDF.
  - "unidadeConteudo": A quantidade unitária (qtd por unit) correspondente encontrada no texto do PDF.
- Retorne APENAS o array JSON válido, sem qualquer tipo de formatação de bloco de código markdown (NÃO use \`\`\`json ou \`\`\`) e sem explicações.

Lista de produtos:
${JSON.stringify(produtos.map((p: any) => ({ nomeProdutoOriginal: p.nomeProduto, codigo: p.codigo || "" })), null, 2)}

Texto do PDF:
${textoBruto.substring(0, 30000)}`;

      const { parsedJson } = await geminiGenerateContent(prompt, {
        responseMimeType: "application/json",
      });

      const itens = Array.isArray(parsedJson) ? parsedJson : [];
      return c.json({
        sucesso: true,
        itens,
        mensagem: `IA de apoio identificou fabricante/embalagem para ${itens.length} produtos via backend.`,
      });
    }

    return c.json({ sucesso: false, erro: "Tipo de extração de IA inválido." }, 400);
  } catch (err: any) {
    console.error("Erro na rota de IA:", err);
    return c.json({
      sucesso: false,
      itens: [],
      mensagem: `Falha na IA: ${err?.message || String(err)}`,
    }, 500);
  }
});

// ── ROTAS DE IA / VÍNCULO AUTOMÁTICO DE GRUPOS DE ESTOQUE ──────────────────────
app.post("/server/estoque/grupos/sugerir", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);

  try {
    const store = await getTenantKvForActor(actor);
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";

    const body = await c.req.json().catch(() => ({}));
    const itens = Array.isArray(body?.itens) ? (body.itens as ItemEntradaXml[]) : [];

    if (itens.length === 0) {
      return c.json({ sucesso: true, itens: [] });
    }

    // Busca grupos configurados no catálogo da matriz
    const configuracao = await store.get(estoqueCatalogoKey(matrizSlug));
    let grupos = Array.isArray(configuracao?.grupos) ? configuracao.grupos : [];

    // Se a matriz ainda não tiver grupos salvos, utiliza a lista fornecida no body se houver
    if (grupos.length === 0 && Array.isArray(body?.gruposFallback)) {
      grupos = body.gruposFallback;
    }

    // Executa classificação em cascata
    const sugestoes = await classificarItensEmLote(matrizSlug, itens, grupos, store);

    return c.json({
      sucesso: true,
      tenantId: matrizSlug,
      total: sugestoes.length,
      itens: sugestoes,
    });
  } catch (err: any) {
    console.error("Erro na rota /estoque/grupos/sugerir:", err);
    return c.json({
      sucesso: false,
      itens: [],
      error: `Erro ao sugerir grupos: ${err?.message || String(err)}`,
    }, 500);
  }
});

app.post("/server/estoque/grupos/feedback", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);

  try {
    const store = await getTenantKvForActor(actor);
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";

    const body = await c.req.json().catch(() => ({}));
    const feedbacks = Array.isArray(body?.feedbacks) ? body.feedbacks : [];

    if (feedbacks.length === 0) {
      return c.json({ sucesso: true, processados: 0 });
    }

    // Registra feedbacks na memória e no log de auditoria
    for (const fb of feedbacks) {
      if (fb.xProd && fb.grupoIdEscolhido) {
        await registrarFeedbackMemoria(
          matrizSlug,
          {
            cnpjEmitente: fb.cnpjEmitente,
            cProd: fb.cProd,
            cEAN: fb.cEAN,
            descricao: fb.xProd,
            grupoIdEscolhido: fb.grupoIdEscolhido,
            grupoIdSugeridoAnteriormente: fb.grupoIdSugerido,
          },
          store
        );

        const foiConfirmado =
          !fb.grupoIdSugerido || fb.grupoIdSugerido === fb.grupoIdEscolhido;

        await registrarAuditoriaIa(
          matrizSlug,
          {
            descricao: fb.xProd,
            grupoSugeridoId: fb.grupoIdSugerido,
            grupoSugeridoNome: fb.grupoNomeSugerido,
            grupoFinalId: fb.grupoIdEscolhido,
            grupoFinalNome: fb.grupoNomeEscolhido,
            confianca: Number(fb.confianca || 0.95),
            camada: fb.camada || 'memoria',
            faixa: fb.faixa || 'auto',
            acao: foiConfirmado ? 'aceitou' : 'trocou',
          },
          store
        );
      }
    }

    return c.json({ sucesso: true, processados: feedbacks.length });
  } catch (err: any) {
    console.error("Erro na rota /estoque/grupos/feedback:", err);
    return c.json({
      sucesso: false,
      error: `Erro ao salvar feedback: ${err?.message || String(err)}`,
    }, 500);
  }
});

app.get("/server/estoque/grupos/metricas", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);

  try {
    const store = await getTenantKvForActor(actor);
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";

    const metricas = await obterMetricasIaTenant(matrizSlug, store);
    return c.json(metricas);
  } catch (err: any) {
    console.error("Erro na rota /estoque/grupos/metricas:", err);
    return c.json({
      sucesso: false,
      error: `Erro ao obter métricas da IA: ${err?.message || String(err)}`,
    }, 500);
  }
});

app.post("/server/estoque/grupos/checar-duplicidade", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const auth = requireRole(actor, ['gestor', 'auditoria', 'tecnico', 'recepcao', 'unidade']);
  if (!auth.ok) return deny(c, auth.reason);

  try {
    const store = await getTenantKvForActor(actor);
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";

    const body = await c.req.json().catch(() => ({}));
    const nomeNovo = String(body?.nome || '').trim();

    if (!nomeNovo) {
      return c.json({ temSimilar: false });
    }

    const configuracao = await store.get(estoqueCatalogoKey(matrizSlug));
    let grupos = Array.isArray(configuracao?.grupos) ? configuracao.grupos : [];
    if (grupos.length === 0 && Array.isArray(body?.gruposFallback)) {
      grupos = body.gruposFallback;
    }

    const nomeNovoLimpo = removerAcentosELimpar(nomeNovo);
    let grupoMaisSimilar: any = null;
    let maiorScore = 0;

    for (const g of grupos) {
      const gNomeLimpo = removerAcentosELimpar(g.nome);
      if (gNomeLimpo === nomeNovoLimpo) {
        maiorScore = 1.0;
        grupoMaisSimilar = g;
        break;
      }

      const score = pontuarCompatibilidadeGrupo(nomeNovo, g);
      if (score.score > maiorScore) {
        maiorScore = score.score;
        grupoMaisSimilar = g;
      }
    }

    const temSimilar = maiorScore >= 0.75;
    return c.json({
      temSimilar,
      similaridade: Math.round(maiorScore * 100),
      grupoSimilar: grupoMaisSimilar ? { id: grupoMaisSimilar.id, nome: grupoMaisSimilar.nome } : null,
    });
  } catch (err: any) {
    return c.json({ error: String(err) }, 500);
  }
});

// =============================================================================
//  Módulo de Equipamentos & Patrimônio (/server/equipamentos)
// =============================================================================
import {
  calcularMetricasEquipamentos,
  criarEvento,
  descreverLocal,
  equipamentoConfigKey,
  equipamentoEventoKey,
  equipamentoEventoPrefix,
  equipamentoItemKey,
  equipamentoItemPrefix,
  equipamentoSeqKey,
  formatarEquipamentoPublico,
  formatarPatrimonio,
  normalizarConfig,
  normalizarDadosEquipamento,
  proximoSequencial,
  type Equipamento,
  type EquipamentosConfig,
  CONFIG_PADRAO,
} from "./equipamentos.ts";

// ── Consulta Pública por QR Code (Sem Login Obrigatório) ─────────────────────
app.get("/server/equipamentos/publico/:patrimonio", async (c) => {
  const patrimonioParam = String(c.req.param("patrimonio") || "").trim().toUpperCase();
  if (!patrimonioParam) return c.json({ error: "Patrimônio não informado" }, 400);

  try {
    // 1. Tenta carregar do índice público global (acessível por qualquer smartphone anônimo na Vercel)
    const publicoGlobal = await hubKv.get(`equipamento:publico:${patrimonioParam}`);
    if (publicoGlobal) {
      return c.json({
        sucesso: true,
        equipamento: publicoGlobal,
      });
    }

    // 2. Busca no tenant do ator / padrão
    const actor = parsePrincipal(c.req.raw.headers);
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";
    const store = await getTenantKvForActor(actor);

    const prefix = equipamentoItemPrefix(matrizSlug);
    let itens = ((await store.getByPrefix(prefix)) || []) as Equipamento[];
    let encontrado = itens.find(
      (item) => item && String(item.patrimonio || "").toUpperCase() === patrimonioParam,
    );

    // 3. Fallback: Se não encontrou no tenant padrão, varre as matrizes registradas no hubKv
    if (!encontrado) {
      const matrizesRegistradas = ((await hubKv.getByPrefix("matrizes:")) || []) as any[];
      for (const m of matrizesRegistradas) {
        if (!m?.slug) continue;
        try {
          const mStore = await getTenantKvByMatrizSlug(m.slug);
          if (!mStore) continue;
          const itensM = ((await mStore.getByPrefix(equipamentoItemPrefix(m.slug))) || []) as Equipamento[];
          const itemAchado = itensM.find(
            (it) => it && String(it.patrimonio || "").toUpperCase() === patrimonioParam,
          );
          if (itemAchado) {
            encontrado = itemAchado;
            const cfgRaw = await mStore.get(equipamentoConfigKey(m.slug));
            const config = cfgRaw ? normalizarConfig(cfgRaw) : CONFIG_PADRAO;
            const publicoFormatado = formatarEquipamentoPublico(itemAchado, config, {
              nome: m.nome || undefined,
              logoUrl: m.logoUrl || undefined,
            });
            // Registra no índice público para as próximas consultas serem instantâneas
            await hubKv.set(`equipamento:publico:${patrimonioParam}`, publicoFormatado);
            return c.json({
              sucesso: true,
              equipamento: publicoFormatado,
            });
          }
        } catch {
          // Continua busca nas outras matrizes
        }
      }
    }

    if (!encontrado) {
      return c.json({ error: "Equipamento não encontrado" }, 404);
    }

    const cfgRaw = await store.get(equipamentoConfigKey(matrizSlug));
    const config = cfgRaw ? normalizarConfig(cfgRaw) : CONFIG_PADRAO;
    const matriz = await getMatrizBySlug(matrizSlug).catch(() => null);

    const matrizInfo = {
      nome: matriz?.nome || undefined,
      logoUrl: (matriz as any)?.logoUrl || undefined,
    };

    const publico = formatarEquipamentoPublico(encontrado, config, matrizInfo);
    await hubKv.set(`equipamento:publico:${patrimonioParam}`, publico);

    return c.json({
      sucesso: true,
      equipamento: publico,
    });
  } catch (err: any) {
    return c.json({ error: `Erro ao consultar patrimônio: ${err?.message || String(err)}` }, 500);
  }
});

// ── Configurações de Tipos, Logo e Prefixo ────────────────────────────────────
app.get("/server/equipamentos/config", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const temAcesso = await canAccessModule(actor, "equipamentos", "read");
  if (!temAcesso) return deny(c, "Sem permissão de leitura em equipamentos");

  try {
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";
    const store = await getTenantKvForActor(actor);
    const cfgRaw = await store.get(equipamentoConfigKey(matrizSlug));
    const config = cfgRaw ? normalizarConfig(cfgRaw) : CONFIG_PADRAO;
    return c.json({ sucesso: true, config });
  } catch (err: any) {
    return c.json({ error: String(err) }, 500);
  }
});

app.put("/server/equipamentos/config", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const temAcesso = await canAccessModule(actor, "equipamentos", "write");
  if (!temAcesso) return deny(c, "Sem permissão de escrita em equipamentos");

  try {
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";
    const store = await getTenantKvForActor(actor);
    const body = await c.req.json().catch(() => ({}));
    const novaConfig = normalizarConfig(body);
    await store.set(equipamentoConfigKey(matrizSlug), novaConfig);

    // Atualiza em lote os patrimônios dos equipamentos existentes para sincronizar com o novo prefixo/dígitos
    const prefix = equipamentoItemPrefix(matrizSlug);
    let existentes = ((await store.getByPrefix(prefix)) || []) as Equipamento[];
    let atualizouItens = false;

    for (const item of existentes) {
      if (typeof item.sequencial === "number" && item.sequencial > 0) {
        const novoPatrimonio = formatarPatrimonio(item.sequencial, novaConfig.prefixo, novaConfig.digitos);
        if (item.patrimonio !== novoPatrimonio) {
          item.patrimonio = novoPatrimonio;
          item.atualizadoEm = new Date().toISOString();
          await store.set(equipamentoItemKey(matrizSlug, item.id), item);
          atualizouItens = true;
        }
      }
    }

    if (atualizouItens) {
      existentes = ((await store.getByPrefix(prefix)) || []) as Equipamento[];
    }

    return c.json({
      sucesso: true,
      config: novaConfig,
      atualizouItens,
      equipamentos: existentes,
    });
  } catch (err: any) {
    return c.json({ error: String(err) }, 500);
  }
});

// ── Métricas do Dashboard ───────────────────────────────────────────────────
app.get("/server/equipamentos/metricas", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const temAcesso = await canAccessModule(actor, "equipamentos", "read");
  if (!temAcesso) return deny(c, "Sem permissão de leitura em equipamentos");

  try {
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";
    const store = await getTenantKvForActor(actor);
    const prefix = equipamentoItemPrefix(matrizSlug);
    let itens = ((await store.getByPrefix(prefix)) || []) as Equipamento[];

    // Restringe para a unidade do usuário se for perfil 'unidade'
    if (actor?.role === "unidade" && actor?.unidadeSlug) {
      itens = itens.filter((i) => i.localTipo === "unidade" && i.unidadeSlug === actor.unidadeSlug);
    }

    const metricas = calcularMetricasEquipamentos(itens);
    return c.json({ sucesso: true, metricas });
  } catch (err: any) {
    return c.json({ error: String(err) }, 500);
  }
});

// ── Listagem de Equipamentos ─────────────────────────────────────────────────
app.get("/server/equipamentos", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const temAcesso = await canAccessModule(actor, "equipamentos", "read");
  if (!temAcesso) return deny(c, "Sem permissão de leitura em equipamentos");

  try {
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";
    const store = await getTenantKvForActor(actor);
    const prefix = equipamentoItemPrefix(matrizSlug);
    let itens = ((await store.getByPrefix(prefix)) || []) as Equipamento[];

    // Isolamento para usuário de unidade
    if (actor?.role === "unidade" && actor?.unidadeSlug) {
      itens = itens.filter((i) => i.localTipo === "unidade" && i.unidadeSlug === actor.unidadeSlug);
    }

    // Ordenação decrescente por sequencial
    itens.sort((a, b) => (Number(b.sequencial) || 0) - (Number(a.sequencial) || 0));

    return c.json({ sucesso: true, equipamentos: itens });
  } catch (err: any) {
    return c.json({ error: String(err) }, 500);
  }
});

// ── Cadastro de Equipamento ──────────────────────────────────────────────────
app.post("/server/equipamentos", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const temAcesso = await canAccessModule(actor, "equipamentos", "write");
  if (!temAcesso) return deny(c, "Sem permissão para cadastrar equipamentos");

  try {
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";
    const store = await getTenantKvForActor(actor);
    const body = await c.req.json().catch(() => ({}));

    const cfgRaw = await store.get(equipamentoConfigKey(matrizSlug));
    const config = cfgRaw ? normalizarConfig(cfgRaw) : CONFIG_PADRAO;

    const validacao = normalizarDadosEquipamento(body, config);
    if ('erro' in validacao) {
      return c.json({ error: validacao.erro }, 400);
    }

    // Geração determinística do sequencial de patrimônio
    const prefix = equipamentoItemPrefix(matrizSlug);
    const existentes = ((await store.getByPrefix(prefix)) || []) as Equipamento[];
    const contadorAtual = await store.get(equipamentoSeqKey(matrizSlug));
    const proximoSeq = proximoSequencial(contadorAtual, existentes);

    // Salva novo contador
    await store.set(equipamentoSeqKey(matrizSlug), proximoSeq);

    const id = crypto.randomUUID();
    const agora = new Date().toISOString();
    const patrimonio = formatarPatrimonio(proximoSeq, config.prefixo, config.digitos);

    const novoEquipamento: Equipamento = {
      id,
      patrimonio,
      sequencial: proximoSeq,
      ...validacao.valor,
      criadoEm: agora,
      atualizadoEm: agora,
      criadoPor: actor?.email || actor?.name || "Sistema",
    };

    await store.set(equipamentoItemKey(matrizSlug, id), novoEquipamento);

    // Registra no índice público global acessível sem login via QR Code
    const matriz = await getMatrizBySlug(matrizSlug).catch(() => null);
    const pub = formatarEquipamentoPublico(novoEquipamento, config, {
      nome: matriz?.nome || undefined,
      logoUrl: (matriz as any)?.logoUrl || undefined,
    });
    await hubKv.set(`equipamento:publico:${patrimonio.toUpperCase()}`, pub);

    // Registra evento inicial
    const ev = criarEvento(id, "cadastro", `Equipamento cadastrado com patrimônio ${patrimonio}`, {
      de: undefined,
      para: descreverLocal(novoEquipamento),
      usuario: actor?.name || actor?.email,
    });
    await store.set(equipamentoEventoKey(matrizSlug, id, agora, ev.id), ev);

    return c.json({ sucesso: true, equipamento: novoEquipamento });
  } catch (err: any) {
    return c.json({ error: String(err) }, 500);
  }
});

// ── Detalhes do Equipamento e Histórico de Eventos ───────────────────────────
app.get("/server/equipamentos/:id", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const temAcesso = await canAccessModule(actor, "equipamentos", "read");
  if (!temAcesso) return deny(c, "Sem permissão de leitura em equipamentos");

  const id = String(c.req.param("id") || "").trim();
  try {
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";
    const store = await getTenantKvForActor(actor);
    const equipamento = (await store.get(equipamentoItemKey(matrizSlug, id))) as Equipamento | null;

    if (!equipamento) {
      return c.json({ error: "Equipamento não encontrado" }, 404);
    }

    // Isolamento por unidade
    if (actor?.role === "unidade" && actor?.unidadeSlug && equipamento.unidadeSlug !== actor.unidadeSlug) {
      return deny(c, "Equipamento não pertence a esta unidade");
    }

    // Busca eventos históricos
    const eventosPrefix = equipamentoEventoPrefix(matrizSlug, id);
    const eventos = ((await store.getByPrefix(eventosPrefix)) || []) as any[];
    eventos.sort((a, b) => new Date(b.criadoEm).getTime() - new Date(a.criadoEm).getTime());

    return c.json({ sucesso: true, equipamento, eventos });
  } catch (err: any) {
    return c.json({ error: String(err) }, 500);
  }
});

// ── Atualização / Edição de Equipamento ──────────────────────────────────────
app.put("/server/equipamentos/:id", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const temAcesso = await canAccessModule(actor, "equipamentos", "write");
  if (!temAcesso) return deny(c, "Sem permissão de escrita em equipamentos");

  const id = String(c.req.param("id") || "").trim();
  try {
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";
    const store = await getTenantKvForActor(actor);
    const atual = (await store.get(equipamentoItemKey(matrizSlug, id))) as Equipamento | null;

    if (!atual) return c.json({ error: "Equipamento não encontrado" }, 404);

    const cfgRaw = await store.get(equipamentoConfigKey(matrizSlug));
    const config = cfgRaw ? normalizarConfig(cfgRaw) : CONFIG_PADRAO;

    const body = await c.req.json().catch(() => ({}));
    const validacao = normalizarDadosEquipamento(body, config);
    if ('erro' in validacao) return c.json({ error: validacao.erro }, 400);

    const agora = new Date().toISOString();
    const atualizado: Equipamento = {
      ...atual,
      ...validacao.valor,
      atualizadoEm: agora,
    };

    await store.set(equipamentoItemKey(matrizSlug, id), atualizado);

    // Atualiza índice público global no hubKv
    const matriz = await getMatrizBySlug(matrizSlug).catch(() => null);
    const pub = formatarEquipamentoPublico(atualizado, config, {
      nome: matriz?.nome || undefined,
      logoUrl: (matriz as any)?.logoUrl || undefined,
    });
    await hubKv.set(`equipamento:publico:${atualizado.patrimonio.toUpperCase()}`, pub);

    const ev = criarEvento(id, "edicao", "Dados do equipamento atualizados", {
      usuario: actor?.name || actor?.email,
    });
    await store.set(equipamentoEventoKey(matrizSlug, id, agora, ev.id), ev);

    return c.json({ sucesso: true, equipamento: atualizado });
  } catch (err: any) {
    return c.json({ error: String(err) }, 500);
  }
});

// ── Transferência de Unidade / Setor / Responsável ───────────────────────────
app.post("/server/equipamentos/:id/transferir", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const temAcesso = await canAccessModule(actor, "equipamentos", "write");
  if (!temAcesso) return deny(c, "Sem permissão de escrita em equipamentos");

  const id = String(c.req.param("id") || "").trim();
  try {
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";
    const store = await getTenantKvForActor(actor);
    const item = (await store.get(equipamentoItemKey(matrizSlug, id))) as Equipamento | null;
    if (!item) return c.json({ error: "Equipamento não encontrado" }, 404);

    const body = await c.req.json().catch(() => ({}));
    const novoLocalTipo = body?.localTipo === "unidade" ? "unidade" : "matriz";
    const novoUnidadeSlug = novoLocalTipo === "unidade" ? String(body?.unidadeSlug || "").trim() : undefined;
    const novoUnidadeNome = novoLocalTipo === "unidade" ? String(body?.unidadeNome || "").trim() : undefined;
    const novoSetor = String(body?.setor || "").trim() || undefined;
    const novoResponsavel = String(body?.responsavelNome || "").trim() || undefined;

    const localAnterior = descreverLocal(item);

    item.localTipo = novoLocalTipo;
    item.unidadeSlug = novoUnidadeSlug;
    item.unidadeNome = novoUnidadeNome;
    item.setor = novoSetor;
    item.responsavelNome = novoResponsavel;
    item.atualizadoEm = new Date().toISOString();

    const localNovo = descreverLocal(item);
    await store.set(equipamentoItemKey(matrizSlug, id), item);

    const ev = criarEvento(id, "transferencia", `Transferido de [${localAnterior}] para [${localNovo}]`, {
      de: localAnterior,
      para: localNovo,
      usuario: actor?.name || actor?.email,
    });
    await store.set(equipamentoEventoKey(matrizSlug, id, item.atualizadoEm, ev.id), ev);

    return c.json({ sucesso: true, equipamento: item });
  } catch (err: any) {
    return c.json({ error: String(err) }, 500);
  }
});

// ── Registro de Manutenção ──────────────────────────────────────────────────
app.post("/server/equipamentos/:id/manutencao", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const temAcesso = await canAccessModule(actor, "equipamentos", "write");
  if (!temAcesso) return deny(c, "Sem permissão de escrita em equipamentos");

  const id = String(c.req.param("id") || "").trim();
  try {
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";
    const store = await getTenantKvForActor(actor);
    const item = (await store.get(equipamentoItemKey(matrizSlug, id))) as Equipamento | null;
    if (!item) return c.json({ error: "Equipamento não encontrado" }, 404);

    const body = await c.req.json().catch(() => ({}));
    const descricao = String(body?.descricao || "").trim();
    if (!descricao) return c.json({ error: "Informe a descrição da manutenção" }, 400);

    const custo = Number(body?.custo) || undefined;
    const novoStatus = body?.status === "em_uso" || body?.status === "estoque" || body?.status === "manutencao"
      ? body.status
      : item.status;

    item.status = novoStatus;
    item.atualizadoEm = new Date().toISOString();
    await store.set(equipamentoItemKey(matrizSlug, id), item);

    const ev = criarEvento(id, "manutencao", descricao, {
      custo,
      usuario: actor?.name || actor?.email,
    });
    await store.set(equipamentoEventoKey(matrizSlug, id, item.atualizadoEm, ev.id), ev);

    return c.json({ sucesso: true, equipamento: item });
  } catch (err: any) {
    return c.json({ error: String(err) }, 500);
  }
});

// ── Baixa Patrimonial ────────────────────────────────────────────────────────
app.post("/server/equipamentos/:id/baixa", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const temAcesso = await canAccessModule(actor, "equipamentos", "delete");
  if (!temAcesso) return deny(c, "Sem permissão para dar baixa em equipamentos");

  const id = String(c.req.param("id") || "").trim();
  try {
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";
    const store = await getTenantKvForActor(actor);
    const item = (await store.get(equipamentoItemKey(matrizSlug, id))) as Equipamento | null;
    if (!item) return c.json({ error: "Equipamento não encontrado" }, 404);

    const body = await c.req.json().catch(() => ({}));
    const motivo = String(body?.motivo || "").trim();
    const dataBaixa = String(body?.dataBaixa || "").trim();
    const responsavel = String(body?.responsavel || "").trim();
    const laudoTecnico = String(body?.laudoTecnico || "").trim();
    const motivoCategoria = String(body?.motivoCategoria || "").trim();
    const equipamentoAvaliadoEmManutencao = Boolean(body?.equipamentoAvaliadoEmManutencao);

    // Validações obrigatórias conforme etapas oficiais de baixa
    if (!motivo) {
      return c.json({ error: "O campo 'Motivo da Baixa' é obrigatório." }, 400);
    }
    if (!dataBaixa) {
      return c.json({ error: "O campo 'Data da Baixa' é obrigatório." }, 400);
    }
    if (!responsavel) {
      return c.json({ error: "O campo 'Responsável pela Baixa' é obrigatório." }, 400);
    }
    if (!laudoTecnico) {
      return c.json({ error: "O campo 'Laudo Técnico / Parecer de Retirada' é obrigatório." }, 400);
    }

    item.status = "baixado";
    item.atualizadoEm = new Date().toISOString();
    item.dadosBaixa = {
      motivo,
      motivoCategoria: motivoCategoria || undefined,
      dataBaixa,
      responsavel,
      laudoTecnico,
      equipamentoAvaliadoEmManutencao,
    };
    await store.set(equipamentoItemKey(matrizSlug, id), item);

    const catTexto = motivoCategoria ? `[${motivoCategoria}] ` : '';
    const descricaoEvento = `Baixa patrimonial: ${catTexto}${motivo}. Responsável: ${responsavel}. Laudo: ${laudoTecnico}`;
    const ev = criarEvento(id, "baixa", descricaoEvento, {
      usuario: responsavel || actor?.name || actor?.email,
    });
    ev.detalhes = item.dadosBaixa;
    await store.set(equipamentoEventoKey(matrizSlug, id, item.atualizadoEm, ev.id), ev);

    return c.json({ sucesso: true, equipamento: item });
  } catch (err: any) {
    return c.json({ error: String(err) }, 500);
  }
});

// ── Descarte Ecológico / Técnico ───────────────────────────────────────────
app.post("/server/equipamentos/:id/descarte", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const temAcesso = await canAccessModule(actor, "equipamentos", "delete");
  if (!temAcesso) return deny(c, "Sem permissão para registrar descarte de equipamentos");

  const id = String(c.req.param("id") || "").trim();
  try {
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";
    const store = await getTenantKvForActor(actor);
    const item = (await store.get(equipamentoItemKey(matrizSlug, id))) as Equipamento | null;
    if (!item) return c.json({ error: "Equipamento não encontrado" }, 404);

    const body = await c.req.json().catch(() => ({}));
    const destinatario = String(body?.destinatario || "").trim();
    const dataDescarte = String(body?.dataDescarte || "").trim() || new Date().toISOString().slice(0, 10);
    const responsavel = String(body?.responsavel || "").trim();
    const certificadoDestinacao = String(body?.certificadoDestinacao || "").trim();
    const checklistConformidade = Array.isArray(body?.checklistConformidade) ? body.checklistConformidade : [];
    const observacoes = String(body?.observacoes || "").trim();

    if (!destinatario) {
      return c.json({ error: "Informe o destinatário ou empresa responsável pelo descarte." }, 400);
    }
    if (!responsavel) {
      return c.json({ error: "Informe o responsável pelo acompanhamento do descarte." }, 400);
    }

    item.status = "descartado";
    item.atualizadoEm = new Date().toISOString();
    item.dadosDescarte = {
      destinatario,
      dataDescarte,
      responsavel,
      certificadoDestinacao: certificadoDestinacao || undefined,
      checklistConformidade,
      observacoes: observacoes || undefined,
    };
    await store.set(equipamentoItemKey(matrizSlug, id), item);

    const certTexto = certificadoDestinacao ? ` (Certificado CDF/MTR: ${certificadoDestinacao})` : '';
    const descricaoEvento = `Descarte ambientalmente correto concluído: ${destinatario}${certTexto}. Responsável: ${responsavel}.`;
    const ev = criarEvento(id, "descarte", descricaoEvento, {
      usuario: responsavel || actor?.name || actor?.email,
    });
    ev.detalhes = item.dadosDescarte;
    await store.set(equipamentoEventoKey(matrizSlug, id, item.atualizadoEm, ev.id), ev);

    return c.json({ sucesso: true, equipamento: item });
  } catch (err: any) {
    return c.json({ error: String(err) }, 500);
  }
});

// ── Marcar Etiqueta Como Impressa ───────────────────────────────────────────
app.post("/server/equipamentos/:id/marcar-etiqueta", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const temAcesso = await canAccessModule(actor, "equipamentos", "write");
  if (!temAcesso) return deny(c, "Sem permissão de escrita em equipamentos");

  const id = String(c.req.param("id") || "").trim();
  try {
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";
    const store = await getTenantKvForActor(actor);
    const item = (await store.get(equipamentoItemKey(matrizSlug, id))) as Equipamento | null;
    if (!item) return c.json({ error: "Equipamento não encontrado" }, 404);

    const agora = new Date().toISOString();
    item.etiquetaImpressaEm = agora;
    item.atualizadoEm = agora;
    await store.set(equipamentoItemKey(matrizSlug, id), item);

    const ev = criarEvento(id, "etiqueta", "Etiqueta patrimonial emitida", {
      usuario: actor?.name || actor?.email,
    });
    await store.set(equipamentoEventoKey(matrizSlug, id, agora, ev.id), ev);

    return c.json({ sucesso: true, equipamento: item });
  } catch (err: any) {
    return c.json({ error: String(err) }, 500);
  }
});

// ── Exclusão Definitiva (apenas cadastros por engano sem etiqueta) ────────────
app.delete("/server/equipamentos/:id", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const temAcesso = await canAccessModule(actor, "equipamentos", "delete");
  if (!temAcesso) return deny(c, "Sem permissão para excluir equipamentos");

  const id = String(c.req.param("id") || "").trim();
  try {
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";
    const store = await getTenantKvForActor(actor);
    const item = (await store.get(equipamentoItemKey(matrizSlug, id))) as Equipamento | null;
    if (!item) return c.json({ error: "Equipamento não encontrado" }, 404);

    // Se já teve etiqueta impressa ou manutenção, deve ser feita Baixa Patrimonial
    if (item.etiquetaImpressaEm) {
      return c.json({
        error: "Este equipamento já teve etiqueta impressa e possui registro oficial. Utilize a 'Baixa Patrimonial'.",
      }, 400);
    }

    await store.del(equipamentoItemKey(matrizSlug, id));
    return c.json({ sucesso: true, removido: id });
  } catch (err: any) {
    return c.json({ error: String(err) }, 500);
  }
});

// =============================================================================
// Notificações e Web Push Centralizados
// =============================================================================

// Retorna a chave pública VAPID efetivamente ativa no servidor para sincronização do navegador
app.get("/server/notificacoes/vapid-public-key", (c) => {
  return c.json({ ok: true, publicKey: getVapidPublicKey() });
});

// Salvar / Atualizar Inscrição Push do Usuário Logado
app.post("/server/notificacoes/subscribe", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const emailHeader = String(c.req.raw.headers.get("x-user-email") || "").trim().toLowerCase();
  let body: any = {};
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }
  const bodyUserId = String(body?.userId || "").trim().toLowerCase();
  const userId = actor?.email || emailHeader || bodyUserId;
  if (!userId) {
    return c.json({ error: "Usuário não autenticado." }, 401);
  }

  try {
    const endpoint = String(body?.endpoint || "").trim();
    const p256dh = String(body?.keys?.p256dh || "").trim();
    const auth = String(body?.keys?.auth || "").trim();
    const userAgent = String(body?.userAgent || c.req.raw.headers.get("user-agent") || "");
    const previousEndpoint = body?.previousEndpoint ? String(body.previousEndpoint).trim() : undefined;

    if (!endpoint || !p256dh || !auth) {
      return c.json({ error: "endpoint, keys.p256dh e keys.auth são obrigatórios." }, 400);
    }

    const inscricao = await salvarInscricaoPush(
      {
        userId,
        endpoint,
        p256dh,
        auth,
        userAgent,
        previousEndpoint,
      },
      hubKv
    );

    return c.json({ ok: true, inscricao });
  } catch (err: any) {
    return c.json({ error: String(err?.message || err) }, 500);
  }
});

// Listar Notificações do Usuário Logado
app.get("/server/notificacoes", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const emailHeader = String(c.req.raw.headers.get("x-user-email") || "").trim().toLowerCase();
  const userId = actor?.email || emailHeader;
  if (!userId) {
    return c.json({ error: "Usuário não autenticado." }, 401);
  }

  try {
    const resultado = await listarNotificacoesUsuario(userId, 50, hubKv);
    return c.json({ ok: true, ...resultado });
  } catch (err: any) {
    return c.json({ error: String(err?.message || err) }, 500);
  }
});

// Marcar / Apagar Notificações Lidas (aceita PATCH e POST)
const handleNotificacoesLidas = async (c: any) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const emailHeader = String(c.req.raw.headers.get("x-user-email") || "").trim().toLowerCase();
  const userId = actor?.email || emailHeader;
  if (!userId) {
    return c.json({ error: "Usuário não autenticado." }, 401);
  }

  try {
    const body = await c.req.json().catch(() => ({}));
    const id = body?.id ? String(body.id) : undefined;
    const todas = Boolean(body?.todas);

    const resultado = await marcarNotificacoesLidas(
      {
        userId,
        id,
        todas,
      },
      hubKv
    );

    return c.json({ ok: true, ...resultado });
  } catch (err: any) {
    return c.json({ error: String(err?.message || err) }, 500);
  }
};

app.patch("/server/notificacoes/lidas", handleNotificacoesLidas);
app.post("/server/notificacoes/lidas", handleNotificacoesLidas);

// Envio Centralizado de Notificações
app.post("/server/notificacoes/enviar", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const emailHeader = String(c.req.raw.headers.get("x-user-email") || "").trim().toLowerCase();
  const actorEmail = actor?.email || emailHeader;
  if (!actorEmail && !actor) {
    return c.json({ error: "Usuário não autenticado." }, 401);
  }

  try {
    const body = await c.req.json();
    const matrizSlug = (await getActorMatrizSlug(actor)) || body?.matrizSlug;

    const resultado = await enviarNotificacaoCentralizada(
      {
        tipo_evento: String(body?.tipo_evento || ""),
        titulo: String(body?.titulo || ""),
        mensagem: String(body?.mensagem || ""),
        url_destino: body?.url_destino ? String(body.url_destino) : undefined,
        url_rota: body?.url_rota ? String(body.url_rota) : undefined,
        url_app: body?.url_app ? String(body.url_app) : undefined,
        url_alarme: body?.url_alarme ? String(body.url_alarme) : undefined,
        actions: Array.isArray(body?.actions) ? body.actions : undefined,
        userId: body?.userId ? String(body.userId) : undefined,
        matrizSlug,
      },
      hubKv
    );

    return c.json(resultado);
  } catch (err: any) {
    return c.json({ error: String(err?.message || err) }, 500);
  }
});

// Rotina Cron (pg_cron a cada 5 min): Dispara Web Push de alarme 30 min antes da coleta
app.post("/server/notificacoes/cron/alarmes-coleta", async (c) => {
  const authHeader = String(c.req.raw.headers.get("authorization") || "").trim();
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const cronSecretHeader = String(c.req.raw.headers.get("x-cron-secret") || "").trim();
  const serviceRoleKey = String(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "").trim();
  const expectedCronSecret = String(Deno.env.get("CRON_SECRET") || "").trim();
  const actor = parsePrincipal(c.req.raw.headers);

  const autorizadoServiceRole = Boolean(serviceRoleKey && bearerToken && bearerToken === serviceRoleKey);
  const autorizadoCronSecret = Boolean(expectedCronSecret && cronSecretHeader && cronSecretHeader === expectedCronSecret);
  const autorizadoGestor = Boolean(actor && (actor.role === "admin" || actor.role === "gestor"));

  if (!autorizadoServiceRole && !autorizadoCronSecret && !autorizadoGestor) {
    return c.json({ error: "Não autorizado para executar rotina de alarmes." }, 401);
  }

  try {
    const resultado = await processarAlarmesColetas30Min(hubKv);
    return c.json(resultado);
  } catch (err: any) {
    return c.json({ error: String(err?.message || err) }, 500);
  }
});

// =============================================================================
// Conferência Diária de Etiquetas via PDF (WorkLab Web) + IA na Triagem
// =============================================================================

// 1. Extração estruturada de um lote de páginas (40-50 páginas) via IA (GEMINI_API_KEY)
app.post("/server/coleta/conferencia-pdf/extrair", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const emailHeader = String(c.req.raw.headers.get("x-user-email") || "").trim().toLowerCase();
  if (!actor && !emailHeader) {
    return c.json({ error: "Usuário não autenticado." }, 401);
  }

  try {
    const body = await c.req.json();
    const paginas = Array.isArray(body?.paginas) ? body.paginas : [];
    if (paginas.length === 0) {
      return c.json({ error: "Nenhuma página de texto enviada para extração." }, 400);
    }
    if (paginas.length > 60) {
      return c.json({ error: "Envie lotes de no máximo 60 páginas por requisição." }, 400);
    }

    const resultado = await extrairEtiquetasLotePdfComIa(paginas, {
      indiceLote: Number(body?.indiceLote) || undefined,
      totalLotes: Number(body?.totalLotes) || undefined,
    });

    return c.json({
      ok: true,
      ...resultado,
    });
  } catch (err: any) {
    const status = err instanceof GeminiApiError && err.type === "MISSING_API_KEY" ? 500 : 502;
    return c.json(
      { error: String(err?.message || "Erro ao extrair etiquetas do lote via IA.") },
      status
    );
  }
});

// 2. Salvar relatório de pendências e disparar notificação direcionada para a unidade responsável
app.post("/server/coleta/conferencia-pdf/notificar-unidade", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const emailHeader = String(c.req.raw.headers.get("x-user-email") || "").trim().toLowerCase();
  const actorEmail = actor?.email || emailHeader;
  if (!actor && !actorEmail) {
    return c.json({ error: "Usuário não autenticado." }, 401);
  }

  try {
    const body = await c.req.json();
    const matrizSlug = (await getActorMatrizSlug(actor)) || String(body?.matrizSlug || "default");
    const etiquetasPendentes = Array.isArray(body?.etiquetas_pendentes)
      ? body.etiquetas_pendentes
      : [];

    if (etiquetasPendentes.length === 0) {
      return c.json({ error: "Nenhuma etiqueta pendente informada para notificação." }, 400);
    }

    const unidadeSigla = String(body?.unidade_sigla || "").trim().toUpperCase();
    const unidadeNome = String(body?.unidade_nome || unidadeSigla || "").trim();
    const unidadeSlug = String(body?.unidade_slug || unidadeSigla || "").trim().toLowerCase();
    const dataReferencia = String(body?.data_referencia || "").trim();

    if (!unidadeNome && !unidadeSigla) {
      return c.json({ error: "Unidade responsável não informada." }, 400);
    }

    const resultado = await salvarENotificarAlertaUnidade(hubKv, {
      matrizSlug,
      dataReferencia,
      unidadeSigla,
      unidadeNome,
      unidadeSlug,
      etiquetasPendentes,
      observacao: body?.observacao ? String(body.observacao) : undefined,
      criadoPorNome: String(body?.criado_por_nome || actor?.email || actorEmail || "Triagem"),
      criadoPorEmail: actorEmail || "",
    });

    return c.json({
      ok: true,
      ...resultado,
    });
  } catch (err: any) {
    return c.json({ error: String(err?.message || err) }, 500);
  }
});

// 3. Buscar alertas pendentes de conferência PDF para a unidade do usuário logado (destaque ao abrir o sistema)
app.get("/server/coleta/conferencia-pdf/alertas/minha-unidade", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const unidadeHeader = String(c.req.raw.headers.get("x-unidade-slug") || "").trim();
  const unidadeSlug = String(actor?.unidadeSlug || unidadeHeader || "").trim();

  if (!unidadeSlug || unidadeSlug === "matriz" || unidadeSlug === "__matriz__") {
    return c.json({ ok: true, alertas: [] });
  }

  try {
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";
    const alertas = await listarAlertasPendentesParaUnidadeUsuario(hubKv, matrizSlug, unidadeSlug);
    return c.json({ ok: true, alertas });
  } catch (err: any) {
    return c.json({ error: String(err?.message || err) }, 500);
  }
});

// 4. Confirmar ciência de um alerta pela unidade
app.post("/server/coleta/conferencia-pdf/alertas/:id/ciente", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const emailHeader = String(c.req.raw.headers.get("x-user-email") || "").trim().toLowerCase();
  const actorEmail = actor?.email || emailHeader;
  if (!actor && !actorEmail) {
    return c.json({ error: "Usuário não autenticado." }, 401);
  }

  try {
    const alertaId = String(c.req.param("id") || "").trim();
    if (!alertaId) {
      return c.json({ error: "ID do alerta não informado." }, 400);
    }
    const body = await c.req.json().catch(() => ({}));
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";
    const atualizado = await marcarAlertaComoCiente(hubKv, matrizSlug, alertaId, {
      nome: String(body?.nome || actorEmail || "Usuário da Unidade"),
      email: actorEmail || "",
    });

    if (!atualizado) {
      return c.json({ error: "Alerta não encontrado." }, 404);
    }

    return c.json({ ok: true, alerta: atualizado });
  } catch (err: any) {
    return c.json({ error: String(err?.message || err) }, 500);
  }
});

// 5. Listar histórico de alertas disparados na matriz (para acompanhamento na Triagem)
app.get("/server/coleta/conferencia-pdf/alertas", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const emailHeader = String(c.req.raw.headers.get("x-user-email") || "").trim().toLowerCase();
  if (!actor && !emailHeader) {
    return c.json({ error: "Usuário não autenticado." }, 401);
  }

  try {
    const matrizSlug = (await getActorMatrizSlug(actor)) || "default";
    const alertas = await listarAlertasPorMatriz(hubKv, matrizSlug);
    return c.json({ ok: true, alertas: alertas.slice(0, 50) });
  } catch (err: any) {
    return c.json({ error: String(err?.message || err) }, 500);
  }
});

// 6. Exclusão definitiva de Comanda de Etiquetas na Triagem (via service_role — KV + eventos Amostras)
app.post("/server/coleta/excluir-comanda", async (c) => {
  const actor = parsePrincipal(c.req.raw.headers);
  const emailHeader = String(c.req.raw.headers.get("x-user-email") || "").trim().toLowerCase();
  if (!actor && !emailHeader) {
    return c.json({ error: "Usuário não autenticado." }, 401);
  }

  try {
    const body = await c.req.json().catch(() => ({}));
    const id = String(body?.id || "").trim();
    const codigo = String(body?.codigo || "").trim();
    const dataStr = String(body?.data || "").trim();
    const unidadeStr = String(body?.unidade || "").trim();
    const codigosBarras = Array.isArray(body?.codigosBarras)
      ? body.codigosBarras.map((b: any) => String(b || "").trim().toUpperCase()).filter(Boolean)
      : [];

    if (!id && !codigo) {
      return c.json({ error: "Informe o id ou código da comanda para exclusão." }, 400);
    }

    const normChave = (cod?: string, dt?: string) =>
      `${String(cod || "").trim().toLowerCase()}__${String(dt || "").trim()}`;
    const chaveAlvo = codigo ? normChave(codigo, dataStr) : "";

    const correspondeAlvo = (item: any): boolean => {
      if (!item || typeof item !== "object") return false;
      const itemId = String(item.id || "").trim();
      if (id) return itemId === id;
      if (chaveAlvo && normChave(item.codigo, item.data) === chaveAlvo) return true;
      return false;
    };

    const COLETAS_GLOBAL_KEY = "global:rastreabilidade:coletas_v2";
    const COLETAS_EXCLUIDAS_KEY = "global:rastreabilidade:coletas_excluidas_v1";
    const COLETA_ITEM_PREFIX = "coleta:item:";

    // 1. Localiza e deleta todas as chaves individuais coleta:item:* correspondentes no KV via service_role
    const idsParaDeletar = new Set<string>();
    if (id) idsParaDeletar.add(id);

    const itensIndividuais = (await hubKv.getByPrefix(COLETA_ITEM_PREFIX).catch(() => [])) as any[];
    for (const raw of itensIndividuais || []) {
      if (correspondeAlvo(raw) && raw?.id) {
        idsParaDeletar.add(String(raw.id).trim());
      }
    }

    let deletedKvCount = 0;
    for (const idDel of idsParaDeletar) {
      try {
        await hubKv.del(`${COLETA_ITEM_PREFIX}${idDel}`);
        deletedKvCount += 1;
      } catch {
        // segue
      }
    }

    // 1b. Persiste tombstone permanente dos IDs excluídos para impedir ressuscitação por outras abas/F5
    try {
      const excluidosRaw = (await hubKv.get(COLETAS_EXCLUIDAS_KEY)) as any;
      const listaAtualExcluidos: string[] = Array.isArray(excluidosRaw)
        ? excluidosRaw
        : Array.isArray(excluidosRaw?.ids)
          ? excluidosRaw.ids
          : [];
      const setExcluidos = new Set<string>(listaAtualExcluidos.map((x) => String(x || "").trim()).filter(Boolean));
      for (const idDel of idsParaDeletar) {
        setExcluidos.add(idDel);
      }
      const listaFinalExcluidos = Array.from(setExcluidos).slice(-1000);
      await hubKv.set(COLETAS_EXCLUIDAS_KEY, {
        _atualizadoEm: Date.now(),
        ids: listaFinalExcluidos,
      });
    } catch (err) {
      console.warn("[coleta/excluir-comanda] Falha ao gravar tombstone de exclusão:", err);
    }

    // 2. Atualiza a chave global global:rastreabilidade:coletas_v2 removendo a comanda
    try {
      const globalRaw = (await hubKv.get(COLETAS_GLOBAL_KEY)) as any;
      if (globalRaw && typeof globalRaw === "object") {
        const listaOriginal = Array.isArray(globalRaw)
          ? globalRaw
          : Array.isArray(globalRaw.itens)
            ? globalRaw.itens
            : [];
        const listaFiltrada = listaOriginal.filter(
          (item: any) => !correspondeAlvo(item) && !idsParaDeletar.has(String(item?.id || "").trim())
        );
        if (listaFiltrada.length !== listaOriginal.length) {
          await hubKv.set(COLETAS_GLOBAL_KEY, {
            _atualizadoEm: Date.now(),
            itens: listaFiltrada,
          });
        }
      }
    } catch (err) {
      console.warn("[coleta/excluir-comanda] Falha ao atualizar chave global:", err);
    }

    // 3. Remove eventos correspondentes em Amostras (para não recriar no sync da Triagem)
    let deletedAmostrasCount = 0;
    if (codigosBarras.length > 0) {
      try {
        const store = await getTenantKvForActor(actor);
        const events = await listAmostrasEvents(store);
        const codigosSet = new Set(codigosBarras);

        const mBr = dataStr.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        const dataIso = mBr
          ? `${mBr[3]}-${mBr[2]}-${mBr[1]}`
          : /^\d{4}-\d{2}-\d{2}$/.test(dataStr)
            ? dataStr
            : "";

        // Janela de +-1 dia para cobrir fuso horário UTC vs BRT
        const datasValidas = new Set<string>();
        if (dataIso) {
          datasValidas.add(dataIso);
          const dtBase = new Date(`${dataIso}T12:00:00Z`);
          if (!Number.isNaN(dtBase.getTime())) {
            const dAnt = new Date(dtBase.getTime() - 86400000).toISOString().slice(0, 10);
            const dPos = new Date(dtBase.getTime() + 86400000).toISOString().slice(0, 10);
            datasValidas.add(dAnt);
            datasValidas.add(dPos);
          }
        }

        const normUnidade = unidadeStr
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .trim();

        const matches = (events || []).filter((ev: any) => {
          const bc = String(ev?.barcode || "").trim().toUpperCase();
          if (!bc || !codigosSet.has(bc)) return false;

          if (datasValidas.size > 0) {
            const ts = String(ev?.event_timestamp || "").trim();
            const evDay = String(ev?.send_date || "").trim() || (ts ? ts.slice(0, 10) : "");
            if (evDay && !datasValidas.has(evDay)) return false;
          }

          if (normUnidade && ev?.unit_name) {
            const evUn = String(ev.unit_name)
              .normalize("NFD")
              .replace(/[\u0300-\u036f]/g, "")
              .toLowerCase()
              .trim();
            if (evUn && !evUn.includes(normUnidade) && !normUnidade.includes(evUn)) {
              return false;
            }
          }
          return true;
        });

        await Promise.all(
          matches.map((ev: any) => store.del(amostrasEventKey(String(ev?.id || ""))))
        );
        deletedAmostrasCount = matches.length;
      } catch (err) {
        console.warn("[coleta/excluir-comanda] Falha ao remover eventos de amostras:", err);
      }
    }

    return c.json({
      ok: true,
      deletedKvCount,
      deletedAmostrasCount,
    });
  } catch (err: any) {
    return c.json({ error: String(err?.message || err) }, 500);
  }
});

Deno.serve(app.fetch);


