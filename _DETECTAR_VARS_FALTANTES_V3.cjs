const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const MODAL = path.join(ROOT, 'src', 'app', 'pages', 'ModalAdicionarEntrada.tsx');
const modal = fs.readFileSync(MODAL, 'utf-8');

const fnStart = modal.indexOf('export default function ModalAdicionarEntrada(');
const searchReturn = modal.indexOf('return (', fnStart);

// Encontrar o fecha-paren do return: ignorar strings / comentários, contar parênteses
let i = searchReturn;
// pular ate o '('
while (i < modal.length && modal[i] !== '(') i++;
i++; // pula '('
let depthParen = 1, inStr = null, inLine = false, inBlock = false, start = i;
// Vamos continuar até EOF (mais seguro) porque ja capturamos tudo do return pra baixo
const body = modal.substring(searchReturn);

// ===== EXTRAIR IDENTIFICADORES SOMENTE DENTRO DE BLOCOS JSX { ... } =====
const refs = new Set();
let braceDepth = 0; // track de { } para saber se estamos em expressao JS ou em texto JSX
// Como temos o return dentro de <div> com muito JSX aninhado: ao ver { incrementa depth, ao ver } decrementa. 
// Quando braceDepth >= 1, estrair identificadores (são referências JS).
// Mas também tem `className="..."` — strings são ignoradas.
let j = 0;
inStr = null; inLine = false; inBlock = false;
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
  // Se estamos dentro de { } → extrair identificadores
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
console.log('Identificadores usados DENTRO DE { ... } (expressões JS) no return:', refs.size);
// Listar:
// for (const v of [...refs].sort()) console.log('  *', v);

// === Outros: props, declared, locals ===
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

// === Locals de callbacks (parâmetros) DENTRO DOS { ... } ===
// Reconstruir só o texto dentro de { ... } para extrair parâmetros de arrow functions
const exprOnly = [...refs].join('\n'); // não serve — melhor fazer em cima do body com braceDepth>=1
j = 0; braceDepth = 0; inStr = null; inLine = false; inBlock = false;
let exprBuf = '';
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
const reS = /[^\w$]([A-Za-z_$][\w$]*)\s*=>/g;
while ((m = reS.exec(exprBuf)) !== null) locals.add(m[1]);
const reC2 = /[^{\w$](?:const|let|var)\s+(?:\[([^\]]+)\]|\{([^}]+)\}|([A-Za-z_$][\w$]*))/g;
while ((m = reC2.exec(exprBuf)) !== null) {
  function add(s) { (s||'').split(',').forEach(p => { const q = (p||'').trim().split('=')[0].split(':')[0].trim(); if (/^[A-Za-z_$]/.test(q)) locals.add(q); }); }
  add(m[1]); add(m[2]); if (m[3]) locals.add(m[3]);
}
// Também: params de funções como (X) => {} sem ser map/filter — pegamos por reS (single param), faltam multi-param sem método antes
const rePar = /[^\w$.]\(\s*(?:\{([^}]+)\}|\[([^\]]+)\]|([A-Za-z_$][\w$]*(?:\s*,\s*[A-Za-z_$][\w$]*)*))\s*\)\s*=>/g;
while ((m = rePar.exec(exprBuf)) !== null) {
  function add(s) { (s||'').split(',').forEach(p => { const q = (p||'').trim().split(':')[0].split('=')[0].trim(); if (/^[A-Za-z_$]/.test(q)) locals.add(q); }); }
  add(m[1]); add(m[2]); if (m[3]) m[3].split(',').forEach(p => { const q = p.trim(); if (q) locals.add(q); });
}

