const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const MODAL = path.join(ROOT, 'src', 'app', 'pages', 'ModalAdicionarEntrada.tsx');
const ESTOQUE = path.join(ROOT, 'src', 'app', 'pages', 'EstoqueCentral.tsx');
const modal = fs.readFileSync(MODAL, 'utf-8');
const estoque = fs.readFileSync(ESTOQUE, 'utf-8');

const fnStart = modal.indexOf('export default function ModalAdicionarEntrada(');
const searchReturn = modal.indexOf('return (', fnStart);
const body = modal.substring(searchReturn);

const refs = new Set();
let braceDepth = 0;
let inStr = null, inLine = false, inBlock = false;
let j = 0;
while (j < body.length) {
  const c = body[j];
  const n = body[j+1] || '';
  if (inLine) { if (c === '\n') inLine = false; j++; continue; }
  if (inBlock) { if (c === '*' && n === '/') { inBlock = false; j += 2; continue; } j++; continue; }
  if (inStr) {
    if (c === '\\') { j += 2; continue; }
    if ((inStr === 's' && c === "'") || (inStr === 'd' && c === '"') || (inStr === 'b' && c === '`')) inStr = null;
    j++; continue;
  }
  if (c === '/' && n === '/') { inLine = true; j += 2; continue; }
  if (c === '/' && n === '*') { inBlock = true; j += 2; continue; }
  if (c === "'") { inStr = 's'; j++; continue; }
  if (c === '"') { inStr = 'd'; j++; continue; }
  if (c === '`') { inStr = 'b'; j++; continue; }
  if (c === '{') { braceDepth++; j++; continue; }
  if (c === '}') { braceDepth = Math.max(0, braceDepth - 1); j++; continue; }
  if (braceDepth >= 1) {
    if (/[A-Za-z_$]/.test(c)) {
      let word = c; j++;
      while (j < body.length && /[\w$]/.test(body[j])) { word += body[j]; j++; }
      refs.add(word);
      continue;
    }
  }
  j++;
}

const ds_start = modal.indexOf('const {');
const ds_end = modal.indexOf('= vars;', ds_start);
const dest = modal.substring(ds_start, ds_end);
const propsVars = new Set();
const re = /[A-Za-z_$][\w$]*/g;
let m;
while ((m = re.exec(dest)) !== null) propsVars.add(m[0]);

const corpo = modal.substring(ds_end + 7, searchReturn);
const declared = new Set();
corpo.replace(/^\s*function\s+([A-Za-z_$][\w$]*)\s*\(/gm, (x, id) => { declared.add(id); return x; });
corpo.replace(/^\s*(?:const|let|var)\s+(?:\[([^\]]+)\]|\{([^}]+)\}|([A-Za-z_$][\w$]*))/gm, (x, a, o, id) => {
  function add(s) { (s||'').split(',').forEach(p => { const q = (p||'').trim().split(':')[0].split('=')[0].trim(); if (/^[A-Za-z_$]/.test(q)) declared.add(q); }); }
  add(a); add(o); if (id) declared.add(id); return x;
});

