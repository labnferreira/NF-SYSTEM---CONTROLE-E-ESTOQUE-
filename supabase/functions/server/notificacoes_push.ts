import { createClient } from "jsr:@supabase/supabase-js@2.49.8";
import webpush from "npm:web-push@3.6.7";
import { KvStore } from "./kv_store.tsx";

// =============================================================================
// Matriz Oficial de Cargos e Eventos do NFSystem
// =============================================================================
export const MATRIZ_EVENTOS_CARGOS: Record<string, string[]> = {
  // 1. Diretoria & Gestão
  financeiro_conta_vencendo: [
    "Direção / Sócios-Diretores",
    "Gerente Geral",
    "Tesoureiro",
  ],
  financeiro_nova_despesa: [
    "Direção / Sócios-Diretores",
    "Gerente Geral",
    "Tesoureiro",
  ],
  faturamento_prefeitura_novo: [
    "Direção / Sócios-Diretores",
    "Gerente Geral",
    "Tesoureiro",
  ],
  faturamento_plano_saude_novo: [
    "Direção / Sócios-Diretores",
    "Gerente Geral",
    "Tesoureiro",
  ],

  // 2. Qualidade & Coordenação Técnica (compartilhado com Coleta & Campo)
  divergencia_triagem: [
    "Gestor de Qualidade",
    "Supervisor de Qualidade",
    "Coordenador do Setor Técnico",
    "coletador",
    "Técnico de Lab / Aux. Laboratório",
    "Analista de Nível Superior",
    "Técnico de Unidade/Aux. Laboratório",
  ],
  lote_vencendo: [
    "Gestor de Qualidade",
    "Supervisor de Qualidade",
    "Coordenador do Setor Técnico",
    "coletador",
    "Técnico de Lab / Aux. Laboratório",
    "Analista de Nível Superior",
    "Técnico de Unidade/Aux. Laboratório",
  ],
  equipamento_manutencao_vencida: [
    "Gestor de Qualidade",
    "Supervisor de Qualidade",
    "Coordenador do Setor Técnico",
    "coletador",
    "Técnico de Lab / Aux. Laboratório",
    "Analista de Nível Superior",
    "Técnico de Unidade/Aux. Laboratório",
    "Técnico de Informática",
  ],
  coleta_atrasada_ou_reagendada: [
    "Gestor de Qualidade",
    "Supervisor de Qualidade",
    "Coordenador do Setor Técnico",
  ],
  estoque_minimo_tecnico: [
    "Gestor de Qualidade",
    "Supervisor de Qualidade",
    "Coordenador do Setor Técnico",
  ],

  // 3. Coleta & Campo (Direcionadas)
  coleta_escalada: [
    "coletador",
    "Técnico de Lab / Aux. Laboratório",
    "Analista de Nível Superior",
    "Técnico de Unidade/Aux. Laboratório",
  ],
  coleta_alarme_30min: [
    "coletador",
    "Técnico de Lab / Aux. Laboratório",
    "Analista de Nível Superior",
    "Técnico de Unidade/Aux. Laboratório",
  ],
  coleta_alterada: [
    "coletador",
    "Técnico de Lab / Aux. Laboratório",
    "Analista de Nível Superior",
    "Técnico de Unidade/Aux. Laboratório",
  ],
  coleta_cancelada: [
    "coletador",
    "Técnico de Lab / Aux. Laboratório",
    "Analista de Nível Superior",
    "Técnico de Unidade/Aux. Laboratório",
  ],

  // 4. Financeiro
  cotacao_finalizada: [
    "Tesoureiro",
  ],

  // 5. Recepção
  lembrete_confirmacao_coleta: [
    "Recepcionista",
  ],

  // 6. T.I.
  equipamento_baixa: [
    "Técnico de Informática",
  ],
  alerta_sistema_ti: [
    "Técnico de Informática",
  ],
};

// Cargos que NÃO recebem notificações automáticas de grupo:
// "Técnico Administrativo", "Aux. de Serviços Gerais", "Supervisor de Vendas", "Representante Comercial"

