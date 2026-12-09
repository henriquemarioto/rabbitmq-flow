import { readFile, writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { activateEnv, dialog, expandPlayground, loadScenario, node, open, resetAll, selectNode, writeHeaders } from './support/dashboard';
import { E2E } from './support/env';

test.describe.configure({ mode: 'serial' });

test('adds a scenario from the sidebar and messages flow through it', async ({ page }) => {
  await resetAll(page.request); // parte do canvas vazio: o cenário ganha o número 1
  await open(page);
  await expandPlayground(page);
  await page.getByRole('button', { name: /Dead Letter Queue/ }).click();

  await expect(node(page, 'queue:payments-1')).toBeVisible();
  await expect(page.locator('.react-flow__node-consumer')).toHaveCount(1);
  // O consumer rejeita ~30%: mensagens chegam na DLQ e o alerta aparece.
  await expect(node(page, 'queue:payments.dlq-1').getByText('Dead letters waiting')).toBeVisible({ timeout: 30_000 });
});

test('scenarios are additive: a second copy gets the next number and keeps the first', async ({ page }) => {
  await open(page);
  await expandPlayground(page);
  await page.getByRole('button', { name: /Dead Letter Queue/ }).click();
  await expect(node(page, 'queue:payments-2')).toBeVisible();
  await expect(node(page, 'queue:payments-1')).toBeVisible();
  await expect(page.locator('.react-flow__node-consumer')).toHaveCount(2);

  // Volta ao estado esperado pelos próximos testes (só a instância 1).
  await resetAll(page.request);
  await loadScenario(page.request, 'dlq');
});

test('deleting a queue requires typing its name', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /Queue\s*Stores messages/ }).click();
  await dialog(page).locator('input').first().fill('e2e.temp');
  await dialog(page).getByRole('button', { name: 'Create' }).click();
  await expect(node(page, 'queue:e2e.temp')).toBeVisible();

  await selectNode(page, 'queue:e2e.temp');
  await page.getByRole('button', { name: 'Delete queue' }).click();
  const confirm = dialog(page).getByRole('button', { name: 'Delete queue' });
  await expect(confirm).toBeDisabled();
  await dialog(page).locator('input').fill('e2e.tem');
  await expect(confirm).toBeDisabled();
  await dialog(page).locator('input').fill('e2e.temp');
  await confirm.click();
  await expect(node(page, 'queue:e2e.temp')).toHaveCount(0);
});

test('queues created outside the dashboard are read-only', async ({ page }) => {
  await open(page);
  const external = node(page, `queue:${E2E.externalQueue}`);
  await expect(external.getByText('external', { exact: true })).toBeVisible();
  await selectNode(page, `queue:${E2E.externalQueue}`);
  await expect(page.getByRole('button', { name: 'Delete queue' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Purge', exact: true }).last()).toBeDisabled();
});

test('the viewer profile can look but not change anything', async ({ browser }) => {
  const context = await browser.newContext({ httpCredentials: E2E.viewer, viewport: { width: 1600, height: 950 } });
  const page = await context.newPage();
  await open(page);
  await expect(page.getByText(`${E2E.viewer.username} · viewer`)).toBeVisible();
  await expect(node(page, 'queue:payments-1')).toBeVisible();
  await expect(page.getByRole('button', { name: /Queue\s*Stores messages/ })).toBeDisabled();
  await expandPlayground(page);
  await expect(page.getByRole('button', { name: /Dead Letter Queue/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Import' })).toBeDisabled();
  // A API também recusa, mesmo chamada diretamente.
  const response = await page.request.post('/api/reset', { headers: await writeHeaders(page.request) });
  expect(response.status()).toBe(403);
  await context.close();
});

test('the search filter narrows the canvas', async ({ page }) => {
  await open(page);
  await expect(node(page, `queue:${E2E.externalQueue}`)).toBeVisible();
  await page.getByPlaceholder(/Filter by name/).fill('*.dlq*');
  await expect(node(page, `queue:${E2E.externalQueue}`)).toHaveCount(0);
  await expect(node(page, 'queue:payments.dlq-1')).toBeVisible();
  // Vizinhos de um salto continuam (a DLX que alimenta a DLQ).
  await expect(node(page, 'exchange:payments.dlx-1')).toBeVisible();
  await page.getByPlaceholder(/Filter by name/).fill('');
  await expect(node(page, `queue:${E2E.externalQueue}`)).toBeVisible();
});

test('dead letters can be moved back to their original queue', async ({ page }) => {
  await open(page);
  await expect(node(page, 'queue:payments.dlq-1').getByText('Dead letters waiting')).toBeVisible({ timeout: 30_000 });
  await selectNode(page, 'queue:payments.dlq-1');
  await page.getByRole('button', { name: 'Move messages…' }).click();
  await dialog(page).getByRole('button', { name: 'Continue' }).click();
  await dialog(page).locator('input').fill('payments.dlq-1');
  await dialog(page).getByRole('button', { name: 'Move messages' }).click();
  await expect(page.getByText(/Moved [1-9]\d*;/)).toBeVisible();
});

test('the interface switches between English and Portuguese', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'PT', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Ajuda' })).toBeVisible();
  await expect(page.getByText('Conectado ao broker')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Ajuda' })).toBeVisible(); // escolha persiste
  await page.getByRole('button', { name: 'EN', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Help' })).toBeVisible();
});

test('a topology exported from the dashboard can be imported back', async ({ page }, testInfo) => {
  await open(page);
  const exported = await page.request.get('/api/topology/export?scope=managed');
  expect(exported.ok()).toBe(true);
  const snapshot = await exported.json();
  expect(snapshot.queues.map((q: { name: string }) => q.name).sort()).toEqual(['payments-1', 'payments.dlq-1']);
  const file = testInfo.outputPath('topology.json');
  await writeFile(file, JSON.stringify(snapshot));

  await expandPlayground(page);
  await page.getByRole('button', { name: 'Clear what I created' }).click();
  await dialog(page).locator('input').fill('clear');
  await dialog(page).getByRole('button', { name: 'Clear' }).click();
  await expect(node(page, 'queue:payments-1')).toHaveCount(0);
  await expect(node(page, `queue:${E2E.externalQueue}`)).toBeVisible(); // externos nunca são apagados

  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import' }).click();
  await (await chooser).setFiles(file);
  await expect(dialog(page)).toContainText('2 queue(s)');
  await dialog(page).getByRole('button', { name: 'Import' }).click();
  await expect(node(page, 'queue:payments-1')).toBeVisible();
  await expect(node(page, 'queue:payments.dlq-1')).toBeVisible();

  // Importar de novo o mesmo arquivo: tudo já existe, nada é criado.
  const again = await page.request.post('/api/topology/import', { data: JSON.parse(await readFile(file, 'utf8')), headers: await writeHeaders(page.request) });
  expect(again.status()).toBe(409);
  expect(await again.json()).not.toHaveProperty('code'); // conflito de nomes, não conexão trocada
});

test.beforeAll(async ({ request }) => {
  // Garante o estado de partida mesmo rodando um teste isolado (`-g`): o primeiro teste recarrega pela UI.
  await activateEnv(request);
  await resetAll(request);
  await loadScenario(request, 'dlq');
});

