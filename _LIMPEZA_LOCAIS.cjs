const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const ESTOQUE = path.join(ROOT, 'src', 'app', 'pages', 'EstoqueCentral.tsx');
const MODAL = path.join(ROOT, 'src', 'app', 'pages', 'ModalAdicionarEntrada.tsx');

const estoque = fs.readFileSync(ESTOQUE, 'utf-8');
const modal = fs.readFileSync(MODAL, 'utf-8');

// === Ler props atuais ===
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
console.log('Props atuais antes da limpeza:', propsAtuais.length);

// === Extrair return JSX do modal ===
const modalFnStart = modal.indexOf('export default function ModalAdicionarEntrada(');
const searchReturn = modal.indexOf('return (', modalFnStart);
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

// === Identificar VARS LOCAIS DECLARADAS DENTRO do return JSX do modal (parâmetros de callbacks e const em blocos) ===
const localVars = new Set();

// 1) Parâmetros de arrow function inline: (.map((a, b) => ...) ou .filter((a) =>) ou (x) => ...)
// Pattern 1: .map((params) / .filter(( / .find(( / .some(( / .every(( / params antes de =>
const reArrowParams = /(?:\.map|\.filter|\.find|\.findIndex|\.some|\.every|\.reduce|\.reduceRight|\.flatMap|\.forEach|\.sort|\s)\s*\(\s*(?:\{([^}]+)\}|\[([^\]]+)\]|([A-Za-z_$][\w$]*(?:\s*,\s*[A-Za-z_$][\w$]*)*))\s*\)\s*=>/g;
let pm;
while ((pm = reArrowParams.exec(jsxSource)) !== null) {
  if (pm[1]) { // destructuring object
    pm[1].split(',').forEach(p => {
      const q = p.trim().split(':')[0].split('=')[0].trim();
      if (/^[A-Za-z_$][\w$]*$/.test(q)) localVars.add(q);
    });
  }
  if (pm[2]) { // array destructure
    pm[2].split(',').forEach(p => {
      const q = p.trim().split('=')[0].trim();
      if (/^[A-Za-z_$][\w$]*$/.test(q)) localVars.add(q);
    });
  }
  if (pm[3]) { // comma-separated list
    pm[3].split(',').forEach(p => {
      const q = p.trim();
      if (/^[A-Za-z_$][\w$]*$/.test(q)) localVars.add(q);
    });
  }
}

// 2) Parâmetro simples antes de => sem parênteses: `x =>` (somente 1 arg)
const reSingleArrow = /[^\w$]([A-Za-z_$][\w$]*)\s*=>/g;
let pm2;
while ((pm2 = reSingleArrow.exec(jsxSource)) !== null) {
  localVars.add(pm2[1]);
}

// 3) Declarações const/let/var em blocos JSX (ex: { const x = ...; return ... })
const reConst = /[^{\w$](?:const|let|var)\s+(?:\[([^\]]+)\]|\{([^}]+)\}|([A-Za-z_$][\w$]*))/g;
let pm3;
while ((pm3 = reConst.exec(jsxSource)) !== null) {
  if (pm3[1]) pm3[1].split(',').forEach(p => { const q = p.trim().split('=')[0].trim(); if (q) localVars.add(q); });
  if (pm3[2]) pm3[2].split(',').forEach(p => { const q = p.trim().split(':')[0].split('=')[0].trim(); if (q) localVars.add(q); });
  if (pm3[3]) localVars.add(pm3[3]);
}

console.log('\nVariáveis LOCAIS identificadas dentro do return do modal (parâmetros/const locais):', localVars.size);
console.log([...localVars].slice(0, 50).join(', '));

// === MANUAL: Variáveis de 1~2 letras SEMPRE são locais, a menos que sejam algo conhecido como 'id' ou 'PI'. Blacklist:
const blacklist = new Set([...localVars]);
// Heuristica adicional: vars com 1 ou 2 chars que não são conhecidos
const KNOWN_SHORT = new Set(['id', 'AI', 'API', 'PI', 'RN']); // nunca apareceu mesmo
propsAtuais.forEach(v => {
  if (v.length <= 2 && !KNOWN_SHORT.has(v)) { blacklist.add(v); }
});

console.log('\nBlacklist final (remover da lista):', blacklist.size);

const finalVars = propsAtuais.filter(v => !blacklist.has(v));
finalVars.sort();
console.log('\nProps DEPOIS da limpeza (manter):', finalVars.length);
console.log(finalVars.slice(0, 80).join(', '), finalVars.length > 80 ? ` ... (+${finalVars.length-80})` : '');
console.log('\nRemovidas (', propsAtuais.length - finalVars.length, '):');
const removidas = propsAtuais.filter(v => blacklist.has(v));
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

console.log('\n✔️  Atualizados. Agora build e teste.');
