const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const MODAL = path.join(ROOT, 'src', 'app', 'pages', 'ModalAdicionarEntrada.tsx');
const modal = fs.readFileSync(MODAL, 'utf-8');

// 1) Identificadores usados no return JSX
const fnStart = modal.indexOf('export default function ModalAdicionarEntrada(');
const searchReturn = modal.indexOf('return (', fnStart);
let bracketStart = -1;
for (let j = searchReturn + 'return '.length; j < modal.length; j++) {
  if (modal[j] === '(') { bracketStart = j + 1; break; }
}
let depth = 1, endJSX = -1;
for (let j = bracketStart; j < modal.length; j++) {
  const c = modal[j];
  if (c === '(') depth++;
  else if (c === ')') { depth--; if (depth === 0) { endJSX = j; break; } }
}
const jsxSource = modal.substring(bracketStart, endJSX);

const IDENT = /[A-Za-z_$][\w$]*/g;
const usadosNoJSX = new Set();
let m;
while ((m = IDENT.exec(jsxSource)) !== null) usadosNoJSX.add(m[0]);

// 2) Identificadores que chegam via destructuring (props)
const ds_start = modal.indexOf('const {');
const ds_end = modal.indexOf('= vars;', ds_start);
const dest = modal.substring(ds_start, ds_end);
const propsVars = new Set();
const re = /[A-Za-z_$][\w$]*/g;
while ((m = re.exec(dest)) !== null) propsVars.add(m[0]);

// 3) Identificadores declarados NO CORPO da funcao (depois destructuring e antes do return)
const corpo = modal.substring(ds_end + 7, searchReturn);
//   3a) functions declaradas com function name() {}
const declared = new Set();
corpo.replace(/^\s*function\s+([A-Za-z_$][\w$]*)\s*\(/gm, (x, id) => { declared.add(id); return x; });
corpo.replace(/^\s*(?:const|let|var)\s+(?:\[([^\]]+)\]|\{([^}]+)\}|([A-Za-z_$][\w$]*))/gm, (x, a, o, id) => {
  function add(s) { (s||'').split(',').forEach(p => { const q = (p||'').trim().split(':')[0].split('=')[0].trim(); if (/^[A-Za-z_$]/.test(q)) declared.add(q); }); }
  add(a); add(o); if (id) declared.add(id); return x;
});
// Parametros locais de callback dentro do JSX (.map((X) =>)) devem ser filtrados também
const locals = new Set();
const reAr = /(?:\.map|\.filter|\.find|\.some|\.every|\.reduce|\.sort|\.forEach)\s*\(\s*(?:\{([^}]+)\}|\[([^\]]+)\]|([A-Za-z_$][\w$]*(?:\s*,\s*[A-Za-z_$][\w$]*)*))\s*\)\s*=>/g;
while ((m = reAr.exec(jsxSource)) !== null) {
  function add(s) { (s||'').split(',').forEach(p => { const q = (p||'').trim().split(':')[0].split('=')[0].trim(); if (/^[A-Za-z_$]/.test(q)) locals.add(q); }); }
  add(m[1]); add(m[2]); if (m[3]) m[3].split(',').forEach(p => { const q = p.trim(); if (q) locals.add(q); });
}
// Single arrow param
const reS = /[^\w$]([A-Za-z_$][\w$]*)\s*=>/g;
while ((m = reS.exec(jsxSource)) !== null) locals.add(m[1]);
// Const dentro de blocos JSX: { const x = ... }
const reC2 = /[^{\w$](?:const|let|var)\s+(?:\[([^\]]+)\]|\{([^}]+)\}|([A-Za-z_$][\w$]*))/g;
while ((m = reC2.exec(jsxSource)) !== null) {
  function add(s) { (s||'').split(',').forEach(p => { const q = (p||'').trim().split('=')[0].split(':')[0].trim(); if (/^[A-Za-z_$]/.test(q)) locals.add(q); }); }
  add(m[1]); add(m[2]); if (m[3]) locals.add(m[3]);
}

