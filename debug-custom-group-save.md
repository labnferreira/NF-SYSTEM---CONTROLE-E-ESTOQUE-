[OPEN] Debug session: custom-group-save

- Sintoma: novos grupos criados em `Grupos personalizados` não persistem.
- Escopo inicial: `src/app/components/EstoqueConfiguracoesTab.tsx` e `src/app/utils/estoqueConfiguracoesApi.ts`.
- Status: causa raiz confirmada, correção aplicada, aguardando confirmação final do usuário.

## Hipóteses

1. O grupo é adicionado no estado local, mas o autosave não dispara após criar/editar o grupo.
2. O payload enviado para `/estoque-configuracoes` chega sem o grupo novo por causa de normalização, merge ou snapshot.
3. A API salva corretamente, mas o recarregamento subsequente sobrescreve o grupo com dados antigos.
4. O modal de criação fecha antes de persistir e algum guard impede o salvamento do grupo recém-criado.
5. O fluxo de grupos padrão/personalizados está descartando grupos novos ao mesclar `mergeGruposPadrao`.

## Evidências

- Pré-fix: o grupo era criado localmente e logo em seguida ignorado pelo autosave por não possuir snapshot salvo.
- Evidência de log:
  - `grupo criado localmente no modal` para `Grupo QA 17-07-2026 20:10`
  - `grupo ignorado pelo autosave por não possuir snapshot salvo` para o mesmo `grupoId`
- Causa raiz confirmada: o `useEffect` de grupos fazia `continue` quando `snapshotSalvo` era inexistente, impedindo o primeiro save de grupos recém-criados.

## Correção aplicada

- Mantido o fluxo de autosave existente.
- Alterado apenas o ramo de `snapshotSalvo` inexistente para agendar `salvarGrupo(grupo.id)` em vez de ignorar o grupo novo.

## Verificação pós-fix

- Grupo de teste: `Grupo QA Persistencia 17-07-2026 20:13`
- Resultado: o grupo permaneceu presente após recarregar `/estoque-central?aba=configuracoes`.
- Evidência funcional:
  - a lista passou a incluir o grupo novo;
  - houve `PUT` para `estoque-configuracoes`;
  - após reload, o grupo continuou visível.
