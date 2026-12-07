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
const userPath = () => `/users/${encodeURIComponent(E2E.brokerUser.username)}`;

export async function recreateVhost(): Promise<void> {
  // O PUT abaixo trocaria a senha de um usuário que já existe: se ele existir, pode ser de outra pessoa
  // (ou sobra de uma execução interrompida). Os testes param em vez de sobrescrevê-lo.
  const existing = await management('GET', userPath());
  if (existing.ok) {
    throw new Error(
      `The RabbitMQ user "${E2E.brokerUser.username}" already exists. The e2e tests create and delete it; ` +
        'remove it (if it is a leftover from an interrupted run) or point the tests to another broker.',
    );
  }
  await management('DELETE', `/vhosts/${vhostPath()}`);
  await management('PUT', `/vhosts/${vhostPath()}`, { description: 'RabbitMQ Flow e2e (temporary)' });
  await management('PUT', `/permissions/${vhostPath()}/${encodeURIComponent(E2E.management.user)}`, { configure: '.*', write: '.*', read: '.*' });
  await management('PUT', `/queues/${vhostPath()}/${encodeURIComponent(E2E.externalQueue)}`, { durable: true });
  const { username, password } = E2E.brokerUser;
  await management('PUT', userPath(), { password, tags: 'monitoring' });
  await management('PUT', `/permissions/${vhostPath()}/${encodeURIComponent(username)}`, { configure: '.*', write: '.*', read: '.*' });
}

/** Apaga o vhost e o usuário dos testes; uma falha num não impede a outra remoção. */
export async function deleteVhost(): Promise<void> {
  try {
    await management('DELETE', `/vhosts/${vhostPath()}`);
  } finally {
    await management('DELETE', userPath());
  }
}
