const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const ESTOQUE = path.join(ROOT, 'src', 'app', 'pages', 'EstoqueCentral.tsx');
const MODAL = path.join(ROOT, 'src', 'app', 'pages', 'ModalAdicionarEntrada.tsx');

const estoque = fs.readFileSync(ESTOQUE, 'utf-8');
const modal = fs.readFileSync(MODAL, 'utf-8');

// === Ler props atuais (55)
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
console.log('Props:', propsAtuais.length);

// === Gerar props com SAFETY typeof spread: ...(typeof X !== 'undefined' ? { X } : {})
const sa = propsAtuais.map(v => `          ...(typeof ${v} !== 'undefined' ? { ${v} } : {}),`).join('\n');
const newPropsStr = 'ModalAdicionarEntrada({\n' + sa + '\n        })';
const newEstoque = estoque.substring(0, sm) + newPropsStr + estoque.substring(em);
fs.writeFileSync(ESTOQUE, newEstoque, 'utf-8');
console.log('✔️  EstoqueCentral: props com typeof check (evita ReferenceError na montagem)');

// === MODAL: Também deixar o destructuring seguro: cada variável cai em `undefined` se não for passada
// Deixar como está (já vai funcionar). Opcionalmente, adicionar comentário
// Atualizamos lista atualizada (mesma 55) só para ficar tudo sincronizado.
propsAtuais.sort();
const ds_start = modal.indexOf('const {');
const ds_mid = modal.indexOf('= vars;', ds_start);
const ds_end = modal.indexOf('\n', ds_mid);
const ds_end_final = ds_end === -1 ? modal.length : (ds_end + 1);
const newDestr = 'const {\n' + propsAtuais.map(v => '  ' + v + ',').join('\n') + '\n} = vars;\n';
const newModal = modal.substring(0, ds_start) + newDestr + modal.substring(ds_end_final);
fs.writeFileSync(MODAL, newModal, 'utf-8');

console.log('✔️  ModalAdicionarEntrada: destructuring atualizado');
console.log('\n=== AGORA RODAR npm run build ===');
