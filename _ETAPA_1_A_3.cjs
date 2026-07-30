const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const MODAL = path.join(ROOT, 'src', 'app', 'pages', 'ModalAdicionarEntrada.tsx');
let html = fs.readFileSync(MODAL, 'utf-8');

// ======= 1) NULL SAFETY Etapa 4 =======
html = html.replace(
  /\{conferenciaPedidoSelecionado\.itensConferidos\.map\(/g,
  '{(conferenciaPedidoSelecionado?.itensConferidos ?? []).map('
);
// e quaisquer outras props dele abaixo (ex: itensFaltantes no começo do arquivo — ja tratamos no .map de itensConferidos mas garantir todas referencias):
html = html.replace(
  /conferenciaPedidoSelecionado\.itensFaltantes\.map\(/g,
  '(conferenciaPedidoSelecionado?.itensFaltantes ?? []).map('
);

// ======= 2) REMOVER CHAVE DE ACESSO DA NF-e (Etapa 2) =======
// Procurar bloco: <div> Buscar por chave de acesso ... (L427-L461)
const START_2 = html.indexOf('<h4 className="text-sm font-semibold text-gray-900">Buscar por chave de acesso</h4>');
if (START_2 !== -1) {
  // Voltar para o div pai (o div que engloba "Buscar por chave de acesso" é o <div className="rounded-2xl border border-[#E5E8F0] bg-white p-4 sm:p-5 flex flex-col gap-3">)
  // Vamos encontrar o começo deste div
  let s2 = START_2;
  let depth2 = 0;
  let divStart = -1;
  for (let i = s2; i >= 0; i--) {
    const c = html[i];
    if (c === '>' && i > 4 && html.substring(i - 3, i + 1).endsWith('<div')) {
      // contar até achar primeiro <div sem fecha antes (mais proximo para cima)
    }
  }
  // Simples: encontrar o <div className="rounded-2xl border border-[#E5E8F0] bg-white p-4 sm:p-5 flex flex-col gap-3">
  const tagOpen = '<div className="rounded-2xl border border-[#E5E8F0] bg-white p-4 sm:p-5 flex flex-col gap-3">';
  const idxDiv = html.lastIndexOf(tagOpen, START_2);
  // Encontrar fecha desta div (nested)
  let d3 = 0, f = idxDiv, start = -1, end = -1;
  while (f < html.length) {
    if (html.substring(f, f + 4) === '<div') { d3++; if (start === -1) start = f; }
    else if (html.substring(f, f + 5) === '</div') { d3--; if (d3 === 0) { end = f + 6; break; } }
    f++;
  }
  // Agora precisamos remover apenas o CONTEÚDO DO BLOCO DE CHAVE DE ACESSO, mas o header do card "Buscar por chave..." e o campo e botão.
  // Estratégia simples: substituir o texto do card "Buscar por chave" por apenas os dois botões existentes (Abrir Constitutende e ?), sem input
  // Pela leitura: o card L426-L462 contem: h4 + p + div (flex input+botao buscar) + div (flex com 2 botoes constituende e ?)
  // Queremos: REMOVER a parte do "Buscar por chave de acesso" (header + input + botão buscar). Manter só "Abrir Constitutende" e o outro? Ou remover card TUDO?
  // Usuario: "Remover o campo Chave de acesso da NF-e, pois essa informação já é exibida em um logo". Vamos remover o CARD INTEIRO, já que só existia p/ chave de acesso
  if (idxDiv !== -1 && start !== -1 && end !== -1) {
    html = html.substring(0, start) + html.substring(end);
  }
}

// ======= 3) REMOVER AÇÕES RÁPIDAS (seção sidebar) =======
const SEC_START = html.indexOf('<h3 className="text-sm font-semibold text-gray-900">Ações Rápidas</h3>');
if (SEC_START !== -1) {
  // Encontrar o <section> pai. Voltar até encontrar <section
  let secStart = html.lastIndexOf('<section', SEC_START);
  // Encontrar fecha </section> depois
  let secEndSearch = html.indexOf('</section>', SEC_START);
  if (secStart !== -1 && secEndSearch !== -1) {
    html = html.substring(0, secStart) + html.substring(secEndSearch + '</section>'.length);
  }
}

// ======= 4), 5), 7), 8) ======= MESCLAR TABELAS =======
// Tabela 1: Etapa 3, "3. Itens Importados do XML" (L476-L628)
// Substituir o CARD INTEIRO Etapa 3 (Itens Importados) pela MESCLA com "Produtos Adicionados" do bloco (L1205-L1522), criando TABELA ÚNICA com as colunas mais completas da tabela 2 (Classif, Grupo, Qtd, Qtd. por Apres., Unid. por Apres., Total, Lote, Validade, Ações), adicionando Origem (XML/Manual) e removendo botões Exportar e Recolher (trocar por estado recolhido/expandido via useState local)
// Também: mesclar o "Adicionar Manualmente" (L734-L1201) ANTES da tabela unificada (etapa 3), pois ele faz parte do fluxo de adicionar produtos

// 4a) Encontrar ETAPA 3 (Itens Importados) - começo e fechamento do card
const ET3_HEADING = '<h3 className="text-sm font-semibold text-gray-900">\n                                  3. Itens Importados do XML\n                                </h3>';
let et3start = html.indexOf(ET3_HEADING);
if (et3start === -1) et3start = html.indexOf('3. Itens Importados do XML');
// Retroceder para o <div className="rounded-2xl border border-[#E5E8F0] bg-white"> que contém o heading
let et3cardStart = html.lastIndexOf('<div className="rounded-2xl border border-[#E5E8F0] bg-white">', et3start);
// Encontrar fecha div correspondente (nested): este card termina antes de: etapaModalAdicionarProduto === 4 (L631)
let et3_after = html.indexOf('{etapaModalAdicionarProduto === 4', et3start);
// Contar divs aninhadas do et3cardStart até et3_after para encontrar o fecha exato
let depth3 = 0, idx = et3cardStart;
while (idx < et3_after && idx < html.length) {
  if (html.substring(idx, idx + 4) === '<div') depth3++;
  else if (html.substring(idx, idx + 5) === '</div') { depth3--; if (depth3 === 0) break; }
  idx++;
}
const et3cardEnd = idx + 6; // incluir </div>

// 4b) Encontrar o bloco PRODUTOS ADICIONADOS (L1205-L1522): começa com {produtosLeitura.length > 0 && (<div className="space-y-3"> ... heading Produtos Adicionados ... tabela ... </div>)}
// e também o bloco ADICIONAR MANUALMENTE (aprox. L737-L1202)
// Como os dois estão ENVOLVIDOS por `{(etapa===3||etapa===4) && (<div>...ADD MANUAL...PROD ADICIONADOS...</div>)}` — 
// Vamos encontrar esse wrap
let wrap34Start = html.indexOf('{(etapaModalAdicionarProduto === 3 || etapaModalAdicionarProduto === 4) && (');
let w34s = wrap34Start;
// Encontrar o fecha deste bloco (primeiro abre parenteses do &&, até fecha match + fecha JSX + fecha chave)
// Simples: pegar até o produto adicionados fecha
let prodAdicEnd = html.indexOf('{produtosLeitura.length > 0 && (', wrap34Start);
// O bloco termina no })} do wrap, é o fecha do Produtos Adicionados + fecha do space-y-3 + fecha do }) do wrap (L1522-1524):
let prodAdicIdx = html.lastIndexOf('</table>\n                            </div>\n                          </div>\n                        </div>\n                      )}', et3_after);
// Mais robusto: achar o fecha do })} que vem APÓS Produtos Adicionados heading
let ph = html.indexOf('<h3 className="text-sm font-semibold text-gray-700">Produtos Adicionados</h3>');
// Vamos para frente até encontrar o fecha }) do wrap. Contanto de forma simples:
let e = ph;
let bdep = 0;
while (e < html.length) {
  const ch = html[e];
  const nch = html[e+1] || '';
  if (ch === '{') bdep++;
  if (ch === '}') bdep--;
  // Quando bdep ficar negativo o suficiente (fechar  }) do wrap):
  // Parar quando encontramos o bloco === fechamento e voltamos ao começo do documento
  if (html.substring(e, e + 3) === '})}' && bdep < -2) { e += 3; break; }
  e++;
}
const wrap34End = e;

// Agora, montar:
// 1) Substituir o CARD DA ETAPA 3 pelo CONTEÚDO DO WRAP (Adicionar Manualmente + Nova Tabela Unificada com recolher/expandir SEM exportar)
// Estrutura do novo bloco da etapa 3:
// <div class="rounded-2xl border bg-white"> (Header novo, tabela UNIFICADA com Estado Recolher State que funciona usando uma const local, já que @ts-nocheck)
// Remover card de total itens duplicado da etapa 3 (já virá da tabela) e o Resumo do antigo Produtos Adicionados (Total consolidado / Validação) será mantido mas colocado no topo
// E também remover o duplicado de cabeçalho antigo

const NEW_ETAPA_3 = `                    {etapaModalAdicionarProduto === 3 && (
                        <div className="space-y-4">
                          {/* Adicionar Manualmente */}
                          <div className="rounded-2xl border border-green-200 bg-green-50 p-4 sm:p-5 space-y-4">
                            <div className="flex items-center justify-between gap-3">
                              <div>
                                <h3 className="text-sm font-semibold text-gray-900">Adicionar Manualmente</h3>
                                <p className="mt-1 text-xs text-gray-500">
                                  Use quando o recebimento vier por recibo ou sem XML.
                                </p>
                              </div>
                              <button
                                onClick={() => setMostrarFormManual(!mostrarFormManual)}
                                className="flex items-center gap-2 px-3 py-1.5 bg-white border border-green-200 rounded-lg text-xs font-medium text-green-700 hover:bg-green-100 transition"
                              >
                                {mostrarFormManual ? (
                                  <>
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
                                    </svg>
                                    Fechar
                                  </>
                                ) : (
                                  <>
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                                    </svg>
                                    Abrir Formulário
                                  </>
                                )}
                              </button>
                            </div>
`;
// Vamos injetar a continuação: o conteúdo do Adicionar Manualmente + a TABELA UNIFICADA (com botão recolher/expandir STATELESS sem o bug — uso de variavel local dentro do componente)
// Continuação: incluir o mostrarFormManual (formulário) e depois a tabela unificada. Para isso, precisamos PEGAR o conteudo do antigo mostrarFormManual (do wrap 3||4)
// Pegar do wrap34Start até ph (Produtos Adicionados heading) — isso é o Adicionar Manualmente + kpis
const ADD_MANUAL_START = html.indexOf('{mostrarFormManual ? (', wrap34Start);
const ADD_MANUAL_END = html.indexOf('\n                      ) : (\n                          <div className="rounded-xl border border-dashed border-green-300 bg-[#FFFFFFCC] px-4 py-6 text-sm text-gray-600">\n                            Abra este bloco quando precisar incluir item manual, lote ou validade sem depender do XML.\n                          </div>\n                        )}', ADD_MANUAL_START);
let addManualBlock = '';
if (ADD_MANUAL_START !== -1 && ADD_MANUAL_END !== -1) {
  const tmpEnd = ADD_MANUAL_END + ('\n                      ) : (\n                          <div className="rounded-xl border border-dashed border-green-300 bg-[#FFFFFFCC] px-4 py-6 text-sm text-gray-600">\n                            Abra este bloco quando precisar incluir item manual, lote ou validade sem depender do XML.\n                          </div>\n                        )}').length;
  addManualBlock = html.substring(ADD_MANUAL_START, tmpEnd);
}

// Bloco kpis (Total consolidado + Validação movimento + Grupo sem Classificação) — extrair
let kpiBlock = '';
const KPI_START = html.indexOf('<div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">', ph);
const KPI_END_FIND = '</div>\n                          {itensComGrupoSemClassificacao.length > 0 ? (';
if (KPI_START !== -1 && KPI_END_FIND !== -1) {
  const afterGrp = html.indexOf('</div>\n                          </div>', KPI_END_FIND);
  kpiBlock = html.substring(KPI_START, afterGrp + '</div>\n                          </div>'.length);
}

// Agora, construir a TABELA UNIFICADA com base na TABELA 2 (Produtos Adicionados) que é a mais completa, e só trocar o header para "3. Produtos da Entrada"
// Adicionar botão recolher/expandir funcional (usei um state LOCAL usando useState do React, mas como já temos um destructuring de props, vamos usar uma variável wrapper via useState declarada no início. Simples: usar useState inline declarado no topo do return da etapa 3 — não, melhor declarar no topo do componente. Já que é @ts-nocheck, vamos adicionar no topo do componente um useState novo tabelaRecolhida, depois um setter. Simples:

// ===== PASSO EXTRA: Adicionar novo useState (tabelaRecolhida, setTabelaRecolhida) no topo do componente depois das funções utilitárias =====
const HOOK_INSERT = '\n  const [tabelaRecolhida, setTabelaRecolhida] = React.useState(false);\n';
const AFTER_UTILS = html.indexOf('function abrirProdutoDetalhe(prod) {\n  try { console.log(\'[DEBUG] abrirProdutoDetalhe (placeholder):\', prod && (prod.id || prod.codigo || prod.nome || prod)); } catch (e) {}\n  }\n  return (');
if (AFTER_UTILS !== -1) {
  html = html.substring(0, AFTER_UTILS) + HOOK_INSERT + '\n  return (' + html.substring(AFTER_UTILS + 'return ('.length + 2); // +2 pular espacos
  // Re-calc AFTER_UTILS
}

// Refazer indices apos modificacao (recarregar variaveis de referencia)
fs.writeFileSync(MODAL, html, 'utf-8');
