import { test, expect } from '@playwright/test';

const mockCadastroApi = async (page: import('@playwright/test').Page) => {
  const base = /\/functions\/v1\/make-server-6f68749b\//;
  const corsHeaders = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'authorization,content-type',
  };

  await page.route(base, async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    const parsed = new URL(url);
    const path = parsed.pathname;

    if (method === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: corsHeaders, body: '' });
    }

    if (method === 'GET' && path.endsWith('/usuarios/check-email')) {
      const email = parsed.searchParams.get('email') || '';
      return route.fulfill({
        status: 200,
        headers: corsHeaders,
        contentType: 'application/json',
        body: JSON.stringify({ exists: email === 'duplicado@lab.com' }),
      });
    }

    if (method === 'POST' && path.endsWith('/usuarios/register')) {
      const body = JSON.parse(route.request().postData() || '{}');
      if (body.email === 'duplicado@lab.com') {
        return route.fulfill({
          status: 409,
          headers: corsHeaders,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'E-mail já cadastrado.' }),
        });
      }
      if (body.email === 'erro@lab.com') {
        return route.fulfill({
          status: 500,
          headers: corsHeaders,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Falha interna ao registrar usuário.' }),
        });
      }
      return route.fulfill({
        status: 201,
        headers: corsHeaders,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          user: { nome: body.nome, email: body.email, role: 'gestor' },
        }),
      });
    }

    return route.continue();
  });
};

test.describe('cadastro de usuário', () => {
  test('valida campos obrigatórios e mensagens específicas', async ({ page }) => {
    await mockCadastroApi(page);
    await page.goto('/cadastro');

    await page.getByRole('button', { name: 'Cadastrar usuário' }).click();

    await expect(page.getByText('Informe o nome completo.')).toBeVisible();
    await expect(page.getByText('Informe o e-mail.')).toBeVisible();
    await expect(page.getByText('Informe a senha.')).toBeVisible();
    await expect(page.getByText('Confirme a senha.')).toBeVisible();
    await expect(page.getByText(/Você deve aceitar os termos/)).toBeVisible();
  });

  test('fluxo de sucesso com redirecionamento informado @critical', async ({ page }) => {
    await mockCadastroApi(page);
    await page.goto('/cadastro');

    await page.getByLabel('Nome completo').fill('Maria Ferreira');
    await page.getByLabel('E-mail').fill('maria@lab.com');
    await page.locator('#cadastro-senha').fill('Senha123!');
    await page.locator('#cadastro-confirmar-senha').fill('Senha123!');
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Cadastrar usuário' }).click();

    await expect(page.getByText('Cadastro realizado com sucesso.')).toBeVisible();
    await expect(page.getByText(/Redirecionando para o login em 5s/)).toBeVisible();
  });

  test('trata erro amigável de duplicidade e falha de API', async ({ page }) => {
    await mockCadastroApi(page);
    await page.goto('/cadastro');

    await page.getByLabel('Nome completo').fill('Maria Ferreira');
    await page.getByLabel('E-mail').fill('duplicado@lab.com');
    await page.locator('#cadastro-senha').fill('Senha123!');
    await page.locator('#cadastro-confirmar-senha').fill('Senha123!');
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Cadastrar usuário' }).click();
    await expect(page.getByText('Este e-mail já está cadastrado.')).toBeVisible();

    await page.getByLabel('E-mail').fill('erro@lab.com');
    await page.getByRole('button', { name: 'Cadastrar usuário' }).click();
    await expect(page.getByText('Falha interna ao registrar usuário.')).toBeVisible();
  });

  test('é responsiva em mobile', async ({ page }) => {
    await mockCadastroApi(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/cadastro');

    await expect(page.getByRole('heading', { name: 'Cadastro de usuário' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cadastrar usuário' })).toBeVisible();
  });
});
