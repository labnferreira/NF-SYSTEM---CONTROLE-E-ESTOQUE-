export const normalizarNumeroCotacao = (value?: string | number | null) => {
  const digits = String(value ?? '')
    .replace(/\D/g, '')
    .trim();
  const numero = Number.parseInt(digits, 10);
  const seguro = Number.isFinite(numero) && numero > 0 ? numero : 1;
  return String(seguro).padStart(3, '0');
};

export const formatarRotuloNumeroCotacao = (value?: string | number | null) =>
  `Cotação nº ${normalizarNumeroCotacao(value)}`;
