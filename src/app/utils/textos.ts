export function normalizarTexto(entrada: unknown): string {
  return String(entrada || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function compararTextosNormalizados(a: unknown, b: unknown): boolean {
  return normalizarTexto(a) === normalizarTexto(b);
}

export function normalizarTextoMatcher(entrada: unknown): string {
  const t = String(entrada || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return t;
}
