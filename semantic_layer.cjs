const fs = require('fs');
const f = process.argv[2];
const out = process.argv[3];
if (!f || !out) { console.error('uso: node semantic_layer.cjs <input.ts> <output.ts>'); process.exit(2); }
let s = fs.readFileSync(f, 'utf8');

const ANCHOR = 'const itemVazioUtil = (item: CotacaoFinalItemPreco): boolean => {';
const anchorIdx = s.indexOf(ANCHOR);
if (anchorIdx < 0) { console.error('ANCHOR itemVazioUtil não encontrado'); process.exit(3); }

const SEMANTIC_LAYER_CODE = `const UNIDADES_VALIDAS_REGEX =
  /^(UN|UND|CX|CAIXA|KT|KIT|RL|FR|FRASCO|BB|BEBEDOURO|PC|PECA|L|LT|LITRO|LITROS|ML|MILILITRO|GR|G|GRAMA|KG|QUILO|M|MT|METRO|CM|MM|JGO|JOGO|PAR|PR|DUZIA|DZ|POTE|POT|GAL|GALAO|SACHE|SACH|TUBO|TUB|CA|CAT|AMPOU|AMP|FLACON|FLAC|BLISTER|BLI|BLS|CAR|CARTE?LA)$/i;

const PALAVRAS_PROIBIDAS_NO_NOME = [
  'DESCONTO',
  'FRETE',
  'TOTAL LÍQUIDO',
  'TOTAL BRUTO',
  'TOTAL',
  'CLIENTE',
  'RAZÃO SOCIAL',
  'RAZAO SOCIAL',
  'CPF',
  'CNPJ',
  'ENDEREÇO',
  'ENDERECO',
  'BAIRRO',
  'CIDADE',
  'UF',
  'CEP',
  'TELEFONE',
  'WHATSAPP',
  'WHATS APP',
  'CONFERENTE',
  'COMPROVANTE',
  'PÁGINA',
  'PAGINA',
  'ITENS LISTADOS',
  'PRÉ-VENDA',
  'PRE-VENDA',
  'CONDIÇÃO DE PAGAMENTO',
  'CONDICAO DE PAGAMENTO',
  'VENDEDOR',
  'DATA',
  'NÚMERO',
  'NUMERO',
  'OBSERVAÇÃO',
  'OBSERVACAO',
];

const escapeForRegex = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\const escapeForRegex = (t) => t.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&');');
const palavrasRegexSrc = '(?<![A-Z0-9])(' + PALAVRAS_PROIBIDAS_NO_NOME.map(escapeForRegex).join('|') + ')(?![A-Z0-9])';
const PALAVRAS_PROIBIDAS_REGEX = new RegExp(palavrasRegexSrc, 'i');

const regexLoteValCNPJ = new RegExp(
  [
    'LOTE\\\\s*[:=]?\\\\s*[A-Z0-9]{2,}',
    'LOT[EÊ]\\\\s*[:=]?\\\\s*[A-Z0-9]{2,}',
    'LOT\\\\.?:\\\\s*[A-Z0-9]{2,}',
    'VALID[AÁ]DE\\\\s*[:=]?\\\\s*\\\\d{1,2}[/\\\\-.]\\\\d{1,2}[/\\\\-.]?\\\\d{2,4}',
    'VALIDADE\\\\s*[:=]?\\\\s*\\\\d{1,2}[/\\\\-.]\\\\d{1,2}[/\\\\-.]?\\\\d{2,4}',
    'VAL\\\\.?:\\\\s*\\\\d{1,2}[/\\\\-.]\\\\d{1,4}',
    'VCTO\\\\.?\\\\s*[:=]?\\\\s*\\\\d{1,2}[/\\\\-.]\\\\d{1,4}',
    'VENCIMENTO\\\\s*[:=]?\\\\s*\\\\d{1,2}[/\\\\-.]\\\\d{1,2}[/\\\\-.]?\\\\d{2,4}',
    'CNPJ\\\\s*[:=]?\\\\s*\\\\d{2}[\\\\.\\\\s]?\\\\d{3}[\\\\.\\\\s]?\\\\d{3}[\\\\/\\\\s\\\\-]?\\\\d{4}[\\\\-\\\\s]?\\\\d{2}',
    'C\\\\.N\\\\.P\\\\.J\\\\.?\\\\s*[:=]?\\\\s*\\\\d',
    '\\\\d{2}\\\\.\\\\d{3}\\\\.\\\\d{3}\\\\/\\\\d{4}\\\\-\\\\d{2}',
  ].join('|'),
  'i',
);

const extrairRacioLoteValCnpj = (nome) => {
  const texto = String(nome || '').replace(/\\\\s+/g, ' ').trim();
  if (!texto) return 0;
  let caracteresSensiveis = 0;
  let cursor = 0;
  const re = new RegExp(regexLoteValCNPJ.source, regexLoteValCNPJ.flags + 'g');
  const matches = Array.from(texto.matchAll(re) || []);
  for (const m of matches) {
    const start = Number(m.index || 0);
    const len = String(m[0]).length;
    const overlap = Math.max(0, Math.min(caracteresSensiveis !== 0 ? cursor : texto.length, start + len) - Math.max(cursor, start));
    if (overlap <= 0) {
      caracteresSensiveis += len;
      cursor = start + len;
    }
  }
  return caracteresSensiveis / texto.length;
};

const parseNumerico = (raw) => {
  const str = String(raw || '').replace(/\\\\s+/g, '').trim();
  if (!str) return null;
  const temVirgulaDecimal = /,\\\\d{1,4}$/.test(str);
  const temPontoMilhar = /^\\\\d{1,3}(\\\\.\\\\d{3})+(,\\\\d+)?$/.test(str);
  if (temPontoMilhar || temVirgulaDecimal) {
    const norm = str.replace(/\\\\./g, '').replace(',', '.');
    const n = Number(norm);
    return Number.isFinite(n) ? n : null;
  }
  if (/^\\\\d+(\\\\.\\\\d+)?$/.test(str)) {
    const n = Number(str);
    return Number.isFinite(n) ? n : null;
  }
  if (/^\\\\d+(,\\\\d+)?$/.test(str)) {
    const n = Number(str.replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  const digitos = str.replace(/[^\\\\d,.\\\\-+]/g, '');
  if (!digitos) return null;
  const n = Number(digitos.replace(/\\\\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

const unidadeValida = (u) => UNIDADES_VALIDAS_REGEX.test(String(u || '').trim());

const textoContemPalavraProibida = (n) => {
  const m = String(n || '').match(PALAVRAS_PROIBIDAS_REGEX);
  return m ? String(m[0]).toUpperCase() : null;
};

const avaliarItem = (it) => {
  const nome = String(it.nomeProduto || '').trim();
  const nomeOk = nome.length >= 2;

  const qtdNumero = parseNumerico(it.quantidade);
  const qtdOk = qtdNumero !== null && qtdNumero > 0;

  const unOk = unidadeValida(it.unidade);

  const precoUnitNumero = parseNumerico(it.valorUnitario);
  const precoTotalNumero = parseNumerico(it.valorTotal);
  const precoOk =
    (precoUnitNumero !== null && precoUnitNumero > 0) ||
    (precoTotalNumero !== null && precoTotalNumero > 0);

  const nomePalavraProibida = textoContemPalavraProibida(nome);
  const nomeRacioLoteValCnpj = extrairRacioLoteValCnpj(nome);

  let score = 1.0;
  if (!nomeOk) score -= 0.3;
  if (!qtdOk) score -= 0.3;
  if (!unOk) score -= 0.25;
  if (!precoOk) score -= 0.25;
  if (nomePalavraProibida) score -= 1;
  if (nomeRacioLoteValCnpj > 0.4) score -= 1;
  if (nomeRacioLoteValCnpj > 0.2 && nomeRacioLoteValCnpj <= 0.4) score -= 0.15;
  if (!it.fabricante && !it.grupo) score -= 0.05;
  if (!it.unidadeConteudo && precoUnitNumero !== null && precoTotalNumero !== null) score -= 0.02;
  score = Math.max(0, Math.min(1, score));

  let motivoRejeicao = null;
  if (nomePalavraProibida) motivoRejeicao = 'NOME CONTÉM PALAVRA PROIBIDA: "' + nomePalavraProibida + '"';
  else if (nomeRacioLoteValCnpj > 0.4)
    motivoRejeicao = 'TEXTO COM ' + (nomeRacioLoteValCnpj * 100).toFixed(0) + '% DE LOTES / VALIDADE / CNPJ (limite 40%)';
  else if (!nomeOk) motivoRejeicao = 'NOME DO PRODUTO AUSENTE';
  else if (!qtdOk)
    motivoRejeicao = 'QUANTIDADE INVÁLIDA (' + (qtdNumero === null ? 'não-numérico: "' + it.quantidade + '"' : 'zero: ' + qtdNumero) + ')';
  else if (!unOk)
    motivoRejeicao = 'UNIDADE INVÁLIDA ("' + it.unidade + '") — aceitas: UN/CX/KT/RL/FR/BB/PC/LT/ML/GR/KG/M/...';
  else if (!precoOk)
    motivoRejeicao = 'VALOR UNITÁRIO (' + precoUnitNumero + ') E VALOR TOTAL (' + precoTotalNumero + ') AMBOS INVÁLIDOS / ≤ 0';

  const valido = !motivoRejeicao;
  const paraRevisao = valido && score < 0.9;

  return {
    valido,
    paraRevisao,
    motivoRejeicao,
    scoreConfianca: score,
    camposDiagnostico: {
      nomeOk,
      qtdOk,
      qtdNumero,
      unOk,
      precoOk,
      precoUnitNumero,
      precoTotalNumero,
      nomePalavraProibida,
      nomeRacioLoteValCnpj,
    },
  };
};

const aplicarValidacaoSemantica = (items) => {
  const validos = [];
  const revisao = [];
  const rejeitados = [];

  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    const v = avaliarItem(it);
    const linhaDiagnostico =
      'LINHA #' + (i + 1) +
      ' NOME="' + String(it.nomeProduto || '').slice(0, 70) + '"' +
      ' QTD="' + it.quantidade + '" UN="' + it.unidade + '"' +
      ' VLUNIT="' + it.valorUnitario + '" VLTOT="' + it.valorTotal + '"' +
      ' GRUPO="' + it.grupo + '" FAB="' + it.fabricante + '"' +
      ' UNDCONTEUDO="' + it.unidadeConteudo + '"';
    const campos =
      '{nomeOk=' + v.camposDiagnostico.nomeOk +
      ' qtdOk=' + v.camposDiagnostico.qtdOk + '(' + v.camposDiagnostico.qtdNumero + ')' +
      ' unOk=' + v.camposDiagnostico.unOk +
      ' precoOk=' + v.camposDiagnostico.precoOk +
      '(unit=' + v.camposDiagnostico.precoUnitNumero + '/tot=' + v.camposDiagnostico.precoTotalNumero + ')' +
      ' palavraProibida=' + JSON.stringify(v.camposDiagnostico.nomePalavraProibida) +
      ' loteValRatio=' + (v.camposDiagnostico.nomeRacioLoteValCnpj * 100).toFixed(0) + '%}';

    if (!v.valido) {
      console.warn(
        '%c[PDF REJECT]%c Motivo: %s\\n  Linha: %s\\n  Campos encontrados: %s\\n  Score: %s%',
        'background:#c00;color:#fff;font-weight:bold',
        'font-weight:bold',
        v.motivoRejeicao,
        linhaDiagnostico,
        campos,
        (v.scoreConfianca * 100).toFixed(1),
      );
      rejeitados.push({
        item: it,
        motivo: v.motivoRejeicao || '(sem motivo)',
        score: v.scoreConfianca,
        linhaDiagnostico,
      });
      continue;
    }

    if (v.paraRevisao) {
      console.warn(
        '%c[PDF REVIEW]%c Score %s% < 90% → enviado para lista de revisão.\\n  Linha: %s\\n  Campos encontrados: %s',
        'background:#f70;color:#fff;font-weight:bold',
        '',
        (v.scoreConfianca * 100).toFixed(1),
        linhaDiagnostico,
        campos,
      );
      revisao.push(Object.assign({}, it, { selecionado: false }));
      continue;
    }

    console.info(
      '%c[PDF ACCEPT]%c Score %s% ✓ %s UN=%s QTD=%s VLUNIT=%s VLTOTAL=%s',
      'background:#0a0;color:#fff;font-weight:bold',
      '',
      (v.scoreConfianca * 100).toFixed(1),
      String(it.nomeProduto || '').slice(0, 60),
      it.unidade,
      it.quantidade,
      it.valorUnitario || '-',
      it.valorTotal || '-',
    );
    validos.push(it);
  }

  console.info(
    '%c[PDF VALIDAÇÃO]%c processadas=%d | ✅ ACEITOS=%d | ⚠️ REVISÃO=%d | ❌ REJEITADOS=%d',
    'background:#268;color:#fff;font-weight:bold',
    'font-weight:bold',
    items.length,
    validos.length,
    revisao.length,
    rejeitados.length,
  );

  return { validos, revisao, rejeitados, linhasProcessadas: items.length };
};
`;