// Detectar locals
let exprBuf = '';
j = 0; braceDepth = 0; inStr = null; inLine = false; inBlock = false;
while (j < body.length) {
  const c = body[j];
  const n = body[j+1] || '';
  if (inLine) { if (c === '\n') inLine = false; j++; continue; }
  if (inBlock) { if (c === '*' && n === '/') { inBlock = false; j += 2; continue; } j++; continue; }
  if (inStr) {
    if (c === '\\') { j += 2; continue; }
    if ((inStr === 's' && c === "'") || (inStr === 'd' && c === '"') || (inStr === 'b' && c === '`')) inStr = null;
    j++; continue;
  }
  if (c === '/' && n === '/') { inLine = true; j += 2; continue; }
  if (c === '/' && n === '*') { inBlock = true; j += 2; continue; }
  if (c === "'") { inStr = 's'; j++; continue; }
  if (c === '"') { inStr = 'd'; j++; continue; }
  if (c === '`') { inStr = 'b'; j++; continue; }
  if (c === '{') { braceDepth++; exprBuf += ' { '; j++; continue; }
  if (c === '}') { braceDepth = Math.max(0, braceDepth - 1); exprBuf += ' } '; j++; continue; }
  if (braceDepth >= 1) exprBuf += c;
  j++;
}
const locals = new Set();
const reAr = /(?:\.map|\.filter|\.find|\.findIndex|\.some|\.every|\.reduce|\.reduceRight|\.flatMap|\.forEach|\.sort)\s*\(\s*(?:\{([^}]+)\}|\[([^\]]+)\]|([A-Za-z_$][\w$]*(?:\s*,\s*[A-Za-z_$][\w$]*)*))\s*\)\s*=>/g;
while ((m = reAr.exec(exprBuf)) !== null) {
  function add(s) { (s||'').split(',').forEach(p => { const q = (p||'').trim().split(':')[0].split('=')[0].trim(); if (/^[A-Za-z_$]/.test(q)) locals.add(q); }); }
  add(m[1]); add(m[2]); if (m[3]) m[3].split(',').forEach(p => { const q = p.trim(); if (q) locals.add(q); });
}
const rePar = /[^\w$.]\(\s*(?:\{([^}]+)\}|\[([^\]]+)\]|([A-Za-z_$][\w$]*(?:\s*,\s*[A-Za-z_$][\w$]*)*))\s*\)\s*=>/g;
while ((m = rePar.exec(exprBuf)) !== null) {
  function add(s) { (s||'').split(',').forEach(p => { const q = (p||'').trim().split(':')[0].split('=')[0].trim(); if (/^[A-Za-z_$]/.test(q)) locals.add(q); }); }
  add(m[1]); add(m[2]); if (m[3]) m[3].split(',').forEach(p => { const q = p.trim(); if (q) locals.add(q); });
}
const reS = /[^\w$]([A-Za-z_$][\w$]*)\s*=>/g;
while ((m = reS.exec(exprBuf)) !== null) locals.add(m[1]);
const reC2 = /[^{\w$](?:const|let|var)\s+(?:\[([^\]]+)\]|\{([^}]+)\}|([A-Za-z_$][\w$]*))/g;
while ((m = reC2.exec(exprBuf)) !== null) {
  function add(s) { (s||'').split(',').forEach(p => { const q = (p||'').trim().split('=')[0].split(':')[0].trim(); if (/^[A-Za-z_$]/.test(q)) locals.add(q); }); }
  add(m[1]); add(m[2]); if (m[3]) locals.add(m[3]);
}

// Filtrar CAMELCASE/PASCALCASE - heuristica: OU (primeiro minúsculo & tem pelo menos um maiúsculo depois) OU (primeiro MAIÚSCULO & tem pelo menos mais um maiúsculo ou números/underscore)
function isJSIdentifierLikely(w) {
  if (!w || w.length < 3) return false;
  if (!/^[A-Za-z_$][\w$]*$/.test(w)) return false;
  if (/^[a-z]/.test(w)) {
    // camelCase: tem pelo menos uma maiúscula
    return /[A-Z]/.test(w.substring(1));
  } else {
    // PascalCase: tem mais de uma maiúscula, ou tem underscore
    let countUpper = 0;
    for (const c of w) if (c >= 'A' && c <= 'Z') countUpper++;
    if (countUpper >= 2) return true;
    if (w.includes('_')) return true;
    return false;
  }
}

const missing = [...refs].filter(v =>
  !propsVars.has(v) &&
  !declared.has(v) &&
  !locals.has(v) &&
  isJSIdentifierLikely(v) &&
  !(v === 'constructor' || v === 'prototype')
);
missing.sort();

// Agora, para cada uma, verificar se EXISTE no EstoqueCentral
const existentes = [], inexistentes = [];
for (const v of missing) {
  const existePattern = new RegExp(
    // Existe em imports?
    `(import\\s*\\{[^}]*\\b${v}\\b[^}]*\\}\\s*from)` +
    // Ou const/let/var no nível de módulo?
    `|(^\\s*(?:export\\s+)?(?:const|let|var)\\s+(?:\\[[^\\]]*\\b${v}\\b[^\\]]*\\]|\\{[^}]*\\b${v}\\b[^}]*\\}|\\b${v}\\b)\\s*[=;])` +
    // Ou function?
    `|(^\\s*(?:export\\s+)?function\\s+\\b${v}\\b\\s*\\()` +
    // Ou useState?
    `|(\\[\\s*[^\\]]*\\b${v}\\b[^\\]]*\\]\\s*=\\s*use(?:State|Ref|Memo|Callback|Context|Reducer|Effect))`,
    'm'
  );
  if (existePattern.test(estoque)) {
    existentes.push(v);
  } else {
    inexistentes.push(v);
  }
}

console.log('CANDIDATAS camelCase/PascalCase (', missing.length, '):\n', missing.join(', '));
console.log('\n--- EXISTEM no EstoqueCentral (podem ser passadas por props):', existentes.length);
console.log(existentes.join(', '));
console.log('\n--- NÃO EXISTEM no EstoqueCentral (precisam ser IMPLEMENTADAS no modal ou advindas de props de objeto):', inexistentes.length);
console.log(inexistentes.join(', '));
