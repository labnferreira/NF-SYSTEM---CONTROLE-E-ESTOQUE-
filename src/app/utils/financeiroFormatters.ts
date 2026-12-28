const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const formatMoney = (value?: number | null) => {
  if (value == null || Number.isNaN(value)) return '—';
  return Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
};

export const sortValues = (values: Array<string | null | undefined>) =>
  Array.from(new Set(values.map((item) => String(item || '').trim()).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, 'pt-BR'),
  );

export const parseCurrencyInput = (value: string) => {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return null;
  const parsed = Number(digits) / 100;
  return Number.isFinite(parsed) ? parsed : null;
};

export const formatCurrencyInput = (value: unknown) => {
  if (value === null || value === undefined || value === '') return '';
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return '';
  return currencyFormatter.format(parsed);
};

export const toCompetenciaInput = (value: unknown) => {
  const text = String(value || '').trim();
  if (!text) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text.slice(0, 7);
  if (/^\d{4}-\d{2}$/.test(text)) return text;
  return '';
};

export const toCompetenciaApi = (value: unknown) => {
  const text = toCompetenciaInput(value);
  if (!text) return '';
  return `${text}-01`;
};
