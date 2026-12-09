import { expect, test } from '@playwright/test';
import { activateEnv, dialog, loadScenario, node, open, resetAll, selectNode } from './support/dashboard';
import { E2E } from './support/env';

/** Header anti-CSRF: exigido também nas leituras só de administrador ou auditadas. */
const CSRF = { 'X-Requested-With': 'rabbitmq-flow' };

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

test('the health panel explains the checks and definitions.json exports the vhost', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /Tools/ }).click();
  await page.getByRole('menuitem', { name: /Health/ }).click();
  const health = dialog(page);
  await expect(health.getByText('RabbitMQ version')).toBeVisible();
  await expect(health.getByText(/The broker runs RabbitMQ \d/)).toBeVisible();
  await expect(health.getByText('Passed checks')).toBeVisible();
  await health.getByRole('button', { name: 'Close' }).click();
  await expect(dialog(page)).toHaveCount(0);

  // O menu baixa com fetch (levando o header anti-CSRF) e salva com o nome sugerido pelo servidor.
  await page.getByRole('button', { name: /Tools/ }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Export definitions/ }).click()]);
  expect(file.suggestedFilename()).toContain('definitions-flow-e2e-');

  const definitions = await page.request.get('/api/topology/definitions', { headers: CSRF });
  expect(definitions.ok()).toBe(true);
  expect(definitions.headers()['content-disposition']).toContain('definitions-flow-e2e-');
  const body = (await definitions.json()) as { queues: { name: string; vhost: string }[]; exchanges: { name: string }[] };
  expect(body.queues).toContainEqual(expect.objectContaining({ name: 'payments-1', vhost: E2E.vhost }));
  expect(body.exchanges.some((e) => e.name.startsWith('amq.'))).toBe(false);
});

test('the environment diff compares the active vhost with another one, admins only', async ({ request, browser }) => {
  const diff = await request.get(`/api/diff?with=env&vhost=${encodeURIComponent('/')}`, { headers: CSRF });
  expect(diff.ok(), await diff.text()).toBe(true);
  const view = (await diff.json()) as { left: { vhost: string }; right: { vhost: string }; diff: { queues: { missing: string[] } } };
  expect(view.left.vhost).toBe(E2E.vhost);
  expect(view.right.vhost).toBe('/');
  expect(view.diff.queues.missing).toContain('payments-1');

  // A mesma conexão e o mesmo vhost não são comparados.
  expect((await request.get(`/api/diff?with=env&vhost=${encodeURIComponent(E2E.vhost)}`, { headers: CSRF })).status()).toBe(400);

  const viewer = await browser.newContext({ httpCredentials: E2E.viewer });
  for (const path of ['/api/diff?with=env', '/api/diagnostics', '/api/topology/definitions']) {
    expect((await viewer.request.get(path, { headers: CSRF })).status(), path).toBe(403);
    // Sem o header anti-CSRF (ex.: link ou <img> de outro site), nem o admin dispara essas leituras.
    expect((await request.get(path)).status(), path).toBe(403);
  }
  await viewer.close();
});

test('the command palette finds a queue and opens it (Ctrl+K)', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  await expect(palette).toBeVisible();
  await palette.getByRole('combobox').fill('paydlq');
  await expect(palette.getByRole('option').first()).toContainText('payments.dlq-1');
  await page.keyboard.press('Enter');
  await expect(palette).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'payments.dlq-1' })).toBeVisible();

  // Esc fecha sem executar nada.
  await page.keyboard.press('Control+k');
  await expect(palette).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(palette).toHaveCount(0);
});