const antes = s.slice(0, anchorIdx);
const depois = s.slice(anchorIdx);
s = antes + SEMANTIC_LAYER_CODE + depois;

// 2) Substituir export `extrairItensCotacaoDoPdf` com função nova invocando validacao.
const reFn = /export const extrairItensCotacaoDoPdf\s*=\s*async\s*\(file:\s*File\)\s*:\s*Promise<CotacaoFinalItemPreco\[\]>\s*=>\s*\{[\s\S]*?\n\};/;
const newExport = `export const extrairItensCotacaoDoPdf = async (file: File): Promise<CotacaoFinalItemPreco[]> => {
  // eslint-disable-next-line no-console
  console.groupCollapsed('[PDF EXTRAÇÃO] Iniciando: "%s" (%d bytes)', file.name, file.size);
  try {
    const tokens = await lerTokensDoPdf(file);
    const rows = agruparLinhas(tokens);
    const headerInfo = detectarHeaderRow(rows);
    let items: CotacaoFinalItemPreco[] = [];
    let ranges: ColumnRange[] = [];
    if (headerInfo) {
      items = extrairItensDasLinhas(rows, headerInfo);
      ranges = calcularRangesColunas(headerInfo.anchors);
    }
    if (items.length === 0) items = construirFallBackSeSemHeader(rows);
    const deduplicados = removerDuplicadosResiduais(items);
    const splitValidacao = aplicarValidacaoSemantica(deduplicados);
    const validos = splitValidacao.validos;
    const debug = {
      tokens,
      rows,
      headerInfo,
      ranges,
      items: deduplicados,
      splitValidacao,
      revisao: splitValidacao.revisao,
      rejeitados: splitValidacao.rejeitados,
    };
    try {
      (window as any).__PDF_DEBUG_LAST__ = debug;
      // eslint-disable-next-line no-console
      console.info(
        '[PDF DEBUG] window.__PDF_DEBUG_LAST__ disponível. validos=%d revisao=%d rejeitados=%d',
        validos.length,
        splitValidacao.revisao.length,
        splitValidacao.rejeitados.length,
      );
    } catch (_) { /* sem-op SSR */ }
    if (validos.length === 0 && splitValidacao.revisao.length === 0 && splitValidacao.rejeitados.length === 0) {
      throw new Error('Não foi possível extrair itens deste PDF. Verifique se o arquivo possui texto selecionável.');
    }
    if (validos.length === 0) {
      // eslint-disable-next-line no-console
      console.warn(
        '[PDF AVISO] Nenhum item com score ≥ 90%%. Retornando REVISÃO (%d itens).',
        splitValidacao.revisao.length,
      );
      return splitValidacao.revisao;
    }
    return validos;
  } finally {
    // eslint-disable-next-line no-console
    console.groupEnd();
  }
};`;
if (reFn.test(s)) {
  s = s.replace(reFn, newExport);
} else {
  console.error('regex extrairItensCotacaoDoPdf falhou');
  process.exit(5);
}

fs.writeFileSync(out, s, 'utf8');
console.log('OK');
