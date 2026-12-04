import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

/** Atalhos para a interface do dashboard. */
export const node = (page: Page, id: string): Locator => page.locator(`.react-flow__node[data-id="${id}"]`);
export const dialog = (page: Page): Locator => page.getByRole('dialog');

export async function open(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByText('Connected to broker')).toBeVisible();
}

/** Carrega um cenário pela API (mais rápido que pela UI quando o cenário não é o assunto do teste). */
export async function loadScenario(request: APIRequestContext, key: string): Promise<void> {
  const response = await request.post(`/api/scenarios/${key}`, { headers: { 'X-Requested-With': 'rabbitmq-flow' } });
  expect(response.ok(), await response.text()).toBe(true);
}

/** Apaga tudo o que o dashboard criou (cenários são aditivos, então os testes partem do zero). */
export async function resetAll(request: APIRequestContext): Promise<void> {
  const response = await request.post('/api/reset', { headers: { 'X-Requested-With': 'rabbitmq-flow' } });
  expect(response.ok(), await response.text()).toBe(true);
}

export async function selectNode(page: Page, id: string): Promise<void> {
  // Clica no nome do recurso (o corpo do card tem botões próprios).
  const name = id.slice(id.indexOf(':') + 1);
  await node(page, id).getByText(name, { exact: true }).first().click();
}