const GLOBALS = new Set([
  'React','useState','useEffect','useMemo','useRef','useCallback','useContext','useLayoutEffect','useReducer',
  'Date','JSON','Math','Number','String','Boolean','Object','Array','Set','Map','WeakSet','WeakMap','Promise','Error','TypeError',
  'RegExp','console','window','document','navigator','performance','parseInt','parseFloat','isNaN','isFinite',
  'undefined','null','true','false','NaN','Infinity','void','typeof','new','instanceof','in','of','as','async','await',
  'class','extends','super','this','arguments','yield','default','import','export','from','debugger','delete',
  'if','else','for','while','do','switch','case','break','continue','return','throw','try','catch','finally','with',
  'function','const','let','var','interface','type','enum','implements','private','public','protected','static','abstract',
  'namespace','module','declare','readonly','keyof','unique','infer','satisfies','never','unknown','any','void','bigint',
  'length','push','map','filter','find','findIndex','some','every','reduce','reduceRight','flatMap','forEach','sort','concat','slice','splice','join','includes','indexOf','lastIndexOf','startsWith','endsWith','trim','replace','split','toLowerCase','toUpperCase','repeat','substring','substr','charAt','charCodeAt','codePointAt','fromCharCode','fromCodePoint','isInteger','isSafeInteger','parseInt','parseFloat','isFinite','isNaN','keys','values','entries','assign','create','freeze','seal','preventExtensions','is','defineProperty','defineProperties','getOwnPropertyDescriptor','getOwnPropertyDescriptors','getOwnPropertyNames','getOwnPropertySymbols','getPrototypeOf','setPrototypeOf','hasOwnProperty','propertyIsEnumerable','prototype','constructor','call','apply','bind','toString','toFixed','toExponential','toPrecision','valueOf','toLocaleString','toDateString','toTimeString','toISOString','toUTCString','toGMTString','getDate','getDay','getFullYear','getHours','getMilliseconds','getMinutes','getMonth','getSeconds','getTime','getTimezoneOffset','getUTCDate','getUTCDay','getUTCFullYear','getUTCHours','getUTCMilliseconds','getUTCMinutes','getUTCMonth','getUTCSeconds','setDate','setFullYear','setHours','setMilliseconds','setMinutes','setMonth','setSeconds','setTime','setUTCDate','setUTCFullYear','setUTCHours','setUTCMilliseconds','setUTCMinutes','setUTCMonth','setUTCSeconds','now','parse','stringify','abs','acos','acosh','asin','asinh','atan','atanh','atan2','ceil','cbrt','expm1','clz32','cos','cosh','exp','floor','fround','hypot','imul','log','log1p','log2','log10','max','min','pow','random','round','sign','sin','sinh','sqrt','tan','tanh','trunc','E','LN10','LN2','LOG10E','LOG2E','PI','SQRT1_2','SQRT2','name','message','stack','raw','from','of','race','all','allSettled','any','resolve','reject','then','catch','finally','addEventListener','removeEventListener','dispatchEvent','stopPropagation','preventDefault','target','currentTarget','key','code','keyCode','which','clientX','clientY','pageX','pageY','offsetX','offsetY','screenX','screenY','ctrlKey','shiftKey','altKey','metaKey','repeat','location','defaultPrevented','timeStamp','type','bubbles','cancelable','composed','path','dataset','getBoundingClientRect','querySelector','querySelectorAll','getElementById','getElementsByClassName','getElementsByTagName','getElementsByName','classList','add','remove','contains','toggle','style','appendChild','removeChild','insertBefore','replaceChild','hasChildNodes','cloneNode','contains','getAttribute','setAttribute','removeAttribute','hasAttribute','dataset','innerHTML','outerHTML','textContent','innerText','offsetWidth','offsetHeight','clientWidth','clientHeight','scrollWidth','scrollHeight','scrollTop','scrollLeft','offsetLeft','offsetTop','parentElement','parentNode','children','childNodes','firstChild','lastChild','previousSibling','nextSibling','previousElementSibling','nextElementSibling','firstElementChild','lastElementChild','tagName','nodeName','nodeType','ownerDocument','body','head','documentElement','defaultView','getElementById','getElementsByClassName','getElementsByTagName','getElementsByName','querySelector','querySelectorAll','createElement','createTextNode','createDocumentFragment','createEvent','DOMParser','XMLSerializer','FormData','Blob','File','FileReader','URL','URLSearchParams','Headers','Request','Response','AbortController','fetch','clearTimeout','setTimeout','clearInterval','setInterval','queueMicrotask','requestAnimationFrame','cancelAnimationFrame','requestIdleCallback','cancelIdleCallback','structuredClone','atob','btoa','crypto','getComputedStyle','matchMedia','IntersectionObserver','ResizeObserver','MutationObserver','TextEncoder','TextDecoder','CustomEvent','Event','EventTarget','Node','Element','HTMLElement','HTMLInputElement','HTMLButtonElement','HTMLFormElement','HTMLTextAreaElement','HTMLSelectElement','HTMLAnchorElement','HTMLImageElement','HTMLDivElement','HTMLSpanElement','Range','Selection','globalThis','self','location','history','screen','navigator','performance','encodeURI','decodeURI','encodeURIComponent','decodeURIComponent','escape','unescape','eval','isFinite','isNaN','parseFloat','parseInt','Array','Object','String','Number','Boolean','BigInt','Symbol','Function','Date','RegExp','Error','TypeError','SyntaxError','ReferenceError','RangeError','EvalError','URIError','AggregateError','InternalError','Promise','Map','Set','WeakMap','WeakSet','ArrayBuffer','SharedArrayBuffer','DataView','Uint8Array','Int8Array','Uint8ClampedArray','Int16Array','Uint16Array','Int32Array','Uint32Array','Float32Array','Float64Array','BigInt64Array','BigUint64Array','Atomics','JSON','Math','console','Reflect','Proxy','Intl','WebAssembly','process','module','exports','require','__dirname','__filename','Buffer','global',
]);

const missing = [...refs].filter(v =>
  !propsVars.has(v) &&
  !declared.has(v) &&
  !locals.has(v) &&
  !GLOBALS.has(v) &&
  v.length > 0
);
missing.sort();
console.log('Props (destructuring):', propsVars.size);
console.log('Declaradas no corpo do modal (const/function):', declared.size);
console.log('Locais de callbacks / .map():', locals.size);
console.log('\n=== VARS FALTANTES (', missing.length, ') - cada uma dará ReferenceError em runtime: ===');
console.log(missing.join(', '));
console.log('\n');