// =============================================================================
// Helper: Cliente Supabase com Service Role Key (Acesso Imediato e Seguro)
// =============================================================================
export const getSupabaseAdmin = () => {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceRoleKey) {
    throw new Error("SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configurado.");
  }
  return createClient(url, serviceRoleKey);
};

// Chaves VAPID padrão do NFSystem (garantem funcionamento imediato mesmo se secrets não foram adicionadas manualmente)
export const DEFAULT_VAPID_PUBLIC_KEY =
  "BCGMagEkRQEmvGvrM5BgzdgPEbjer7KOZJhADa7SHqBl6802dACZPWV4iICyz70pq5Uy4TWOWW9TUtD5dRQdvw4";
export const DEFAULT_VAPID_PRIVATE_KEY =
  "szuyMa1Qc5YRZOxiqtxHt4cVosaRqeubkGHgP2OsUQg";

// Retorna a chave pública VAPID efetivamente ativa no servidor (Secrets com fallback padrão)
export const getVapidPublicKey = (): string =>
  String(Deno.env.get("VAPID_PUBLIC_KEY") || DEFAULT_VAPID_PUBLIC_KEY).trim();

// Inicializa VAPID com as chaves do ambiente ou chaves padrão oficiais do NFSystem
const initVapid = () => {
  const publicKey = getVapidPublicKey();
  const privateKey = String(Deno.env.get("VAPID_PRIVATE_KEY") || DEFAULT_VAPID_PRIVATE_KEY).trim();
  const subject = String(Deno.env.get("VAPID_SUBJECT") || "mailto:contato@nfsystem.com.br").trim();

  if (publicKey && privateKey) {
    try {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      return true;
    } catch (err) {
      console.warn("[WebPush] Erro ao configurar VAPID:", err);
      return false;
    }
  }
  return false;
};

// =============================================================================
// Padronização de Identificadores de Destinatário (UUID prioritário + fallback e-mail)
// =============================================================================
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const isUuidValido = (valor?: unknown): boolean => {
  const s = String(valor || "").trim().toLowerCase();
  return UUID_REGEX.test(s);
};

const normalizarIdentificador = (valor?: unknown): string =>
  String(valor || "").trim().toLowerCase();

const normalizarNomeComparacao = (valor?: unknown): string =>
  String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

export const extrairUuidUsuario = (usuario: any): string => {
  const candidatos = [usuario?.user_id, usuario?.userId, usuario?.id];
  for (const c of candidatos) {
    const norm = normalizarIdentificador(c);
    if (isUuidValido(norm)) return norm;
  }
  return "";
};

export interface IdentificadoresDestinatario {
  canonicalUserId: string;
  lookupKeys: string[];
}

export const carregarUsuariosKv = async (hubKv?: KvStore): Promise<any[]> => {
  if (!hubKv) return [];
  try {
    const entries = await hubKv.getByPrefix("usuario:");
    return (entries || [])
      .map((entry) => {
        if (!entry) return null;
        if (typeof entry === "string") {
          try {
            return JSON.parse(entry);
          } catch {
            return null;
          }
        }
        return entry;
      })
      .filter(Boolean);
  } catch {
    return [];
  }
};

/**
 * Resolve o destinatário de forma padronizada, priorizando `user_id` UUID
 * quando disponível e mantendo o e-mail como fallback.
 * Retorna `canonicalUserId` (para gravar 1 registro único) e `lookupKeys`
 * (para localizar inscrições push e histórico antigo tanto por UUID quanto por e-mail).
 */
