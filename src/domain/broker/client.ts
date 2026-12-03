/**
 * Aplicações reais conectadas ao broker (lidas da Management API), agrupadas por aplicação.
 * São só leitura no dashboard: mostram quem consome de quais filas e quem está publicando.
 */

export interface ClientConnection {
  name: string;
  /** Nome dado pela própria aplicação (`connection_name`), quando houver. */
  displayName: string | null;
  product: string | null;
  host: string;
  user: string;
}

export interface ClientChannel {
  connection: string;
  /** Mensagens publicadas por segundo neste canal. */
  publishRate: number;
}

export interface ClientConsumer {
  connection: string;
  queue: string;
  prefetch: number;
  ackRequired: boolean;
}

export interface ClientActivity {
  connections: ClientConnection[];
  channels: ClientChannel[];
  consumers: ClientConsumer[];
}

export interface ClientQueueUse {
  queue: string;
  consumers: number;
  /** Maior prefetch entre os consumers da aplicação nesta fila (0 = ilimitado). */
  prefetch: number;
  /** Algum consumer usa ack manual. */
  manualAck: boolean;
}

export interface ClientApp {
  /** Chave estável do agrupamento (usada no id do nó). */
  id: string;
  name: string;
  hosts: string[];
  user: string;
  product: string | null;
  connections: number;
  publishRate: number;
  consumes: ClientQueueUse[];
}

export const EMPTY_ACTIVITY: ClientActivity = { connections: [], channels: [], consumers: [] };

/** Agrupa: pelo nome que a aplicação deu à conexão; sem nome, por produto + host. */
function groupOf(connection: ClientConnection): { id: string; name: string } {
  if (connection.displayName) return { id: `name:${connection.displayName}`, name: connection.displayName };
  const product = connection.product ?? 'client';
  return { id: `host:${product}@${connection.host}`, name: `${product} @ ${connection.host}` };
}

/**
 * Monta as aplicações a partir das conexões, canais e consumers.
 * Exclui as conexões deste próprio app (`ownConnectionName`) e aplicações sem atividade relevante não são descartadas:
 * uma conexão ociosa também é informação útil.
 */
export function buildClientApps(activity: ClientActivity, ownConnectionName: string): ClientApp[] {
  const groups = new Map<string, ClientApp & { hostSet: Set<string>; uses: Map<string, ClientQueueUse> }>();
  const groupByConnection = new Map<string, string>();

  for (const connection of activity.connections) {
    if (connection.displayName === ownConnectionName) continue;
    const { id, name } = groupOf(connection);
    groupByConnection.set(connection.name, id);
    let app = groups.get(id);
    if (!app) {
      app = { id, name, hosts: [], user: connection.user, product: connection.product, connections: 0, publishRate: 0, consumes: [], hostSet: new Set(), uses: new Map() };
      groups.set(id, app);
    }
    app.connections++;
    app.hostSet.add(connection.host);
  }

  for (const channel of activity.channels) {
    const app = groups.get(groupByConnection.get(channel.connection) ?? '');
    if (app) app.publishRate = Math.round((app.publishRate + channel.publishRate) * 10) / 10;
  }

  for (const consumer of activity.consumers) {
    const app = groups.get(groupByConnection.get(consumer.connection) ?? '');
    if (!app) continue;
    const use = app.uses.get(consumer.queue) ?? { queue: consumer.queue, consumers: 0, prefetch: 0, manualAck: false };
    use.consumers++;
    use.prefetch = Math.max(use.prefetch, consumer.prefetch);
    use.manualAck ||= consumer.ackRequired;
    app.uses.set(consumer.queue, use);
  }

  return [...groups.values()]
    .map(({ hostSet, uses, ...app }) => ({
      ...app,
      hosts: [...hostSet].sort(),
      consumes: [...uses.values()].sort((a, b) => a.queue.localeCompare(b.queue)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
