# Testes Unitários

O projeto usa `Vitest` como runner principal de testes unitários, com `jsdom` para componentes React e relatórios de cobertura em `text`, `html` e `json-summary`.

## Comandos

```bash
npm run test
npm run test:coverage
```

## Isolamento

- setup global em [`src/test/setup.ts`](file:///c:/Users/Usuário/Downloads/Sistema%20de%20transferência%20e%20rastreabilidade%20entre%20matriz%20e%20unidades/src/test/setup.ts)
- limpeza automática de `localStorage`, `sessionStorage`, mocks e globals entre casos
- uso de `vi.stubGlobal`, `vi.mock`, spies e respostas `Response` controladas para APIs externas

## Suítes adicionadas

- [`src/app/utils/session.test.ts`](file:///c:/Users/Usuário/Downloads/Sistema%20de%20transferência%20e%20rastreabilidade%20entre%20matriz%20e%20unidades/src/app/utils/session.test.ts)
  - persistência em `localStorage`
  - fallback para `sessionStorage`
  - fallback em memória quando o navegador bloqueia storage
  - limpeza segura da sessão

- [`src/app/utils/requestAuth.test.ts`](file:///c:/Users/Usuário/Downloads/Sistema%20de%20transferência%20e%20rastreabilidade%20entre%20matriz%20e%20unidades/src/app/utils/requestAuth.test.ts)
  - construção de cabeçalhos autenticados
  - fallback demo para perfis locais
  - ausência de vazamento de contexto para usuários reais

- [`src/app/utils/matrizConfiguracoesApi.test.ts`](file:///c:/Users/Usuário/Downloads/Sistema%20de%20transferência%20e%20rastreabilidade%20entre%20matriz%20e%20unidades/src/app/utils/matrizConfiguracoesApi.test.ts)
  - leitura de configuração e contexto da matriz
  - persistência com `PUT`
  - propagação de erros JSON e texto puro
  - atualização de senha

- [`src/app/utils/supabaseResilience.test.ts`](file:///c:/Users/Usuário/Downloads/Sistema%20de%20transferência%20e%20rastreabilidade%20entre%20matriz%20e%20unidades/src/app/utils/supabaseResilience.test.ts)
  - retries transitórios
  - tratamento de falha de rede
  - preservação de URL absoluta
  - health check do backend

- [`src/app/components/RequireRole.test.tsx`](file:///c:/Users/Usuário/Downloads/Sistema%20de%20transferência%20e%20rastreabilidade%20entre%20matriz%20e%20unidades/src/app/components/RequireRole.test.tsx)
  - redirecionamento sem sessão
  - renderização com role válida
  - redirecionamento administrativo
  - bloqueio por `unidadeSlug`

- [`src/app/pages/Login.test.tsx`](file:///c:/Users/Usuário/Downloads/Sistema%20de%20transferência%20e%20rastreabilidade%20entre%20matriz%20e%20unidades/src/app/pages/Login.test.tsx)
  - sanitização do ID
  - login local administrativo
  - validação de primeiro nome
  - login remoto e tratamento de erro
  - fluxo de redefinição de senha

- [`src/app/pages/DashboardAdminEntry.test.tsx`](file:///c:/Users/Usuário/Downloads/Sistema%20de%20transferência%20e%20unidades/src/app/pages/DashboardAdminEntry.test.tsx)
  - entrada por convite
  - redirecionamento sem sessão
  - bloqueio para não-admin
  - renderização do dashboard administrativo

- [`src/app/pages/app/AppHome.test.tsx`](file:///c:/Users/Usuário/Downloads/Sistema%20de%20transferência%20e%20unidades/src/app/pages/app/AppHome.test.tsx)
  - carregamento do contexto da matriz
  - atualização do responsável exibido
  - atalhos de perfil unidade
  - registro de visitas fora de `/app`

- [`src/app/pages/DashboardMatriz.test.tsx`](file:///c:/Users/Usuário/Downloads/Sistema%20de%20transferência%20e%20unidades/src/app/pages/DashboardMatriz.test.tsx)
  - carregamento de produtos
  - cálculo de indicadores consolidados
  - logout e navegação de saída

- [`src/app/pages/app/Amostras.test.tsx`](file:///c:/Users/Usuário/Downloads/Sistema%20de%20transferência%20e%20unidades/src/app/pages/app/Amostras.test.tsx)
  - carga inicial do dashboard de amostras
  - registro de envios
  - exportação de discrepâncias em PDF

- [`src/app/pages/app/AmostrasHistorico.test.tsx`](file:///c:/Users/Usuário/Downloads/Sistema%20de%20transferência%20e%20unidades/src/app/pages/app/AmostrasHistorico.test.tsx)
  - montagem da tabela de conferência
  - registro de recebidos respeitando a data em conferência
  - observações locais da sessão
  - exclusão de amostra na conferência

- [`src/app/pages/app/ConfiguracoesMatriz.test.tsx`](file:///c:/Users/Usuário/Downloads/Sistema%20de%20transferência%20e%20rastreadibilidade%20entre%20matriz%20e%20unidades/src/app/pages/app/ConfiguracoesMatriz.test.tsx)
  - carregamento dos dados da matriz
  - salvamento com atualização da sessão atual
  - inclusão e exclusão de níveis organizacionais
  - validações e envio da troca de senha
  - acesso restrito para perfis sem permissão

- [`src/app/pages/app/Cotacao.test.tsx`](file:///c:/Users/Usuário/Downloads/Sistema%20de%20transferência%20e%20rastreadibilidade%20entre%20matriz%20e%20unidades/src/app/pages/app/Cotacao.test.tsx)
  - carregamento dos grupos a partir do estoque
  - filtro por pesquisa
  - navegação para cadastro de fornecedores
  - seleção de grupos
  - validação do nome da cotação
  - persistência em `sessionStorage`
  - avanço para a pré-visualização

## Manutenção

- ao criar novos módulos utilitários, adicionar suíte dedicada no mesmo diretório
- ao alterar regras de acesso, atualizar `RequireRole.test.tsx`, `accessControl.test.ts` e `requestAuth.test.ts`
- ao alterar chamadas ao backend, refletir cenários de sucesso, erro de negócio e erro de transporte

## Observação

Cobertura de 100% do repositório inteiro ainda exige expansão incremental para páginas grandes e fluxos históricos já existentes. A base agora está pronta para ampliar a cobertura com segurança e integrar o resultado ao CI/CD.
