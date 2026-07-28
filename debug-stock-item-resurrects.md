# Debug Session: stock-item-resurrects
- **Status**: [OPEN]
- **Issue**: O item "TUBO FLUORETO 4ml P/COLET DE SANGU C/100 UND PLAS- VACUPLAST" reaparece no estoque após exclusão e atualização da página, mesmo após publicação.
- **Debug Server**: Pendente inicialização
- **Log File**: .dbg/trae-debug-log-stock-item-resurrects.ndjson

## Reproduction Steps
1. Abrir `/estoque-central`.
2. Excluir o item informado.
3. Atualizar a página.
4. Verificar que o item reaparece automaticamente.

## Hypotheses & Verification
| ID | Hypothesis | Likelihood | Effort | Evidence |
|----|------------|------------|--------|----------|
| A | O frontend envia a exclusão, mas um lote pendente antigo reaplica esse item logo depois. | High | Low | Pending |
| B | O backend salva o item com chave física diferente da que o frontend tenta excluir. | High | Medium | Pending |
| C | O `GET /produtos` retorna um registro duplicado/legado do mesmo item após a exclusão. | High | Medium | Pending |
| D | O item é recriado por algum fluxo secundário de sincronização ao carregar a página. | Medium | Medium | Pending |
| E | O frontend está recarregando do cache local mesmo após exclusão remota bem-sucedida. | Medium | Low | Pending |

## Log Evidence
Aguardando instrumentação e reprodução.

## Verification Conclusion
Aguardando evidências.
