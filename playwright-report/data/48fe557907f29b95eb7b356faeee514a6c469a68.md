# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: responsividade.e2e.spec.ts >> responsividade >> módulo unidade sem overflow horizontal (desktop) @critical
- Location: e2e\responsividade.e2e.spec.ts:60:5

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('heading', { name: 'Início' })
Expected: visible
Timeout: 15000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" with timeout 15000ms
  - waiting for getByRole('heading', { name: 'Início' })

```

```yaml
- text: NF
- heading "NF System - Controle e Estoque" [level=1]
- paragraph: Controle inteligente de estoque, entradas e operação em um só lugar.
- heading "Entrar" [level=2]
- text: ID
- textbox "0000": "1000"
- text: Usuário
- textbox "Primeiro nome ou usuário": jatoba
- text: Senha
- textbox "••••••••": "123456"
- button "Mostrar senha":
  - img
- button "Esqueci minha senha"
- paragraph: ID, nome ou senha incorretos.
- button "Entrar"
```

# Test source

```ts
  1   | import { expect, Page } from '@playwright/test';
  2   | 
  3   | export const loginGestor = async (page: Page) => {
  4   |   await page.goto('/');
  5   |   const acessoRapidoGestor = page.getByRole('button', { name: /Estoque \(Matriz\) ID 0001/i });
  6   |   if (await acessoRapidoGestor.isVisible().catch(() => false)) {
  7   |     await acessoRapidoGestor.click();
  8   |   } else {
  9   |     await page.getByPlaceholder('0000').fill('0001');
  10  |     await page.getByPlaceholder('Primeiro nome ou usuário').fill('Estoque');
  11  |     await page.getByPlaceholder('••••••••').fill('123456');
  12  |     await page.getByRole('button', { name: 'Entrar' }).click();
  13  |   }
  14  |   await expect(page).toHaveURL(/\/(?:app(?:\/estoque)?|estoque-central)(?:$|[/?#])/);
  15  |   await expect(page.getByRole('heading', { name: /Estoque Central|Início/ })).toBeVisible();
  16  | };
  17  | 
  18  | export const loginUnidade = async (page: Page, slug = 'jatoba') => {
  19  |   await page.goto('/');
  20  |   await page.getByPlaceholder('0000').fill('1000');
  21  |   await page.getByPlaceholder('Primeiro nome ou usuário').fill(slug);
  22  |   await page.getByPlaceholder('••••••••').fill('123456');
  23  |   await page.getByRole('button', { name: 'Entrar' }).click();
> 24  |   await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible();
      |                                                               ^ Error: expect(locator).toBeVisible() failed
  25  |   await expect(page).toHaveURL(/\/app$/);
  26  | };
  27  | 
  28  | export const loginAuditoria = async (page: Page) => {
  29  |   await page.goto('/');
  30  |   const acessoRapidoAuditoria = page.getByRole('button', { name: /Auditoria ID 0002/i });
  31  |   if (await acessoRapidoAuditoria.isVisible().catch(() => false)) {
  32  |     await acessoRapidoAuditoria.click();
  33  |   } else {
  34  |     await page.getByPlaceholder('0000').fill('0002');
  35  |     await page.getByPlaceholder('Primeiro nome ou usuário').fill('Auditoria');
  36  |     await page.getByPlaceholder('••••••••').fill('123456');
  37  |     await page.getByRole('button', { name: 'Entrar' }).click();
  38  |   }
  39  |   await expect(page.getByRole('heading', { name: 'Solicitações' })).toBeVisible();
  40  | };
  41  | 
  42  | export const mockApi = async (page: Page, unidadeSlug = 'jatoba') => {
  43  |   const base = /\/functions\/v1\/server\//;
  44  |   const corsHeaders = {
  45  |     'access-control-allow-origin': '*',
  46  |     'access-control-allow-methods': 'GET,POST,OPTIONS',
  47  |     'access-control-allow-headers': 'authorization,content-type,x-user-role,x-user-email,x-unidade-slug',
  48  |   };
  49  | 
  50  |   await page.addInitScript(({ unidadeSlug }) => {
  51  |     const originalFetch = window.fetch.bind(window);
  52  |     (window as any).__e2e_fetch_hooked = true;
  53  |     window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  54  |       const url = typeof input === 'string' ? input : (input instanceof URL ? input.toString() : input.url);
  55  |       const method = String(init?.method || 'GET').toUpperCase();
  56  |       if (
  57  |         method === 'POST' &&
  58  |         url.includes(`/solicitacoes/${unidadeSlug}`)
  59  |       ) {
  60  |         (window as any).__e2e_solicitacao_posted = { url, method };
  61  |         return new Response(JSON.stringify({ ok: true, id: 'SOL-1' }), {
  62  |           status: 200,
  63  |           headers: { 'content-type': 'application/json' },
  64  |         });
  65  |       }
  66  |       return originalFetch(input as any, init);
  67  |     };
  68  |   }, { unidadeSlug });
  69  | 
  70  |   await page.route(base, async (route) => {
  71  |     const url = route.request().url();
  72  |     const method = route.request().method();
  73  |     const path = new URL(url).pathname;
  74  | 
  75  |     if (method === 'OPTIONS') {
  76  |       return route.fulfill({ status: 204, headers: corsHeaders, body: '' });
  77  |     }
  78  | 
  79  |     if (method === 'GET' && path.endsWith('/solicitacoes')) {
  80  |       return route.fulfill({
  81  |         contentType: 'application/json',
  82  |         headers: corsHeaders,
  83  |         body: JSON.stringify({ solicitacoes: [] }),
  84  |       });
  85  |     }
  86  | 
  87  |     if (method === 'GET' && url.includes('/catalogo')) {
  88  |       return route.fulfill({
  89  |         contentType: 'application/json',
  90  |         headers: corsHeaders,
  91  |         body: JSON.stringify({
  92  |           produtos: [
  93  |             {
  94  |               id: 'p1',
  95  |               codigo: 'ASO',
  96  |               nome: 'ASO',
  97  |               unidade: 'UN',
  98  |               qtdDisponivel: 2,
  99  |               classificacao: 'Coleta',
  100 |               validade: '01/12/2027',
  101 |               qtdPorApresentacao: 100,
  102 |               unidadesPorConteudo: 'UN',
  103 |               totalPorItem: 200,
  104 |             },
  105 |           ],
  106 |         }),
  107 |       });
  108 |     }
  109 | 
  110 |     if (method === 'GET' && url.includes(`/solicitacoes-unidade/${unidadeSlug}`)) {
  111 |       return route.fulfill({
  112 |         contentType: 'application/json',
  113 |         headers: corsHeaders,
  114 |         body: JSON.stringify({ solicitacoes: [] }),
  115 |       });
  116 |     }
  117 | 
  118 |     if (method === 'GET' && url.includes(`/estoque-unidade/${unidadeSlug}`)) {
  119 |       return route.fulfill({
  120 |         contentType: 'application/json',
  121 |         headers: corsHeaders,
  122 |         body: JSON.stringify({ produtos: [] }),
  123 |       });
  124 |     }
```