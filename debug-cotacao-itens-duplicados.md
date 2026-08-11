# Debug Session: cotacao-itens-duplicados
- **Status**: [OPEN]
- **Issue**: Na rota `/cotacao/final`, itens ainda estão sendo duplicados e algumas informações estão sendo associadas ao grupo/produto incorreto durante a importação, conferência e geração do PDF.
- **Debug Server**: http://127.0.0.1:7777/event
- **Log File**: `.dbg/trae-debug-log-cotacao-itens-duplicados.ndjson`

## Reproduction Steps
1. Abrir a rota `/cotacao/final`.
2. Selecionar uma cotação com grupos e importar/reprocessar os itens.
3. Conferir a tabela de itens e comparar com os grupos/produtos da cotação.
4. Observar duplicações e/ou associação incorreta de informações.

## Hypotheses & Verification
| ID | Hypothesis | Likelihood | Effort | Evidence |
|----|------------|------------|--------|----------|
| A | O mesmo item entra no estado final por múltiplos pontos de entrada (`importar`, `reimportar`, `confirmar linhas`) sem colapso consistente. | High | Low | Rejected no fluxo principal: log mostrou `existentes=0`, `importados=18`, `aposDedup=18`; a duplicação nasce antes do merge final. |
| B | O agrupamento por produto falha quando `correspondeProduto.id` muda, mesmo com mesma assinatura de produto. | High | Low | Rejected como causa principal: o agrupamento colapsou `39 -> 18`, mas o erro veio de referências erradas escolhidas antes disso. |
| C | O mapeamento de grupo/produto se perde entre `resultadoFiltro`, `parsearLinhaEditavelParaItem` e `setItens`, causando colocação incorreta de informações. | High | Medium | Confirmed: linha `AVENIDA XAVIER...` foi associada a `FITA DE URINA VISUAL/AUTO`; linha `LISANTE H HMG86` foi associada a `Lisante D HMG86`. |
| D | A geração do PDF usa uma coleção derivada diferente da tabela visível, preservando itens duplicados ou desalinhados. | Medium | Low | Inconclusive: a evidência já mostrou erro antes da geração do PDF. |
| E | A normalização de nomes compostos ou campos vazios cria assinaturas ambíguas, fazendo itens distintos colapsarem errado ou o mesmo item parecer diferente. | Medium | Medium | Partially confirmed: match fraco sem frase exata permitia colagens incorretas no filtro. |

## Log Evidence
- `CotacaoFinal.tsx:handleArquivoPdfSelecionado:parse`
  - Linha `AVENIDA XAVIER DA SILVEIRA 1450 ...` recebeu referência de `FITA DE URINA VISUAL/AUTO`.
  - Linha `10010002 LISANTE H HMG86 ...` recebeu referência de `Lisante D HMG86`.
- `CotacaoFinal.tsx:agruparPorProdutoReferenciaCotacao`
  - Entrada `39`, saída `18`, `colapsados=21`.
  - O agrupamento funcionou sobre referências já erradas.
- `CotacaoFinal.tsx:handleArquivoPdfSelecionado:setItens`
  - `existentes=0`, `importados=18`, `aposDedup=18`, `duplicatasRemovidas=0`.
  - Confirma que o excesso não nasceu do merge final.

## Verification Conclusion
- Causa principal confirmada: o filtro de palavras-chave aceitava correspondências fracas e linhas de ruído, além de não priorizar com força suficiente o nome/grupo exato do produto.
- Correção aplicada:
  - priorização de `nome/grupo/código` exatos na escolha do melhor produto;
  - bloqueio de linhas de ruído sem match exato/ngram;
  - bloqueio de match fraco sem assinatura suficiente.

## Instrumentation
- `src/app/pages/app/CotacaoFinal.tsx`
  - Entrada do parse/importação do PDF
  - Agrupamento por produto
  - Merge final em `setItens` nos fluxos importar, reimportar e confirmar linhas
- `src/app/utils/cotacaoFinalPdfGerador.ts`
  - Itens recebidos para geração do PDF
  - Colunas ativas e largura efetiva do PDF
