import type { ComparativoIndicadorRow } from '../../types/financeiroDashboard';

export const formatMoney = (val?: number | null): string => {
  if (val == null || Number.isNaN(val)) return '—';
  return Number(val).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
};

export const formatPercent = (val?: number | null, casas = 1): string => {
  if (val == null || Number.isNaN(val)) return '—';
  return `${Number(val).toFixed(casas).replace('.', ',')}%`;
};

export const formatIndice = (val?: number | null): string => {
  if (val == null || Number.isNaN(val)) return '—';
  return Number(val).toFixed(2).replace('.', ',');
};

export const formatVezes = (val?: number | null): string => {
  if (val == null || Number.isNaN(val)) return '—';
  return `${Number(val).toFixed(2).replace('.', ',')}x`;
};

export const formatIndicadorValor = (
  val: number | null,
  formato: ComparativoIndicadorRow['unidadeFormato'],
): string => {
  if (val == null || Number.isNaN(val)) return '—';
  switch (formato) {
    case 'moeda':
      return formatMoney(val);
    case 'percentual':
      return formatPercent(val);
    case 'indice':
      return formatIndice(val);
    case 'vezes':
      return formatVezes(val);
  }
};
