import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

if (typeof (pdfjsLib as any).GlobalWorkerOptions !== 'undefined' && !(pdfjsLib as any).GlobalWorkerOptions.workerSrc) {
  (pdfjsLib as any).GlobalWorkerOptions.workerSrc = pdfWorker;
}

export type TipoCodigoPagamento = 'boleto_bancario' | 'concessionaria' | 'pix';

export interface CodigoBoletoExtraido {
  codigoLimpo: string;
  codigoFormatado: string;
  tipo: TipoCodigoPagamento;
}

/**
 * Calcula dígito verificador Módulo 10 (padrão FEBRABAN)
 */
export const calcularModulo10 = (bloco: string): number => {
  let soma = 0;
  let peso = 2;
  for (let i = bloco.length - 1; i >= 0; i -= 1) {
    const digito = Number(bloco[i]);
    let prod = digito * peso;
    if (prod > 9) {
      prod = Math.floor(prod / 10) + (prod % 10);
    }
    soma += prod;
    peso = peso === 2 ? 1 : 2;
  }
  const resto = soma % 10;
  return resto === 0 ? 0 : 10 - resto;
};

/**
 * Calcula dígito verificador Módulo 11 (concessionárias FEBRABAN)
 */
export const calcularModulo11Concessionaria = (bloco: string): number => {
  let soma = 0;
  let peso = 2;
  for (let i = bloco.length - 1; i >= 0; i -= 1) {
    soma += Number(bloco[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  if (resto === 0 || resto === 1) return 0;
  if (resto === 10) return 1;
  return 11 - resto;
};

/**
 * Valida linha digitável de boleto bancário (47 dígitos) usando Módulo 10 nos 3 campos iniciais
 */
export const validarBoletoBancario47 = (digitos: string): boolean => {
  if (!/^\d{47}$/.test(digitos)) return false;
  // Código de moeda brasileiro é sempre 9 (4º dígito)
  if (digitos[3] !== '9') return false;

  const campo1 = digitos.slice(0, 9);
  const dv1 = Number(digitos[9]);
  if (calcularModulo10(campo1) !== dv1) return false;

  const campo2 = digitos.slice(10, 20);
  const dv2 = Number(digitos[20]);
  if (calcularModulo10(campo2) !== dv2) return false;

  const campo3 = digitos.slice(21, 31);
  const dv3 = Number(digitos[31]);
  if (calcularModulo10(campo3) !== dv3) return false;

  return true;
};

/**
 * Valida linha digitável de boleto de concessionária/arrecadação (48 dígitos, inicia com 8)
 */
export const validarBoletoConcessionaria48 = (digitos: string): boolean => {
  if (!/^\d{48}$/.test(digitos)) return false;
  if (digitos[0] !== '8') return false;

  const identificadorValor = digitos[2];
  const usaMod10 = identificadorValor === '6' || identificadorValor === '7';
  const usaMod11 = identificadorValor === '8' || identificadorValor === '9';
  if (!usaMod10 && !usaMod11) return false;

  for (let i = 0; i < 4; i += 1) {
    const inicio = i * 12;
    const bloco = digitos.slice(inicio, inicio + 11);
    const dv = Number(digitos[inicio + 11]);
    const dvCalc = usaMod10
      ? calcularModulo10(bloco)
      : calcularModulo11Concessionaria(bloco);
    if (dvCalc !== dv) return false;
  }

  return true;
};

/**
 * Formata a linha digitável para leitura visual amigável
 */
export const formatarCodigoBoleto = (codigoLimpo: string, tipo: TipoCodigoPagamento): string => {
  if (tipo === 'boleto_bancario' && codigoLimpo.length === 47) {
    return `${codigoLimpo.slice(0, 5)}.${codigoLimpo.slice(5, 10)} ${codigoLimpo.slice(10, 15)}.${codigoLimpo.slice(15, 21)} ${codigoLimpo.slice(21, 26)}.${codigoLimpo.slice(26, 32)} ${codigoLimpo.slice(32, 33)} ${codigoLimpo.slice(33)}`;
  }
  if (tipo === 'concessionaria' && codigoLimpo.length === 48) {
    return `${codigoLimpo.slice(0, 11)}-${codigoLimpo.slice(11, 12)} ${codigoLimpo.slice(12, 23)}-${codigoLimpo.slice(23, 24)} ${codigoLimpo.slice(24, 35)}-${codigoLimpo.slice(35, 36)} ${codigoLimpo.slice(36, 47)}-${codigoLimpo.slice(47, 48)}`;
  }
  return codigoLimpo;
};

/**
 * Normaliza e valida um código já conhecido (salvo em banco ou colado)
 */
export const normalizarCodigoSalvo = (valor?: string | null): CodigoBoletoExtraido | null => {
  const bruto = String(valor || '').trim();
  if (!bruto) return null;

  // Verifica se é PIX Copia e Cola (EMV)
  if (/^000201.{20,}6304[0-9A-Fa-f]{4}$/.test(bruto)) {
    return { codigoLimpo: bruto, codigoFormatado: bruto, tipo: 'pix' };
  }

  const apenasDigitos = bruto.replace(/\D/g, '');
  if (validarBoletoBancario47(apenasDigitos)) {
    return {
      codigoLimpo: apenasDigitos,
      codigoFormatado: formatarCodigoBoleto(apenasDigitos, 'boleto_bancario'),
      tipo: 'boleto_bancario',
    };
  }
  if (validarBoletoConcessionaria48(apenasDigitos)) {
    return {
      codigoLimpo: apenasDigitos,
      codigoFormatado: formatarCodigoBoleto(apenasDigitos, 'concessionaria'),
      tipo: 'concessionaria',
    };
  }

  return null;
};

/**
 * Recupera o código salvo na conta (campo próprio `linhaDigitavel` ou padrão legado `LINHA:` em `observacoes`)
 */
export const extrairCodigoSalvoDaConta = (conta?: {
  linhaDigitavel?: string;
  observacoes?: string;
} | null): CodigoBoletoExtraido | null => {
  if (!conta) return null;

  const direto = normalizarCodigoSalvo(conta.linhaDigitavel);
  if (direto) return direto;

  const obs = String(conta.observacoes || '');
  const matchLinha = obs.match(/LINHA:\s*([^\n]+)/i);
  if (matchLinha?.[1]) {
    const extraidoObs = extrairCodigoBoletoDoTexto(matchLinha[1]);
    if (extraidoObs) return extraidoObs;
    const normalizadoObs = normalizarCodigoSalvo(matchLinha[1]);
    if (normalizadoObs) return normalizadoObs;
  }

  return null;
};

const testarCandidatoNumerico = (somenteDigitos: string): CodigoBoletoExtraido | null => {
  if (somenteDigitos.length === 47 && validarBoletoBancario47(somenteDigitos)) {
    return {
      codigoLimpo: somenteDigitos,
      codigoFormatado: formatarCodigoBoleto(somenteDigitos, 'boleto_bancario'),
      tipo: 'boleto_bancario',
    };
  }
  if (somenteDigitos.length === 48 && validarBoletoConcessionaria48(somenteDigitos)) {
    return {
      codigoLimpo: somenteDigitos,
      codigoFormatado: formatarCodigoBoleto(somenteDigitos, 'concessionaria'),
      tipo: 'concessionaria',
    };
  }

  // Janela deslizante para quando há dígitos colados antes/depois na mesma linha do PDF
  if (somenteDigitos.length > 47 && somenteDigitos.length <= 70) {
    for (let i = 0; i <= somenteDigitos.length - 47; i += 1) {
      const sub47 = somenteDigitos.slice(i, i + 47);
      if (validarBoletoBancario47(sub47)) {
        return {
          codigoLimpo: sub47,
          codigoFormatado: formatarCodigoBoleto(sub47, 'boleto_bancario'),
          tipo: 'boleto_bancario',
        };
      }
      if (i <= somenteDigitos.length - 48) {
        const sub48 = somenteDigitos.slice(i, i + 48);
        if (validarBoletoConcessionaria48(sub48)) {
          return {
            codigoLimpo: sub48,
            codigoFormatado: formatarCodigoBoleto(sub48, 'concessionaria'),
            tipo: 'concessionaria',
          };
        }
      }
    }
  }

  return null;
};

/**
 * Extrai e valida linha digitável (47 ou 48 dígitos) ou PIX Copia e Cola de um texto extraído de boleto
 */
export const extrairCodigoBoletoDoTexto = (texto: string): CodigoBoletoExtraido | null => {
  if (!texto || !texto.trim()) return null;

  // 1. Padrão clássico de boleto bancário formatado (47 dígitos)
  const regexBancario =
    /\b\d{5}[\s.-]?\d{5}[\s.-]+\d{5}[\s.-]?\d{6}[\s.-]+\d{5}[\s.-]?\d{6}[\s.-]+\d[\s.-]+\d{14}\b/g;
  for (const match of texto.matchAll(regexBancario)) {
    const digitos = match[0].replace(/\D/g, '');
    const valido = testarCandidatoNumerico(digitos);
    if (valido) return valido;
  }

  // 2. Padrão clássico de boleto de concessionária formatado (48 dígitos, começa com 8)
  const regexConcessionaria =
    /\b8\d{10}[\s.-]?\d[\s.-]+\d{11}[\s.-]?\d[\s.-]+\d{11}[\s.-]?\d[\s.-]+\d{11}[\s.-]?\d\b/g;
  for (const match of texto.matchAll(regexConcessionaria)) {
    const digitos = match[0].replace(/\D/g, '');
    const valido = testarCandidatoNumerico(digitos);
    if (valido) return valido;
  }

  // 3. Varredura por linhas (cobre boletos com separação irregular de espaços/pontos)
  const linhas = texto.split(/\r?\n/);
  for (const linha of linhas) {
    // Tenta sequências contíguas de dígitos/separadores na linha
    const segmentos = linha.match(/(?:\d[\s.-]*){47,60}/g) || [];
    for (const seg of segmentos) {
      const digitos = seg.replace(/\D/g, '');
      const valido = testarCandidatoNumerico(digitos);
      if (valido) return valido;
    }

    // Também tenta todos os dígitos da linha inteira caso algum caractere tenha ficado entre blocos
    const digitosLinha = linha.replace(/\D/g, '');
    if (digitosLinha.length >= 47 && digitosLinha.length <= 70) {
      const valido = testarCandidatoNumerico(digitosLinha);
      if (valido) return valido;
    }
  }

  // 4. Sequência corrida de 47 ou 48 dígitos no texto inteiro
  const corridos = texto.match(/\d{47,48}/g) || [];
  for (const seq of corridos) {
    const valido = testarCandidatoNumerico(seq);
    if (valido) return valido;
  }

  // 5. Fallback inteligente: PIX Copia e Cola (EMV / BR Code)
  const textoSemQuebras = texto.replace(/\r?\n/g, '');
  const matchPix = textoSemQuebras.match(/000201[0-9A-Za-zÀ-ÿ@.,:/\-+_ *$?=&%]{25,}6304[0-9A-Fa-f]{4}/);
  if (matchPix?.[0]) {
    const pixLimpo = matchPix[0].trim();
    return {
      codigoLimpo: pixLimpo,
      codigoFormatado: pixLimpo,
      tipo: 'pix',
    };
  }

  return null;
};

/**
 * Reconstrói linhas visuais de uma página PDF agrupando itens de texto por coordenada Y
 */
const reconstruirLinhasPaginaPdf = (items: any[]): string => {
  const validos = (Array.isArray(items) ? items : [])
    .filter((item) => typeof item?.str === 'string' && item.str.trim() !== '')
    .map((item) => ({
      str: item.str as string,
      x: Number(item.transform?.[4] ?? 0),
      y: Number(item.transform?.[5] ?? 0),
    }))
    .sort((a, b) => b.y - a.y);

  const grupos: Array<Array<{ str: string; x: number; y: number }>> = [];
  for (const item of validos) {
    const ultimo = grupos[grupos.length - 1];
    if (!ultimo || Math.abs(ultimo[0].y - item.y) > 8) {
      grupos.push([item]);
    } else {
      ultimo.push(item);
    }
  }

  return grupos
    .map((grupo) =>
      grupo
        .sort((a, b) => a.x - b.x)
        .map((it) => it.str)
        .join(' ')
    )
    .join('\n');
};

/**
 * Extrai o código do boleto diretamente de uma instância PDFDocumentProxy já carregada pelo pdfjs-dist
 */
export const extrairCodigoBoletoDePdfDoc = async (
  pdfDoc: any,
  maxPaginas = 4
): Promise<CodigoBoletoExtraido | null> => {
  if (!pdfDoc || typeof pdfDoc.getPage !== 'function') return null;

  const totalPaginas = Math.min(Number(pdfDoc.numPages || 1), maxPaginas);
  for (let p = 1; p <= totalPaginas; p += 1) {
    try {
      const page = await pdfDoc.getPage(p);
      const textContent = await page.getTextContent();
      const textoPagina = reconstruirLinhasPaginaPdf(textContent?.items || []);
      const encontrado = extrairCodigoBoletoDoTexto(textoPagina);
      if (encontrado) return encontrado;
    } catch {
      // ignora erro em página isolada e continua
    }
  }
  return null;
};

/**
 * Extrai o código do boleto de uma URL de PDF (HTTPS, blob: ou data:application/pdf)
 */
export const extrairCodigoBoletoDePdfUrl = async (
  url: string
): Promise<CodigoBoletoExtraido | null> => {
  if (!url || url === '#' || url.startsWith('#')) return null;

  try {
    const loadingTask = pdfjsLib.getDocument(url);
    const pdfDoc = await loadingTask.promise;
    return await extrairCodigoBoletoDePdfDoc(pdfDoc);
  } catch {
    return null;
  }
};

/**
 * Extrai o código do boleto de um objeto File (PDF) no momento do upload
 */
export const extrairCodigoBoletoDeArquivoPdf = async (
  file: File
): Promise<CodigoBoletoExtraido | null> => {
  if (!file) return null;
  const ehPdf =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!ehPdf) return null;

  try {
    const buffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
    const pdfDoc = await loadingTask.promise;
    return await extrairCodigoBoletoDePdfDoc(pdfDoc);
  } catch {
    return null;
  }
};