// 4) Globais comuns / keywords
const GLOBALS = new Set([
  'React','Date','JSON','Math','Number','String','Boolean','Object','Array','Set','Map','Promise','Error',
  'RegExp','console','window','document','navigator','performance','parseInt','parseFloat','isNaN','isFinite',
  'undefined','null','true','false','NaN','Infinity','void','typeof','new','instanceof','in','of','as','async','await',
  'class','extends','super','this','arguments','yield','default','import','export','from','debugger','delete',
  'if','else','for','while','do','switch','case','break','continue','return','throw','try','catch','finally','with',
  'function','const','let','var','interface','type','enum','implements','private','public','protected','static','abstract',
  'key','ref','style','className','onClick','onChange','onInput','onBlur','onFocus','onSubmit','onKeyDown','onKeyPress','onKeyUp',
  'children','dangerouslySetInnerHTML','type','value','placeholder','id','name','htmlFor','ariaLabel','role','tabIndex','disabled',
  'checked','selected','readOnly','maxLength','minLength','required','pattern','multiple','accept','step','min','max','autoFocus','cols','rows','href','target','rel','src','alt','width','height','title','colSpan','rowSpan','scope','headers','content','httpEquiv','charSet','viewBox','fill','stroke','strokeWidth','d','x','y','cx','cy','r','rx','ry','points','x1','y1','x2','y2','xmlns','version','encoding','standalone','svg','g','defs','clipPath','path','circle','rect','line','polyline','polygon','text','tspan','use','symbol','image','linearGradient','radialGradient','stop','filter','feDropShadow','feGaussianBlur','feOffset','feFlood','feComposite','feMerge','feMergeNode','mask','pattern','animate','animateTransform','set','metadata','title','desc','foreignObject','switch','colorProfile','view','clipPath','marker','color','opacity','backgroundColor','border','borderRadius','padding','margin','fontSize','fontWeight','fontFamily','lineHeight','letterSpacing','display','position','top','left','right','bottom','width','height','minWidth','minHeight','maxWidth','maxHeight','flex','flexDirection','justifyContent','alignItems','gap','gridTemplateColumns','gridColumn','gridRow','overflow','overflowX','overflowY','zIndex','boxShadow','transition','transform','translateX','translateY','rotate','scale','animation','cursor','pointerEvents','userSelect','whiteSpace','textOverflow','wordBreak','wordWrap','listStyle','textAlign','textDecoration','textTransform','visibility','opacity','filter','backdropFilter','accentColor','caretColor','boxSizing','scrollSnapType','scrollSnapAlign','order','flexGrow','flexShrink','flexBasis','aspectRatio','objectFit','objectPosition','backgroundImage','backgroundSize','backgroundPosition','backgroundRepeat','borderCollapse','borderSpacing','emptyCells','tableLayout','captionSide','breakAfter','breakBefore','breakInside','columnCount','columnFill','columnGap','columnRule','columnRuleColor','columnRuleStyle','columnRuleWidth','columnSpan','columnWidth','columns','direction','fontVariant','fontStretch','unicodeBidi','writingMode','imageRendering','mixBlendMode','isolation','contain','willChange','all','initial','inherit','unset','revert','revertLayer','var','calc','min','max','clamp','env','constant','rem','em','px','vh','vw','vmin','vmax','ch','ex','lh','rlh','s','ms','deg','rad','grad','turn','Hz','kHz','fr','Q','cm','mm','in','pt','pc','true','false','undefined','null','NaN','Infinity','typeof','void','instanceof','new','delete','in','of','as','async','await','yield','import.meta','document','window','self','globalThis','navigator','screen','history','location','performance','console','clearTimeout','clearInterval','setTimeout','setInterval','fetch','FormData','URL','URLSearchParams','Blob','File','FileReader','Headers','Request','Response','AbortController','IntersectionObserver','ResizeObserver','MutationObserver','ResizeObserverEntry','IntersectionObserverEntry','TextEncoder','TextDecoder','structuredClone','atob','btoa','crypto','CustomEvent','Event','EventTarget','Node','Element','HTMLElement','HTMLInputElement','HTMLButtonElement','HTMLFormElement','HTMLTextAreaElement','HTMLSelectElement','HTMLAnchorElement','HTMLImageElement','HTMLDivElement','HTMLSpanElement','Range','Selection','getComputedStyle','matchMedia','requestAnimationFrame','cancelAnimationFrame','requestIdleCallback','cancelIdleCallback','queueMicrotask','module','exports','require','__dirname','__filename','process','Buffer','global',
  'div','span','p','h1','h2','h3','h4','h5','h6','a','button','input','textarea','select','option','optgroup','label','form','fieldset','legend','img','svg','g','path','rect','circle','line','polyline','polygon','text','tspan','use','symbol','defs','clipPath','linearGradient','radialGradient','stop','filter','mask','pattern','br','hr','ul','ol','li','dl','dt','dd','pre','code','blockquote','strong','em','i','b','u','s','small','sub','sup','table','thead','tbody','tfoot','tr','th','td','caption','colgroup','col','section','header','footer','main','nav','aside','article','figure','figcaption','picture','source','video','audio','track','canvas','details','summary','dialog','iframe','object','embed','param','slot','template','noscript','script','style','link','meta','title','base','body','head','html',
  'Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec',
]);

// 5) Removidos de props / destructuring que são globais JSX
const missing = [...usadosNoJSX].filter(v =>
  !propsVars.has(v) &&
  !declared.has(v) &&
  !locals.has(v) &&
  !GLOBALS.has(v) &&
  // Filtrar também palavras que aparecem como texto literal (atributos), removamos com comprimento 1-2 ou puro texto
  !/^(?:on|data|aria)[A-Z][a-zA-Z]*$/.test(v)
);
missing.sort();

console.log('TOTAL de variáveis usadas no JSX do modal:', usadosNoJSX.size);
console.log('Vindas via props (destructuring):', propsVars.size);
console.log('Declaradas no corpo do modal (const/function):', declared.size);
console.log('Parâmetros locais de callbacks no JSX (ex: ativo, registro, prod, fmt):', locals.size);
console.log('\n=== VARIÁVEIS NÃO DEFINIDAS que causarão ReferenceError (', missing.length, '): ===');
console.log(missing.join(', '));
console.log('\n');
