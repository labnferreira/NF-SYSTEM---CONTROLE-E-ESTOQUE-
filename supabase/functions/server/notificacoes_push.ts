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

// Inicializa VAPID com as chaves do ambiente ou chaves padrão oficiais do NFSystem
const initVapid = () => {
  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY") || DEFAULT_VAPID_PUBLIC_KEY;
  const privateKey = Deno.env.get("VAPID_PRIVATE_KEY") || DEFAULT_VAPID_PRIVATE_KEY;
  const subject = Deno.env.get("VAPID_SUBJECT") || "mailto:contato@nfsystem.com.br";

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
// 1. Salvar ou Atualizar Inscrição Web Push (POST /server/notificacoes/subscribe)
// =============================================================================
export const salvarInscricaoPush = async (params: {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
}) => {
  const supabase = getSupabaseAdmin();
  const { userId, endpoint, p256dh, auth, userAgent } = params;

  if (!userId || !endpoint || !p256dh || !auth) {
    throw new Error("Dados incompletos para inscrição push (userId, endpoint, p256dh, auth são obrigatórios).");
  }

  const { data, error } = await supabase
    .from("push_subscriptions")
    .upsert(
      {
        user_id: userId.trim().toLowerCase(),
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
export const listarNotificacoesUsuario = async (userId: string, limite = 50) => {
  const supabase = getSupabaseAdmin();
  const normalizedUser = userId.trim().toLowerCase();

  const { data, error } = await supabase
    .from("notificacoes")
    .select("*")
    .eq("user_id", normalizedUser)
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
export const marcarNotificacoesLidas = async (params: {
  userId: string;
  id?: string;
  todas?: boolean;
}) => {
  const supabase = getSupabaseAdmin();
  const normalizedUser = params.userId.trim().toLowerCase();

  if (params.todas) {
    const { error } = await supabase
      .from("notificacoes")
      .update({ lida: true })
      .eq("user_id", normalizedUser)
      .eq("lida", false);

    if (error) throw new Error(`Erro ao marcar todas como lidas: ${error.message}`);
    return { ok: true, todas: true };
  }

  if (params.id) {
    const { error } = await supabase
      .from("notificacoes")
      .update({ lida: true })
      .eq("user_id", normalizedUser)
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
  actions?: Array<{ action: string; title: string; icon?: string }>;
  userId?: string; // Se fornecido, evento é estritamente direcionado
  matrizSlug?: string;
}

export const enviarNotificacaoCentralizada = async (
  payload: EnviarNotificacaoPayload,
  hubKv: KvStore
) => {
  const supabase = getSupabaseAdmin();
  const { tipo_evento, titulo, mensagem, url_destino, url_rota, url_app, actions, userId, matrizSlug } = payload;

  if (!tipo_evento || !titulo || !mensagem) {
    throw new Error("Campos tipo_evento, titulo e mensagem são obrigatórios.");
  }

  // Identificar destinatários
  let destinatariosEmails: string[] = [];

  if (userId) {
    // 1. Destinatário específico direto (busca e-mail e ID correspondentes no KV para cobrir ambos)
    const rawTarget = userId.trim().toLowerCase();
    destinatariosEmails = [rawTarget];

    try {
      const entries = await hubKv.getByPrefix("usuario:");
      for (const entry of entries) {
        const u = typeof entry === "string" ? JSON.parse(entry) : entry;
        if (!u) continue;
        const uEmail = String(u.email || "").trim().toLowerCase();
        const uId = String(u.id || "").trim().toLowerCase();
        if (rawTarget === uEmail && uId) {
          destinatariosEmails.push(uId);
        } else if (rawTarget === uId && uEmail) {
          destinatariosEmails.push(uEmail);
        }
      }
    } catch {
      // Continua com rawTarget caso ocorra falha na consulta auxiliar
    }
  } else {
    // 2. Destinatários resolvidos por cargo através da matriz oficial
    const cargosAlvo = MATRIZ_EVENTOS_CARGOS[tipo_evento] || [];
    if (cargosAlvo.length === 0) {
      console.warn(`[Notificacoes] Nenhum cargo mapeado para o evento '${tipo_evento}'.`);
      return { ok: true, destinatariosCount: 0, pushEnviadosCount: 0 };
    }

    const cargosAlvoLower = new Set(cargosAlvo.map((c) => c.toLowerCase()));

    // Consulta os usuários na base do KV
    const entries = await hubKv.getByPrefix("usuario:");
    for (const entry of entries) {
      const u = typeof entry === "string" ? JSON.parse(entry) : entry;
      if (!u || !u.email) continue;
      if (matrizSlug && u.matrizSlug && String(u.matrizSlug).trim() !== String(matrizSlug).trim()) {
        continue;
      }

      const userCargo = String(u.organizationalLevel || u.cargo || "").trim().toLowerCase();
      if (cargosAlvoLower.has(userCargo)) {
        destinatariosEmails.push(String(u.email).trim().toLowerCase());
      }
    }
  }

  // Remove duplicidades
  destinatariosEmails = Array.from(new Set(destinatariosEmails));
  if (destinatariosEmails.length === 0) {
    return { ok: true, destinatariosCount: 0, pushEnviadosCount: 0 };
  }

  // 1. Grava no banco de dados na tabela `notificacoes`
  const linhasNotificacoes = destinatariosEmails.map((email) => ({
    user_id: email,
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

  // 2. Busca inscrições ativas em `push_subscriptions`
  const { data: subscriptions, error: subsError } = await supabase
    .from("push_subscriptions")
    .select("*")
    .in("user_id", destinatariosEmails);

  if (subsError) {
    console.error("[Notificacoes] Erro ao buscar inscrições push:", subsError);
    return {
      ok: true,
      destinatariosCount: destinatariosEmails.length,
      pushEnviadosCount: 0,
      notificacoesSalvas: notificacoesCriadas?.length || 0,
    };
  }

  let pushEnviadosCount = 0;
  const vapidConfigurado = initVapid();

  if (!vapidConfigurado) {
    console.warn("[WebPush] Chaves VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY não configuradas. Apenas gravação no banco realizada.");
    return {
      ok: true,
      destinatariosCount: destinatariosEmails.length,
      pushEnviadosCount: 0,
      notificacoesSalvas: notificacoesCriadas?.length || 0,
      aviso: "VAPID não configurado no Supabase Secrets.",
    };
  }

  // Dispara Web Push para cada inscrição encontrada com prioridade máxima (acorda mobile em background)
  const pushPromises = (subscriptions || []).map(async (sub) => {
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

      await webpush.sendNotification(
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
      const statusCode = pushErr?.statusCode || pushErr?.status;
      // Trata inscrições expiradas ou canceladas pelo navegador
      if (statusCode === 404 || statusCode === 410) {
        console.info(`[WebPush] Inscrição expirada (${statusCode}). Removendo endpoint: ${sub.endpoint}`);
        await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
      } else {
        console.warn(`[WebPush] Falha ao enviar para ${sub.user_id}:`, pushErr?.message || pushErr);
      }
    }
  });

  await Promise.allSettled(pushPromises);

  return {
    ok: true,
    destinatariosCount: destinatariosEmails.length,
    pushEnviadosCount,
    notificacoesSalvas: notificacoesCriadas?.length || 0,
  };
};
