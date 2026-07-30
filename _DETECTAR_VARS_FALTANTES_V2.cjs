const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const MODAL = path.join(ROOT, 'src', 'app', 'pages', 'ModalAdicionarEntrada.tsx');
const modal = fs.readFileSync(MODAL, 'utf-8');

const fnStart = modal.indexOf('export default function ModalAdicionarEntrada(');
const searchReturn = modal.indexOf('return (', fnStart);
// Simplificar: pegar DEPOIS do return até FINAL do arquivo
const jsxSource = modal.substring(searchReturn);
const IDENT = /[A-Za-z_$][\w$]*/g;
const usadosNoJSX = new Set();
let m;
while ((m = IDENT.exec(jsxSource)) !== null) usadosNoJSX.add(m[0]);

const ds_start = modal.indexOf('const {');
const ds_end = modal.indexOf('= vars;', ds_start);
const dest = modal.substring(ds_start, ds_end);
const propsVars = new Set();
const re = /[A-Za-z_$][\w$]*/g;
while ((m = re.exec(dest)) !== null) propsVars.add(m[0]);

const corpo = modal.substring(ds_end + 7, searchReturn);
const declared = new Set();
corpo.replace(/^\s*function\s+([A-Za-z_$][\w$]*)\s*\(/gm, (x, id) => { declared.add(id); return x; });
corpo.replace(/^\s*(?:const|let|var)\s+(?:\[([^\]]+)\]|\{([^}]+)\}|([A-Za-z_$][\w$]*))/gm, (x, a, o, id) => {
  function add(s) { (s||'').split(',').forEach(p => { const q = (p||'').trim().split(':')[0].split('=')[0].trim(); if (/^[A-Za-z_$]/.test(q)) declared.add(q); }); }
  add(a); add(o); if (id) declared.add(id); return x;
});

const locals = new Set();
const reAr = /(?:\.map|\.filter|\.find|\.findIndex|\.some|\.every|\.reduce|\.reduceRight|\.flatMap|\.forEach|\.sort)\s*\(\s*(?:\{([^}]+)\}|\[([^\]]+)\]|([A-Za-z_$][\w$]*(?:\s*,\s*[A-Za-z_$][\w$]*)*))\s*\)\s*=>/g;
while ((m = reAr.exec(jsxSource)) !== null) {
  function add(s) { (s||'').split(',').forEach(p => { const q = (p||'').trim().split(':')[0].split('=')[0].trim(); if (/^[A-Za-z_$]/.test(q)) locals.add(q); }); }
  add(m[1]); add(m[2]); if (m[3]) m[3].split(',').forEach(p => { const q = p.trim(); if (q) locals.add(q); });
}
const reS = /[^\w$]([A-Za-z_$][\w$]*)\s*=>/g;
while ((m = reS.exec(jsxSource)) !== null) locals.add(m[1]);
const reC2 = /[^{\w$](?:const|let|var)\s+(?:\[([^\]]+)\]|\{([^}]+)\}|([A-Za-z_$][\w$]*))/g;
while ((m = reC2.exec(jsxSource)) !== null) {
  function add(s) { (s||'').split(',').forEach(p => { const q = (p||'').trim().split('=')[0].split(':')[0].trim(); if (/^[A-Za-z_$]/.test(q)) locals.add(q); }); }
  add(m[1]); add(m[2]); if (m[3]) locals.add(m[3]);
}

