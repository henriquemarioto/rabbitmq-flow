import type { QueueAlert } from './alerts';

/** Intervalo mínimo entre duas notificações do mesmo alerta (fila + tipo). */
export const NOTIFY_COOLDOWN_MS = 300_000;
/** Notificações individuais por rodada; o resto vira um resumo (evita uma enxurrada ao carregar um cenário). */
export const MAX_NOTIFICATIONS_PER_ROUND = 3;

export const alertKey = (alert: Pick<QueueAlert, 'queue' | 'kind'>): string => `${alert.queue}|${alert.kind}`;

export interface AlertTransitions {
  /** Alertas a notificar agora (no máximo `MAX_NOTIFICATIONS_PER_ROUND`, os mais graves primeiro). */
  notify: QueueAlert[];
  /** Quantos alertas novos ficaram de fora do limite (para uma notificação de resumo). */
  more: number;
  /** Quando cada alerta foi notificado pela última vez (atualizado com os de agora). */
  lastNotified: Map<string, number>;
}

/**
 * Alertas que acabaram de surgir: presentes em `next` e não em `previous`. Como cada tipo de alerta
 * tem gravidade fixa, uma fila que piora (ex.: "sem consumers" → "perto do max-length") gera um
 * alerta novo e é notificada; alertas que somem (melhora) não notificam. Um alerta que volta dentro
 * do `cooldownMs` não notifica de novo (filas que oscilam no limite). Sem `previous` (primeira leitura),
 * nada é notificado: abrir a tela não deve disparar os alertas que já existiam.
 */
export function alertTransitions(
  previous: readonly QueueAlert[] | null,
  next: readonly QueueAlert[],
  lastNotified: ReadonlyMap<string, number>,
  now: number,
  cooldownMs = NOTIFY_COOLDOWN_MS,
): AlertTransitions {
  const updated = new Map(lastNotified);
  if (previous === null) return { notify: [], more: 0, lastNotified: updated };
  const before = new Set(previous.map(alertKey));
  const fresh = next
    .filter((alert) => !before.has(alertKey(alert)))
    .filter((alert) => {
      const last = lastNotified.get(alertKey(alert));
      return last === undefined || now - last >= cooldownMs;
    })
    .sort((a, b) => (a.severity === b.severity ? a.queue.localeCompare(b.queue) : a.severity === 'danger' ? -1 : 1));
  for (const alert of fresh) updated.set(alertKey(alert), now);
  return { notify: fresh.slice(0, MAX_NOTIFICATIONS_PER_ROUND), more: Math.max(0, fresh.length - MAX_NOTIFICATIONS_PER_ROUND), lastNotified: updated };
}
