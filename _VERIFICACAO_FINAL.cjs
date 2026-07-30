const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const ROOT = __dirname;
const ESTOQUE = path.join(ROOT, 'src', 'app', 'pages', 'EstoqueCentral.tsx');
const MODAL = path.join(ROOT, 'src', 'app', 'pages', 'ModalAdicionarEntrada.tsx');

let estoque = fs.readFileSync(ESTOQUE, 'utf-8');
const modal = fs.readFileSync(MODAL, 'utf-8');

// 1) Ler props atuais
let sm = estoque.indexOf('ModalAdicionarEntrada({');
let em = sm + 'ModalAdicionarEntrada({'.length;
let d = 1;
while (em < estoque.length && d > 0) {
  const c = estoque[em];
  if (c === '{') d++;
  else if (c === '}') d--;
  em++;
}
const rawProps = estoque.substring(sm + 'ModalAdicionarEntrada({'.length, em - 2);
const propsAtuais = [];
for (const line of rawProps.split('\n')) {
  const m = line.trim().match(/^([A-Za-z_$][\w$]*),?$/);
  if (m) propsAtuais.push(m[1]);
}
console.log('Props atuais:', propsAtuais.length);
console.log(propsAtuais.join(', '));

// 2) Extrair o body do componente EstoqueCentral (até o return), para termos TODAS as declarações em contexto
const fnStart = estoque.indexOf('export default function EstoqueCentral(');
// Vamos inserir logo APÓS a abertura da funcao (na linha depois do primeiro {) um bloco de console.log que referencia TODAS props.
// Depois tentamos compilar com esbuild. As que nao existem aparecem no erro? Não, esbuild não faz typecheck.
// 
// Solução: usar TypeScript compiler via esbuild? Nao, esbuild nao faz typecheck.
//
// ALTERNATIVA: Extrair o CORPO da funcao (character-by-character depth 1 tracking)
// e montar Set com identificadores declarados. Isso é o que VARREDURA_NIVEL1 tentou fazer
// mas vamos fazer TOKENIZANDO por caractere, ignorando strings / comentarios.

const paramsEnd = estoque.indexOf(')', fnStart);
let bodyStart = -1;
let i = paramsEnd + 1;
while (i < estoque.length) {
  const c = estoque[i];
  if (c === '{') { bodyStart = i; break; }
  i++;
}
// Percorrer até fecha-chave matching
let depth = 0, bodyEnd = -1;
i = bodyStart;
let inStr = null, inBc = null, inLineC = false, inBlockC = false;
while (i < estoque.length) {
  const c = estoque[i];
  const n = estoque[i+1] || '';
  // Skip comments/strings
  if (inLineC) { if (c === '\n') inLineC = false; i++; continue; }
  if (inBlockC) { if (c === '*' && n === '/') { inBlockC = false; i += 2; continue; } i++; continue; }
  if (inStr) {
    if (c === '\\') { i += 2; continue; }
    if ((inStr === 's' && c === "'") || (inStr === 'd' && c === '"') || (inStr === 'b' && c === '`')) { inStr = null; }
    i++; continue;
  }
  if (c === '/' && n === '/') { inLineC = true; i += 2; continue; }
  if (c === '/' && n === '*') { inBlockC = true; i += 2; continue; }
  if (c === "'") { inStr = 's'; i++; continue; }
  if (c === '"') { inStr = 'd'; i++; continue; }
  if (c === '`') { inStr = 'b'; i++; continue; }

  // Depth tracking
  if (c === '{') depth++;
  else if (c === '}') { depth--; if (depth === 0) { bodyEnd = i; break; } }
  i++;
}
const corpoFn = estoque.substring(bodyStart + 1, bodyEnd);

// Agora, dentro de corpoFn: track depth por bloco, e extrair declarações em depth === 1 (exatamente no escopo da funcao).
const declared = new Set();
function addList(s) {
  (s || '').split(',').forEach(p => {
    p = (p || '').trim();
    if (!p) return;
    p = p.replace(/^.../, '').split(/[=:]/)[0].trim();
    if (/^[A-Za-z_$][\w$]*$/.test(p)) declared.add(p);
  });
}

// Também considerar imports/module-level
estoque.replace(/^\s*import\s+(?:type\s+)?\{([^}]+)\}\s*from/gm, (m, named) => { addList(named); return m; });
estoque.replace(/^\s*import\s+([A-Za-z_$][\w$]*)\s+from/gm, (m, id) => { declared.add(id); return m; });
estoque.replace(/^\s*import\s+\*\s+as\s+([A-Za-z_$][\w$]*)\s+from/gm, (m, id) => { declared.add(id); return m; });
estoque.replace(/^\s*(?:export\s+)?function\s+([A-Za-z_$][\w$]*)/gm, (m, id) => { declared.add(id); return m; });
estoque.replace(/^\s*(?:export\s+)?(?:const|let|var)\s+(?:\[([^\]]+)\]|\{([^}]+)\}|([A-Za-z_$][\w$]*))/gm, (m, arr, obj, id) => {
  addList(arr); addList(obj); if (id) declared.add(id); return m;
});
// Parametros da funcao
const parens = estoque.substring(fnStart, paramsEnd + 1);
const dest = parens.match(/\(\s*\{([^}]+)\}/);
if (dest) addList(dest[1]);

