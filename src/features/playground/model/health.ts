import type { HealthCheck, HealthSeverity } from '@/domain/broker';
import type { BadgeColor } from '@/ui';

/** Cor do selo de cada gravidade. */
export const SEVERITY_COLOR: Record<HealthSeverity, BadgeColor> = { critical: 'red', warning: 'yellow', info: 'blue', ok: 'green' };

/** Separa as verificações com algo a mostrar (crítico, atenção, informação) das que passaram. */
export function groupChecks(checks: readonly HealthCheck[]): { problems: HealthCheck[]; passed: HealthCheck[] } {
  return { problems: checks.filter((c) => c.severity !== 'ok'), passed: checks.filter((c) => c.severity === 'ok') };
}

/** Pior gravidade do relatório (`ok` se não houver verificações). */
export function worstSeverity(checks: readonly HealthCheck[]): HealthSeverity {
  const order: HealthSeverity[] = ['critical', 'warning', 'info', 'ok'];
  return order.find((s) => checks.some((c) => c.severity === s)) ?? 'ok';
}
