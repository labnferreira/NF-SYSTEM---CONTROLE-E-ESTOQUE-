import { test, expect } from '@playwright/test';
import { loginGestor } from './_helpers';

test('gestor: aprova e envia solicitação pendente @critical', async ({ page }) => {
  const unidadeSlug = 'jatoba';
  const base = /\/functions\/v1\/make-server-6f68749b\//;

  const state = {
    solicitacoes: [] as any[],
  };
  state.solicitacoes = [
    {
      id: 'SOL-12345678',
      unidadeSlug,
      unidadeNome: 'Jatobá',
      criadaEm: new Date().toISOString(),
      status: 'Pendente',
      itens: [{ id: 'it1', produto: 'ASO', codigo: 'ASO', unidade: 'UN', quantidade: 1 }],
    },
  ];
  const corsHeaders = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'authorization,content-type,x-user-role,x-user-email,x-unidade-slug',
  };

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
        body: JSON.stringify({ solicitacoes: state.solicitacoes }),
      });
    }

    const matchGetSol = path.match(/\/solicitacoes\/([^/]+)$/);
    if (method === 'GET' && matchGetSol) {
      const id = matchGetSol[1];
      const solicitacao = state.solicitacoes.find((s) => s.id === id) ?? null;
      return route.fulfill({
        contentType: 'application/json',
        headers: corsHeaders,
        body: JSON.stringify({ solicitacao }),
      });
    }

    const matchStatus = path.match(/\/solicitacoes\/([^/]+)\/status$/);
    if (method === 'POST' && matchStatus) {
      const id = matchStatus[1];
      const body = (() => {
        try {
          return JSON.parse(route.request().postData() || '{}');
        } catch {
          return {};
        }
      })();
      const status = String(body?.status || '');
      state.solicitacoes = state.solicitacoes.map((s) => (s.id === id ? { ...s, status } : s));
      return route.fulfill({ contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ ok: true }) });
    }

    const matchEnviar = path.match(/\/solicitacoes\/([^/]+)\/enviar$/);
    if (method === 'POST' && matchEnviar) {
      const id = matchEnviar[1];
      state.solicitacoes = state.solicitacoes.map((s) => (s.id === id ? { ...s, status: 'Enviada' } : s));
      return route.fulfill({ contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ ok: true }) });
    }

    if (method === 'GET' && path.endsWith('/produtos')) {
      return route.fulfill({
        contentType: 'application/json',
        headers: corsHeaders,
        body: JSON.stringify({
          produtos: [
            {
              id: 'p1',
              codigo: 'ASO',
              nome: 'ASO',
              lote: 'L1',
              validade: '01/12/2027',
              unidade: 'UN',
              qtdDisponivel: 10,
              qtdReservada: 0,
              localizacao: 'A1',
              fornecedor: 'Fornecedor',
            },
          ],
        }),
      });
    }

    return route.fulfill({ status: 200, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({}) });
  });

  await loginGestor(page);
  await page.getByRole('button', { name: 'Solicitações' }).click();
  await expect(page.getByText('1 solicitação(ões)')).toBeVisible();

  await page.getByRole('button', { name: /Abrir/ }).click();
  await expect(page.getByText('Separação — Solicitação')).toBeVisible();

  await page.getByRole('button', { name: 'Aprovar' }).click();
  await expect(page.getByText(/Aprovada/)).toBeVisible();

  await page.getByRole('combobox').selectOption('p1');
  await page.getByRole('button', { name: 'Enviar Itens' }).click();

  await expect(page).toHaveURL(/\/solicitacoes$/);
  await expect(page.getByRole('cell', { name: 'Enviada' }).first()).toBeVisible();
});