// Agora: percorrer caractere por caractere DENTRO DO CORPO da funcao,
// track depth de { }, e quando depth === 1 (nao mais profundo), procurar declarações.
i = 0;
depth = 0;
inStr = null; inLineC = false; inBlockC = false;
const buffer = []; // buffer lines of depth 1
let lineBuf = '';
while (i < corpoFn.length) {
  const c = corpoFn[i];
  const n = corpoFn[i+1] || '';
  if (inLineC) {
    lineBuf += c;
    if (c === '\n') inLineC = false;
    i++; continue;
  }
  if (inBlockC) {
    if (c === '*' && n === '/') { inBlockC = false; i += 2; continue; }
    i++; continue;
  }
  if (inStr) {
    lineBuf += c;
    if (c === '\\') { lineBuf += n; i += 2; continue; }
    if ((inStr === 's' && c === "'") || (inStr === 'd' && c === '"') || (inStr === 'b' && c === '`')) inStr = null;
    i++; continue;
  }
  if (c === '/' && n === '/') { inLineC = true; lineBuf += c + n; i += 2; continue; }
  if (c === '/' && n === '*') { inBlockC = true; i += 2; continue; }
  if (c === "'") { inStr = 's'; lineBuf += c; i++; continue; }
  if (c === '"') { inStr = 'd'; lineBuf += c; i++; continue; }
  if (c === '`') { inStr = 'b'; lineBuf += c; i++; continue; }
  if (c === '\n') {
    if (depth === 1) buffer.push(lineBuf);
    lineBuf = '';
    i++; continue;
  }
  if (c === '{') depth++;
  else if (c === '}') depth--;
  if (depth === 1) lineBuf += c;
  i++;
}
if (depth === 1 && lineBuf) buffer.push(lineBuf);

// Analisar cada linha do buffer (depth===1)
for (const line of buffer) {
  // useState / useMemo / useRef / useCallback / useEffect etc
  let m;
  m = line.match(/^\s*(?:const|let)\s*\[([^\]]+)\]\s*=\s*use(?:State|Memo|Ref|Callback|Effect|Context|Reducer|ImperativeHandle|LayoutEffect|DeferredValue|Id|SyncExternalStore|InsertionEffect)/);
  if (m) { addList(m[1]); continue; }
  m = line.match(/^\s*(?:const|let|var)\s+(?:\[([^\]]+)\]|\{([^}]+)\}|([A-Za-z_$][\w$]*))\s*[=;:\s]/);
  if (m) { addList(m[1]); addList(m[2]); if (m[3]) declared.add(m[3]); continue; }
  m = line.match(/^\s*function\s+([A-Za-z_$][\w$]*)\s*\(/);
  if (m) { declared.add(m[1]); continue; }
  m = line.match(/^\s*(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?\([^)]*\)\s*=>/);
  if (m) { declared.add(m[1]); continue; }
  m = line.match(/^\s*(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?\w+\s*=>/);
  if (m) { declared.add(m[1]); continue; }
}

console.log('\nVariáveis DECLARADAS (imports + module-level + nível 1 do componente):', declared.size);
// Manter apenas props que ESTÃO DECLARADAS
const finalVars = propsAtuais.filter(v => declared.has(v));
const removidas = propsAtuais.filter(v => !declared.has(v));
console.log('\nManter (', finalVars.length, '):', finalVars.join(', '));
console.log('\nREMOVIDAS (não existem no escopo do componente - runtime daria ReferenceError):', removidas.length);
console.log(removidas.join(', '));

// === Atualizar ESTOQUE props ===
const newPropsStr = 'ModalAdicionarEntrada({\n' + finalVars.map(v => '          ' + v + ',').join('\n') + '\n        })';
const newEstoque = estoque.substring(0, sm) + newPropsStr + estoque.substring(em);
fs.writeFileSync(ESTOQUE, newEstoque, 'utf-8');

// === Atualizar MODAL destructuring ===
const ds_start = modal.indexOf('const {');
const ds_mid = modal.indexOf('= vars;', ds_start);
const ds_end = modal.indexOf('\n', ds_mid);
const ds_end_final = ds_end === -1 ? modal.length : (ds_end + 1);
const newDestr = 'const {\n' + finalVars.map(v => '  ' + v + ',').join('\n') + '\n} = vars;\n';
const newModal = modal.substring(0, ds_start) + newDestr + modal.substring(ds_end_final);
fs.writeFileSync(MODAL, newModal, 'utf-8');

console.log('\n✔️  Atualizados FINALMENTE. Build e teste.');
