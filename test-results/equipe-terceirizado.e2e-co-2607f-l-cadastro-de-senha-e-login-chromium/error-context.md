# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: equipe-terceirizado.e2e.spec.ts >> convite terceirizado cobre envio de e-mail, cadastro de senha e login
- Location: e2e\equipe-terceirizado.e2e.spec.ts:3:1

# Error details

```
Test timeout of 60000ms exceeded.
```

```
Error: locator.click: Test timeout of 60000ms exceeded.
Call log:
  - waiting for getByRole('tab', { name: 'Convite terceirizado' })

```

# Page snapshot

```yaml
- generic [ref=e4]:
  - generic [ref=e5]:
    - generic [ref=e6]:
      - img [ref=e8]
      - generic [ref=e12]: NF
    - heading "NF System - Controle e Estoque" [level=1] [ref=e13]
    - paragraph [ref=e14]: Controle inteligente de estoque, entradas e operação em um só lugar.
  - generic [ref=e15]:
    - heading "Entrar" [level=2] [ref=e16]
    - generic [ref=e17]:
      - generic [ref=e18]:
        - generic [ref=e19]: ID
        - textbox "0000" [active] [ref=e20]
      - generic [ref=e21]:
        - generic [ref=e22]: Usuário
        - textbox "Primeiro nome ou usuário" [ref=e23]
      - generic [ref=e24]:
        - generic [ref=e25]: Senha
        - generic [ref=e26]:
          - textbox "••••••••" [ref=e27]
          - button "Mostrar senha" [ref=e28]:
            - img [ref=e29]
        - button "Esqueci minha senha" [ref=e33]
      - button "Entrar" [ref=e34]
```

# Test source