export const resolverIdentificadoresUsuario = async (
  rawUserId: string,
  hubKv?: KvStore,
  usuariosPreCarregados?: any[],
  nomeFallback?: string
): Promise<IdentificadoresDestinatario> => {
  const rawTarget = normalizarIdentificador(rawUserId);
  const nomeNorm = normalizarNomeComparacao(nomeFallback);
  const keys = new Set<string>();
  if (rawTarget) keys.add(rawTarget);

  const usuarios = usuariosPreCarregados ?? (await carregarUsuariosKv(hubKv));
  let matchedUser: any = null;

  for (const u of usuarios) {
    const uEmail = normalizarIdentificador(u?.email);
    const uUuid = extrairUuidUsuario(u);
    const uId = normalizarIdentificador(u?.id);
    if (rawTarget && (rawTarget === uUuid || rawTarget === uId || rawTarget === uEmail)) {
      matchedUser = u;
      break;
    }
  }

  // Fallback por nome normalizado apenas se nenhum identificador direto bateu
  if (!matchedUser && nomeNorm) {
    matchedUser = usuarios.find((u) => normalizarNomeComparacao(u?.nome) === nomeNorm) || null;
  }

  if (matchedUser) {
    const uUuid = extrairUuidUsuario(matchedUser);
    const uEmail = normalizarIdentificador(matchedUser?.email);
    const uId = normalizarIdentificador(matchedUser?.id);
    if (uUuid) keys.add(uUuid);
    if (uEmail) keys.add(uEmail);
    if (uId) keys.add(uId);

    const canonicalUserId = uUuid || uEmail || uId || rawTarget;
    return {
      canonicalUserId,
      lookupKeys: Array.from(keys).filter(Boolean),
    };
  }

  return {
    canonicalUserId: rawTarget,
    lookupKeys: Array.from(keys).filter(Boolean),
  };
};

// =============================================================================
// 1. Salvar ou Atualizar Inscrição Web Push (POST /server/notificacoes/subscribe)
// =============================================================================
export const salvarInscricaoPush = async (
  params: {
    userId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    userAgent?: string;
    previousEndpoint?: string;
  },
  hubKv?: KvStore
) => {
  const supabase = getSupabaseAdmin();
  const { userId, endpoint, p256dh, auth, userAgent, previousEndpoint } = params;

  if (!userId || !endpoint || !p256dh || !auth) {
    throw new Error("Dados incompletos para inscrição push (userId, endpoint, p256dh, auth são obrigatórios).");
  }

  // Se o aparelho renovou a assinatura (ex: troca de chave VAPID), remove o endpoint obsoleto
  if (previousEndpoint && previousEndpoint.trim() && previousEndpoint.trim() !== endpoint.trim()) {
    await supabase
      .from("push_subscriptions")
      .delete()
      .eq("endpoint", previousEndpoint.trim());
  }

  const { canonicalUserId } = await resolverIdentificadoresUsuario(userId, hubKv);

  const { data, error } = await supabase
    .from("push_subscriptions")
    .upsert(
      {
        user_id: canonicalUserId || userId.trim().toLowerCase(),
        endpoint: endpoint.trim(),
        p256dh: p256dh.trim(),
        auth: auth.trim(),
        user_agent: userAgent?.slice(0, 500) || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "endpoint" }
    )
    .select()
    .single();

  if (error) {
    throw new Error(`Erro ao salvar inscrição push: ${error.message}`);
  }

  return data;
};

// =============================================================================
// 2. Listar Notificações do Usuário (GET /server/notificacoes)
// =============================================================================
export const listarNotificacoesUsuario = async (
  userId: string,
  limite = 50,
  hubKv?: KvStore
) => {
  const supabase = getSupabaseAdmin();
  const { lookupKeys } = await resolverIdentificadoresUsuario(userId, hubKv);
  const chavesBusca = lookupKeys.length > 0 ? lookupKeys : [userId.trim().toLowerCase()];

  const { data, error } = await supabase
    .from("notificacoes")
    .select("*")
    .in("user_id", chavesBusca)
    .order("created_at", { ascending: false })
    .limit(limite);

  if (error) {
    throw new Error(`Erro ao listar notificações: ${error.message}`);
  }

  const totalNaoLidas = (data || []).filter((n) => !n.lida).length;

  return {
    notificacoes: data || [],
    totalNaoLidas,
  };
};

