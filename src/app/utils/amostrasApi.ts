export type AmostrasUser = {
  id: string;
  username: string;
  full_name?: string | null;
  role: string;
  active: boolean;
  unit_id?: string | null;
  permissions?: {
    manageStock?: boolean;
    canSendSameDayBox?: boolean;
    rights?: Record<string, { read?: boolean; write?: boolean; delete?: boolean }>;
  };
};

export type AmostrasUnit = {
  id: string;
  name: string;
  code: string;
  address?: string | null;
  active: boolean;
};

export type AmostrasSendDateCount = {
  send_date: string;
  count: number;
  batch_id?: string | null;
  send_time?: string | null;
};

export type AmostrasDiscrepancy = {
  barcode: string;
  unit_id: string;
  sent_count: number;
  received_count: number;
  pending: number;
};

export type AmostrasSampleEvent = {
  id: string;
  batch_id?: string | null;
  unit_id?: string | null;
  barcode: string;
  event_type: string;
  send_date?: string | null;
  send_time?: string | null;
  event_timestamp: string;
  user_id?: string | null;
  unit_name?: string | null;
  user_name?: string | null;
  box_status?: string | null;
  send_temperature?: string | null;
};

export type AmostrasSampleBatchCreate = {
  batch_id?: string | null;
  unit_id?: string | null;
  send_date?: string | null;
  send_time?: string | null;
  event_type: 'sent' | 'received';
  barcodes: string[];
  box_status?: string | null;
  send_temperature?: string | null;
  is_append?: boolean;
  allow_append?: boolean;
};

import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from './requestAuth';

const API_BASE = `https://${projectId}.supabase.co/functions/v1/server/amostras`;

const buildUrl = (path: string, query?: Record<string, string | number | undefined>) => {
  const p = String(path || '').startsWith('/') ? path : `/${path}`;
  const url = new URL(`${API_BASE}${p}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null || String(v).trim() === '') continue;
      url.searchParams.set(k, String(v));
    }
  }
  return url.toString();
};

const requestJson = async <T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  query?: Record<string, string | number | undefined>
): Promise<T> => {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${publicAnonKey}`,
    ...buildAuthHeaders(),
  };
  if (body) headers['Content-Type'] = 'application/json';

  const res = await fetch(buildUrl(path, query), {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let msg = text;
    try {
      const parsed = JSON.parse(text);
      if (parsed?.error) msg = String(parsed.error);
      else if (parsed?.message) msg = String(parsed.message);
    } catch {}
    throw new Error(msg || `HTTP ${res.status}`);
  }
  return (await res.json().catch(() => ({}))) as T;
};

export const amostrasMe = () => requestJson<AmostrasUser>('GET', '/me');

export const amostrasListUnits = () => requestJson<AmostrasUnit[]>('GET', '/units');

export const amostrasListUsers = () => requestJson<AmostrasUser[]>('GET', '/users');

export const amostrasListSendDates = () => requestJson<AmostrasSendDateCount[]>('GET', '/samples/send-dates');

export const amostrasListEvents = (
  query?: {
    unit_id?: string;
    event_type?: string;
    start_date?: string;
    end_date?: string;
  }
) => requestJson<AmostrasSampleEvent[]>('GET', '/samples/events', undefined, query);

export const amostrasListDiscrepancies = (
  query?: {
    unit_id?: string;
    start_date?: string;
    end_date?: string;
  }
) => requestJson<AmostrasDiscrepancy[]>('GET', '/samples/discrepancies', undefined, query);

export const amostrasCreateBatch = (payload: AmostrasSampleBatchCreate) =>
  requestJson<AmostrasSampleEvent[]>('POST', '/samples/batch', payload);

export const amostrasDeleteSample = (payload: {
  unit_id?: string | null;
  barcode: string;
  send_date: string;
}) =>
  requestJson<{ deleted: number }>('DELETE', '/samples', payload);
