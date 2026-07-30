const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const ESTOQUE = path.join(ROOT, 'src', 'app', 'pages', 'EstoqueCentral.tsx');
const MODAL = path.join(ROOT, 'src', 'app', 'pages', 'ModalAdicionarEntrada.tsx');

const estoque = fs.readFileSync(ESTOQUE, 'utf-8');
const modal = fs.readFileSync(MODAL, 'utf-8');

const declared = new Set();
function addList(s) {
  (s || '').split(',').map(p => {
    const q = p.trim();
    if (!q) return;
    let i = q;
    i = i.replace(/\s*=.*$/, '');
    i = i.replace(/\s*:.*$/, '');
    i = i.replace(/^\s*\.\.\./, '');
    i = i.replace(/[^A-Za-z0-9_$].*$/, '');
    if (/^[A-Za-z_$][\w$]*$/.test(i)) declared.add(i);
  });
}

// ===== IMPORTS (escopo modulo, sempre OK) =====
estoque.replace(/^\s*import\s+(?:type\s+)?\{([^}]+)\}\s*from/gm, (m, named) => { addList(named); return m; });
estoque.replace(/^\s*import\s+([A-Za-z_$][\w$]*)\s+from/gm, (m, id) => { declared.add(id); return m; });
estoque.replace(/^\s*import\s+\*\s+as\s+([A-Za-z_$][\w$]*)\s+from/gm, (m, id) => { declared.add(id); return m; });

// ===== TOP-LEVEL (module scope) const/let/var/function =====
estoque.replace(/^\s*(?:export\s+)?(?:const|let|var)\s+(?:\[([^\]]+)\]|\{([^}]+)\}|([A-Za-z_$][\w$]*))/gm, (m, arr, obj, id) => {
  addList(arr); addList(obj); if (id) declared.add(id); return m;
});
estoque.replace(/^\s*(?:export\s+)?function\s+([A-Za-z_$][\w$]*)/gm, (m, id) => { declared.add(id); return m; });

// ===== CORPO DA FUNCAO EstoqueCentral (SOMENTE NIVEL 1, com contagem de depth por bloco {}) =====
const fnStart = estoque.indexOf('export default function EstoqueCentral(');
const paramsEnd = estoque.indexOf(')', fnStart);
// parametros
const parens = estoque.substring(fnStart, paramsEnd + 1);
const dest = parens.match(/\(\s*\{([^}]+)\}/);
if (dest) addList(dest[1]);

