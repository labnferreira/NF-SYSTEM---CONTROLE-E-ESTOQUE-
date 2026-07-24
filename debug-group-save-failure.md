# Debug Session: group-save-failure

- Status: OPEN
- Sintoma: ao clicar em `Salvar grupo` na aba de configurações do estoque central, o grupo não persiste.
- Escopo inicial: `src/app/components/EstoqueConfiguracoesTab.tsx`
- Regra da sessão: coletar evidência runtime antes de alterar lógica de negócio.

## Hipóteses

1. O clique no botão está disparando `salvarGrupo()`, mas a execução está sendo interrompida por uma validação local de grupos/classificações.
2. `salvarGrupo()` está chamando o backend, porém o payload enviado contém algum estado inconsistente e a API responde com erro.
3. A API salva com sucesso, mas o estado local da tela é sobrescrito logo em seguida por algum efeito/autosalvamento.
4. O grupo é salvo, mas a mensagem de erro/feedback não aparece e o usuário interpreta como falha por falta de retorno visual.
5. O fluxo do botão usa dados persistidos do catálogo que chegam vazios ou desatualizados e impedem o merge correto da configuração.

## Próximos passos

1. Instrumentar `salvarGrupo()` e `salvarConfiguracoes()` com logs de depuração.
2. Subir o app e reproduzir o clique em `Salvar grupo`.
3. Ler os logs coletados e confirmar/refutar as hipóteses.
4. Só então aplicar a correção mínima necessária.

## Evidências coletadas

- `pre-fix` em `.dbg/trae-debug-log-group-save-failure.ndjson`
- Linha 6: o clique em `Salvar grupo` entra em `salvarGrupo()` com o grupo alvo e os dados atuais.
- Linha 7: a configuração atual é carregada do backend antes do save.
- Linha 8: `salvarConfiguracoesEstoque()` é chamado com `84` grupos e `14` classificações.
- Linha 9: `salvarGrupo` finaliza com sucesso e recebe `updatedAt` novo do backend.

## Status das hipóteses

| ID | Hipótese | Status | Evidência |
|----|----------|--------|-----------|
| A | O clique é bloqueado por validação local | Rejeitada | Linhas 6 e 9 mostram entrada e sucesso do fluxo do botão. |
| B | A API responde com erro no save do grupo | Rejeitada | Linha 8 mostra a chamada e linha 9 confirma sucesso sem erro capturado. |
| C | O autosave sobrescreve o estado e impede o save | Rejeitada | Linhas 1-4 mostram autosave bem-sucedido antes; linhas 6-9 mostram save manual também concluído. |
| D | O save acontece, mas o retorno visual falha | Rejeitada | O navegador exibiu `Grupo salvo com sucesso.` e o card foi fechado após salvar. |
| E | O merge com dados persistidos quebra o save do botão | Rejeitada | Linha 7 carregou dados persistidos válidos e a linha 9 concluiu o save. |

## Novo achado

- O problema observável não é falha de persistência do grupo.
- O sintoma reproduzido foi de edição do nome com valor concatenado (`AçúcarAçúcar QA 19:55`), o que pode passar a impressão de que a edição/salvamento está incorreta.
- Próximo passo recomendado: investigar o comportamento do input controlado e a interação dele com o autosave.
