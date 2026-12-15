/**
 * Verifica se uma data de pagamento (YYYY-MM-DD ou ISO) pertence ao mês de referência (ano, mes)
 * para a unidade informada.
 *
 * Regra exclusiva da Matriz:
 * Pagamentos realizados entre o dia 16 do mês de referência e o dia 15 do mês seguinte
 * são anexados ao mês de referência (ex.: pagamento em 14/12 pertence a novembro).
 *
 * Para as demais unidades (filiais):
 * Apenas pagamentos dentro do próprio mês/ano de referência.
 */
export function dataPagamentoPertenceAoMesUnidade(
  dataPagamento: string | undefined | null,
  ano: number,
  mes: number,
  unidadeNome: string
): boolean {
  const dtPgto = String(dataPagamento || '').trim().split('T')[0];
  if (!dtPgto) return false;

  let anoPgto: number;
  let mesPgto: number;
  let diaPgto: number;

  if (dtPgto.includes('-')) {
    const partes = dtPgto.split('-');
    if (partes.length < 3) return false;
    anoPgto = parseInt(partes[0], 10);
    mesPgto = parseInt(partes[1], 10);
    diaPgto = parseInt(partes[2], 10);
  } else if (dtPgto.includes('/')) {
    const partes = dtPgto.split('/');
    if (partes.length < 3) return false;
    diaPgto = parseInt(partes[0], 10);
    mesPgto = parseInt(partes[1], 10);
    anoPgto = parseInt(partes[2], 10);
  } else {
    return false;
  }

  if (Number.isNaN(anoPgto) || Number.isNaN(mesPgto) || Number.isNaN(diaPgto)) {
    return false;
  }

  const normAlvo = (unidadeNome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  const isMatriz = normAlvo === 'matriz' || normAlvo.includes('matriz');

  if (!isMatriz) {
    return anoPgto === ano && mesPgto === mes;
  }

  if (anoPgto === ano && mesPgto === mes && diaPgto >= 16) {
    return true;
  }

  const mesSeguinte = mes === 12 ? 1 : mes + 1;
  const anoSeguinte = mes === 12 ? ano + 1 : ano;

  return anoPgto === anoSeguinte && mesPgto === mesSeguinte && diaPgto <= 15;
}
