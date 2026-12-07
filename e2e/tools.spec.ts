import { expect, test } from '@playwright/test';
import { activateEnv, dialog, loadScenario, node, open, resetAll, selectNode } from './support/dashboard';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ request }) => {
  await activateEnv(request);
  await resetAll(request);
  await loadScenario(request, 'dlq');
});

test('the routing tester shows where a message would go and highlights the path', async ({ page }) => {
  await open(page);
  await selectNode(page, 'exchange:payments-1');
  await page.getByRole('button', { name: 'Test routing' }).click();

  const panel = page.getByRole('region', { name: 'Routing tester' });
  await expect(panel.getByRole('combobox')).toHaveValue('payments-1');
  await panel.getByRole('textbox', { name: 'Routing key' }).fill('payment');
  await panel.getByRole('button', { name: 'Test', exact: true }).click();

  const result = panel.getByTestId('routing-result');
  await expect(result.getByRole('button', { name: 'payments-1' })).toBeVisible();
  await expect(node(page, 'queue:payments-1')).toHaveClass(/route-hit/);
  await expect(node(page, 'queue:payments.dlq-1')).toHaveClass(/route-dim/);

  // Chave errada: nada é roteado e o binding mais parecido aparece como sugestão.
  await panel.getByRole('textbox', { name: 'Routing key' }).fill('paymnt');
  await panel.getByRole('button', { name: 'Test', exact: true }).click();
  await expect(result).toContainText('No queue would receive this message.');
  await expect(result).toContainText('Closest bindings');
  await expect(result.locator('code', { hasText: 'payment' })).toBeVisible();

  await panel.getByRole('button', { name: 'Close' }).click();
  await expect(panel).toHaveCount(0);
  await expect(node(page, 'queue:payments.dlq-1')).not.toHaveClass(/route-dim/);
});

test('the queue inspector shows the diagnosis and the trend', async ({ page }) => {
  await open(page);
  // Trocar de fila remonta o painel (regressão: chaves repetidas duplicavam as seções).
  await selectNode(page, 'queue:payments-1');
  await selectNode(page, 'queue:payments.dlq-1');
  const inspector = page.locator('aside').filter({ has: page.getByRole('heading', { name: 'payments.dlq-1' }) });
  await expect(inspector.getByRole('heading', { name: 'Diagnosis' })).toBeVisible();
  // DLQ sem limites: diagnóstico informativo; DLQ não cobra consumers nem dead letter.
  await expect(inspector.getByText('No size or TTL limit')).toBeVisible();
  await expect(inspector.getByText('Messages but no consumers')).toHaveCount(0);
  await expect(inspector.getByRole('heading', { name: 'Trend' })).toBeVisible();
  await expect(inspector.getByTestId('drain-estimate')).toBeVisible();
  await expect(inspector.getByRole('heading', { name: 'Diagnosis' })).toHaveCount(1);
});

test('the message browser reads, groups, exports and republishes dead letters', async ({ page }) => {
  await open(page);
  await expect(node(page, 'queue:payments.dlq-1').getByText('Dead letters waiting')).toBeVisible({ timeout: 30_000 });
  await selectNode(page, 'queue:payments.dlq-1');
  await page.getByRole('button', { name: 'Message browser…' }).click();

  const browser = dialog(page).filter({ hasText: 'Messages in "payments.dlq-1"' });
  await browser.getByRole('button', { name: 'Read messages' }).click();
  await expect(browser.getByTestId('browser-message').first()).toBeVisible();
  await browser.getByText('Group by dead-letter reason').click();
  await expect(browser.getByRole('heading', { name: /rejected · from "payments-1"/ })).toBeVisible();
  await browser.getByRole('textbox', { name: /Search payload/ }).fill('payment');
  await expect(browser.getByTestId('browser-message').first()).toBeVisible();

  const download = page.waitForEvent('download');
  await browser.getByRole('button', { name: 'Download NDJSON' }).click();
  expect((await download).suggestedFilename()).toMatch(/^payments\.dlq-1-.*\.ndjson$/);

  // Republicar sugere a fila de origem (x-death) e passa pela rota de publicação de sempre.
  await browser.getByRole('button', { name: 'Edit and republish…' }).first().click();
  const form = dialog(page).filter({ hasText: 'Republish a copy' });
  await expect(form.getByRole('combobox', { name: 'Queue' })).toHaveValue('payments-1');
  await expect(form.getByRole('textbox', { name: /Headers/ })).toHaveValue(/x-flow-republished=true/);
  await expect(form.getByRole('textbox', { name: /Headers/ })).not.toHaveValue(/x-death/);
  await form.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Copy republished')).toBeVisible();
  await browser.getByRole('button', { name: 'Close' }).click();
  await expect(browser).toHaveCount(0);
});

test('the declaration code uses the exact queue arguments', async ({ page }) => {
  await open(page);
  await selectNode(page, 'queue:payments-1');
  await page.getByRole('button', { name: 'Declaration code…' }).click();
  const code = dialog(page).getByTestId('generated-code');
  await dialog(page).getByRole('tab', { name: 'Node.js (amqplib)' }).click();
  await expect(code).toContainText("await channel.assertQueue('payments-1', {");
  await expect(code).toContainText("await channel.bindQueue('payments-1', 'payments-1', 'payment');");
  await dialog(page).getByRole('tab', { name: 'Python (pika)' }).click();
  await expect(code).toContainText("queue='payments-1',");
  await dialog(page).getByRole('button', { name: 'Close' }).click();
});
