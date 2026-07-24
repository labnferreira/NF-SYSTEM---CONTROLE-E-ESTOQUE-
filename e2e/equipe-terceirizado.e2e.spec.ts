import { expect, test } from '@playwright/test';

test('convite terceirizado cobre envio de e-mail, cadastro de senha e login', async ({ context, page }) => {
  const apiState: Record<string, any> = {};
  const unidadeSlug = 'unidade-centro';
  const conviteToken = 'token-primeiro-acesso';
  const conviteResponse = {
    email: 'terceiro@laboratorio.com',
    unidadeSlug,
    unidadeNome: 'Unidade Centro',
    expiresAt: '2026-06-27T10:00:00.000Z',
  };

  await context.route(/\/functions\/v1\/make-server-6f68749b\/.*/, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const path = url.pathname;

    if (method === 'GET' && path.endsWith('/unidades')) {
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          unidades: [{ slug: unidadeSlug, nome: 'Unidade Centro' }],
        }),
      });
    }

    if (method === 'POST' && path.endsWith('/equipe/convites-terceirizados')) {
      apiState.convitePayload = request.postDataJSON();
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, convite: conviteResponse }),
      });
    }

    if (method === 'GET' && path.endsWith(`/equipe/convites-terceirizados/${conviteToken}`)) {
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          convite: {
            ...conviteResponse,
            createdAt: '2026-06-26T10:00:00.000Z',
          },
        }),
      });
    }

    if (method === 'POST' && path.endsWith(`/equipe/convites-terceirizados/${conviteToken}/concluir`)) {
      apiState.concluirPayload = request.postDataJSON();
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          user: {
            email: conviteResponse.email,
            unidadeSlug,
            login: '2908',
            usuario: 'maria.souza',
          },
        }),
      });
    }

    if (method === 'POST' && path.endsWith('/usuarios/login')) {
      apiState.loginPayload = request.postDataJSON();
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          user: {
            nome: 'Maria Souza',
            email: conviteResponse.email,
            role: 'unidade',
            unidadeSlug,
            matrizSlug: 'laboratorio-centro',
            matrizNome: 'Laboratório Centro',
            matrizCodigo: '2908',
          },
        }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({}),
    });
  });

  await page.addInitScript(() => {
    localStorage.setItem(
      'labstock.session',
      JSON.stringify({
        role: 'gestor',
        email: 'gestor@laboratorio.com',
        matrizSlug: 'laboratorio-centro',
        matrizNome: 'Laboratório Centro',
        matrizCodigo: '2908',
      }),
    );
  });

  await page.goto('/app/equipe');
  await page.getByRole('tab', { name: 'Convite terceirizado' }).click();
  await page.getByLabel('E-mail do novo usuário').fill(conviteResponse.email);
  await page.getByRole('button', { name: 'Enviar convite' }).click();

  await expect(page.getByText('Convite enviado com sucesso')).toBeVisible();
  expect(apiState.convitePayload).toEqual({
    unidadeSlug,
    email: conviteResponse.email,
  });

  const invitePage = await context.newPage();
  await invitePage.goto(`/cadastro-senha?convite=${conviteToken}`);
  await invitePage.getByLabel('Usuário de acesso').fill('maria.souza');
  await invitePage.getByPlaceholder('Digite sua senha').fill('SenhaSegura123!');
  await invitePage.getByPlaceholder('Repita a senha').fill('SenhaSegura123!');
  await invitePage.getByRole('button', { name: 'Concluir cadastro de senha' }).click();

  await expect(invitePage.getByText('Cadastro de senha concluído com sucesso')).toBeVisible();
  await expect(invitePage.getByText('ID do laboratório: 2908')).toBeVisible();
  await expect(invitePage.getByText('Usuário: maria.souza')).toBeVisible();
  expect(apiState.concluirPayload).toEqual({
    usuario: 'maria.souza',
    senha: 'SenhaSegura123!',
  });

  const loginPage = await context.newPage();
  await loginPage.goto('/');
  await loginPage.getByPlaceholder('0000').fill('2908');
  await loginPage.getByPlaceholder('Primeiro nome ou usuário').fill('maria.souza');
  await loginPage.getByPlaceholder('••••••••').fill('SenhaSegura123!');
  await loginPage.getByRole('button', { name: 'Entrar' }).click();

  await expect(loginPage).toHaveURL(new RegExp(`/dashboard-unidade/${unidadeSlug}$`));
  expect(apiState.loginPayload).toEqual({
    login: '2908',
    nome: 'maria.souza',
    senha: 'SenhaSegura123!',
  });
});
