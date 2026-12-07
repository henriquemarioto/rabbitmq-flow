import { expect, test } from '@playwright/test';
import { activateEnv, loadScenario, node, open, resetAll, selectNode } from './support/dashboard';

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
  await selectNode(page, 'queue:payments.dlq-1');
  const inspector = page.locator('aside').filter({ has: page.getByRole('heading', { name: 'payments.dlq-1' }) });
  await expect(inspector.getByRole('heading', { name: 'Diagnosis' })).toBeVisible();
  // DLQ sem limites: diagnóstico informativo; DLQ não cobra consumers nem dead letter.
  await expect(inspector.getByText('No size or TTL limit')).toBeVisible();
  await expect(inspector.getByText('Messages but no consumers')).toHaveCount(0);
  await expect(inspector.getByRole('heading', { name: 'Trend' })).toBeVisible();
  await expect(inspector.getByTestId('drain-estimate')).toBeVisible();
});