// =============================================================================
// 3. Marcar Notificações como Lidas (PATCH /server/notificacoes/lidas)
// =============================================================================
export const marcarNotificacoesLidas = async (
  params: {
    userId: string;
    id?: string;
    todas?: boolean;
  },
  hubKv?: KvStore
) => {
  const supabase = getSupabaseAdmin();
  const { lookupKeys } = await resolverIdentificadoresUsuario(params.userId, hubKv);
  const chavesBusca = lookupKeys.length > 0 ? lookupKeys : [params.userId.trim().toLowerCase()];

  if (params.todas) {
    const { error } = await supabase
      .from("notificacoes")
      .update({ lida: true })
      .in("user_id", chavesBusca)
      .eq("lida", false);

    if (error) throw new Error(`Erro ao marcar todas como lidas: ${error.message}`);
    return { ok: true, todas: true };
  }

  if (params.id) {
    const { error } = await supabase
      .from("notificacoes")
      .update({ lida: true })
      .in("user_id", chavesBusca)
      .eq("id", params.id);

    if (error) throw new Error(`Erro ao marcar notificação como lida: ${error.message}`);
    return { ok: true, id: params.id };
  }

  throw new Error("Parâmetro 'id' ou 'todas: true' é obrigatório.");
};

// =============================================================================
// 4. Disparo Centralizado de Notificações (POST /server/notificacoes/enviar)
// =============================================================================
export interface EnviarNotificacaoPayload {
  tipo_evento: string;
  titulo: string;
  mensagem: string;
  url_destino?: string;
  url_rota?: string;
  url_app?: string;
  url_alarme?: string;
  actions?: Array<{ action: string; title: string; icon?: string }>;
  userId?: string; // Se fornecido, evento é estritamente direcionado (UUID prioritário, fallback e-mail)
  matrizSlug?: string;
}

export interface EnviarNotificacaoDeps {
  supabaseClient?: any;
  sendPushFn?: (subscription: any, payload: string, options?: any) => Promise<any>;
  skipVapidInit?: boolean;
}

