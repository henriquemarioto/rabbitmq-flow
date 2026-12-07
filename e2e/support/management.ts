import { E2E } from './env';

/** Chamadas diretas à Management API (preparar e limpar o vhost dos testes). */
export async function management(method: string, path: string, body?: unknown): Promise<Response> {
  const { url, user, password } = E2E.management;
  const response = await fetch(`${url}/api${path}`, {
    method,
    headers: { Authorization: `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok && response.status !== 404) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  return response;
}

const vhostPath = () => encodeURIComponent(E2E.vhost);

export async function recreateVhost(): Promise<void> {
  await management('DELETE', `/vhosts/${vhostPath()}`);
  await management('PUT', `/vhosts/${vhostPath()}`, { description: 'RabbitMQ Flow e2e (temporary)' });
  await management('PUT', `/permissions/${vhostPath()}/${encodeURIComponent(E2E.management.user)}`, { configure: '.*', write: '.*', read: '.*' });
  await management('PUT', `/queues/${vhostPath()}/${encodeURIComponent(E2E.externalQueue)}`, { durable: true });
  const { username, password } = E2E.brokerUser;
  await management('PUT', `/users/${encodeURIComponent(username)}`, { password, tags: 'monitoring' });
  await management('PUT', `/permissions/${vhostPath()}/${encodeURIComponent(username)}`, { configure: '.*', write: '.*', read: '.*' });
}

export async function deleteVhost(): Promise<void> {
  await management('DELETE', `/vhosts/${vhostPath()}`);
  await management('DELETE', `/users/${encodeURIComponent(E2E.brokerUser.username)}`);
}
