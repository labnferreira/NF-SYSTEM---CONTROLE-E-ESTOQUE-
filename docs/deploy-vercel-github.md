# Deploy na Vercel com GitHub

Este projeto já está praticamente pronto para deploy na Vercel.

## O que já está configurado

- Repositório Git já iniciado
- Remote GitHub já apontado para:
  - `https://github.com/labnferreira/NF-SYSTEM---CONTROLE-E-ESTOQUE-.git`
- `vercel.json` configurado para `Vite`
- `buildCommand`: `npm run vercel-build`
- `installCommand`: `npm install --include=dev`
- fallback de rota SPA para `index.html`

## Antes de subir

Revise o `git status` e evite enviar arquivos locais como:

- `.env.local`
- `.dbg/`
- `coverage/`
- `playwright-report/`
- `test-results/`
- logs locais

O `.gitignore` já foi reforçado para isso.

## Variáveis de ambiente

Para o frontend na Vercel, as variáveis recomendadas são:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Modelo:

```env
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_ANON_KEY=SUA_CHAVE_ANON_PUBLICA
```

Arquivo de referência:

- [`.env.example`](file:///c:/Users/Usuário/Downloads/Sistema%20de%20transferência%20e%20rastreabilidade%20entre%20matriz%20e%20unidades/.env.example)

Importante:

- a Vercel hospeda o frontend
- o backend deste projeto continua no Supabase
- segredos de Edge Functions do Supabase não devem ir para a Vercel por padrão

## Passo a passo no GitHub

Na raiz do projeto:

```powershell
git status --short --branch
git add README.md .gitignore .env.example docs/deploy-vercel-github.md
git add "src/app/pages/app/CotacaoFinal.tsx" "src/app/utils/cotacaoFinalPdfGerador.ts" "src/app/services/pdfImport/LinhaParaItemParser.ts"
git commit -m "$(cat <<'EOF'
prepare project for Vercel deployment

Add deployment docs and ignore local artifacts while keeping recent /cotacao/final improvements ready for GitHub.
EOF
)"
git push origin main
```

Se existirem outros arquivos que você também queira publicar, adicione antes do `git commit`.

## Passo a passo na Vercel

1. Acesse a Vercel
2. Clique em `Add New` > `Project`
3. Importe o repositório do GitHub
4. Confirme estas opções:
   - Framework Preset: `Vite`
   - Root Directory: `.`
   - Build Command: `npm run vercel-build`
   - Output Directory: `dist`
5. Em `Environment Variables`, adicione:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
6. Clique em `Deploy`

## Após o deploy

Valide principalmente:

- login
- carregamento de telas protegidas
- chamadas para Supabase Functions
- fluxo de `/cotacao/final`
- geração e download do PDF

## Observação importante sobre backend

Se alguma funcionalidade depender de secrets como:

- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_MGMT_TOKEN`
- `SUPABASE_ORG_ID`
- `SUPABASE_REGION`

essas variáveis pertencem ao ambiente das Edge Functions do Supabase, não ao frontend da Vercel.
