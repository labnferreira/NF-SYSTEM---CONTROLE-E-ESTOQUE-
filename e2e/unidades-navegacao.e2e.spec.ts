import { test, expect } from '@playwright/test';
import { loginGestor, mockApi } from './_helpers';

test('gestor: abre estoque de uma unidade sem redirecionar para dashboard matriz @critical', async ({ page }) => {
  await mockApi(page, 'jatoba');
  await loginGestor(page);

  await page.getByRole('button', { name: /Unidades/ }).click();
  await expect(page.getByRole('heading', { name: 'Unidades' })).toBeVisible();

  await page.getByPlaceholder('Buscar unidade ou cidade...').fill('Jatobá');
  await page.getByRole('button', { name: 'Estoque', exact: true }).click();

  await expect(page).toHaveURL(/\/estoque-unidade\/jatoba$/);
  await expect(page.getByRole('heading', { name: /Estoque —/ })).toBeVisible();
});