export const enviarNotificacaoCentralizada = async (
  payload: EnviarNotificacaoPayload,
  hubKv: KvStore,
  deps?: EnviarNotificacaoDeps
) => {
  const supabase = deps?.supabaseClient || getSupabaseAdmin();
  const sendPush =
    deps?.sendPushFn ||
    ((sub: any, body: string, opts?: any) => webpush.sendNotification(sub, body, opts));
  const { tipo_evento, titulo, mensagem, url_destino, url_rota, url_app, url_alarme, actions, userId, matrizSlug } = payload;

  if (!tipo_evento || !titulo || !mensagem) {
    throw new Error("Campos tipo_evento, titulo e mensagem são obrigatórios.");
  }

  const usuariosKv = await carregarUsuariosKv(hubKv);

  // Identificar destinatários canônicos (1 por usuário, priorizando UUID) e chaves de lookup para push_subscriptions
  const destinatariosCanonicos = new Set<string>();
  const chavesBuscaPush = new Set<string>();

  if (userId) {
    // 1. Destinatário específico direto (UUID prioritário + fallback e-mail)
    const resolvido = await resolverIdentificadoresUsuario(userId, hubKv, usuariosKv);
    if (resolvido.canonicalUserId) {
      destinatariosCanonicos.add(resolvido.canonicalUserId);
    }
    resolvido.lookupKeys.forEach((k) => chavesBuscaPush.add(k));
  } else {
    // 2. Destinatários resolvidos por cargo através da matriz oficial
    const cargosAlvo = MATRIZ_EVENTOS_CARGOS[tipo_evento] || [];
    if (cargosAlvo.length === 0) {
      console.warn(`[Notificacoes] Nenhum cargo mapeado para o evento '${tipo_evento}'.`);
      return { ok: true, destinatariosCount: 0, pushEnviadosCount: 0, inscricoesRemovidasCount: 0 };
    }

    const cargosAlvoLower = new Set(cargosAlvo.map((c) => c.toLowerCase()));

    for (const u of usuariosKv) {
      if (!u) continue;
      const uEmail = normalizarIdentificador(u.email);
      const uUuid = extrairUuidUsuario(u);
      if (!uEmail && !uUuid) continue;
      if (matrizSlug && u.matrizSlug && String(u.matrizSlug).trim() !== String(matrizSlug).trim()) {
        continue;
      }

      const userCargo = String(u.organizationalLevel || u.cargo || "").trim().toLowerCase();
      if (cargosAlvoLower.has(userCargo)) {
        const canonical = uUuid || uEmail;
        destinatariosCanonicos.add(canonical);
        if (uUuid) chavesBuscaPush.add(uUuid);
        if (uEmail) chavesBuscaPush.add(uEmail);
      }
    }
  }

  const listaDestinatarios = Array.from(destinatariosCanonicos);
  const listaChavesPush = Array.from(chavesBuscaPush);
  if (listaDestinatarios.length === 0) {
    return { ok: true, destinatariosCount: 0, pushEnviadosCount: 0, inscricoesRemovidasCount: 0 };
  }

  // 1. Grava 1 registro por destinatário canônico na tabela `notificacoes`
  const linhasNotificacoes = listaDestinatarios.map((canonicalId) => ({
    user_id: canonicalId,
    tipo_evento,
    titulo,
    mensagem,
    url_destino: url_destino || "/app",
    lida: false,
    created_at: new Date().toISOString(),
  }));

  const { data: notificacoesCriadas, error: insertError } = await supabase
    .from("notificacoes")
    .insert(linhasNotificacoes)
    .select();

  if (insertError) {
    console.error("[Notificacoes] Erro ao gravar notificações na tabela:", insertError);
  }

  // 2. Busca inscrições ativas em `push_subscriptions` (cobrindo UUID e e-mail)
  const { data: subscriptions, error: subsError } = await supabase
    .from("push_subscriptions")
    .select("*")
    .in("user_id", listaChavesPush.length > 0 ? listaChavesPush : listaDestinatarios);

  if (subsError) {
    console.error("[Notificacoes] Erro ao buscar inscrições push:", subsError);
    return {
      ok: true,
      destinatariosCount: listaDestinatarios.length,
      pushEnviadosCount: 0,
      inscricoesRemovidasCount: 0,
      notificacoesSalvas: notificacoesCriadas?.length || 0,
    };
  }

  let pushEnviadosCount = 0;
  let inscricoesRemovidasCount = 0;
  const pushErros: Array<{ statusCode: number; message: string }> = [];
  const vapidConfigurado = deps?.skipVapidInit ? true : initVapid();

  if (!vapidConfigurado) {
    console.warn("[WebPush] Chaves VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY não configuradas. Apenas gravação no banco realizada.");
    return {
      ok: true,
      destinatariosCount: listaDestinatarios.length,
      pushEnviadosCount: 0,
      inscricoesRemovidasCount: 0,
      notificacoesSalvas: notificacoesCriadas?.length || 0,
      aviso: "VAPID não configurado no Supabase Secrets.",
    };
  }

  // Deduplica endpoints caso o mesmo aparelho esteja listado mais de uma vez
  const endpointsUnicos = new Map<string, any>();
  for (const sub of subscriptions || []) {
    if (sub?.endpoint && !endpointsUnicos.has(sub.endpoint)) {
      endpointsUnicos.set(sub.endpoint, sub);
    }
  }

  // Dispara Web Push para cada inscrição encontrada com prioridade máxima (acorda mobile em background)
  const pushPromises = Array.from(endpointsUnicos.values()).map(async (sub) => {
    try {
      const payloadString = JSON.stringify({
        titulo,
        title: titulo,
        mensagem,
        body: mensagem,
        url_destino: url_destino || "/app",
        url: url_destino || "/app",
        url_rota: url_rota || (url_destino?.startsWith("http") ? url_destino : undefined),
        url_app: url_app || "/app/agenda",
        url_alarme: url_alarme || undefined,
        actions: actions || undefined,
        tipo_evento,
        tag: `${tipo_evento}_${Date.now()}`,
      });

      // Opções essenciais para entrega com app fechado no Android e iOS (RFC 8030)
      const pushOptions = {
        TTL: 86400, // Mantém ativo no gateway por 24 horas
        urgency: "high" as const, // Força acordar o rádio e entregar mesmo em Doze Mode / Background
        headers: {
          "Urgency": "high",
        },
      };

      await sendPush(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        payloadString,
        pushOptions
      );

      pushEnviadosCount++;
    } catch (pushErr: any) {
      const statusCode = Number(pushErr?.statusCode ?? pushErr?.status ?? 0);
      const errBody = String(pushErr?.body || pushErr?.message || "").trim();
      const isVapidMismatch =
        (statusCode === 403 || statusCode === 401 || statusCode === 400) &&
        /VapidPkHashMismatch|public key|vapid/i.test(errBody);

      pushErros.push({
        statusCode,
        message: errBody.slice(0, 180) || "Falha ao enviar push",
      });

      // Limpeza automática de inscrições expiradas, revogadas (HTTP 404 / 410) ou com chave VAPID antiga
      if (statusCode === 404 || statusCode === 410 || isVapidMismatch) {
        console.info(
          `[WebPush] Inscrição inválida/expirada (${statusCode}${isVapidMismatch ? " - VAPID mismatch" : ""}). Removendo endpoint: ${sub.endpoint}`
        );
        const { error: delErr } = await supabase
          .from("push_subscriptions")
          .delete()
          .eq("endpoint", sub.endpoint);
        if (delErr) {
          console.error(`[WebPush] Erro ao deletar inscrição inválida (${sub.endpoint}):`, delErr);
        } else {
          inscricoesRemovidasCount++;
        }
      } else {
        console.warn(`[WebPush] Falha ao enviar para ${sub.user_id} (status ${statusCode || "desconhecido"}):`, errBody || pushErr);
      }
    }
  });

  await Promise.allSettled(pushPromises);

  return {
    ok: true,
    destinatariosCount: listaDestinatarios.length,
    pushEnviadosCount,
    inscricoesRemovidasCount,
    notificacoesSalvas: notificacoesCriadas?.length || 0,
    ...(pushErros.length > 0 ? { pushErros } : {}),
  };
};

