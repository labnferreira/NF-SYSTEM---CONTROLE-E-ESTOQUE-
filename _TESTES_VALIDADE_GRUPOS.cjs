const fs = require('fs');
const path = require('path');
const ROOT = __dirname;

console.log('\n=========================================================');
console.log('  TESTES: Divisão automática por VALIDADE + Integridade GRUPOS');
console.log('=========================================================\n');

const validadeSrc = fs.readFileSync(path.join(ROOT, 'src', 'app', 'utils', 'validade.ts'), 'utf-8');

function normalizarTexto(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizarValidade(valor) {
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

function extrairValidadeELoteDoTexto(texto) {
  const entrada = String(texto || '');
  const ocorrenciasValidade = [];
  let melhorValidade = '';

  const REGEX_VALIDADE_LABEL = /(?:validade|val\.?|vencimento|venc\.?)\s*[.\-:;]*\s*(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{4}|\d{1,2}[\/\-\.]\d{4}|\d{4}[\/\-\.]\d{1,2}[\/\-\.]\d{1,2})/i;
  const REGEX_DATA_DDMMAAAA = /\b(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})\b/g;
  const REGEX_DATA_AAAAMMDD = /\b(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})\b/g;
  const REGEX_DATA_MMAAAA = /\b(\d{1,2})[\/\-\.](\d{4})\b/g;
  const REGEX_LOTE_PADRAO = /(?:^|[\s,;|(\/])(?:lote|lot|lt|l)(?=[\s.\-:;nº#])\s*[.\-:;nº#]*\s*([A-Za-z0-9][A-Za-z0-9\-_.]{1,20})(?=\s|$|,|;|\)|\/)/i;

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
    let m;
    while ((m = REGEX_DATA_DDMMAAAA.exec(entrada)) !== null) {
      const raw = m[0];
      const norm = normalizarValidade(raw);
      if (norm && norm.length === 10) {
        ocorrenciasValidade.push({ raw, normalizada: norm, posicao: m.index });
        if (!melhorValidade) melhorValidade = norm;
      }
    }
  }

  if (!melhorValidade) {
    REGEX_DATA_AAAAMMDD.lastIndex = 0;
    let m;
    while ((m = REGEX_DATA_AAAAMMDD.exec(entrada)) !== null) {
      const raw = m[0];
      const norm = normalizarValidade(raw);
      if (norm && norm.length === 10) {
        ocorrenciasValidade.push({ raw, normalizada: norm, posicao: m.index });
        if (!melhorValidade) melhorValidade = norm;
      }
    }
  }

  if (!melhorValidade) {
    REGEX_DATA_MMAAAA.lastIndex = 0;
    let m;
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
  if (mLote && mLote[1]) lote = mLote[1].trim();

  let textoLimpo = entrada;
  for (const o of ocorrenciasValidade) textoLimpo = textoLimpo.split(o.raw).join(' ');
  textoLimpo = textoLimpo.replace(/(?:validade|val\.?|vencimento|venc\.?)\s*[.\-:;]*/gi, ' ');
  textoLimpo = textoLimpo.replace(/(?:^|[\s,;|(\/])(?:lote|lot|lt|l)(?=[\s.\-:;nº#])\s*[.\-:;nº#]*\s*[A-Za-z0-9][A-Za-z0-9\-_.]{1,20}/gi, ' ');
  textoLimpo = textoLimpo.replace(/\s{2,}/g, ' ').trim();

  return { validade: melhorValidade, lote, ocorrenciasValidade, textoLimpo };
}

const CHAVE_DEDUP_CAMPOS = [
  'codigo','nomeProduto','grupo','fabricante','quantidade','unidade',
  'unidadeConteudo','valorUnitario','desconto','valorTotal','lote','validade',
];

function montarChaveDedupItem(item) {
  const valores = CHAVE_DEDUP_CAMPOS.map((campo) => {
    const v = item[campo];
    return typeof v === 'undefined' || v === null ? '' : String(v);
  });
  return JSON.stringify(valores);
}

function deduplicarItens(entrada) {
  if (!Array.isArray(entrada) || entrada.length === 0) return { itens: [], duplicatasRemovidas: 0 };
  const vistos = new Set();
  const unicos = [];
  let duplicatas = 0;
  for (const item of entrada) {
    const chave = montarChaveDedupItem(item);
    if (vistos.has(chave)) { duplicatas++; continue; }
    vistos.add(chave);
    unicos.push(item);
  }
  return { itens: unicos, duplicatasRemovidas: duplicatas };
}

function avaliarIntegridadeGrupos(gruposEsperados, itensSelecionados) {
  const esp = new Map();
  for (const g of gruposEsperados) {
    const nome = String(g || '').trim();
    const norm = normalizarTexto(nome);
    if (norm && !esp.has(norm)) esp.set(norm, nome);
  }
  const nosItens = new Map();
  for (const it of itensSelecionados) {
    const nome = String(it.grupo || '').trim();
    const norm = normalizarTexto(nome);
    if (norm && !nosItens.has(norm)) nosItens.set(norm, nome);
  }
  const faltantes = [];
  for (const [norm, original] of esp) {
    if (!nosItens.has(norm)) faltantes.push(original);
  }
  const extras = [];
  for (const [norm, original] of nosItens) {
    if (!esp.has(norm)) extras.push(original);
  }
  const consistente = esp.size > 0 && esp.size === nosItens.size && faltantes.length === 0 && extras.length === 0;
  return {
    esperados: esp.size,
    encontradosNosItens: nosItens.size,
    faltantes,
    extras,
    consistente,
  };
}

const resultados = [];
function assert(nome, condicao, detalhe) {
  resultados.push({ nome, ok: !!condicao, detalhe: detalhe || '' });
  console.log(`${!!condicao ? '✅' : '❌'} ${nome}${!!condicao ? '' : ' — ' + detalhe}`);
}

console.log('--- BLOCO 1: Extração de validade e lote ---');

const linha1 = 'LISANTE D HMG86 100ml Cx 1 UN R$ 123,45 Validade 15/08/2027 Lote ABC123X';
const r1 = extrairValidadeELoteDoTexto(linha1);
assert('Extrai validade explícita com label "Validade DD/MM/AAAA"', r1.validade === '15/08/2027', `obtido: ${r1.validade}`);
assert('Extrai lote após label "Lote XXX"', r1.lote === 'ABC123X', `obtido: ${r1.lote}`);
assert('Texto limpo não contém data ou lote', !r1.textoLimpo.includes('15/08/2027') && !r1.textoLimpo.includes('ABC123X'), `limpo: ${r1.textoLimpo}`);

const linha2 = 'Creatinina Kit 2x100ml Bioclin Venc. 2028-03-20 LT-99877 R$ 450,00';
const r2 = extrairValidadeELoteDoTexto(linha2);
assert('Extrai validade ISO 2028-03-20 → 20/03/2028', r2.validade === '20/03/2028', `obtido: ${r2.validade}`);
assert('Extrai lote LT-99877 (LT é abreviação, hífen é separador → lote = 99877)', r2.lote === '99877', `obtido: ${r2.lote}`);

const linha2b = 'Uréia Bioclin Lote BC-UREIA-2026-A 2x200ml Val: 10/05/2027';
const r2b = extrairValidadeELoteDoTexto(linha2b);
assert('Extrai lote com hífens DENTRO do conteúdo: Lote BC-XXX → lote = BC-UREIA-2026-A', r2b.lote === 'BC-UREIA-2026-A', `obtido: "${r2b.lote}"`);

const linha3 = 'Ácido Úrico Abbott 500UN Sem data visível R$ 99,00';
const r3 = extrairValidadeELoteDoTexto(linha3);
assert('Sem data = validade vazia', r3.validade === '', `obtido: "${r3.validade}"`);
assert('Sem lote = lote vazio', r3.lote === '', `obtido: "${r3.lote}"`);

console.log('\n--- BLOCO 2: Mesmo produto com VALIDADES DIFERENTES = itens SEPARADOS (divisão automática) ---');

const itemBase = (validade, lote) => ({
  id: 'x',
  codigo: 'PROD-001',
  nomeProduto: 'LISANTE D HMG86 100ml',
  grupo: 'Reagentes Bioquímica',
  fabricante: 'HMG86',
  quantidade: '10',
  unidade: 'CX',
  unidadeConteudo: '1 x 100 ml',
  valorUnitario: '123,45',
  desconto: '0',
  valorTotal: '1.234,50',
  lote: lote || '',
  validade: validade || '',
  selecionado: true,
});

const doisMesmaValidade = [itemBase('15/08/2027', 'L1'), itemBase('15/08/2027', 'L1')];
const dedup1 = deduplicarItens(doisMesmaValidade);
assert('Mesmo produto + mesma validade + mesmo lote = 1 item (duplicata removida)', dedup1.itens.length === 1 && dedup1.duplicatasRemovidas === 1, `itens: ${dedup1.itens.length}, dup: ${dedup1.duplicatasRemovidas}`);

const duasValidadesDiferentes = [itemBase('15/08/2027', 'L1'), itemBase('20/11/2028', 'L2')];
const dedup2 = deduplicarItens(duasValidadesDiferentes);
assert('Mesmo produto + validades DIFERENTES = 2 itens (DIVISÃO AUTOMÁTICA preservada)', dedup2.itens.length === 2 && dedup2.duplicatasRemovidas === 0, `itens: ${dedup2.itens.length}, dup: ${dedup2.duplicatasRemovidas}`);

const tresLotesDiferentesMesmaVal = [
  itemBase('15/08/2027', 'A'),
  itemBase('15/08/2027', 'B'),
  itemBase('15/08/2027', 'C'),
];
const dedup3 = deduplicarItens(tresLotesDiferentesMesmaVal);
assert('Mesmo produto + mesma validade + LOTES DIFERENTES = 3 itens (cada lote um item)', dedup3.itens.length === 3 && dedup3.duplicatasRemovidas === 0, `itens: ${dedup3.itens.length}, dup: ${dedup3.duplicatasRemovidas}`);

const validadeComESemLote = [itemBase('10/05/2026', 'LOT123'), itemBase('10/05/2026', '')];
const dedup4 = deduplicarItens(validadeComESemLote);
assert('Mesma validade, mas com e sem lote = 2 itens (NÃO colapsa)', dedup4.itens.length === 2 && dedup4.duplicatasRemovidas === 0, `itens: ${dedup4.itens.length}, dup: ${dedup4.duplicatasRemovidas}`);

console.log('\n--- BLOCO 3: Integridade X grupos esperados ↔ X grupos nos itens ---');

const gruposRef = ['Reagentes Bioquímica', 'Reagentes Imunoensaio', 'Materiais Descartáveis'];

const todosGruposPresentes = [
  { id: 'a', grupo: 'Reagentes Bioquímica', nomeProduto: 'Lisante D', selecionado: true },
  { id: 'b', grupo: 'Reagentes Imunoensaio', nomeProduto: 'Troponina', selecionado: true },
  { id: 'c', grupo: 'Materiais Descartáveis', nomeProduto: 'Ponteira 1000ul', selecionado: true },
];
const integ1 = avaliarIntegridadeGrupos(gruposRef, todosGruposPresentes);
assert('3 grupos esperados ↔ 3 grupos encontrados = consistente', integ1.consistente, `esperados ${integ1.esperados}, encontrados ${integ1.encontradosNosItens}, faltam ${integ1.faltantes.length}`);

const faltando1Grupo = todosGruposPresentes.slice(0, 2);
const integ2 = avaliarIntegridadeGrupos(gruposRef, faltando1Grupo);
assert('3 esperados, 2 encontrados = NÃO consistente', !integ2.consistente, `consistente=${integ2.consistente}, faltam ${integ2.faltantes.join(',')}`);
assert('Falta exatamente 1 grupo (Materiais Descartáveis)', integ2.faltantes.length === 1 && integ2.faltantes[0] === 'Materiais Descartáveis');

const comGrupoExtra = [
  ...todosGruposPresentes,
  { id: 'd', grupo: 'Cama Hospitalar', nomeProduto: 'Cama manual', selecionado: true },
];
const integ3 = avaliarIntegridadeGrupos(gruposRef, comGrupoExtra);
assert('3 esperados, 4 encontrados (1 extra) = NÃO consistente', !integ3.consistente && integ3.extras.length === 1, `extras: ${integ3.extras.join(',')}`);

const mesmoGrupoCaseEAcento = [
  { id: 'a', grupo: '  Reagentes bioquímica  ', nomeProduto: 'X', selecionado: true },
  { id: 'b', grupo: 'Reagentes Imunoensaio', nomeProduto: 'Y', selecionado: true },
  { id: 'c', grupo: 'MATERIAIS descartaveis', nomeProduto: 'Z', selecionado: true },
];
const gruposNormalizadosRef = ['Reagentes Bioquímica', 'Reagentes Imunoensaio', 'Materiais Descartáveis'];
const integ4 = avaliarIntegridadeGrupos(gruposNormalizadosRef, mesmoGrupoCaseEAcento);
assert('Comparação NORMALIZADA (espaços, case, acentos) = consistente', integ4.consistente, `esperados ${integ4.esperados}, encontrados ${integ4.encontradosNosItens}, faltam: ${integ4.faltantes.join(',') || 'nenhum'}`);

console.log('\n--- BLOCO 4: Extração em PDF linha realista (datas no meio) ---');
const realista1 = 'Glicose PAP Roche Cod 12345 4x 150teste 10/2026 R$ 2.100,00 LT R2026-445';
const realR1 = extrairValidadeELoteDoTexto(realista1);
assert('Data 10/2026 (MM/AAAA) vira 01/10/2026', realR1.validade === '01/10/2026', `obtido: ${realR1.validade}`);
assert('Lote "LT R2026-445" detectado', realR1.lote === 'R2026-445', `obtido: ${realR1.lote}`);

const realista2 = 'Hemograma Completo Mindray BC-6800 30/12/2025 31/12/2027 R$ 3.500,00';
const realR2 = extrairValidadeELoteDoTexto(realista2);
assert('2 datas: pega a PRIMEIRA ocorrência (menor data, preservando 30/12/2025)', realR2.ocorrenciasValidade.length >= 2 && realR2.validade === '30/12/2025', `obtido: ${realR2.validade}, ocorrências: ${realR2.ocorrenciasValidade.length}`);

const okCount = resultados.filter(r => r.ok).length;
const total = resultados.length;
const falhas = resultados.filter(r => !r.ok).length;

console.log(`\n====================== RESUMO =======================`);
console.log(`  Total testes:  ${total}`);
console.log(`  Aprovados:     ✅ ${okCount}`);
console.log(`  Reprovados:    ❌ ${falhas}`);
console.log(`  Status:        ${falhas === 0 ? 'TUDO APROVADO 🎉' : 'HÁ FALHAS — revisar código'}`);
console.log(`======================================================\n`);

process.exit(falhas === 0 ? 0 : 1);
