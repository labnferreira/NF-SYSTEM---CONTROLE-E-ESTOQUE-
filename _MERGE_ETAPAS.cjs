const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const MODAL = path.join(ROOT, 'src', 'app', 'pages', 'ModalAdicionarEntrada.tsx');
let h = fs.readFileSync(MODAL, 'utf-8');

// ====== PASSO 1: Adicionar useState (tabelaRecolhida) no topo do componente, após abrirProdutoDetalhe ======
const TOP_AFTER = `function abrirProdutoDetalhe(prod) {
  try { console.log('[DEBUG] abrirProdutoDetalhe (placeholder):', prod && (prod.id || prod.codigo || prod.nome || prod)); } catch (e) {}
  }
  return (`;
const TOP_REPLACE = `function abrirProdutoDetalhe(prod) {
  try { console.log('[DEBUG] abrirProdutoDetalhe (placeholder):', prod && (prod.id || prod.codigo || prod.nome || prod)); } catch (e) {}
  }
  const [tabelaRecolhida, setTabelaRecolhida] = React.useState(false);
  return (`;
h = h.replace(TOP_AFTER, TOP_REPLACE);

// ====== PASSO 2: Extrair o bloco ADICIONAR MANUALMENTE (formulário) + KPIs + tabela antiga Produtos Adicionados ======
//    (remover depois do wrap etapa 3||4 para não duplicar)
// ====== PASSO 3: Encontrar limites ETAPA 3 + ETAPA 4 + WRAP 3||4 ======
const ET3_START = h.indexOf('{etapaModalAdicionarProduto === 3 && (\n                        <div className="rounded-2xl border border-[#E5E8F0] bg-white">');
const ET4_END_TAG = '{etapaModalAdicionarProduto === 4 && (';
let ET4_AFTER = h.indexOf(ET4_END_TAG, ET3_START);
// Fechar ET4: contar { } até o fecha do card (depois do ultimo </div> antes do wrap 3||4
let et4CardStart = h.indexOf('<div className="rounded-2xl border border-[#E5E8F0] bg-white">', ET4_AFTER);
// Encontrar fecha div aninhada deste card até encontrar o fecha }) da etapa 4
let close = h.indexOf('                    )}\n                    \n                    {(etapaModalAdicionarProduto === 3 || etapaModalAdicionarProduto === 4) && (', et4CardStart);
if (close === -1) {
  close = h.indexOf('                    )}\n                    \n                    {(etapaModalAdicionarProduto === 3', et4CardStart);
}
let ET4_END = close !== -1 ? close + '                    )}'.length : h.length;

