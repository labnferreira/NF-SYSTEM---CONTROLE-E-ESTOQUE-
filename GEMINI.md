# Regras do Projeto — NF System (Controle e Estoque)

## Regra Obrigatória de Produção, Deploy e Commit

- **Proibido depender apenas de `localhost`**: Toda e qualquer modificação feita neste sistema **nunca** deve ser feita ou deixada funcionando apenas em `localhost`, `127.0.0.1` ou na máquina local.
- **Sempre adaptado para deploy e commit em produção**: Todas as alterações devem ser implementadas já preparadas para **commit**, **push** e **deploy** em produção, garantindo que fiquem vigentes para todos os computadores que acessam o sistema pelo link oficial:
  - `https://nf-system-controle-e-estoque.vercel.app/`
- **Checklist obrigatório em toda alteração**:
  1. **Sem dependências locais fixas**: Nunca usar URLs com `localhost`, `127.0.0.1`, IPs locais, proxies exclusivos de desenvolvimento ou caminhos absolutos do sistema de arquivos local. Utilize variáveis de ambiente (`import.meta.env` / `Deno.env`), URLs relativas ou configurações dinâmicas compatíveis com a Vercel e o Supabase.
  2. **Compatibilidade com o build da Vercel**: Garantir que o código passe no build de produção (`npm run vercel-build` / `vite build`), funcione com as regras de rewrite/cache do `vercel.json` e não dependa de configurações exclusivas do `vite dev`.
  3. **Frontend + Backend sincronizados**: Quando a alteração envolver Edge Functions (`supabase/functions/`) ou migrations (`supabase/migrations/`), assegurar compatibilidade total com o ambiente publicado no Supabase e indicar/executar o deploy correspondente junto com o commit/deploy da aplicação web.
  4. **Pronto para entrar no ar**: Ao finalizar qualquer modificação funcional, validar testes/build relevantes e preparar (ou realizar, quando aplicável/solicitado) o commit e push para publicação contínua em `https://nf-system-controle-e-estoque.vercel.app/`.
