const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const MODAL = path.join(ROOT, 'src', 'app', 'pages', 'ModalAdicionarEntrada.tsx');
let h = fs.readFileSync(MODAL, 'utf-8');

// Encontrar bloco etapa 5
const ET5_START_STR = '{etapaModalAdicionarProduto === 5 && (';
const ET5_START = h.indexOf(ET5_START_STR);
if (ET5_START === -1) { console.error('Etapa 5 não encontrada'); process.exit(1); }

// Encontrar o fecha do etapa 5 + fecha div space-y-4
// Contar { e ( aninhados para achar o fecha do && + fecha div space-y-mx-auto que vem APOS etapa5
// Vamos usar método simples: do L1108 fecha o </div> do space-y-4 (o fecha div irmão do fecha })
// Encontrar: do ET5_START até o fecha "))}" do etapa 5 → é o `                    )}\n` logo antes do fecha "                  </div>\n"
// Olhamos para: `                    )}` (fecha do &&) + newline + `                  </div>` (fecha div space-y-4)
let idx = ET5_START;
let braceDepth = 0, parenDepth = 0;
let etapa5End = -1;
// Inicializar profundidade baseado no começo
// Ao ver { increment brace, ( increment paren. Quando chegarmos a 0 nos dois após inicio, paramos.
// Começamos o loop no inicio, incrementamos conforme lemos
while (idx < h.length) {
  const c = h[idx];
  const next2 = h.substring(idx, idx + 2);
  // Evitar templates
  if (h.substring(idx, idx + 2) === '${' ) {
    idx += 2; continue;
  }
  if (c === '{') braceDepth++;
  else if (c === '}') {
    braceDepth--;
  }
  else if (c === '(') parenDepth++;
  else if (c === ')') parenDepth--;
  idx++;
  // Fora do while: quando retornarmos para profundidade 0 BOTH (pois o && retorna um fechamento ) e fechamento })
  if (ET5_START < idx && braceDepth === 0 && parenDepth <= -1) {
    etapa5End = idx;
    break;
  }
}
if (etapa5End === -1) {
  // Fallback: encontrar primeira ocorrencia de "                    )}\n                  </div>" depois de ET5_START
  const fechao = h.indexOf('                    )}\n                  </div>', ET5_START);
  etapa5End = fechao !== -1 ? fechao + '                    )}'.length : -1;
}
console.log('ET5_START', ET5_START, 'ET5_END', etapa5End);

if (etapa5End === -1) {
  console.error('Falha ao achar fechamento etapa 5');
  process.exit(1);
}
const blocoEtapa5 = h.substring(ET5_START, etapa5End);
console.log('blocoEtapa5 length', blocoEtapa5.length);
console.log('head bloco: ', blocoEtapa5.substring(0,150));
console.log('tail bloco: ', blocoEtapa5.substring(blocoEtapa5.length-150));

// Remover bloco etapa5 do local atual
h = h.substring(0, ET5_START) + h.substring(etapa5End);

// Agora encontrar o lugar para colar: entre `                )}` (fecha <=4 &&) e `              </div>` (fecha overflow-y-auto)
const ANTES_ASIDE = h.indexOf(`                )}\n              </div>\n\n`);
if (ANTES_ASIDE === -1) {
  console.error('Não achou fechamento <=4 &&');
  process.exit(1);
}
// Vamos inserir DEPOIS de `                )}` e ANTES do `              </div>`  
// Ou seja: o substring original vai ser:
// ...  )}\n              </div> ...
// Vamos substituir por:
// ...  )}\n              <div className="space-y-4 max-w-[1200px] mx-auto">\n{blocoEtapa5}\n              </div>\n              </div>
const FECHA_C4 = `                )}\n              </div>\n\n`;
const SUBST_NOVO = `                )}\n              <div className="space-y-4 max-w-[1200px] mx-auto">\n${blocoEtapa5}\n              </div>\n              </div>\n\n`;
h = h.replace(FECHA_C4, SUBST_NOVO);

fs.writeFileSync(MODAL, h, 'utf-8');
console.log('OK: etapa5 movida para fora do <=4');
