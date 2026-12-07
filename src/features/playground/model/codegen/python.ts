import type { Declarations } from './types';
import { indentRest, singleQuoted, toLiteral, type Literal } from './values';

function lit(value: Literal): string {
  switch (value.kind) {
    case 'string':
      return singleQuoted(value.value);
    case 'int':
      return String(value.value);
    case 'float':
      return String(value.value);
    case 'bool':
      return value.value ? 'True' : 'False';
    case 'null':
      return 'None';
    case 'list':
      return `[${value.items.map(lit).join(', ')}]`;
    case 'map':
      return `{${value.entries.map(([k, v]) => `${singleQuoted(k)}: ${lit(v)}`).join(', ')}}`;
  }
}

const bool = (v: boolean) => (v ? 'True' : 'False');

function args(entries: [string, unknown][]): string {
  if (!entries.length) return 'None';
  return `{\n${entries.map(([k, v]) => `    ${singleQuoted(k)}: ${lit(toLiteral(v))},`).join('\n')}\n}`;
}

/** pika (`channel = connection.channel()`). */
export function renderPython(decl: Declarations): string {
  const lines: string[] = [];
  if (decl.policyNote) lines.push(`# ${decl.policyNote}`);
  if (decl.queue) {
    const q = decl.queue;
    lines.push(
      'channel.queue_declare(',
      `    queue=${singleQuoted(q.name)},`,
      `    durable=${bool(q.durable)},`,
      `    exclusive=${bool(q.exclusive)},`,
      `    auto_delete=${bool(q.autoDelete)},`,
      `    arguments=${indentRest(args(q.arguments), '    ')},`,
      ')',
    );
  }
  if (decl.exchange) {
    const e = decl.exchange;
    lines.push(
      'channel.exchange_declare(',
      `    exchange=${singleQuoted(e.name)},`,
      `    exchange_type=${singleQuoted(e.type)},`,
      `    durable=${bool(e.durable)},`,
      `    auto_delete=${bool(e.autoDelete)},`,
      `    internal=${bool(e.internal)},`,
      `    arguments=${indentRest(args(e.arguments), '    ')},`,
      ')',
    );
  }
  for (const b of decl.bindings) {
    const tail = b.arguments.length ? `\n    arguments=${indentRest(args(b.arguments), '    ')},` : '';
    if (b.destinationType === 'queue') {
      lines.push(`channel.queue_bind(\n    queue=${singleQuoted(b.destination)},\n    exchange=${singleQuoted(b.source)},\n    routing_key=${singleQuoted(b.routingKey)},${tail}\n)`);
    } else {
      lines.push(`channel.exchange_bind(\n    destination=${singleQuoted(b.destination)},\n    source=${singleQuoted(b.source)},\n    routing_key=${singleQuoted(b.routingKey)},${tail}\n)`);
    }
  }
  return lines.join('\n');
}
