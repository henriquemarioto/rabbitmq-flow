import { bindingKey, stableStringify, type DefinitionBinding, type Definitions } from './definitions';

/** Máximo de nomes por lista do diff (a contagem total vem em `counts`): protege a tela em vhosts grandes. */
export const DIFF_LIMIT = 200;

export interface FieldDifference {
  field: string;
  left: unknown;
  right: unknown;
}

export interface DiffSection {
  /** Só existe no lado esquerdo (a conexão ativa). */
  missing: string[];
  /** Só existe no lado direito (a outra conexão). */
  extra: string[];
  /** Existe nos dois, com campos diferentes. */
  different: { name: string; fields: FieldDifference[] }[];
  /** Totais antes do corte em `DIFF_LIMIT`. */
  counts: { missing: number; extra: number; different: number };
}

export interface TopologyDiff {
  exchanges: DiffSection;
  queues: DiffSection;
  bindings: DiffSection;
  policies: DiffSection;
}

type Keyed = Record<string, unknown>;

/**
 * Compara as definições de dois vhosts (ex.: staging × produção). Exchanges, filas e policies são
 * identificadas pelo nome; bindings pela origem, destino, routing key e argumentos (então um binding
 * nunca aparece como "diferente", só como ausente de um lado). Argumentos e definições são comparados
 * sem depender da ordem das chaves.
 */
export function diffDefinitions(left: Definitions, right: Definitions, limit = DIFF_LIMIT): TopologyDiff {
  return {
    exchanges: diffSection(left.exchanges, right.exchanges, (e) => e.name, ['type', 'durable', 'auto_delete', 'internal', 'arguments'], limit),
    queues: diffSection(left.queues, right.queues, (q) => q.name, ['durable', 'auto_delete', 'arguments'], limit),
    bindings: diffSection(left.bindings, right.bindings, bindingKey, [], limit, bindingLabel),
    policies: diffSection(left.policies, right.policies, (p) => p.name, ['pattern', 'apply-to', 'definition', 'priority'], limit),
  };
}

/** Diff sem nenhuma diferença. */
export const isEmptyDiff = (diff: TopologyDiff): boolean =>
  Object.values(diff).every((s: DiffSection) => s.counts.missing + s.counts.extra + s.counts.different === 0);

function diffSection<T extends object>(
  left: readonly T[],
  right: readonly T[],
  keyOf: (item: T) => string,
  fields: readonly string[],
  limit: number,
  labelOf: (item: T) => string = keyOf,
): DiffSection {
  const rightByKey = new Map(right.map((item) => [keyOf(item), item]));
  const leftKeys = new Set(left.map(keyOf));
  const missing: string[] = [];
  const different: DiffSection['different'] = [];
  for (const item of left) {
    const other = rightByKey.get(keyOf(item));
    if (!other) {
      missing.push(labelOf(item));
      continue;
    }
    const changed = fields
      .filter((field) => stableStringify((item as Keyed)[field]) !== stableStringify((other as Keyed)[field]))
      .map((field) => ({ field, left: (item as Keyed)[field], right: (other as Keyed)[field] }));
    if (changed.length) different.push({ name: labelOf(item), fields: changed });
  }
  const extra = right.filter((item) => !leftKeys.has(keyOf(item))).map(labelOf);
  const sorted = (list: string[]) => [...list].sort((a, b) => a.localeCompare(b));
  return {
    missing: sorted(missing).slice(0, limit),
    extra: sorted(extra).slice(0, limit),
    different: different.sort((a, b) => a.name.localeCompare(b.name)).slice(0, limit),
    counts: { missing: missing.length, extra: extra.length, different: different.length },
  };
}

/** Rótulo legível de um binding: `origem → fila:destino (routing key) {argumentos}`. */
function bindingLabel(b: DefinitionBinding): string {
  const args = Object.keys(b.arguments).length ? ` ${stableStringify(b.arguments)}` : '';
  return `${b.source} → ${b.destination_type}:${b.destination} (${b.routing_key})${args}`;
}
