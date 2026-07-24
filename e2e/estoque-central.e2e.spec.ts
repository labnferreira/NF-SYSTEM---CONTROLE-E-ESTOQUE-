import { test, expect } from '@playwright/test';
import { loginGestor } from './_helpers';

const abrirPaginaEstoque = async (page: Parameters<typeof loginGestor>[0]) => {
  await loginGestor(page);
  if (await page.getByRole('heading', { name: 'Estoque Central' }).isVisible().catch(() => false)) {
    return;
  }
  await page.getByRole('link', { name: 'Estoque' }).click();
  await expect(page.getByRole('heading', { name: 'Estoque Central' })).toBeVisible();
};

test('estoque central: adiciona item manual e finaliza entrada @critical', async ({ page }) => {
  await abrirPaginaEstoque(page);

  await page.getByRole('button', { name: 'Adicionar Produto' }).click();
  await expect(page.getByRole('heading', { name: 'Adicionar Produto' })).toBeVisible();

  await page.getByRole('button', { name: 'Adicionar Item' }).click();
  await page.getByPlaceholder('Ex: Açúcar União 1kg').fill('Item E2E');

  await page.locator('label', { hasText: 'Quantidade Total *' }).locator('..').locator('input').fill('2');
  await page.locator('label', { hasText: 'Qtd. por Apresentação *' }).locator('..').locator('input').fill('100');
  await page.locator('label', { hasText: 'Unid. por Conteúdo *' }).locator('..').locator('select').selectOption('UN');

  await page.getByPlaceholder('Lote').fill('L1');
  await page.getByPlaceholder('DD/MM/AAAA').fill('01/12/2030');

  await page.getByRole('button', { name: 'Adicionar à Lista' }).click();
  await expect(page.getByText('Produtos Adicionados')).toBeVisible();
  await expect(page.getByText('Item E2E')).toBeVisible();

  await page.getByRole('button', { name: /Finalizar Entrada/ }).click();
  await expect(page.getByRole('heading', { name: 'Cadastro concluído' })).toBeVisible();
});

test('estoque central: botão de criar grupo abre o modal existente', async ({ page }) => {
  await abrirPaginaEstoque(page);

  await page.getByRole('button', { name: 'Adicionar Produto' }).click();
  await expect(page.getByRole('heading', { name: 'Adicionar Produto' })).toBeVisible();

  await page.getByRole('button', { name: 'Adicionar Item' }).click();
  await page.getByRole('button', { name: 'Criar grupo' }).click();

  await expect(page.getByRole('heading', { name: 'Novo grupo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Criar grupo' })).toBeVisible();
});

test('estoque central: botão de criar classificação abre o modal existente', async ({ page }) => {
  await abrirPaginaEstoque(page);

  await page.getByRole('button', { name: 'Adicionar Produto' }).click();
  await expect(page.getByRole('heading', { name: 'Adicionar Produto' })).toBeVisible();

  await page.getByRole('button', { name: 'Adicionar Item' }).click();
  await page.getByRole('button', { name: 'Criar classificação' }).first().click();

  await expect(page.getByRole('heading', { name: 'Nova classificação' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Criar classificação' })).toBeVisible();
});
