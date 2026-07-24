import { test, expect, Page } from '@playwright/test';
import { loginGestor, loginUnidade, mockApi } from './_helpers';

const assertNoHorizontalScroll = async (page: Page) => {
  const diff = await page.evaluate(() => {
    const doc = document.documentElement;
    return Math.max(0, doc.scrollWidth - window.innerWidth);
  });
  expect(diff).toBeLessThanOrEqual(1);
};

const assertMainFits = async (page: Page) => {
  const hasMain = await page.locator('main').count();
  if (!hasMain) return;
  const ok = await page.locator('main').first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.left >= -1 && r.right <= window.innerWidth + 1;
  });
  expect(ok).toBe(true);
};

const viewports = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1280, height: 720 },
] as const;

test.describe('responsividade', () => {
  for (const vp of viewports) {
    test(`páginas públicas sem overflow horizontal (${vp.name})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      await page.goto('/');
      await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
      await assertNoHorizontalScroll(page);

      await page.goto('/cadastro');
      await expect(page.getByRole('heading', { name: 'Cadastro de usuário' })).toBeVisible();
      await assertNoHorizontalScroll(page);
    });

    test(`módulo gestor sem overflow horizontal (${vp.name}) @critical`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await mockApi(page);
      await loginGestor(page);

      await assertNoHorizontalScroll(page);
      await assertMainFits(page);

      await page.goto('/estoque-central');
      await expect(page.getByText('Estoque Central')).toBeVisible();
      await assertNoHorizontalScroll(page);
      await assertMainFits(page);

      await page.goto('/selecionar-unidade');
      await expect(page.getByRole('heading', { name: 'Unidades' })).toBeVisible();
      await assertNoHorizontalScroll(page);
    });

    test(`módulo unidade sem overflow horizontal (${vp.name}) @critical`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await mockApi(page, 'jatoba');
      await loginUnidade(page, 'jatoba');

      await assertNoHorizontalScroll(page);
      await assertMainFits(page);

      await page.goto('/nova-solicitacao/jatoba');
      await expect(page.getByRole('heading', { name: 'Compras' })).toBeVisible();
      await assertNoHorizontalScroll(page);

      await page.goto('/estoque-unidade/jatoba');
      await expect(page.getByRole('heading', { name: /Estoque/ })).toBeVisible();
      await assertNoHorizontalScroll(page);
    });
  }
});
