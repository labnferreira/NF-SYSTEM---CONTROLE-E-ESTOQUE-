import { getSession } from './session';

const DEMO_EMAILS = new Set([
  'estoque@lab.com',
  'auditoria@lab.com',
  'recepcao@lab.com',
  'tecnico@lab.com',
]);

const DEMO_MATRIZ_FALLBACK = {
  matrizSlug: 'demo-matriz',
  matrizCodigo: '0001',
};

export const buildAuthHeaders = (): Record<string, string> => {
  const s = getSession();
  if (!s) return {};
  const h: Record<string, string> = { 'x-user-role': s.role };
  if (s.nome) h['x-user-name'] = s.nome;
  if (s.email) h['x-user-email'] = s.email;
  if (s.unidadeSlug) h['x-unidade-slug'] = s.unidadeSlug;
  const normalizedEmail = String(s.email || '').trim().toLowerCase();
  const fallbackDemoContext = DEMO_EMAILS.has(normalizedEmail);
  const matrizSlug = s.matrizSlug || (fallbackDemoContext ? DEMO_MATRIZ_FALLBACK.matrizSlug : undefined);
  const matrizCodigo = s.matrizCodigo || (fallbackDemoContext ? DEMO_MATRIZ_FALLBACK.matrizCodigo : undefined);
  if (matrizSlug) h['x-matriz-slug'] = matrizSlug;
  if (matrizCodigo) h['x-matriz-codigo'] = matrizCodigo;
  return h;
};
