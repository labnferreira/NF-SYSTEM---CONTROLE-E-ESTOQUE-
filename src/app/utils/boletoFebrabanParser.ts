import {
  calcularModulo10,
  calcularModulo11Concessionaria,
  formatarCodigoBoleto,
  validarBoletoBancario47,
  validarBoletoConcessionaria48,
} from './boletoLinhaDigitavel';

export type TipoBoletoFebraban = 'boleto_bancario' | 'concessionaria';

export interface BoletoFebrabanDecodificado {
  valido: boolean;
  erro?: string;
  tipo?: TipoBoletoFebraban;
  codigoBarras44?: string;
  linhaDigitavelLimpa?: string;
  linhaDigitavelFormatada?: string;
  bancoCodigo?: string;
  bancoDigito?: string;
  bancoNome?: string;
  segmentoCodigo?: string;
  segmentoNome?: string;
  tipoContaSugerido?: string;
  dataVencimento?: string; // YYYY-MM-DD
  valor?: number;
  valorAberto?: boolean;
}

const BANCOS_BRASIL: Record<string, { nome: string; dv: string }> = {
  '001': { nome: 'Banco do Brasil', dv: '9' },
  '004': { nome: 'Banco do Nordeste (BNB)', dv: '3' },
  '033': { nome: 'Santander', dv: '7' },
  '041': { nome: 'Banrisul', dv: '8' },
  '070': { nome: 'BRB - Banco de Brasília', dv: '1' },
  '077': { nome: 'Banco Inter', dv: '9' },
  '104': { nome: 'Caixa Econômica Federal', dv: '0' },
  '136': { nome: 'Unicred', dv: '8' },
  '197': { nome: 'Stone Pagamentos', dv: '0' },
  '208': { nome: 'BTG Pactual', dv: '0' },
  '212': { nome: 'Banco Original', dv: '0' },
  '237': { nome: 'Bradesco', dv: '2' },
  '260': { nome: 'Nubank (Nu Pagamentos)', dv: '7' },
  '290': { nome: 'PagBank (PagSeguro)', dv: '4' },
  '318': { nome: 'Banco BMG', dv: '4' },
  '323': { nome: 'Mercado Pago', dv: '5' },
  '336': { nome: 'Banco C6', dv: '0' },
  '341': { nome: 'Itaú Unibanco', dv: '7' },
  '364': { nome: 'Efí Bank (Gerencianet)', dv: '0' },
  '380': { nome: 'PicPay', dv: '0' },
  '403': { nome: 'Banco Cora', dv: '0' },
  '422': { nome: 'Banco Safra', dv: '7' },
  '461': { nome: 'Asaas IP', dv: '0' },
  '623': { nome: 'Banco Pan', dv: '0' },
  '637': { nome: 'Banco Sofisa', dv: '0' },
  '655': { nome: 'Banco Votorantim (BV)', dv: '0' },
  '707': { nome: 'Banco Daycoval', dv: '2' },
  '748': { nome: 'Sicredi', dv: 'X' },
  '756': { nome: 'Sicoob', dv: '0' },
};

const SEGMENTOS_CONCESSIONARIA: Record<string, { nome: string; tipoConta: string }> = {
  '1': { nome: 'Prefeituras / Tributos Municipais', tipoConta: 'Impostos / Taxas' },
  '2': { nome: 'Saneamento / Água', tipoConta: 'Água' },
  '3': { nome: 'Energia Elétrica e Gás', tipoConta: 'Energia' },
  '4': { nome: 'Telecomunicações / Internet', tipoConta: 'Internet / Telefonia' },
  '5': { nome: 'Órgãos Governamentais / Tributos', tipoConta: 'Impostos / Taxas' },
  '6': { nome: 'Carnês e Assemelhados', tipoConta: 'Fornecedores / Insumos' },
  '7': { nome: 'Multas de Trânsito', tipoConta: 'Impostos / Taxas' },
  '9': { nome: 'Uso Exclusivo do Banco', tipoConta: 'Impostos / Taxas' },
};

/**
 * Calcula dígito verificador geral (posição 5 do código de barras de 44 dígitos) - Módulo 11 Bancário FEBRABAN
 */
