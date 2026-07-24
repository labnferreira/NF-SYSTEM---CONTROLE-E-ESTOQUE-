import { test, expect } from '@playwright/test';
import { loginGestor, loginUnidade, mockApi } from './_helpers';

test('login gestor abre Início @critical', async ({ page }) => {
  await loginGestor(page);
  await expect(page).toHaveURL(/\/app$/);
});

test('login unidade abre Início @critical', async ({ page }) => {
  await mockApi(page, 'jatoba');
  await loginUnidade(page, 'jatoba');
  await expect(page).toHaveURL(/\/app$/);
});
