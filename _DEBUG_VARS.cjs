const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const ESTOQUE = path.join(ROOT, 'src', 'app', 'pages', 'EstoqueCentral.tsx');
const estoque = fs.readFileSync(ESTOQUE, 'utf-8');

// 1) Lista de variáveis SUSPEITAS que deveriam existir mas o scanner disse que não
const SUSPEITOS = ['Tooltip','TooltipContent','TooltipTrigger','calcularTotalItemConsolidado','calcularTotalPorApresentacao','canManageStock','emitenteAtual','errosManual','etapaModalAdicionarProduto','formManual','labelApresentacao','mostrarFormManual','normalizarUnidadeConteudo','obterEstadoClassificacaoGrupo','pedidoRecebimentoSelecionadoId','produtos','produtosLeitura','registro','setErrosManual','setEtapaModalAdicionarProduto','setFormManual','setModal','setMostrarFormManual','setPedidoRecebimentoSelecionadoId','setProdutosLeitura','type'];

// 2) Procurar cada suspeito no arquivo e reportar a linha
for (const v of SUSPEITOS) {
  // Padrões de declaração nível-1 esperados
  const patterns = [
    // a) useState / useRef / etc
    new RegExp(`\\bconst\\s+\\[?\\s*\\b${v}\\b[^\\]]*\\]?\\s*=\\s*use`, 'm'),
    // b) let/const normal
    new RegExp(`\\b(?:const|let|var)\\s+\\b${v}\\b\\s*=`, 'm'),
    // c) function
    new RegExp(`\\bfunction\\s+\\b${v}\\b\\s*\\(`, 'm'),
    // d) import named
    new RegExp(`\\bimport\\s*\\{[^}]*\\b${v}\\b[^}]*\\}\\s*from`, 'm'),
    // e) import default
    new RegExp(`\\bimport\\s+\\b${v}\\b\\s+from`, 'm'),
  ];
  let found = null;
  for (let pi = 0; pi < patterns.length; pi++) {
    const m = estoque.match(patterns[pi]);
    if (m) {
      // achar numero da linha
      const idx = m.index;
      const sub = estoque.substring(0, idx);
      const ln = sub.split('\n').length;
      found = { tipo: ['useState/useHook','const/let/var','function','import named','import default'][pi], ln };
      break;
    }
  }
  console.log(`${v.padEnd(40)} -> ${found ? `OK (${found.tipo} L${found.ln})` : '??? NÃO ENCONTRADO'}`);
}