// =============================================================================
// 5. Processamento em Segundo Plano (pg_cron a cada 5 min): Alarme 30 min antes
// =============================================================================
const obterDataEHoraNoFuso = (agora: Date, timeZone: string): { hojeYMD: string; horaAtual: string; minutosAtuais: number } => {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(agora);
  const getPart = (type: string) => parts.find((p) => p.type === type)?.value || "00";
  const ano = getPart("year");
  const mes = getPart("month");
  const dia = getPart("day");
  const horaNum = Number(getPart("hour")) % 24;
  const minNum = Number(getPart("minute"));
  const horaStr = `${String(horaNum).padStart(2, "0")}:${String(minNum).padStart(2, "0")}`;

  return {
    hojeYMD: `${ano}-${mes}-${dia}`,
    horaAtual: horaStr,
    minutosAtuais: horaNum * 60 + minNum,
  };
};

export interface ProcessarAlarmes30MinOptions {
  agora?: Date;
  timeZone?: string;
  supabaseClient?: any;
  enviarFn?: (payload: EnviarNotificacaoPayload, hubKv: KvStore) => Promise<any>;
}

/**
 * Busca agendamentos do dia com status pendente na janela de 25 a 32 minutos antes do horário,
 * verifica a flag `alarme_30min_enviado`, dispara Web Push para o coletador responsável
 * e persiste `alarme_30min_enviado = true` para evitar duplicidade.
 */