export const calcularModulo11Bancario = (codigo43SemDv: string): number => {
  let soma = 0;
  let peso = 2;
  for (let i = codigo43SemDv.length - 1; i >= 0; i -= 1) {
    soma += Number(codigo43SemDv[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  const dv = 11 - resto;
  if (dv === 0 || dv === 10 || dv === 11) return 1;
  return dv;
};

/**
 * Converte linha digitável bancária (47 dígitos) -> código de barras (44 dígitos)
 */
export const linhaBancaria47ParaBarras44 = (linha47: string): string => {
  const bancoMoeda = linha47.slice(0, 4); // pos 1-4
  const dvGeral = linha47.slice(32, 33); // pos 5
  const fatorValor = linha47.slice(33, 47); // pos 6-19
  const campoLivre1 = linha47.slice(4, 9); // pos 20-24
  const campoLivre2 = linha47.slice(10, 20); // pos 25-34
  const campoLivre3 = linha47.slice(21, 31); // pos 35-44
  return `${bancoMoeda}${dvGeral}${fatorValor}${campoLivre1}${campoLivre2}${campoLivre3}`;
};

/**
 * Converte código de barras bancário (44 dígitos) -> linha digitável (47 dígitos)
 */
export const barrasBancaria44ParaLinha47 = (barras44: string): string => {
  const bancoMoeda = barras44.slice(0, 4);
  const dvGeral = barras44.slice(4, 5);
  const fatorValor = barras44.slice(5, 19);
  const cl1 = barras44.slice(19, 24);
  const cl2 = barras44.slice(24, 34);
  const cl3 = barras44.slice(34, 44);

  const c1 = `${bancoMoeda}${cl1}`;
  const dv1 = calcularModulo10(c1);
  const c2 = cl2;
  const dv2 = calcularModulo10(c2);
  const c3 = cl3;
  const dv3 = calcularModulo10(c3);

  return `${c1}${dv1}${c2}${dv2}${c3}${dv3}${dvGeral}${fatorValor}`;
};

/**
 * Converte linha digitável de concessionária (48 dígitos) -> código de barras (44 dígitos)
 */
export const linhaConcessionaria48ParaBarras44 = (linha48: string): string => {
  return (
    linha48.slice(0, 11) +
    linha48.slice(12, 23) +
    linha48.slice(24, 35) +
    linha48.slice(36, 47)
  );
};

/**
 * Converte código de barras de concessionária (44 dígitos) -> linha digitável (48 dígitos)
 */
export const barrasConcessionaria44ParaLinha48 = (barras44: string): string => {
  const idValor = barras44[2];
  const usaMod10 = idValor === '6' || idValor === '7';
  const calc = usaMod10 ? calcularModulo10 : calcularModulo11Concessionaria;

  const blocos = [
    barras44.slice(0, 11),
    barras44.slice(11, 22),
    barras44.slice(22, 33),
    barras44.slice(33, 44),
  ];

  return blocos.map((b) => `${b}${calc(b)}`).join('');
};

/**
 * Decodifica fator de vencimento FEBRABAN (4 dígitos) para YYYY-MM-DD.
 * Trata a virada oficial de 22/02/2025 (quando o fator 9999 reiniciou para 1000).
 */
export const decodificarFatorVencimento = (
  fatorStr: string,
  referenciaHoje: Date = new Date()
): string | undefined => {
  const fator = Number(fatorStr);
  if (!Number.isFinite(fator) || fator < 1000) return undefined;

  // Base nova (a partir de 22/02/2025, fator 1000 = 2025-02-22)
  const baseNovaUtc = Date.UTC(2025, 1, 22);
  const dataNova = new Date(baseNovaUtc + (fator - 1000) * 86400000);

  // Base clássica (07/10/1997, fator 1000 = 2000-07-03 até fator 9999 = 2025-02-21)
  const baseClassicaUtc = Date.UTC(1997, 9, 7);
  const dataClassica = new Date(baseClassicaUtc + fator * 86400000);

  // Escolhe a data mais próxima da data de referência (hoje)
  const refMs = Date.UTC(
    referenciaHoje.getFullYear(),
    referenciaHoje.getMonth(),
    referenciaHoje.getDate()
  );
  const diffNova = Math.abs(dataNova.getTime() - refMs);
  const diffClassica = Math.abs(dataClassica.getTime() - refMs);

  const escolhida = diffNova <= diffClassica ? dataNova : dataClassica;
  const ano = escolhida.getUTCFullYear();
  const mes = String(escolhida.getUTCMonth() + 1).padStart(2, '0');
  const dia = String(escolhida.getUTCDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
};

/**
 * Decodifica e valida um código de boleto (44, 47 ou 48 dígitos) retornando todos os metadados FEBRABAN.
 */
export const decodificarBoletoFebraban = (
  entrada: string,
  referenciaHoje: Date = new Date()
): BoletoFebrabanDecodificado => {
  const digitos = String(entrada || '').replace(/\D/g, '');

  if (!digitos) {
    return { valido: false, erro: 'Informe a linha digitável (47 ou 48 dígitos) ou o código de barras (44 dígitos).' };
  }

  // 1. BOLETO BANCÁRIO - LINHA DIGITÁVEL (47 DÍGITOS)
  if (digitos.length === 47) {
    if (!validarBoletoBancario47(digitos)) {
      return {
        valido: false,
        erro: 'Linha digitável bancária inválida. Confira os dígitos digitados (falha na validação Módulo 10).',
      };
    }

    const barras44 = linhaBancaria47ParaBarras44(digitos);
    const dvGeralInformado = Number(barras44[4]);
    const dvGeralCalculado = calcularModulo11Bancario(barras44.slice(0, 4) + barras44.slice(5));
    if (dvGeralInformado !== dvGeralCalculado) {
      return {
        valido: false,
        erro: 'Dígito verificador geral do boleto bancário inválido (falha Módulo 11).',
      };
    }

    return montarResultadoBancario(barras44, digitos, referenciaHoje);
  }

  // 2. CONCESSIONÁRIA / TRIBUTOS - LINHA DIGITÁVEL (48 DÍGITOS)
  if (digitos.length === 48) {
    if (!validarBoletoConcessionaria48(digitos)) {
      return {
        valido: false,
        erro: 'Linha digitável de concessionária/tributo inválida. Confira os 48 dígitos.',
      };
    }

    const barras44 = linhaConcessionaria48ParaBarras44(digitos);
    return montarResultadoConcessionaria(barras44, digitos);
  }

  // 3. CÓDIGO DE BARRAS PURO (44 DÍGITOS)
  if (digitos.length === 44) {
    if (digitos[0] === '8') {
      const idValor = digitos[2];
      if (!['6', '7', '8', '9'].includes(idValor)) {
        return {
          valido: false,
          erro: 'Código de barras de concessionária inválido (identificador de valor inválido).',
        };
      }
      const linha48 = barrasConcessionaria44ParaLinha48(digitos);
      return montarResultadoConcessionaria(digitos, linha48);
    }

    if (digitos[3] !== '9') {
      return {
        valido: false,
        erro: 'Código de barras bancário inválido (código da moeda deve ser 9).',
      };
    }
    const dvGeralInformado = Number(digitos[4]);
    const dvGeralCalculado = calcularModulo11Bancario(digitos.slice(0, 4) + digitos.slice(5));
    if (dvGeralInformado !== dvGeralCalculado) {
      return {
        valido: false,
        erro: 'Dígito verificador do código de barras inválido.',
      };
    }

    const linha47 = barrasBancaria44ParaLinha47(digitos);
    return montarResultadoBancario(digitos, linha47, referenciaHoje);
  }

  return {
    valido: false,
    erro: `Código com ${digitos.length} dígito(s). Informe 44 (código de barras), 47 (boleto bancário) ou 48 (concessionária/tributo).`,
  };
};

const montarResultadoBancario = (
  barras44: string,
  linha47: string,
  referenciaHoje: Date
): BoletoFebrabanDecodificado => {
  const bancoCodigo = barras44.slice(0, 3);
  const bancoInfo = BANCOS_BRASIL[bancoCodigo];
  const fatorVencimento = barras44.slice(5, 9);
  const valorCentavos = Number(barras44.slice(9, 19));
  const dataVencimento = decodificarFatorVencimento(fatorVencimento, referenciaHoje);
  const valor = Number.isFinite(valorCentavos) ? valorCentavos / 100 : 0;

  return {
    valido: true,
    tipo: 'boleto_bancario',
    codigoBarras44: barras44,
    linhaDigitavelLimpa: linha47,
    linhaDigitavelFormatada: formatarCodigoBoleto(linha47, 'boleto_bancario'),
    bancoCodigo,
    bancoDigito: bancoInfo?.dv || '0',
    bancoNome: bancoInfo?.nome || `Banco ${bancoCodigo}`,
    dataVencimento,
    valor,
    valorAberto: valor === 0,
  };
};

const montarResultadoConcessionaria = (
  barras44: string,
  linha48: string
): BoletoFebrabanDecodificado => {
  const segmentoCodigo = barras44[1];
  const idValor = barras44[2];
  const segmentoInfo = SEGMENTOS_CONCESSIONARIA[segmentoCodigo] || {
    nome: 'Concessionária / Arrecadação',
    tipoConta: 'Impostos / Taxas',
  };

  // Posições 5 a 15 do código de barras de 44 dígitos (índices 4..15) contêm o valor em centavos quando idValor = 6 ou 8
  const possuiValorReal = idValor === '6' || idValor === '8';
  const valorCentavos = possuiValorReal ? Number(barras44.slice(4, 15)) : 0;
  const valor = Number.isFinite(valorCentavos) ? valorCentavos / 100 : 0;

  return {
    valido: true,
    tipo: 'concessionaria',
    codigoBarras44: barras44,
    linhaDigitavelLimpa: linha48,
    linhaDigitavelFormatada: formatarCodigoBoleto(linha48, 'concessionaria'),
    segmentoCodigo,
    segmentoNome: segmentoInfo.nome,
    tipoContaSugerido: segmentoInfo.tipoConta,
    valor,
    valorAberto: !possuiValorReal || valor === 0,
  };
};