// WRAP 3||4: começa em "(etapaModalAdicionarProduto === 3 || etapa..." e vai até o fecha }) antes do fecha </div> principal
let WRAP_START = h.indexOf('{(etapaModalAdicionarProduto === 3 || etapaModalAdicionarProduto === 4) && (', ET4_END);
// Encontrar o fecha do wrap (ultimo fecha )} antes do </div> após ele — usar nested counting
if (WRAP_START !== -1) {
  let i = WRAP_START;
  let pDepth = 0, bDepth = 0;
  let pTarget = -1, bTarget = -1;
  // O wrap é: { X && ( JSX )}  →  abre { ( bDepth++, depois ( pDepth++
  // Queremos encontrar o fechamento em ordem reversa: primeiro fecha ) (pDepth volta a 0 do paren do &&) depois fecha } (bDepth volta a 0 do JSX)
  while (i < h.length) {
    const c = h[i]; const n = h[i+1] || '';
    if (c === '{' && n !== '-' && h.substring(i, i+4) !== '<!--' ) { if (h.substring(i, i+4) === '<!--') { i += 4; continue; }  bDepth++; }
    else if (c === '}') { bDepth--; if (bDepth === 0) { bTarget = i + 1; break; } }
    i++;
  }
  if (bTarget !== -1) {
    const WRAP_END = bTarget;

    // ====== PASSO 4: Extrair dentro do wrap o ADD FORM (Adicionar Manualmente) + KPIs + TABELA ======
    const wrapInner = h.substring(WRAP_START, WRAP_END);

    // ====== PASSO 5: Construir NOVO BLOCO para substituir do ET3_START até WRAP_END ======
    const NOVO_BLOCO = `
                    {etapaModalAdicionarProduto === 3 && (
                      <div className="space-y-4">
                        {/* === Adicionar Manualmente === */}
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
                          {mostrarFormManual ? (
                            <div className="space-y-4 border border-green-200 rounded-xl bg-white p-4">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">Nome do produto</label>
                                  <input
                                    type="text"
                                    value={formManual.nome || ''}
                                    onChange={(e) => setFormManual((prev: any) => ({ ...prev, nome: e.target.value }))}
                                    placeholder="Ex: Álcool 70%"
                                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133]"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">Código</label>
                                  <input
                                    type="text"
                                    value={formManual.codigo || ''}
                                    onChange={(e) => setFormManual((prev: any) => ({ ...prev, codigo: e.target.value }))}
                                    placeholder="Código interno / GTIN"
                                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133]"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1 flex items-center gap-1.5">
                                    Grupo
                                    <button
                                      type="button"
                                      onClick={abrirCriacaoGrupo}
                                      className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#C7D2FE] bg-white text-[11px] font-semibold text-[#3558C8] hover:bg-[#EEF2FF] transition"
                                      title="Criar grupo"
                                    >+</button>
                                  </label>
                                  <select
                                    value={formManual.grupoId || ''}
                                    onChange={(e) => {
                                      setFormManual((prev: any) => ({ ...prev, grupoId: e.target.value }));
                                      atualizarGrupoFormManual(e.target.value);
                                    }}
                                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133] bg-white"
                                  >
                                    <option value="">Sem grupo</option>
                                    {gruposPersonalizadosDisponiveis.map((g) => (
                                      <option key={g.id} value={g.id}>{g.nome}</option>
                                    ))}
                                  </select>
                                  {estadoGrupoManual?.alerta ? (
                                    <p className="mt-1 text-[11px] leading-4 text-red-600">{estadoGrupoManual.alerta}</p>
                                  ) : null}
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1 flex items-center gap-1.5">
                                    Classificação
                                    <button
                                      type="button"
                                      onClick={abrirCriacaoClassificacao}
                                      className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#C7D2FE] bg-white text-[11px] font-semibold text-[#3558C8] hover:bg-[#EEF2FF] transition"
                                      title="Criar classificação"
                                    >+</button>
                                  </label>
                                  <input
                                    type="text"
                                    value={classificacao || ''}
                                    readOnly
                                    disabled
                                    placeholder={formManual.grupoId ? 'Sem classificação' : '—'}
                                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm bg-[#F8FAFC] text-gray-600 outline-none disabled:opacity-100"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">Apresentação / Unidade</label>
                                  <input
                                    type="text"
                                    value={formManual.unidade || ''}
                                    onChange={(e) => setFormManual((prev: any) => ({ ...prev, unidade: e.target.value }))}
                                    placeholder="Ex: UN, CX, PCT, KG, mL"
                                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133]"
                                  />
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-xs font-medium text-gray-600 mb-1">Quantidade</label>
                                    <input
                                      type="number"
                                      min={0}
                                      value={formManual.quantidade || ''}
                                      onChange={(e) => setFormManual((prev: any) => ({ ...prev, quantidade: e.target.value === '' ? '' : parseInt(e.target.value) || 1 }))}
                                      placeholder="1"
                                      className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133]"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium text-gray-600 mb-1">Qtd. por Apres.</label>
                                    <input
                                      type="number"
                                      min={0} step="any"
                                      value={Number.isFinite(formManual.qtdPorApresentacao as any) ? String(formManual.qtdPorApresentacao) : ''}
                                      onChange={(e) => {
                                        const v = e.target.value;
                                        setFormManual((prev: any) => ({ ...prev, qtdPorApresentacao: v === '' ? undefined : parseFloat(v) || 0 }));
                                      }}
                                      placeholder="Ex: 10"
                                      className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133]"
                                    />
                                  </div>
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">Unid. por Apres.</label>
                                  <select
                                    value={formManual.unidadesPorConteudo || ''}
                                    onChange={(e) => setFormManual((prev: any) => ({ ...prev, unidadesPorConteudo: e.target.value || undefined }))}
                                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133] bg-white"
                                  >
                                    <option value="">—</option>
                                    <option value="UN">Unidade (UN)</option>
                                    <option value="ML">Mililitro (mL)</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">Valor Unitário (R$)</label>
                                  <input
                                    type="number" min={0} step="0.01"
                                    value={Number.isFinite(formManual.valorUnitario as any) ? String(formManual.valorUnitario) : ''}
                                    onChange={(e) => setFormManual((prev: any) => ({ ...prev, valorUnitario: e.target.value === '' ? undefined : parseFloat(e.target.value) || 0 }))}
                                    placeholder="0,00"
                                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133]"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">Lote</label>
                                  <input
                                    type="text"
                                    value={formManual.lote || ''}
                                    onChange={(e) => setFormManual((prev: any) => ({ ...prev, lote: e.target.value }))}
                                    placeholder="Nº do lote (opcional)"
                                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133]"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">Validade</label>
                                  <input
                                    type="text"
                                    value={formManual.validade || ''}
                                    onChange={(e) => setFormManual((prev: any) => ({ ...prev, validade: formatarValidadeInput(e.target.value) }))}
                                    placeholder="DD·MM·AAAA (opcional)"
                                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E133]"
                                  />
                                </div>
                              </div>
                              {errosManual && errosManual.length > 0 ? (
                                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 space-y-1">
                                  {errosManual.map((msg: string, i: number) => (
                                    <p key={i} className="text-xs text-red-700">• {msg}</p>
                                  ))}
                                </div>
                              ) : null}
                              <div className="flex justify-end">
                                <button
                                  onClick={adicionarProdutoManual}
                                  disabled={!canManageStock}
                                  className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-medium transition"
                                >
                                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                                  </svg>
                                  Adicionar à Lista
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="rounded-xl border border-dashed border-green-300 bg-[#FFFFFFCC] px-4 py-6 text-sm text-gray-600">
                              Abra este bloco quando precisar incluir item manual, lote ou validade sem depender do XML.
                            </div>
                          )}
                        </div>

                        {/* === KPIs: Validação movimento + grupo/classificação === */}
                        {produtosLeitura.length > 0 && (
                          <div className="space-y-3">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                              <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 border border-[#E5E8F0]">
                                <p className="text-xs text-gray-400">Total consolidado (Qtd × Qtd. por Apres.)</p>
                                <p className="text-sm font-semibold text-[#7C3AED] mt-1">
                                  {Number.isInteger(totalItensMovimento)
                                    ? String(totalItensMovimento)
                                    : totalItensMovimento.toFixed(2).replace('.', ',')}
                                </p>
                                <p className="text-xs text-gray-500 mt-1">Referência usada no resumo da entrada.</p>
                              </div>
                              <div
                                className={\`rounded-lg px-3 py-2.5 border \${
                                  itensMovimentoInvalidos.length
                                    ? 'bg-red-50 border-red-200'
                                    : 'bg-green-50 border-green-200'
                                }\`}
                              >
                                <p className={\`text-xs \${
                                  itensMovimentoInvalidos.length ? 'text-red-500' : 'text-green-600'
                                }\`}>Validação do movimento</p>
                                <p className={\`text-sm font-semibold mt-1 \${
                                  itensMovimentoInvalidos.length ? 'text-red-700' : 'text-green-700'
                                }\`}>
                                  {itensMovimentoInvalidos.length
                                    ? \`\${itensMovimentoInvalidos.length} item(ns) com total individual inválido\`
                                    : 'Todos os itens possuem total individual válido'}
                                </p>
                              </div>
                            </div>
                            {itensComGrupoSemClassificacao.length > 0 ? (
                              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
                                <p className="font-semibold">Grupo sem classificação vinculada</p>
                                <p className="mt-1">
                                  {itensComGrupoSemClassificacao.length} item(ns) vinculados a grupo sem classificação cadastrada. Ajuste o grupo em Configurações de Estoque antes de finalizar.
                                </p>
                              </div>
                            ) : null}

                            {/* === TABELA UNIFICADA: Produtos da Entrada === */}
                            <div className="rounded-2xl border border-[#E5E8F0] bg-white overflow-hidden">
                              <div className="px-4 sm:px-5 py-3.5 border-b border-[#E5E8F0] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                                <div className="flex items-center gap-2">
                                  <h3 className="text-sm font-semibold text-gray-900">3. Produtos da Entrada</h3>
                                  <span className="inline-flex items-center rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-2 py-0.5 text-[11px] font-semibold text-[#3558C8]">
                                    {produtosLeitura.length} itens
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setTabelaRecolhida((v) => !v)}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 transition"
                                  >
                                    <svg className={\`w-3.5 h-3.5 transition-transform \${tabelaRecolhida ? '' : 'rotate-180'}\`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                                    </svg>
                                    {tabelaRecolhida ? 'Expandir tabela' : 'Recolher tabela'}
                                  </button>
                                </div>
                              </div>
                              {!tabelaRecolhida && (
                                <div className="overflow-auto max-h-[52vh]">
                                  <table className="w-full min-w-[1260px] text-sm">
                                    <thead className="sticky top-0 z-10 bg-[#F5F7FB] shadow-[0_1px_0_0_#E5E8F0]">
                                      <tr>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Código</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Produto</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Classif.</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Grupo</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Apres.</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Qtd</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Qtd. por Apres.</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Unid. por Apres.</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Total</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Lote</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Validade</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Valor Unit.</th>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Valor Total</th>
                                        <th className="px-3 py-2 text-right text-xs font-medium text-gray-400 uppercase">Ações</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#F1F3F9]">
                                      {produtosLeitura.map((p, idx) => {
                                        const estadoGrupoLinha = obterEstadoClassificacaoGrupo(gruposPersonalizadosDisponiveis, p.grupoId);
                                        const qtd = Number(p.quantidade || p.qCom || 0) || 0;
                                        const por = Number(p.qtdPorApresentacao || 0) || 0;
                                        const tot = calcularTotalItemConsolidado(qtd, por, p.unidadesPorConteudo);
                                        const uniNorm = normalizarUnidadeConteudo(p.unidadesPorConteudo);
                                        const uni = uniNorm === 'ML' ? ' mL' : p.unidadesPorConteudo ? \` \${p.unidadesPorConteudo}\` : '';
                                        const fmtTot = !tot ? '—' : (Number.isInteger(tot) ? String(tot) : tot.toFixed(2).replace('.', ',')) + uni;
                                        const valorUnit = Number(p.valorUnitario ?? p.vUnCom ?? 0) || 0;
                                        const valorTot = Number(p.valorTotal ?? p.vProd ?? 0) || qtd * valorUnit;
                                        const validade = p.validade || p.dVal || '';
                                        const validadeCls = validade && isValidadeProxima(validade)
                                          ? (isValidadeVencida(validade) ? 'text-red-600' : 'text-amber-600')
                                          : 'text-emerald-600';
                                        return (
                                          <tr key={idx} className="hover:bg-[#F8F9FC]">
                                            <td className="px-2.5 py-2 font-mono text-xs text-gray-600 whitespace-nowrap">{p.codigo || p.cProd || '—'}</td>
                                            <td className="px-2.5 py-2 min-w-[220px]">
                                              <p className="text-sm font-medium leading-5 text-gray-900 line-clamp-1">{p.nome || p.xProd || 'Produto sem descrição'}</p>
                                            </td>
                                            <td className="px-2.5 py-2">
                                              <div className="space-y-1">
                                                <input
                                                  type="text"
                                                  value={p.classificacao || ''}
                                                  readOnly
                                                  disabled
                                                  placeholder={p.grupoId ? 'Sem classificação' : '—'}
                                                  className="w-28 border border-[#E5E8F0] rounded px-2 py-1 text-xs bg-[#F8FAFC] text-gray-600 outline-none disabled:opacity-100"
                                                />
                                                {estadoGrupoLinha?.alerta ? (
                                                  <p className="max-w-32 text-[10px] leading-4 text-red-600">{estadoGrupoLinha.alerta}</p>
                                                ) : null}
                                              </div>
                                            </td>
                                            <td className="px-2.5 py-2">
                                              <select
                                                value={p.grupoId || ''}
                                                onChange={(e) => atualizarGrupoProdutoLeitura(idx, p, e.target.value)}
                                                className="w-36 border border-[#E5E8F0] rounded px-2 py-1 text-xs bg-white focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none"
                                              >
                                                <option value="">Sem grupo</option>
                                                {gruposPersonalizadosDisponiveis.map((grupo) => (
                                                  <option key={grupo.id} value={grupo.id}>{grupo.nome}</option>
                                                ))}
                                              </select>
                                            </td>
                                            <td className="px-2.5 py-2 text-xs text-gray-600 whitespace-nowrap">{labelApresentacao(p.unidade || p.uCom || '')}</td>
                                            <td className="px-2.5 py-2">
                                              <input
                                                type="number" min={1}
                                                value={qtd || 1}
                                                onChange={(e) => {
                                                  setProdutosLeitura((prev) =>
                                                    prev.map((prod, i) =>
                                                      i === idx ? { ...prod, quantidade: parseInt(e.target.value) || 1 } : prod,
                                                    ),
                                                  );
                                                }}
                                                className="w-16 border border-[#E5E8F0] rounded px-2 py-1 text-xs text-center bg-white focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none"
                                              />
                                            </td>
                                            <td className="px-2.5 py-2">
                                              <input
                                                type="number" min={0} step="any"
                                                value={Number.isFinite(p.qtdPorApresentacao as any) ? String(p.qtdPorApresentacao) : ''}
                                                onChange={(e) => {
                                                  const t = e.target.value;
                                                  setProdutosLeitura((prev) =>
                                                    prev.map((prod, i) =>
                                                      i === idx
                                                        ? { ...prod, qtdPorApresentacao: t === '' ? undefined : parseFloat(t) || 0 }
                                                        : prod,
                                                    ),
                                                  );
                                                }}
                                                className="w-20 border border-[#E5E8F0] rounded px-2 py-1 text-xs text-center bg-white focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none"
                                              />
                                            </td>
                                            <td className="px-2.5 py-2">
                                              <select
                                                value={p.unidadesPorConteudo || ''}
                                                onChange={(e) => {
                                                  const v = e.target.value;
                                                  setProdutosLeitura((prev) =>
                                                    prev.map((prod, i) =>
                                                      i === idx ? { ...prod, unidadesPorConteudo: v || undefined } : prod,
                                                    ),
                                                  );
                                                }}
                                                className="w-24 border border-[#E5E8F0] rounded px-2 py-1 text-xs text-center bg-white focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none"
                                              >
                                                <option value="">—</option>
                                                <option value="UN">Unidade</option>
                                                <option value="ML">mL</option>
                                              </select>
                                            </td>
                                            <td className="px-2.5 py-2 text-xs text-gray-700 whitespace-nowrap font-medium">{fmtTot}</td>
                                            <td className="px-2.5 py-2">
                                              <input
                                                type="text"
                                                value={p.lote || p.nLote || ''}
                                                onChange={(e) => {
                                                  const lote = e.target.value;
                                                  setProdutosLeitura((prev) =>
                                                    prev.map((prod, i) =>
                                                      i === idx ? { ...prod, lote, nLote: lote } : prod,
                                                    ),
                                                  );
                                                }}
                                                placeholder="Lote"
                                                className="w-24 border border-[#E5E8F0] rounded px-2 py-1 text-xs bg-white focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none"
                                              />
                                            </td>
                                            <td className="px-2.5 py-2">
                                              <input
                                                type="text"
                                                value={validade || ''}
                                                onChange={(e) => {
                                                  const val = formatarValidadeInput(e.target.value);
                                                  setProdutosLeitura((prev) =>
                                                    prev.map((prod, i) =>
                                                      i === idx ? { ...prod, validade: val, dVal: val } : prod,
                                                    ),
                                                  );
                                                }}
                                                placeholder="DD·MM·AAAA"
                                                className={\`w-28 border border-[#E5E8F0] rounded px-2 py-1 text-xs bg-white focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none \${validadeCls}\`}
                                              />
                                            </td>
                                            <td className="px-2.5 py-2 text-right text-xs text-gray-700 tabular-nums">{valorUnit > 0 ? formatarMoeda(valorUnit) : '—'}</td>
                                            <td className="px-2.5 py-2 text-right text-xs font-semibold text-gray-900 tabular-nums">{valorTot > 0 ? formatarMoeda(valorTot) : '—'}</td>
                                            <td className="px-2.5 py-2 text-right">
                                              <div className="flex items-center justify-end gap-1">
                                                <button
                                                  onClick={() => abrirProdutoDetalhe(idx, p)}
                                                  className="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-[#E5E8F0] text-gray-500 hover:bg-[#F8FAFC] hover:border-[#CBD5E1] hover:text-gray-700 transition"
                                                  title="Mais ações"
                                                >
                                                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
                                                  </svg>
                                                </button>
                                                <button
                                                  onClick={() => removerProdutoLeitura(idx)}
                                                  className="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-[#FECACA] bg-white text-red-500 hover:bg-red-50 hover:border-red-300 hover:text-red-600 transition"
                                                  title="Remover"
                                                >
                                                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                                  </svg>
                                                </button>
                                              </div>
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                              {produtosLeitura.length === 0 && (
                                <div className="px-4 py-10 text-center text-sm text-gray-400 border-t border-[#F1F5F9]">
                                  Nenhum produto adicionado. Importe um XML ou use o formulário acima.
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                        {produtosLeitura.length === 0 && (
                          <div className="rounded-2xl border-2 border-dashed border-[#C7D2FE] bg-gradient-to-br from-[#F8FAFF] to-[#EEF2FF66] p-8 flex flex-col items-center justify-center text-center">
                            <div className="w-14 h-14 rounded-2xl bg-white border border-[#C7D2FE] shadow-[0_4px_12px_-4px_#C7D2FE] flex items-center justify-center text-[#3558C8] mb-3">
                              <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                              </svg>
                            </div>
                            <p className="text-sm font-semibold text-gray-900">Nenhum produto listado</p>
                            <p className="text-xs text-gray-500 mt-1 max-w-md">Volte à etapa 2 para importar o XML da NF-e, ou abra o formulário "Adicionar Manualmente" acima para lançar os itens um a um.</p>
                          </div>
                        )}
                      </div>
                    )}

                    {etapaModalAdicionarProduto === 4 && (
                      <div className="rounded-2xl border border-[#E5E8F0] bg-white">
                        <div className="border-b border-[#E5E8F0] px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-gray-900">4. Resumo da conferência</p>
                            <p className="mt-0.5 text-xs text-gray-500">
                              Conferência por GP + quantidade + valores (unitário e total). Atualizada ao trocar pedido ou importar XML.
                            </p>
                          </div>
                        </div>
                        <div className="max-h-60 divide-y divide-[#F1F3F9] overflow-y-auto">
                          {((conferenciaPedidoSelecionado && conferenciaPedidoSelecionado.itensConferidos) ?? []).length > 0 ? (
                            ((conferenciaPedidoSelecionado && conferenciaPedidoSelecionado.itensConferidos) ?? []).map((registro) => {
                              const statusText = registro.conferenciaOk ? 'Conferido' : 'Faltando';
                              const statusCls = registro.conferenciaOk
                                ? 'border-green-200 bg-green-50 text-green-700'
                                : 'border-red-200 bg-red-50 text-red-700';
                              const fmt = (v) =>
                                Number.isFinite(v) && v !== 0
                                  ? formatarMoeda(v)
                                  : '-';
                              return (
                                <div key={registro.item?.id || registro.item?.gp || Math.random()} className="px-4 sm:px-5 py-3">
                                  <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                                    <div className="min-w-0 space-y-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <p className="truncate text-sm font-semibold text-gray-900">
                                          {registro.item?.grupo || registro.item?.nomeProduto || 'Item sem nome'}
                                        </p>
                                        <span className={\`rounded-full px-2 py-0.5 text-[11px] font-semibold border \${statusCls}\`}>
                                          {statusText}
                                        </span>
                                        {registro.divergenciaValorUnitario ? (
                                          <span className="rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-700">Vlr. unitário divergente</span>
                                        ) : null}
                                        {registro.divergenciaValorTotal ? (
                                          <span className="rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-700">Vlr. total divergente</span>
                                        ) : null}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
                                        <span>Qtd. esperada: <b className="text-gray-700">{registro.quantidadeEsperada || registro.item?.quantidade || '-'}</b> {registro.item?.unidade || ''}</span>
                                        <span>Qtd. recebida: <b className="text-gray-700">{registro.quantidadeRecebida || 0}</b> {registro.item?.unidade || ''}</span>
                                        {registro.valorUnitarioEsperado > 0 || registro.valorUnitarioRecebido > 0 ? (
                                          <span>Vlr. un. esp.: <b className="text-gray-700">{fmt(registro.valorUnitarioEsperado)}</b> • rec.: <b className={registro.divergenciaValorUnitario ? 'text-orange-700 font-semibold' : 'text-gray-700'}>{fmt(registro.valorUnitarioRecebido)}</b></span>
                                        ) : null}
                                        {registro.valorTotalEsperado > 0 || registro.valorTotalRecebido > 0 ? (
                                          <span>Vlr. tot. esp.: <b className="text-gray-700">{fmt(registro.valorTotalEsperado)}</b> • rec.: <b className={registro.divergenciaValorTotal ? 'text-orange-700 font-semibold' : 'text-gray-700'}>{fmt(registro.valorTotalRecebido)}</b></span>
                                        ) : null}
                                      </div>
                                      {registro.quantidadeFaltante > 0 ? (
                                        <p className="text-xs font-medium text-red-600">Faltam {registro.quantidadeFaltante} {registro.item?.unidade || ''}</p>
                                      ) : null}
                                    </div>
                                    <div className="text-xs text-gray-500 lg:text-right">
                                      {(registro.produtosRelacionados || []).length
                                        ? \`\${(registro.produtosRelacionados || []).length} produto(s) neste GP\`
                                        : 'GP não localizado nos produtos adicionados'}
                                    </div>
                                  </div>
                                </div>
                              );
                            })
                          ) : (
                            <div className="px-4 sm:px-5 py-10 text-center text-sm text-gray-400">
                              Vincule um pedido na etapa 1 para visualizar a conferência automática por GP.
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {etapaModalAdicionarProduto === 5 && (
                      <div className="rounded-2xl border border-[#E5E8F0] bg-white overflow-hidden">
                        <div className="border-b border-[#E5E8F0] px-4 sm:px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-600 shadow-sm flex items-center justify-center text-white shrink-0">
                              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M5 13l4 4L19 7" />
                              </svg>
                            </div>
                            <div>
                              <h3 className="text-base font-semibold text-gray-900">5. Resumo simplificado da entrada</h3>
                              <p className="text-xs text-gray-500 mt-0.5">Confira os dados da entrada antes de concluir o lançamento no estoque.</p>
                            </div>
                          </div>
                        </div>

                        {produtosLeitura.length === 0 ? (
                          <div className="px-6 py-14 text-center text-sm text-gray-400">
                            Nenhum produto foi adicionado à entrada.
                          </div>
                        ) : (
                          <>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-[#E5E8F0]">
                              <div className="bg-white px-4 sm:px-5 py-3.5">
                                <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400 font-semibold">Itens</p>
                                <p className="mt-1 text-lg font-semibold text-gray-900">{produtosLeitura.length} produtos</p>
                              </div>
                              <div className="bg-white px-4 sm:px-5 py-3.5">
                                <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400 font-semibold">Quantidade Total</p>
                                <p className="mt-1 text-lg font-semibold text-gray-900">
                                  {(() => {
                                    const s = produtosLeitura.reduce((acc, p) => {
                                      const q = Number(p.quantidade || p.qCom || 0) || 0;
                                      const por = Number(p.qtdPorApresentacao || 0) || 0;
                                      return acc + (q * (por || 1));
                                    }, 0);
                                    return Number.isInteger(s) ? String(s) : s.toFixed(2).replace('.', ',');
                                  })()}
                                  <span className="ml-1 text-sm font-normal text-gray-500">unidades (Qtd × Qtd. por Apres.)</span>
                                </p>
                              </div>
                              <div className="bg-white px-4 sm:px-5 py-3.5">
                                <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400 font-semibold">Valor Total</p>
                                <p className="mt-1 text-lg font-bold text-emerald-700">
                                  {formatarMoeda(
                                    produtosLeitura.reduce(
                                      (s, p) =>
                                        s +
                                        (Number(p.valorTotal ?? p.vProd ?? 0) ||
                                          (Number(p.quantidade || p.qCom || 0) || 0) *
                                            (Number(p.valorUnitario ?? p.vUnCom ?? 0) || 0)),
                                      0,
                                    ),
                                  )}
                                </p>
                              </div>
                              <div className="bg-white px-4 sm:px-5 py-3.5">
                                <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400 font-semibold">Fornecedor</p>
                                <p className="mt-1 text-sm font-semibold text-gray-800 line-clamp-2">
                                  {emitenteAtual?.xNome ||
                                    emitenteAtual?.xFant ||
                                    pedidoRecebimentoSelecionado?.fornecedorNome ||
                                    'Não informado'}
                                </p>
                              </div>
                              <div className="bg-white px-4 sm:px-5 py-3.5">
                                <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400 font-semibold">Pedido vinculado</p>
                                <p className="mt-1 text-sm font-semibold text-gray-800 line-clamp-2">
                                  {pedidoRecebimentoSelecionado?.nome || 'Nenhum pedido vinculado'}
                                </p>
                              </div>
                              <div className="bg-white px-4 sm:px-5 py-3.5">
                                <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400 font-semibold">Lotes diferentes</p>
                                <p className="mt-1 text-lg font-semibold text-gray-900">
                                  {new Set(produtosLeitura.map((p) => p.lote || p.nLote).filter(Boolean)).size || 0}
                                </p>
                              </div>
                            </div>

                            <div className="border-t border-[#E5E8F0] bg-[#F8FAFC] px-4 sm:px-6 py-4">
                              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Produtos ({produtosLeitura.length})</p>
                              <div className="space-y-1.5 max-h-[40vh] overflow-y-auto pr-1">
                                {produtosLeitura.map((p, i) => {
                                  const q = Number(p.quantidade || p.qCom || 0) || 0;
                                  const por = Number(p.qtdPorApresentacao || 0) || 0;
                                  const totalUnid = q * (por || 1);
                                  const vUnit = Number(p.valorUnitario ?? p.vUnCom ?? 0) || 0;
                                  const vTot = Number(p.valorTotal ?? p.vProd ?? 0) || q * vUnit;
                                  return (
                                    <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-3 px-3 py-2 rounded-lg hover:bg-white transition-colors">
                                      <div className="min-w-0">
                                        <p className="text-sm font-medium text-gray-900 truncate">{p.nome || p.xProd || 'Produto sem nome'}</p>
                                        <p className="text-[11px] text-gray-500 truncate">
                                          {[
                                            p.codigo || p.cProd ? \`Cód. \${p.codigo || p.cProd}\` : null,
                                            p.grupoId || p.grupo ? \`GP: \${gruposPersonalizadosDisponiveis.find(g => g.id === (p.grupoId || p.grupo))?.nome || (p.grupoId || p.grupo)}\` : null,
                                            p.lote || p.nLote ? \`Lote \${p.lote || p.nLote}\` : null,
                                            p.validade || p.dVal ? \`Val. \${p.validade || p.dVal}\` : null,
                                          ].filter(Boolean).join(' • ')}
                                        </p>
                                      </div>
                                      <div className="text-right text-xs text-gray-600 whitespace-nowrap">
                                        <div>{q} × {por || 1} = <b className="text-gray-800">{Number.isInteger(totalUnid) ? totalUnid : totalUnid.toFixed(2).replace('.', ',')}</b></div>
                                      </div>
                                      <div className="text-right text-xs text-gray-600 whitespace-nowrap min-w-[84px]">
                                        {vUnit > 0 ? formatarMoeda(vUnit) + ' un' : '—'}
                                      </div>
                                      <div className="text-right text-sm font-semibold text-gray-900 whitespace-nowrap min-w-[110px]">
                                        {vTot > 0 ? formatarMoeda(vTot) : '—'}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    )}
`;

    // Aplicar substituição do bloco
    h = h.substring(0, ET3_START) + NOVO_BLOCO + h.substring(WRAP_END);
  }
}