export const processarAlarmesColetas30Min = async (
  hubKv: KvStore,
  options?: ProcessarAlarmes30MinOptions
) => {
  const supabase = options?.supabaseClient || getSupabaseAdmin();
  const enviarNotificacao = options?.enviarFn || enviarNotificacaoCentralizada;
  const agora = options?.agora || new Date();
  const timeZone = options?.timeZone || Deno.env.get("APP_TIMEZONE") || "America/Sao_Paulo";
  const { hojeYMD, horaAtual, minutosAtuais } = obterDataEHoraNoFuso(agora, timeZone);

  // 1. Carrega todos os registros de agendamentos no kv_store_6f68749b (paginado)
  const PAGE_SIZE = 1000;
  const rows: Array<{ key: string; value: any }> = [];
  let from = 0;

  while (true) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await supabase
      .from("kv_store_6f68749b")
      .select("key, value")
      .like("key", "tenant:%:agenda:coletas_domiciliares:%")
      .order("key", { ascending: true })
      .range(from, to);

    if (error) {
      throw new Error(`Erro ao consultar agendamentos no KV: ${error.message}`);
    }

    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  // 2. Agrupa por ID do agendamento (cobrindo replicação multi-tenant de escopos)
  const mapaPorId = new Map<
    string,
    { keys: string[]; agendamento: any; jaEnviado: boolean }
  >();

  for (const row of rows) {
    const ag = typeof row?.value === "string" ? (() => { try { return JSON.parse(row.value); } catch { return null; } })() : row?.value;
    if (!ag || !ag.id) continue;

    const enviadoNestaCopia = Boolean(
      ag.alarme_30min_enviado === true || ag.notificacoes?.alarme30MinEnviadoEm
    );

    const existente = mapaPorId.get(ag.id);
    if (!existente) {
      mapaPorId.set(ag.id, {
        keys: [row.key],
        agendamento: ag,
        jaEnviado: enviadoNestaCopia,
      });
    } else {
      existente.keys.push(row.key);
      if (enviadoNestaCopia) existente.jaEnviado = true;
      const timeNovo = ag.atualizadoEm ? new Date(ag.atualizadoEm).getTime() : 0;
      const timeAntigo = existente.agendamento?.atualizadoEm
        ? new Date(existente.agendamento.atualizadoEm).getTime()
        : 0;
      if (timeNovo >= timeAntigo) {
        existente.agendamento = ag;
      }
    }
  }

  const usuariosKv = await carregarUsuariosKv(hubKv);
  const detalhes: Array<{
    agendamentoId: string;
    horario: string;
    destinatario: string;
    pushEnviadosCount: number;
    status: "enviado" | "ignorado_sem_destinatario" | "erro";
    erro?: string;
  }> = [];

  let totalNaJanela = 0;
  let totalDisparados = 0;
  let totalPushEnviados = 0;

  for (const entry of mapaPorId.values()) {
    const ag = entry.agendamento;
    if (!ag || ag.data !== hojeYMD) continue;
    if (ag.status === "cancelado" || ag.status === "realizado") continue;
    if (entry.jaEnviado) continue;
    if (!ag.horario || !String(ag.horario).includes(":")) continue;

    const [h, m] = String(ag.horario).split(":").map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) continue;

    const minutosAgendamento = h * 60 + m;
    const diferencaMinutos = minutosAgendamento - minutosAtuais;

    // Janela oficial de 25 a 32 minutos antes do horário marcado
    if (diferencaMinutos < 25 || diferencaMinutos > 32) continue;

    totalNaJanela++;

    const coletador = ag.coletadorResponsavel;
    const rawTarget =
      extrairUuidUsuario(coletador) ||
      normalizarIdentificador(coletador?.email) ||
      normalizarIdentificador(coletador?.id);

    const resolvido = await resolverIdentificadoresUsuario(
      rawTarget,
      hubKv,
      usuariosKv,
      coletador?.nome
    );

    if (!resolvido.canonicalUserId) {
      detalhes.push({
        agendamentoId: ag.id,
        horario: ag.horario,
        destinatario: "",
        pushEnviadosCount: 0,
        status: "ignorado_sem_destinatario",
      });
      continue;
    }

    const categoria = ag.categoria || "coleta_domiciliar";
    const endereco = ag.endereco || {};
    const pacienteNome = ag.paciente?.nome || "Paciente";
    const enderecoResumo =
      categoria === "coleta_domiciliar"
        ? [endereco.logradouro, endereco.numero, endereco.bairro].filter(Boolean).join(", ")
        : "Laboratório Matriz";

    const urlRota =
      categoria === "coleta_domiciliar"
        ? endereco.linkGoogleMaps ||
          (enderecoResumo
            ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                `${enderecoResumo}, ${endereco.cidade || "Patos"}`
              )}`
            : undefined)
        : undefined;

    const urlDestino = urlRota || "/app/agenda";
    const alarmeParams = new URLSearchParams({
      criarAlarme: "1",
      data: ag.data || hojeYMD,
      horario: ag.horario,
      paciente: String(pacienteNome).slice(0, 120),
      ...(enderecoResumo ? { endereco: enderecoResumo.slice(0, 180) } : {}),
      categoria,
    });
    const urlAlarme = `/app/agenda?${alarmeParams.toString()}`;
    const actions =
      categoria === "coleta_domiciliar"
        ? [
            { action: "rota", title: "VER ROTA" },
            { action: "alarme", title: "⏰ CRIAR ALARME" },
          ]
        : [
            { action: "alarme", title: "⏰ CRIAR ALARME" },
            { action: "abrir", title: "VER AGENDA" },
          ];

    const titulo = `🚨 Alarme: Coleta em 30 Minutos!`;
    const mensagem = `${pacienteNome} às ${ag.horario}${enderecoResumo ? ` • ${enderecoResumo}` : ""}${
      endereco.pontoReferencia ? ` (Ref: ${endereco.pontoReferencia})` : ""
    }`;

    try {
      const resEnvio = await enviarNotificacao(
        {
          tipo_evento: "coleta_alarme_30min",
          titulo,
          mensagem,
          url_destino: urlDestino,
          url_rota: urlRota,
          url_app: "/app/agenda",
          url_alarme: urlAlarme,
          actions,
          userId: resolvido.canonicalUserId,
        },
        hubKv
      );

      // Marca alarme_30min_enviado = true em todas as chaves replicadas deste agendamento
      const agoraIso = agora.toISOString();
      const agAtualizado = {
        ...ag,
        alarme_30min_enviado: true,
        notificacoes: {
          ...(ag.notificacoes || {}),
          alarme30MinEnviadoEm: agoraIso,
        },
        atualizadoEm: agoraIso,
      };

      const { error: upsertErr } = await supabase
        .from("kv_store_6f68749b")
        .upsert(entry.keys.map((key) => ({ key, value: agAtualizado })));

      if (upsertErr) {
        console.error(`[CronAlarmes30Min] Erro ao marcar alarme_30min_enviado para ${ag.id}:`, upsertErr);
      }

      const pushCount = Number(resEnvio?.pushEnviadosCount || 0);
      totalDisparados++;
      totalPushEnviados += pushCount;

      detalhes.push({
        agendamentoId: ag.id,
        horario: ag.horario,
        destinatario: resolvido.canonicalUserId,
        pushEnviadosCount: pushCount,
        status: "enviado",
      });
    } catch (err: any) {
      detalhes.push({
        agendamentoId: ag.id,
        horario: ag.horario,
        destinatario: resolvido.canonicalUserId,
        pushEnviadosCount: 0,
        status: "erro",
        erro: String(err?.message || err),
      });
    }
  }

  return {
    ok: true,
    timeZone,
    dataReferencia: hojeYMD,
    horaReferencia: horaAtual,
    totalAnalisados: mapaPorId.size,
    totalNaJanela,
    totalDisparados,
    totalPushEnviados,
    detalhes,
  };
};
