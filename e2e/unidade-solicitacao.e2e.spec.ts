import { test, expect } from '@playwright/test';
import { loginUnidade, mockApi } from './_helpers';

test('unidade: cria solicitação e envia (staging) @critical', async ({ page }) => {
  test.skip(!process.env.E2E_BASE_URL, 'Requer E2E_BASE_URL apontando para staging.');
  await loginUnidade(page, 'jatoba');

  await page.getByRole('button', { name: 'Nova Solicitação', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Compras' })).toBeVisible();

  const catalogoTable = page.locator('table').first();
  await expect(catalogoTable).toBeVisible();
  await catalogoTable.locator('tbody tr').first().getByTitle('Adicionar').click();

  await expect(page.getByText(/Itens da Solicitação \(1\)/)).toBeVisible();
  await page.getByRole('button', { name: /Enviar Solicitação/ }).click();
  await expect(page.getByText('Solicitação enviada!')).toBeVisible();
});

test('unidade: adiciona item ao carrinho (mock)', async ({ page }) => {
  await mockApi(page, 'jatoba');
  await loginUnidade(page, 'jatoba');

  await page.getByRole('button', { name: 'Nova Solicitação', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Compras' })).toBeVisible();

  const catalogoTable = page.locator('table').first();
  await expect(catalogoTable).toContainText('ASO');
  await catalogoTable.locator('tr', { hasText: 'ASO' }).getByTitle('Adicionar').click();

  await expect(page.getByText('Itens da Solicitação (1)')).toBeVisible();
});