// keywords JS / TS / react / DOM keywords
const GLOBALS = new Set([
  'React','useState','useEffect','useMemo','useRef','useCallback','useContext','useLayoutEffect','useReducer',
  'Date','JSON','Math','Number','String','Boolean','Object','Array','Set','Map','WeakSet','WeakMap','Promise','Error','TypeError',
  'RangeError','SyntaxError','ReferenceError','EvalError','URIError','InternalError','AggregateError',
  'RegExp','console','window','document','navigator','performance','parseInt','parseFloat','isNaN','isFinite',
  'undefined','null','true','false','NaN','Infinity','void','typeof','new','instanceof','in','of','as','async','await',
  'class','extends','super','this','arguments','yield','default','import','export','from','debugger','delete',
  'if','else','for','while','do','switch','case','break','continue','return','throw','try','catch','finally','with',
  'function','const','let','var','interface','type','enum','implements','private','public','protected','static','abstract',
  'namespace','module','declare','readonly','keyof','unique','infer','satisfies','never','unknown','any','void','bigint',
  'key','ref','style','className','onClick','onChange','onInput','onBlur','onFocus','onSubmit','onKeyDown','onKeyPress','onKeyUp',
  'onMouseDown','onMouseUp','onMouseEnter','onMouseLeave','onMouseOver','onMouseOut','onWheel','onScroll','onDragStart','onDrag','onDragEnd','onDragEnter','onDragOver','onDragLeave','onDrop','onCopy','onCut','onPaste',
  'onLoad','onError','onAbort','onProgress','onCanPlay','onEnded','onPlay','onPlaying','onPause','onSeeked','onSeeking','onStalled','onSuspend','onWaiting',
  'onTouchStart','onTouchMove','onTouchEnd','onTouchCancel','onPointerDown','onPointerMove','onPointerUp','onPointerEnter','onPointerLeave','onPointerOver','onPointerOut','onPointerCancel',
  'children','dangerouslySetInnerHTML','type','value','placeholder','id','name','htmlFor','ariaLabel','ariaLive','ariaHidden','ariaExpanded','ariaSelected','ariaChecked','ariaDisabled','ariaRequired','ariaInvalid','role','tabIndex','disabled',
  'checked','selected','readOnly','maxLength','minLength','required','pattern','multiple','accept','step','min','max','autoFocus','cols','rows','href','target','rel','src','alt','width','height','title','colSpan','rowSpan','scope','headers',
  'content','httpEquiv','charSet','viewBox','fill','stroke','strokeWidth','strokeLinecap','strokeLinejoin','d','x','y','cx','cy','r','rx','ry','points','x1','y1','x2','y2','xmlns','version','encoding','standalone',
  'transform','translate','rotate','scale','matrix','skewX','skewY',
  'svg','g','defs','clipPath','path','circle','rect','line','polyline','polygon','text','tspan','use','symbol','image','linearGradient','radialGradient','stop','filter','feDropShadow','feGaussianBlur','feOffset','feFlood','feComposite','feMerge','feMergeNode','mask','pattern','animate','animateTransform','set','metadata','title','desc','foreignObject','switch','colorProfile','view','marker',
  'color','opacity','backgroundColor','border','borderRadius','padding','margin','fontSize','fontWeight','fontFamily','lineHeight','letterSpacing','display','position','top','left','right','bottom','minWidth','minHeight','maxWidth','maxHeight','flex','flexDirection','justifyContent','alignItems','gap','gridTemplateColumns','gridColumn','gridRow','overflow','overflowX','overflowY','zIndex','boxShadow','transition','transform','translateX','translateY','animation','cursor','pointerEvents','userSelect','whiteSpace','textOverflow','wordBreak','wordWrap','listStyle','textAlign','textDecoration','textTransform','visibility','filter','backdropFilter','accentColor','caretColor','boxSizing','scrollSnapType','scrollSnapAlign','order','flexGrow','flexShrink','flexBasis','aspectRatio','objectFit','objectPosition','backgroundImage','backgroundSize','backgroundPosition','backgroundRepeat','borderCollapse','borderSpacing','emptyCells','tableLayout','captionSide',
  'div','span','p','h1','h2','h3','h4','h5','h6','a','button','input','textarea','select','option','optgroup','label','form','fieldset','legend','img','br','hr','ul','ol','li','dl','dt','dd','pre','code','blockquote','strong','em','i','b','u','s','small','sub','sup','table','thead','tbody','tfoot','tr','th','td','caption','colgroup','col','section','header','footer','main','nav','aside','article','figure','figcaption','picture','source','video','audio','track','canvas','details','summary','dialog','iframe','object','embed','param','slot','template','noscript','script','style','link','meta','title','base','body','head','html','hr','wbr',
  'Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec',
  'globalThis','self','fetch','FormData','URL','URLSearchParams','Blob','File','FileReader','Headers','Request','Response','AbortController','IntersectionObserver','ResizeObserver','MutationObserver','TextEncoder','TextDecoder','structuredClone','atob','btoa','crypto','CustomEvent','Event','EventTarget','Node','Element','HTMLElement','HTMLInputElement','HTMLButtonElement','HTMLFormElement','HTMLTextAreaElement','HTMLSelectElement','HTMLAnchorElement','HTMLImageElement','HTMLDivElement','HTMLSpanElement','Range','Selection','getComputedStyle','matchMedia','requestAnimationFrame','cancelAnimationFrame','queueMicrotask',
  'rem','em','px','vh','vw','vmin','vmax','ch','ex','lh','rlh','s','ms','deg','rad','grad','turn','fr','calc','min','max','clamp','var','env','constant','Q','cm','mm','in','pt','pc',
]);

const missing = [...usadosNoJSX].filter(v =>
  !propsVars.has(v) &&
  !declared.has(v) &&
  !locals.has(v) &&
  !GLOBALS.has(v) &&
  !/^(?:on|data|aria)[A-Z][a-zA-Z0-9_-]*$/.test(v) &&
  v.length > 0
);
missing.sort();

console.log('Identificadores usados no return/corpo final:', usadosNoJSX.size);
console.log('Props (destructuring):', propsVars.size);
console.log('Declaradas no corpo (const/function):', declared.size);
console.log('Locais de callbacks / .map() no JSX:', locals.size);
console.log('\n=== VARS FALTANTES (causarão ReferenceError): ', missing.length, ' ===');
console.log(missing.join(', '));
