export function normalizarValidade(valor: unknown): string {
  const t = String(valor ?? '').trim();
  if (!t) return '';

  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[tT ].*)?$/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;

  const isoSlash = t.match(/^(\d{4})\/(\d{2})\/(\d{2})(?:[tT ].*)?$/);
  if (isoSlash) return `${isoSlash[3]}/${isoSlash[2]}/${isoSlash[1]}`;

  const br = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (br) return `${br[1].padStart(2, '0')}/${br[2].padStart(2, '0')}/${br[3]}`;

  const my = t.match(/^(\d{1,2})\/(\d{4})$/);
  if (my) return `01/${String(my[1]).padStart(2, '0')}/${my[2]}`;

  const digits = t.replace(/\D/g, '');
  if (digits.length === 8) {
    const first4 = Number(digits.slice(0, 4));
    if (first4 >= 1900 && first4 <= 2100) {
      const y = digits.slice(0, 4);
      const m = digits.slice(4, 6);
      const d = digits.slice(6, 8);
      return `${d}/${m}/${y}`;
    }

    const last4 = Number(digits.slice(4, 8));
    if (last4 >= 1900 && last4 <= 2100) {
      const d = digits.slice(0, 2);
      const m = digits.slice(2, 4);
      const y = digits.slice(4, 8);
      return `${d}/${m}/${y}`;
    }
  }

  return t;
}

export function parseValidade(valor: unknown): Date | null {
  const norm = normalizarValidade(valor);
  const br = norm.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!br) return null;
  const d = Number(br[1]);
  const m = Number(br[2]);
  const y = Number(br[3]);
  if (!Number.isFinite(d) || !Number.isFinite(m) || !Number.isFinite(y)) return null;
  return new Date(y, m - 1, d);
}