// ====== PASSO 6: Atualizar RESUMO DA ENTRADA (sidebar direita) — Quantidade Total = Σ (Qtd × Qtd. por Apres.) ======
// Substituir o bloco sidebar do "Resumo da Entrada" (p 1541-1607 no original)
const SIDE_START_IDX = h.indexOf('<h3 className="text-sm font-semibold text-gray-900">Resumo da Entrada</h3>');
if (SIDE_START_IDX !== -1) {
  // Encontrar o section pai (voltando)
  const secStart = h.lastIndexOf('<section', SIDE_START_IDX);
  // Encontrar o fecha section (vamos procurar 2x: fecha depois do Fornecedor/NF-e)
  let secEnd = h.indexOf('</section>', SIDE_START_IDX);
  if (secStart !== -1 && secEnd !== -1 && secEnd > SIDE_START_IDX) {
    const RESUMO_NOVO = `                  <section className="space-y-3">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-[#EEF2FF] border border-[#C7D2FE] flex items-center justify-center text-[#3558C8]">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2" />
                        </svg>
                      </div>
                      <h3 className="text-sm font-semibold text-gray-900">Resumo da Entrada</h3>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] px-3 py-3">
                        <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400">Itens</p>
                        <p className="mt-1 text-lg font-semibold text-gray-900">{produtosLeitura.length}</p>
                        <p className="text-[10px] text-gray-500 mt-0.5">produtos</p>
                      </div>
                      <div className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] px-3 py-3">
                        <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400">Quantidade Total</p>
                        <p className="mt-1 text-lg font-semibold text-gray-900">
                          {(() => {
                            const s = produtosLeitura.reduce((acc, p) => {
                              const q = Number(p.quantidade || p.qCom || 0) || 0;
                              const por = Number(p.qtdPorApresentacao || 0) || 0;
                              return acc + (q * (por || 1));
                            }, 0);
                            return formatarNumeroCompacto(s);
                          })()}
                        </p>
                        <p className="text-[10px] text-gray-500 mt-0.5">Qtd × Qtd. por Apres.</p>
                      </div>
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 col-span-2">
                        <p className="text-[11px] uppercase tracking-[0.12em] text-emerald-700">Valor Total</p>
                        <p className="mt-1 text-lg font-bold text-emerald-700">
                          {formatarMoeda(
                            produtosLeitura.reduce(
                              (s, p) =>
                                s +
                                (Number(p.valorTotal ?? p.vProd ?? 0) ||
                                  (Number(p.quantidade || p.qCom || 0) || 0) *
                                    (Number(p.valorUnitario ?? p.vUnCom ?? 0) || 0)),
                              0,
                            ),
                          )}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] px-3 py-3 col-span-2 grid grid-cols-2 gap-3">
                        <div>
                          <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400 flex items-center gap-1.5">
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                            </svg>
                            Fornecedor
                          </p>
                          <p className="mt-1 text-sm font-semibold text-gray-800 line-clamp-2">
                            {emitenteAtual?.xNome ||
                              emitenteAtual?.xFant ||
                              pedidoRecebimentoSelecionado?.fornecedorNome ||
                              'Não informado'}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] uppercase tracking-[0.12em] text-gray-400">NF-e</p>
                          <p className="mt-1 text-sm font-semibold text-gray-800">
                            {(() => {
                              const nf = produtosLeitura[0]?.notaFiscal || emitenteAtual ? String(produtosLeitura[0]?.notaFiscal || '') : '';
                              if (nf) return nf;
                              return pedidoRecebimentoSelecionado?.numeroPedido || 'Não importada';
                            })()}
                            {produtosLeitura[0]?.serieNotaFiscal ? (
                              <span className="block text-[11px] text-gray-500 font-medium mt-0.5">
                                Série {produtosLeitura[0]?.serieNotaFiscal}
                              </span>
                            ) : null}
                          </p>
                        </div>
                      </div>
                    </div>
                  </section>
`;
    h = h.substring(0, secStart) + RESUMO_NOVO + h.substring(secEnd + '</section>'.length);
  }
}

// ====== PASSO 7: Atualizar o label do botão etapa 5 + trocar texto "Continuar para Finalizar" ======
//    Remover duplicação no rodapé do card da etapa 3 (antigo "Total itens/Qtd/Valores") que ja existe no resumo (feito acima pois a tabela nova não tem o rodapé duplicado)

// ====== PASSO 8: Trocar os botoes do Rodapé (Footer) para etapa < 5 / etapa 5 ======
const FOOTER_START = h.indexOf('            <div className="px-4 sm:px-6 py-3.5 border-t border-[#E5E8F0] shrink-0 bg-white flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">');
const BTN_FINALIZAR_OLD = h.indexOf('Finalizar Entrada ({produtosLeitura.length})');
if (BTN_FINALIZAR_OLD !== -1) {
  // Trocar texto do botão: Finalizar Entrada → "Concluir Entrada no Estoque"
  h = h.replace('Finalizar Entrada ({produtosLeitura.length})', 'Concluir Entrada no Estoque');
}

fs.writeFileSync(MODAL, h, 'utf-8');
console.log('✔️  Fez merge de etapas 3/4/5, nova tabela unificada, removeu Ações Rápidas e atualizou cálculo Quantidade Total = Σ(Qtd × Qtd. por Apres.)');
