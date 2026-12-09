import { expect, test, type APIRequestContext } from '@playwright/test';
import { activateEnv, dialog, writeHeaders } from './support/dashboard';
import { E2E } from './support/env';

test.describe.configure({ mode: 'serial' });

const csrf = { 'X-Requested-With': 'rabbitmq-flow' };
const amqpHost = new URL(E2E.amqpUrl.replace(/^amqps?:/, 'http:'));
/** URL colada no formulário: usuário próprio dos testes, com a senha que nunca pode voltar na API. */
const pastedUrl = `${E2E.amqpUrl.startsWith('amqps') ? 'amqps' : 'amqp'}://${E2E.brokerUser.username}:${E2E.brokerUser.password}@${amqpHost.host}/${encodeURIComponent(E2E.vhost)}`;

interface Summary {
  id: string;
  name: string;
  endpoint: unknown;
}

async function connections(request: APIRequestContext): Promise<{ text: string; list: Summary[] }> {
  const response = await request.get('/api/connections');
  expect(response.ok()).toBe(true);
  const text = await response.text();
  return { text, list: (JSON.parse(text) as { connections: Summary[] }).connections };
}

/** Apaga as conexões salvas pelos testes (a do `.env` fica). */
async function deleteSaved(request: APIRequestContext): Promise<void> {
  for (const connection of (await connections(request)).list.filter((c) => c.id !== 'env')) {
    await request.delete(`/api/connections/${connection.id}?confirm=${encodeURIComponent(connection.name)}`, { headers: csrf });
  }
}

test.beforeAll(async ({ request }) => {
  await deleteSaved(request);
});

test.afterAll(async ({ request }) => {
  // Os testes do canvas esperam a conexão do `.env` ativa.
  await activateEnv(request);
  await deleteSaved(request);
});

test('the home screen lists the environment connection, which cannot be edited', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Connections' })).toBeVisible();
  const env = page.getByRole('article', { name: 'Environment (.env)' });
  await expect(env).toBeVisible();
  await expect(env.getByText('environment (.env)', { exact: true })).toBeVisible();
  await expect(env.getByRole('button', { name: 'Open' })).toBeEnabled();
  await expect(env.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expect(env.getByRole('button', { name: 'Delete' })).toHaveCount(0);
});

test('a pasted URL creates a tested connection whose password never comes back', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /New connection/ }).first().click();
  const form = dialog(page);
  await form.getByLabel('Paste a connection URL (optional)').fill(pastedUrl);
  await form.getByLabel('Paste a connection URL (optional)').blur();
  await expect(form.getByLabel('Host', { exact: true })).toHaveValue(amqpHost.hostname);
  await expect(form.getByLabel('Username', { exact: true })).toHaveValue(E2E.brokerUser.username);
  await expect(form.getByLabel('Paste a connection URL (optional)')).toHaveValue(''); // a URL com senha não fica à vista
  await form.getByLabel('Name', { exact: true }).fill('E2E saved');
  await form.getByLabel('Management API URL').fill(E2E.management.url);

  await form.getByRole('button', { name: 'Test connection' }).click();
  await expect(form.getByText(/^OK \(\d+ ms\)$/)).toBeVisible();
  await expect(form.getByText(/^OK · RabbitMQ/)).toBeVisible();

  await form.getByRole('button', { name: 'Save connection' }).click();
  await expect(dialog(page)).toHaveCount(0);
  const card = page.getByRole('article', { name: 'E2E saved' });
  await expect(card).toBeVisible();

  const { text } = await connections(page.request);
  expect(text).toContain('E2E saved');
  expect(text).not.toContain(E2E.brokerUser.password);

  await card.getByRole('button', { name: 'Open' }).click();
  await expect(page).toHaveURL(/\/canvas$/);
  await expect(page.getByText('Connected to broker')).toBeVisible();
  await expect(page.locator('header').getByText('E2E saved', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Virtual host')).toHaveValue(E2E.vhost);
});

test('a production connection opens read-only', async ({ page }) => {
  const created = await page.request.post('/api/connections', {
    headers: csrf,
    data: {
      name: 'E2E prod',
      environment: 'prod',
      host: amqpHost.hostname,
      port: Number(amqpHost.port || 5672),
      vhost: E2E.vhost,
      username: E2E.brokerUser.username,
      password: E2E.brokerUser.password,
      managementUrl: E2E.management.url,
    },
  });
  expect(created.ok(), await created.text()).toBe(true);
  expect(await created.text()).not.toContain(E2E.brokerUser.password);

  await page.goto('/');
  const card = page.getByRole('article', { name: 'E2E prod' });
  await expect(card.getByText('Production')).toBeVisible();
  await expect(card.getByText('read-only')).toBeVisible();
  await card.getByRole('button', { name: 'Open' }).click();
  await expect(page.getByText('Connected to broker')).toBeVisible();
  await expect(page.getByText('Read-only (connection)')).toBeVisible();
  await expect(page.getByRole('button', { name: /Queue\s*Stores messages/ })).toBeDisabled();
});

test('writes for a connection that is no longer active are refused', async ({ request }) => {
  // A conexão ativa agora é a "E2E prod": uma escrita pensada para a do `.env` não pode cair nela.
  const response = await request.post('/api/reset', { headers: await writeHeaders(request, 'env', E2E.vhost) });
  expect(response.status()).toBe(409);
  expect(await response.json()).toMatchObject({ code: 'CONNECTION_CHANGED' });
});

test('the viewer cannot activate connections', async ({ browser }) => {
  const context = await browser.newContext({ httpCredentials: E2E.viewer });
  const response = await context.request.post('/api/connections/env/activate', { headers: csrf, data: {} });
  expect(response.status()).toBe(403);
  const test = await context.request.post('/api/connections/test', { headers: csrf, data: { host: 'localhost' } });
  expect(test.status()).toBe(403);
  await context.close();
});

test('the viewer sees no address, user or TLS data of any connection', async ({ browser }) => {
  const context = await browser.newContext({ httpCredentials: E2E.viewer, viewport: { width: 1600, height: 950 } });
  const response = await context.request.get('/api/connections');
  expect(response.ok()).toBe(true);
  const text = await response.text();
  const list = (JSON.parse(text) as { connections: Summary[] }).connections;
  // A do `.env` e as salvas pelos testes anteriores.
  expect(list.map((c) => c.name)).toEqual(expect.arrayContaining(['Environment (.env)', 'E2E saved', 'E2E prod']));
  for (const connection of list) expect(connection.endpoint, connection.name).toBeNull();
  expect(text).not.toContain(E2E.brokerUser.username);
  expect(text).not.toContain(E2E.brokerUser.password);
  expect(text).not.toContain(E2E.management.url);
  expect(text).not.toMatch(/"host"|"username"|"managementUrl"|"hasCa"/);

  const page = await context.newPage();
  await page.goto('/');
  const card = page.getByRole('article', { name: 'E2E saved' });
  await expect(card).toBeVisible();
  await expect(card.getByText('Hidden: only admins see the address and user')).toBeVisible();
  await expect(card.getByText(E2E.brokerUser.username)).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await expect(page.getByRole('article', { name: 'Environment (.env)' }).getByText('Hidden: only admins see the address and user')).toBeVisible();
  await context.close();
});
