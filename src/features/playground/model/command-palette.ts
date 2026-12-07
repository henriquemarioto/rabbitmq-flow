import { nodeId } from '@/domain/layout';

/** O que um item da paleta faz (executado pela área de trabalho). */
export type PaletteAction =
  | { type: 'focus'; nodeId: string }
  | { type: 'home' }
  | { type: 'health' }
  | { type: 'routing' }
  | { type: 'diff' }
  | { type: 'language' }
  | { type: 'fit' };

export interface PaletteItem {
  id: string;
  /** Texto pesquisado e exibido (nome do recurso ou da ação). */
  label: string;
  /** Tipo do item ("Fila", "Exchange", "Ação"). */
  hint: string;
  group: 'action' | 'queue' | 'exchange';
  action: PaletteAction;
  /** Motivo de estar desabilitado (ex.: só administradores), ou ausente. */
  disabledReason?: string;
}

/** Máximo de itens exibidos: vhosts com milhares de filas não travam a lista. */
export const PALETTE_LIMIT = 50;

type Translate = (key: PaletteKey) => string;
type PaletteKey =
  | 'palette.home'
  | 'palette.health'
  | 'palette.routing'
  | 'palette.diff'
  | 'palette.language'
  | 'palette.fit'
  | 'palette.action'
  | 'palette.goQueue'
  | 'palette.goExchange'
  | 'topbar.adminOnly';

export interface PaletteSource {
  queues: readonly string[];
  exchanges: readonly string[];
  /** Saúde e diff são só para administradores (aparecem desabilitados para leitores). */
  isAdmin: boolean;
  t: Translate;
}

/** Ações fixas primeiro, depois filas e exchanges do canvas (já recortados por `VISIBLE_RESOURCES`). */
export function buildPaletteItems({ queues, exchanges, isAdmin, t }: PaletteSource): PaletteItem[] {
  const action = (type: Exclude<PaletteAction['type'], 'focus'>, key: PaletteKey, adminOnly = false): PaletteItem => ({
    id: `action:${type}`,
    label: t(key),
    hint: t('palette.action'),
    group: 'action',
    action: { type } as PaletteAction,
    ...(adminOnly && !isAdmin ? { disabledReason: t('topbar.adminOnly') } : {}),
  });
  return [
    action('fit', 'palette.fit'),
    action('routing', 'palette.routing'),
    action('health', 'palette.health', true),
    action('diff', 'palette.diff', true),
    action('language', 'palette.language'),
    action('home', 'palette.home'),
    ...queues.map((name): PaletteItem => ({ id: nodeId('queue', name), label: name, hint: t('palette.goQueue'), group: 'queue', action: { type: 'focus', nodeId: nodeId('queue', name) } })),
    ...exchanges.map((name): PaletteItem => ({
      id: nodeId('exchange', name),
      label: name,
      hint: t('palette.goExchange'),
      group: 'exchange',
      action: { type: 'focus', nodeId: nodeId('exchange', name) },
    })),
  ];
}

/**
 * Pontua `label` para a busca (maior = melhor; `null` = não casa). Texto contido vale mais que
 * subsequência ("ordq" casa "orders.queue"), início de texto ou de palavra vale mais que meio,
 * e nomes curtos ganham de longos.
 */
export function scoreMatch(label: string, query: string): number | null {
  const text = label.toLowerCase();
  const q = query.toLowerCase();
  if (!q) return 0;
  const index = text.indexOf(q);
  if (index >= 0) {
    const atWord = index === 0 ? 300 : /[\s._:-]/.test(text[index - 1] ?? '') ? 150 : 0;
    return 1000 + atWord - index - (text.length - q.length);
  }
  // Subsequência: cada letra da busca na ordem; lacunas grandes custam pontos.
  let score = 500;
  let position = -1;
  for (const char of q) {
    const found = text.indexOf(char, position + 1);
    if (found < 0) return null;
    score -= found - position - 1;
    position = found;
  }
  return score - (text.length - q.length) / 10;
}

/** Busca com pontuação; sem texto, mostra as ações e os primeiros recursos. Sempre no máximo `limit`. */
export function searchPalette(items: readonly PaletteItem[], query: string, limit = PALETTE_LIMIT): PaletteItem[] {
  const q = query.trim();
  if (!q) return items.slice(0, limit);
  const groupRank = { action: 0, queue: 1, exchange: 2 } as const;
  return items
    .flatMap((item) => {
      const score = scoreMatch(item.label, q);
      return score === null ? [] : [{ item, score }];
    })
    .sort((a, b) => b.score - a.score || groupRank[a.item.group] - groupRank[b.item.group] || a.item.label.localeCompare(b.item.label))
    .slice(0, limit)
    .map(({ item }) => item);
}
