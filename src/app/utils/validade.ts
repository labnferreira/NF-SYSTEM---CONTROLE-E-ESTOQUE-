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
    const d1 = Number(digits.slice(0, 2));
    const m1 = Number(digits.slice(2, 4));
    const y1 = Number(digits.slice(4, 8));
    if (y1 >= 1900 && y1 <= 2100 && m1 >= 1 && m1 <= 12 && d1 >= 1 && d1 <= 31) {
      return `${String(d1).padStart(2, '0')}/${String(m1).padStart(2, '0')}/${y1}`;
    }

    const y2 = Number(digits.slice(0, 4));
    const m2 = Number(digits.slice(4, 6));
    const d2 = Number(digits.slice(6, 8));
    if (y2 >= 1900 && y2 <= 2100 && m2 >= 1 && m2 <= 12 && d2 >= 1 && d2 <= 31) {
      return `${String(d2).padStart(2, '0')}/${String(m2).padStart(2, '0')}/${y2}`;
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

const REGEX_DATA_DDMMAAAA = /\b(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})\b/g;
const REGEX_DATA_MMAAAA = /\b(\d{1,2})[\/\-\.](\d{4})\b/g;
const REGEX_DATA_AAAAMMDD = /\b(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})\b/g;
const REGEX_LOTE_PADRAO = /(?:^|[\s,;|(\/])(?:lote(?:\(s\))?|lotes|lot(?:e)?s?|lt)(?=[\s().\-:;nº#])\s*[().\-:;nº#]*\s*([A-Za-z0-9][A-Za-z0-9\-_.]{1,20})(?=\s|$|,|;|\)|\/)/i;
const REGEX_VALIDADE_LABEL = /(?:validade|val\.?|vencimento|venc\.?)\s*[.\-:;]*\s*(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{4}|\d{1,2}[\/\-\.]\d{4}|\d{4}[\/\-\.]\d{1,2}[\/\-\.]\d{1,2})/i;

export type ExtracaoValidadeLoteResultado = {
  validade: string;
  lote: string;
  ocorrenciasValidade: Array<{ raw: string; normalizada: string; posicao: number }>;
  textoLimpo: string;
};

export function extrairValidadeELoteDoTexto(texto: string): ExtracaoValidadeLoteResultado {
  const entrada = String(texto || '');
  const ocorrenciasValidade: ExtracaoValidadeLoteResultado['ocorrenciasValidade'] = [];
  let melhorValidade = '';

  const matchLabel = entrada.match(REGEX_VALIDADE_LABEL);
  if (matchLabel && matchLabel[1]) {
    const norm = normalizarValidade(matchLabel[1]);
    if (norm) {
      melhorValidade = norm;
      ocorrenciasValidade.push({
        raw: matchLabel[1],
        normalizada: norm,
        posicao: entrada.indexOf(matchLabel[0]),
      });
    }
  }

  if (!melhorValidade) {
    REGEX_DATA_DDMMAAAA.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = REGEX_DATA_DDMMAAAA.exec(entrada)) !== null) {
      const raw = m[0];
      const norm = normalizarValidade(raw);
      const d = parseValidade(norm);
      if (d && !Number.isNaN(d.getTime())) {
        ocorrenciasValidade.push({ raw, normalizada: norm, posicao: m.index });
        if (!melhorValidade) melhorValidade = norm;
      }
    }
  }

  if (!melhorValidade) {
    REGEX_DATA_AAAAMMDD.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = REGEX_DATA_AAAAMMDD.exec(entrada)) !== null) {
      const raw = m[0];
      const norm = normalizarValidade(raw);
      const d = parseValidade(norm);
      if (d && !Number.isNaN(d.getTime())) {
        ocorrenciasValidade.push({ raw, normalizada: norm, posicao: m.index });
        if (!melhorValidade) melhorValidade = norm;
      }
    }
  }

  if (!melhorValidade) {
    REGEX_DATA_MMAAAA.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = REGEX_DATA_MMAAAA.exec(entrada)) !== null) {
      const raw = m[0];
      const norm = normalizarValidade(raw);
      if (norm) {
        ocorrenciasValidade.push({ raw, normalizada: norm, posicao: m.index });
        if (!melhorValidade) melhorValidade = norm;
      }
    }
  }

  let lote = '';
  const mLote = entrada.match(REGEX_LOTE_PADRAO);
  if (mLote && mLote[1]) {
    lote = mLote[1].trim();
  }

  let textoLimpo = entrada;
  for (const o of ocorrenciasValidade) {
    textoLimpo = textoLimpo.split(o.raw).join(' ');
  }
  textoLimpo = textoLimpo.replace(/(?:validade|val\.?|vencimento|venc\.?)\s*[.\-:;]*/gi, ' ');
  textoLimpo = textoLimpo.replace(/(?:^|[\s,;|(\/])(?:lote(?:\(s\))?|lotes|lot(?:e)?s?|lt)(?=[\s().\-:;nº#])\s*[().\-:;nº#]*\s*[A-Za-z0-9][A-Za-z0-9\-_.]{1,20}/gi, ' ');
  textoLimpo = textoLimpo.replace(/\s{2,}/g, ' ').trim();

  return {
    validade: melhorValidade,
    lote,
    ocorrenciasValidade,
    textoLimpo,
  };
}
