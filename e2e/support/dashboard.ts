import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { E2E } from './env';

/** Atalhos para a interface do dashboard. */
export const node = (page: Page, id: string): Locator => page.locator(`.react-flow__node[data-id="${id}"]`);
export const dialog = (page: Page): Locator => page.getByRole('dialog');

/**
 * Headers de uma escrita feita direto pela API: CSRF e a conexão que o teste espera estar ativa
 * (a do `.env`, no vhost dos testes). O servidor recusa escritas para outra conexão.
 */
export function writeHeaders(connectionId = 'env', vhost: string = E2E.vhost): Record<string, string> {
  return { 'X-Requested-With': 'rabbitmq-flow', 'X-Connection-Id': connectionId, 'X-Connection-Vhost': encodeURIComponent(vhost) };
}

/** Abre o canvas da conexão ativa. */
export async function open(page: Page): Promise<void> {
  await page.goto('/canvas');
  await expect(page.getByText('Connected to broker')).toBeVisible();
}

/** Abre a seção Playground da barra lateral (fechada por padrão): producers, consumers, cenários e limpeza. */
export async function expandPlayground(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: /Playground/ });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

/** Ativa a conexão do `.env` (estado esperado pelos testes do canvas). */
export async function activateEnv(request: APIRequestContext): Promise<void> {
  const response = await request.post('/api/connections/env/activate', { headers: { 'X-Requested-With': 'rabbitmq-flow' }, data: {} });
  expect(response.ok(), await response.text()).toBe(true);
}

/** Carrega um cenário pela API (mais rápido que pela UI quando o cenário não é o assunto do teste). */
export async function loadScenario(request: APIRequestContext, key: string): Promise<void> {
  const response = await request.post(`/api/scenarios/${key}`, { headers: writeHeaders() });
  expect(response.ok(), await response.text()).toBe(true);
}

/** Apaga tudo o que o dashboard criou (cenários são aditivos, então os testes partem do zero). */
export async function resetAll(request: APIRequestContext): Promise<void> {
  const response = await request.post('/api/reset', { headers: writeHeaders() });
  expect(response.ok(), await response.text()).toBe(true);
}

export async function selectNode(page: Page, id: string): Promise<void> {
  // Clica no nome do recurso (o corpo do card tem botões próprios).
  const name = id.slice(id.indexOf(':') + 1);
  await node(page, id).getByText(name, { exact: true }).first().click();
}
