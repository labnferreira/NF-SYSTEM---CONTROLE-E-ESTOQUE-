export const formatCotacaoNumero = (value?: number | string | null) => {
  const numero = Number.parseInt(String(value ?? '').replace(/\D/g, ''), 10);
  const seguro = Number.isFinite(numero) && numero > 0 ? numero : 1;
  return String(seguro).padStart(3, '0');
};

export const reservarNumerosCotacao = (
  meta: { nextNumero?: number } | null | undefined,
  quantidade: number,
  now = new Date().toISOString(),
) => {
  const quantidadeSegura = Math.max(1, Math.trunc(Number(quantidade) || 0));
  const inicio = Math.max(1, Math.trunc(Number(meta?.nextNumero || 1) || 1));
  const numeros = Array.from({ length: quantidadeSegura }, (_, index) => formatCotacaoNumero(inicio + index));

  return {
    numeros,
    meta: {
      initialized: true,
      updatedAt: now,
      nextNumero: inicio + quantidadeSegura,
      lastNumeroReservado: numeros[numeros.length - 1] || formatCotacaoNumero(inicio),
    },
  };
};
