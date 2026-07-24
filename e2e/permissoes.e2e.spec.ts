import { test, expect } from '@playwright/test';
import { loginAuditoria, loginUnidade, mockApi } from './_helpers';

test('unidade: não acessa estoque central (redirect) @critical', async ({ page }) => {
  await mockApi(page, 'jatoba');
  await loginUnidade(page, 'jatoba');

  await page.goto('/estoque-central');
  await expect(page).toHaveURL(/\/app$/);
});

test('unidade: slug não pode ser trocado na URL (redirect) @critical', async ({ page }) => {
  await mockApi(page, 'jatoba');
  await loginUnidade(page, 'jatoba');

  await page.goto('/estoque-unidade/outra');
  await expect(page).toHaveURL(/\/app$/);
});

test('auditoria: não acessa dashboard matriz (redirect) @critical', async ({ page }) => {
  await mockApi(page, 'jatoba');
  await loginAuditoria(page);

  await page.goto('/dashboard-matriz');
  await expect(page).toHaveURL(/\/solicitacoes$/);
});