```ts
  9   |     unidadeSlug,
  10  |     unidadeNome: 'Unidade Centro',
  11  |     expiresAt: '2026-06-27T10:00:00.000Z',
  12  |   };
  13  | 
  14  |   await context.route(/\/functions\/v1\/server\/.*/, async (route) => {
  15  |     const request = route.request();
  16  |     const url = new URL(request.url());
  17  |     const method = request.method();
  18  |     const path = url.pathname;
  19  | 
  20  |     if (method === 'GET' && path.endsWith('/unidades')) {
  21  |       return route.fulfill({
  22  |         contentType: 'application/json',
  23  |         body: JSON.stringify({
  24  |           unidades: [{ slug: unidadeSlug, nome: 'Unidade Centro' }],
  25  |         }),
  26  |       });
  27  |     }
  28  | 
  29  |     if (method === 'POST' && path.endsWith('/equipe/convites-terceirizados')) {
  30  |       apiState.convitePayload = request.postDataJSON();
  31  |       return route.fulfill({
  32  |         status: 201,
  33  |         contentType: 'application/json',
  34  |         body: JSON.stringify({ ok: true, convite: conviteResponse }),
  35  |       });
  36  |     }
  37  | 
  38  |     if (method === 'GET' && path.endsWith(`/equipe/convites-terceirizados/${conviteToken}`)) {
  39  |       return route.fulfill({
  40  |         contentType: 'application/json',
  41  |         body: JSON.stringify({
  42  |           ok: true,
  43  |           convite: {
  44  |             ...conviteResponse,
  45  |             createdAt: '2026-06-26T10:00:00.000Z',
  46  |           },
  47  |         }),
  48  |       });
  49  |     }
  50  | 
  51  |     if (method === 'POST' && path.endsWith(`/equipe/convites-terceirizados/${conviteToken}/concluir`)) {
  52  |       apiState.concluirPayload = request.postDataJSON();
  53  |       return route.fulfill({
  54  |         status: 201,
  55  |         contentType: 'application/json',
  56  |         body: JSON.stringify({
  57  |           ok: true,
  58  |           user: {
  59  |             email: conviteResponse.email,
  60  |             unidadeSlug,
  61  |             login: '2908',
  62  |             usuario: 'maria.souza',
  63  |           },
  64  |         }),
  65  |       });
  66  |     }
  67  | 
  68  |     if (method === 'POST' && path.endsWith('/usuarios/login')) {
  69  |       apiState.loginPayload = request.postDataJSON();
  70  |       return route.fulfill({
  71  |         status: 200,
  72  |         contentType: 'application/json',
  73  |         body: JSON.stringify({
  74  |           ok: true,
  75  |           user: {
  76  |             nome: 'Maria Souza',
  77  |             email: conviteResponse.email,
  78  |             role: 'unidade',
  79  |             unidadeSlug,
  80  |             matrizSlug: 'laboratorio-centro',
  81  |             matrizNome: 'Laboratório Centro',
  82  |             matrizCodigo: '2908',
  83  |           },
  84  |         }),
  85  |       });
  86  |     }
  87  | 
  88  |     return route.fulfill({
  89  |       status: 200,
  90  |       contentType: 'application/json',
  91  |       body: JSON.stringify({}),
  92  |     });
  93  |   });
  94  | 
  95  |   await page.addInitScript(() => {
  96  |     localStorage.setItem(
  97  |       'labstock.session',
  98  |       JSON.stringify({
  99  |         role: 'gestor',
  100 |         email: 'gestor@laboratorio.com',
  101 |         matrizSlug: 'laboratorio-centro',
  102 |         matrizNome: 'Laboratório Centro',
  103 |         matrizCodigo: '2908',
  104 |       }),
  105 |     );
  106 |   });
  107 | 
  108 |   await page.goto('/app/equipe');
> 109 |   await page.getByRole('tab', { name: 'Convite terceirizado' }).click();
      |                                                                 ^ Error: locator.click: Test timeout of 60000ms exceeded.
  110 |   await page.getByLabel('E-mail do novo usuário').fill(conviteResponse.email);
  111 |   await page.getByRole('button', { name: 'Enviar convite' }).click();
  112 | 
  113 |   await expect(page.getByText('Convite enviado com sucesso')).toBeVisible();
  114 |   expect(apiState.convitePayload).toEqual({
  115 |     unidadeSlug,
  116 |     email: conviteResponse.email,
  117 |   });
  118 | 
  119 |   const invitePage = await context.newPage();
  120 |   await invitePage.goto(`/cadastro-senha?convite=${conviteToken}`);
  121 |   await invitePage.getByLabel('Usuário de acesso').fill('maria.souza');
  122 |   await invitePage.getByPlaceholder('Digite sua senha').fill('SenhaSegura123!');
  123 |   await invitePage.getByPlaceholder('Repita a senha').fill('SenhaSegura123!');
  124 |   await invitePage.getByRole('button', { name: 'Concluir cadastro de senha' }).click();
  125 | 
  126 |   await expect(invitePage.getByText('Cadastro de senha concluído com sucesso')).toBeVisible();
  127 |   await expect(invitePage.getByText('ID do laboratório: 2908')).toBeVisible();
  128 |   await expect(invitePage.getByText('Usuário: maria.souza')).toBeVisible();
  129 |   expect(apiState.concluirPayload).toEqual({
  130 |     usuario: 'maria.souza',
  131 |     senha: 'SenhaSegura123!',
  132 |   });
  133 | 
  134 |   const loginPage = await context.newPage();
  135 |   await loginPage.goto('/');
  136 |   await loginPage.getByPlaceholder('0000').fill('2908');
  137 |   await loginPage.getByPlaceholder('Primeiro nome ou usuário').fill('maria.souza');
  138 |   await loginPage.getByPlaceholder('••••••••').fill('SenhaSegura123!');
  139 |   await loginPage.getByRole('button', { name: 'Entrar' }).click();
  140 | 
  141 |   await expect(loginPage).toHaveURL(new RegExp(`/dashboard-unidade/${unidadeSlug}$`));
  142 |   expect(apiState.loginPayload).toEqual({
  143 |     login: '2908',
  144 |     nome: 'maria.souza',
  145 |     senha: 'SenhaSegura123!',
  146 |   });
  147 | });
  148 | 
```