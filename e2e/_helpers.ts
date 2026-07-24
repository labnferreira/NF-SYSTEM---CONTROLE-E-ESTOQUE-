import { expect, Page } from '@playwright/test';

export const loginGestor = async (page: Page) => {
  await page.goto('/');
  const acessoRapidoGestor = page.getByRole('button', { name: /Estoque \(Matriz\) ID 0001/i });
  if (await acessoRapidoGestor.isVisible().catch(() => false)) {
    await acessoRapidoGestor.click();
  } else {
    await page.getByPlaceholder('0000').fill('0001');
    await page.getByPlaceholder('Primeiro nome ou usuário').fill('Estoque');
    await page.getByPlaceholder('••••••••').fill('123456');
    await page.getByRole('button', { name: 'Entrar' }).click();
  }
  await expect(page).toHaveURL(/\/(?:app(?:\/estoque)?|estoque-central)(?:$|[/?#])/);
  await expect(page.getByRole('heading', { name: /Estoque Central|Início/ })).toBeVisible();
};

export const loginUnidade = async (page: Page, slug = 'jatoba') => {
  await page.goto('/');
  await page.getByPlaceholder('0000').fill('1000');
  await page.getByPlaceholder('Primeiro nome ou usuário').fill(slug);
  await page.getByPlaceholder('••••••••').fill('123456');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible();
  await expect(page).toHaveURL(/\/app$/);
};

export const loginAuditoria = async (page: Page) => {
  await page.goto('/');
  const acessoRapidoAuditoria = page.getByRole('button', { name: /Auditoria ID 0002/i });
  if (await acessoRapidoAuditoria.isVisible().catch(() => false)) {
    await acessoRapidoAuditoria.click();
  } else {
    await page.getByPlaceholder('0000').fill('0002');
    await page.getByPlaceholder('Primeiro nome ou usuário').fill('Auditoria');
    await page.getByPlaceholder('••••••••').fill('123456');
    await page.getByRole('button', { name: 'Entrar' }).click();
  }
  await expect(page.getByRole('heading', { name: 'Solicitações' })).toBeVisible();
};

export const mockApi = async (page: Page, unidadeSlug = 'jatoba') => {
  const base = /\/functions\/v1\/make-server-6f68749b\//;
  const corsHeaders = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'authorization,content-type,x-user-role,x-user-email,x-unidade-slug',
  };

  await page.addInitScript(({ unidadeSlug }) => {
    const originalFetch = window.fetch.bind(window);
    (window as any).__e2e_fetch_hooked = true;
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : (input instanceof URL ? input.toString() : input.url);
      const method = String(init?.method || 'GET').toUpperCase();
      if (
        method === 'POST' &&
        url.includes(`/solicitacoes/${unidadeSlug}`)
      ) {
        (window as any).__e2e_solicitacao_posted = { url, method };
        return new Response(JSON.stringify({ ok: true, id: 'SOL-1' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return originalFetch(input as any, init);
    };
  }, { unidadeSlug });

  await page.route(base, async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    const path = new URL(url).pathname;

    if (method === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: corsHeaders, body: '' });
    }

    if (method === 'GET' && path.endsWith('/solicitacoes')) {
      return route.fulfill({
        contentType: 'application/json',
        headers: corsHeaders,
        body: JSON.stringify({ solicitacoes: [] }),
      });
    }

    if (method === 'GET' && url.includes('/catalogo')) {
      return route.fulfill({
        contentType: 'application/json',
        headers: corsHeaders,
        body: JSON.stringify({
          produtos: [
            {
              id: 'p1',
              codigo: 'ASO',
              nome: 'ASO',
              unidade: 'UN',
              qtdDisponivel: 2,
              classificacao: 'Coleta',
              validade: '01/12/2027',
              qtdPorApresentacao: 100,
              unidadesPorConteudo: 'UN',
              totalPorItem: 200,
            },
          ],
        }),
      });
    }

    if (method === 'GET' && url.includes(`/solicitacoes-unidade/${unidadeSlug}`)) {
      return route.fulfill({
        contentType: 'application/json',
        headers: corsHeaders,
        body: JSON.stringify({ solicitacoes: [] }),
      });
    }

    if (method === 'GET' && url.includes(`/estoque-unidade/${unidadeSlug}`)) {
      return route.fulfill({
        contentType: 'application/json',
        headers: corsHeaders,
        body: JSON.stringify({ produtos: [] }),
      });
    }

    if (method === 'POST' && url.includes(`/solicitacoes/${unidadeSlug}`)) {
      return route.fulfill({
        contentType: 'application/json',
        headers: corsHeaders,
        body: JSON.stringify({ ok: true, id: 'SOL-1' }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: corsHeaders,
      body: JSON.stringify({}),
    });
  });
};
