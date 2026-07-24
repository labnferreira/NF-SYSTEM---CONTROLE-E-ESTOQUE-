import { fetchWithTimeout, parseJsonSafe, readTextSafe } from "./http_utils.ts";

const API_BASE = "https://api.supabase.com";
const MGMT_TIMEOUT_MS = 15000;

type ApiKeyRow = { name?: string; api_key?: string };

const token = () =>
  String(
    Deno.env.get("CIRCLELABS_MGMT_TOKEN") ||
      Deno.env.get("MGMT_TOKEN") ||
      Deno.env.get("SUPABASE_MGMT_TOKEN") ||
      Deno.env.get("SUPABASE_MANAGEMENT_API_TOKEN") ||
      Deno.env.get("SUPABASE_ACCESS_TOKEN") ||
      "",
  ).trim();

const jsonFetch = async <T>(input: string, init: RequestInit): Promise<T> => {
  const res = await fetchWithTimeout(input, init, {
    timeoutMs: MGMT_TIMEOUT_MS,
    label: "Supabase Management API",
  });
  if (!res.ok) {
    const text = await readTextSafe(res);
    throw new Error(`${res.status} ${res.statusText}${text ? ` - ${text}` : ""}`);
  }
  return await parseJsonSafe<T>(res, {} as T);
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const randomPassword = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const base = btoa(String.fromCharCode(...bytes)).replace(/[^a-zA-Z0-9]/g, "");
  return `${base}${crypto.randomUUID().replace(/-/g, "")}`.slice(0, 48);
};

export type ProvisionedProject = {
  projectRef: string;
  url: string;
  serviceRoleKey: string;
  publishableKey?: string;
};

export const createProject = async (args: {
  organizationId: string;
  name: string;
  region: string;
  dbPass?: string;
}) => {
  const t = token();
  if (!t) throw new Error("CIRCLELABS_MGMT_TOKEN/MGMT_TOKEN não configurado.");
  const body = {
    organization_id: args.organizationId,
    name: args.name,
    region: args.region,
    db_pass: args.dbPass || randomPassword(),
  };

  const data = await jsonFetch<{ id?: string }>(`${API_BASE}/v1/projects`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${t}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const projectRef = String(data?.id || "").trim();
  if (!projectRef) throw new Error("Resposta inválida ao criar projeto.");
  return { projectRef };
};

export const waitForHealthy = async (args: {
  projectRef: string;
  services: string[];
  timeoutMs?: number;
}) => {
  const t = token();
  if (!t) throw new Error("CIRCLELABS_MGMT_TOKEN/MGMT_TOKEN não configurado.");
  const timeoutMs = Math.min(args.timeoutMs ?? 90000, 90000);
  const startedAt = Date.now();
  const qs = args.services.map((s) => `services=${encodeURIComponent(s)}`).join("&");

  while (Date.now() - startedAt < timeoutMs) {
    const health = await jsonFetch<any[]>(`${API_BASE}/v1/projects/${args.projectRef}/health?${qs}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${t}` },
    });
    const ok = Array.isArray(health) && health.every((h) => String(h?.status || "") === "ACTIVE_HEALTHY");
    if (ok) return;
    await sleep(2000);
  }
  throw new Error("Timeout aguardando o projeto ficar ACTIVE_HEALTHY.");
};

export const getProjectApiKeys = async (args: { projectRef: string }) => {
  const t = token();
  if (!t) throw new Error("CIRCLELABS_MGMT_TOKEN/MGMT_TOKEN não configurado.");
  const keys = await jsonFetch<ApiKeyRow[]>(`${API_BASE}/v1/projects/${args.projectRef}/api-keys?reveal=true`, {
    method: "GET",
    headers: { Authorization: `Bearer ${t}` },
  });
  return Array.isArray(keys) ? keys : [];
};

export const runDatabaseQuery = async (args: {
  projectRef: string;
  query: string;
  readOnly?: boolean;
}) => {
  const t = token();
  if (!t) throw new Error("CIRCLELABS_MGMT_TOKEN/MGMT_TOKEN não configurado.");
  return await jsonFetch<any>(`${API_BASE}/v1/projects/${args.projectRef}/database/query`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${t}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query: args.query,
      read_only: Boolean(args.readOnly),
    }),
  });
};

export const deleteProject = async (args: { projectRef: string }) => {
  const t = token();
  if (!t) throw new Error("CIRCLELABS_MGMT_TOKEN/MGMT_TOKEN não configurado.");
  return await jsonFetch<any>(`${API_BASE}/v1/projects/${args.projectRef}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${t}`,
    },
  });
};

export const provisionProjectForTenant = async (args: {
  organizationId: string;
  name: string;
  region: string;
}) => {
  const { projectRef } = await createProject({
    organizationId: args.organizationId,
    name: args.name,
    region: args.region,
  });

  await waitForHealthy({ projectRef, services: ["db", "rest"] });

  const keys = await getProjectApiKeys({ projectRef });
  const pick = (n: string) => keys.find((k) => String(k?.name || "") === n)?.api_key;
  const serviceRoleKey = String(pick("secret") || pick("service_role") || "").trim();
  const publishableKey = String(pick("publishable") || pick("anon") || "").trim() || undefined;
  if (!serviceRoleKey) throw new Error("Não foi possível obter a secret/service_role key do novo projeto.");

  const url = `https://${projectRef}.supabase.co`;

  await runDatabaseQuery({
    projectRef,
    query:
      'create table if not exists public.kv_store_6f68749b (key text not null primary key, value jsonb not null);',
  });

  return { projectRef, url, serviceRoleKey, publishableKey } satisfies ProvisionedProject;
};