// Abrir chave da funcao
let bodyStart = estoque.indexOf('{', paramsEnd);
// Percorrer caractere por caractere até fecha-chave depth=0
let i = bodyStart + 1;
let depth = 1;
let buffer = '';
const level1Decls = [];
while (i < estoque.length && depth > 0) {
  const c = estoque[i];
  if (c === '{') depth++;
  else if (c === '}') { depth--; if (depth === 0) break; }
  else if (depth === 1 && c !== '\n') buffer += c;
  else if (depth === 1 && c === '\n') { buffer += '\n'; }
  i++;
}
// Agora analisar linhas do buffer (nivel 1)
const lines = buffer.split('\n');
for (const line of lines) {
  // Destructured params de useState (nivel 1)
  let m;
  const useSt = line.match(/^\s*(?:const|let)\s*\[([^\]]+)\]\s*=\s*useState/);
  if (useSt) { addList(useSt[1]); continue; }
  // useRef
  const useR = line.match(/^\s*(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*useRef/);
  if (useR) { declared.add(useR[1]); continue; }
  // Regular const/let/var declaration (with array destructure, object destructure, or plain id)
  const constM = line.match(/^\s*(?:const|let|var)\s+(?:\[([^\]]+)\]|\{([^}]+)\}|([A-Za-z_$][\w$]*))\s*[=;:\n,]/);
  if (constM) { addList(constM[1]); addList(constM[2]); if (constM[3]) declared.add(constM[3]); continue; }
  // function declaration
  const fnM = line.match(/^\s*function\s+([A-Za-z_$][\w$]*)\s*\(/);
  if (fnM) { declared.add(fnM[1]); continue; }
  // Arrow functions assigned to const/let
  const arrow1 = line.match(/^\s*(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?\([^)]*\)\s*=>/);
  if (arrow1) { declared.add(arrow1[1]); continue; }
  const arrow2 = line.match(/^\s*(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?\w+\s*=>/);
  if (arrow2) { declared.add(arrow2[1]); continue; }
  // Memoized vars
  const memo = line.match(/^\s*(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*useMemo/);
  if (memo) { declared.add(memo[1]); continue; }
  const callb = line.match(/^\s*(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*useCallback/);
  if (callb) { declared.add(callb[1]); continue; }
}

console.log('Variáveis válidas (escopo modulo + nível 1 da função):', declared.size);

// 2) Encontrar TODOS identificadores usados NO JSX DO RETURN do Modal (antes: usado scanner externo; agora: refazer aqui p/ ficar igual)
const modalFnStart = modal.indexOf('export default function ModalAdicionarEntrada(');
let searchReturn = modal.indexOf('return (', modalFnStart);
let bracketStart = -1;
for (let j = searchReturn + 'return '.length; j < modal.length; j++) {
  if (modal[j] === '(') { bracketStart = j + 1; break; }
}
let depth2 = 1, endJSX = -1;
for (let j = bracketStart; j < modal.length; j++) {
  const c = modal[j];
  if (c === '(') depth2++;
  else if (c === ')') { depth2--; if (depth2 === 0) { endJSX = j; break; } }
}
const jsxSource = modal.substring(bracketStart, endJSX);
const usedInModal = new Set();
let k = 0;
let state = 'code';
while (k < jsxSource.length) {
  const c = jsxSource[k];
  const nc = jsxSource[k+1] || '';
  switch (state) {
    case 'string-s':
      if (c === '\\') { k += 2; continue; }
      if (c === "'") state = 'code'; break;
    case 'string-d':
      if (c === '\\') { k += 2; continue; }
      if (c === '"') state = 'code'; break;
    case 'backtick':
      if (c === '\\') { k += 2; continue; }
      if (c === '`') state = 'code'; break;
    case 'line-comment':
      if (c === '\n') state = 'code'; break;
    case 'block-comment':
      if (c === '*' && nc === '/') { state = 'code'; k += 2; continue; } break;
    case 'code':
    default:
      if (c === '/' && nc === '/') { state = 'line-comment'; k += 2; continue; }
      if (c === '/' && nc === '*') { state = 'block-comment'; k += 2; continue; }
      if (c === "'") { state = 'string-s'; k++; continue; }
      if (c === '"') { state = 'string-d'; k++; continue; }
      if (c === '`') { state = 'backtick'; k++; continue; }
      if (/[A-Za-z_$]/.test(c)) {
        let j = k;
        while (j < jsxSource.length && /[A-Za-z0-9_$]/.test(jsxSource[j])) j++;
        const tok = jsxSource.substring(k, j);
        const RESERVED = new Set(['if','else','for','while','do','switch','case','break','continue','return','new','delete','typeof','instanceof','in','of','var','let','const','function','class','extends','super','this','import','export','from','as','default','try','catch','finally','throw','true','false','null','undefined','void','yield','await','async','static','get','set','true','false','null','NaN','Infinity','key','ref','tabindex','tabIndex','role','aria','style','className','href','src','onClick','onChange','onInput','onSubmit','onBlur','onFocus','onKeyDown','onKeyUp','onMouseDown','onMouseUp','onMouseEnter','onMouseLeave','children','dangerouslySetInnerHTML']);
        const HTML_TAGS = new Set(['div','span','p','a','h1','h2','h3','h4','h5','h6','ul','ol','li','button','input','select','option','textarea','label','img','br','hr','table','thead','tbody','tr','th','td','tfoot','section','header','footer','main','aside','nav','article','figure','figcaption','form','fieldset','legend','caption','colgroup','col','strong','em','b','i','u','code','pre','kbd','samp','small','sub','sup','time','svg','path','line','rect','circle','polyline','polygon','g','defs','symbol','use','filter','feColorMatrix','title','img','source','audio','video','iframe','noscript','script','style','meta','link']);
        if (!RESERVED.has(tok) && !HTML_TAGS.has(tok) && !/^\d+$/.test(tok)) {
          usedInModal.add(tok);
        }
        k = j;
        continue;
      }
      break;
  }
  k++;
}
console.log('Identificadores usados no JSX do modal:', usedInModal.size);

const finalVars = [];
declared.forEach(v => { if (usedInModal.has(v)) finalVars.push(v); });
finalVars.sort();
console.log('FINAL (válidas + usadas no modal):', finalVars.length);

// ===== Atualizar ESTOQUE =====
const sm = estoque.indexOf('ModalAdicionarEntrada({');
let em = sm + 'ModalAdicionarEntrada({'.length;
let d2 = 1;
while (em < estoque.length && d2 > 0) {
  const c = estoque[em];
  if (c === '{') d2++;
  else if (c === '}') d2--;
  em++;
}
const newPropsStr = 'ModalAdicionarEntrada({\n' + finalVars.map(v => '          ' + v + ',').join('\n') + '\n        })';
const newEstoque = estoque.substring(0, sm) + newPropsStr + estoque.substring(em);
fs.writeFileSync(ESTOQUE, newEstoque, 'utf-8');

// ===== Atualizar MODAL =====
const ds_start = modal.indexOf('const {');
const ds_mid = modal.indexOf('= vars;', ds_start);
const ds_end = modal.indexOf('\n', ds_mid);
const ds_end_final = ds_end === -1 ? modal.length : (ds_end + 1);
const newDestr = 'const {\n' + finalVars.map(v => '  ' + v + ',').join('\n') + '\n} = vars;\n';
const newModal = modal.substring(0, ds_start) + newDestr + modal.substring(ds_end_final);
fs.writeFileSync(MODAL, newModal, 'utf-8');

console.log('\nAtualizados. Variáveis que estavam FORA do escopo (ex: ativo de L2071 map) foram REMOVIDAS.');
console.log('Agora build e teste.');
