const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const ESTOQUE = path.join(ROOT, 'src', 'app', 'pages', 'EstoqueCentral.tsx');
const MODAL = path.join(ROOT, 'src', 'app', 'pages', 'ModalAdicionarEntrada.tsx');

const estoque = fs.readFileSync(ESTOQUE, 'utf-8');
const modal = fs.readFileSync(MODAL, 'utf-8');

// === Ler props atuais (os 30 que sobraram do ultimo passo)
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

// === Variáveis a RE-adicionar (confirmadas existentes em EstoqueCentral via DEBUG:
const readicionar = [
  'Tooltip', 'TooltipContent', 'TooltipTrigger',
  'calcularTotalItemConsolidado', 'calcularTotalPorApresentacao',
  'canManageStock', 'emitenteAtual', 'errosManual', 'etapaModalAdicionarProduto', 'formManual',
  'labelApresentacao', 'mostrarFormManual', 'normalizarUnidadeConteudo',
  'obterEstadoClassificacaoGrupo', 'pedidoRecebimentoSelecionadoId',
  'produtos', 'produtosLeitura', 'type',
  'setErrosManual', 'setEtapaModalAdicionarProduto', 'setFormManual', 'setModal',
  'setMostrarFormManual', 'setPedidoRecebimentoSelecionadoId', 'setProdutosLeitura',
];

// União
const finalSet = new Set([...propsAtuais, ...readicionar]);
const finalVars = [...finalSet].sort();

console.log('Props antes:', propsAtuais.length, ' + re-adicionadas:', readicionar.length, ' = ', finalVars.length);

// === Atualizar ESTOQUE props
const newPropsStr = 'ModalAdicionarEntrada({\n' + finalVars.map(v => '          ' + v + ',').join('\n') + '\n        })';
const newEstoque = estoque.substring(0, sm) + newPropsStr + estoque.substring(em);
fs.writeFileSync(ESTOQUE, newEstoque, 'utf-8');

// === Atualizar MODAL destructuring
const ds_start = modal.indexOf('const {');
const ds_mid = modal.indexOf('= vars;', ds_start);
const ds_end = modal.indexOf('\n', ds_mid);
const ds_end_final = ds_end === -1 ? modal.length : (ds_end + 1);
const newDestr = 'const {\n' + finalVars.map(v => '  ' + v + ',').join('\n') + '\n} = vars;\n';
const newModal = modal.substring(0, ds_start) + newDestr + modal.substring(ds_end_final);
fs.writeFileSync(MODAL, newModal, 'utf-8');

console.log('\n✔️  Props & Destructuring FINALIZADOS. Build agora:');
console.log(finalVars.join(', '));
console.log('\nVamos buildar.');
