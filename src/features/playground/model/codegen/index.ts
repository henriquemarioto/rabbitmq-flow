import { exchangeTypeName } from '@/domain/broker';
import { renderDotnet } from './dotnet';
import { renderGo } from './go';
import { renderJava } from './java';
import { renderNode } from './node';
import { renderPython } from './python';
import type { CodegenLanguage, CodegenNotes, CodegenTarget, Declarations, Renderer } from './types';

export * from './types';

const RENDERERS: Record<CodegenLanguage, Renderer> = {
  node: renderNode,
  python: renderPython,
  java: renderJava,
  go: renderGo,
  dotnet: renderDotnet,
};

/**
 * Código de declaração da fila ou exchange com os argumentos **exatos** do broker.
 * O que vem de policy não é emitido: declarar como argumento mudaria a definição e o broker
 * responderia PRECONDITION_FAILED ao redeclarar (a policy continua valendo sozinha).
 */
export function generateDeclaration(target: CodegenTarget, language: CodegenLanguage, notes: CodegenNotes = {}): string {
  return RENDERERS[language](declarations(target, notes));
}

function declarations(target: CodegenTarget, notes: CodegenNotes): Declarations {
  const bindings = target.bindings.map((b) => ({
    source: b.source,
    destination: b.destination,
    destinationType: b.destinationType,
    routingKey: b.routingKey,
    arguments: Object.entries(b.arguments),
  }));
  if (target.kind === 'queue') {
    const q = target.queue;
    return {
      queue: { name: q.name, durable: q.durable, autoDelete: q.autoDelete, exclusive: q.exclusive, arguments: Object.entries(q.arguments) },
      bindings,
      ...(q.policy && notes.policy ? { policyNote: oneLine(notes.policy) } : {}),
    };
  }
  const e = target.exchange;
  return {
    exchange: { name: e.name, type: exchangeTypeName(e), durable: e.durable, autoDelete: e.autoDelete, internal: e.internal, arguments: Object.entries(e.arguments) },
    bindings,
    ...(e.internal && notes.internalUnsupported ? { internalNote: oneLine(notes.internalUnsupported) } : {}),
  };
}

/** Uma linha só: quebras no texto virariam código fora do comentário. */
const oneLine = (text: string) => text.replace(/[\r\n\u2028\u2029]+/g, ' ');
