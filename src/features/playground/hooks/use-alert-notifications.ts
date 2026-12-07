'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '@/i18n/react';
import { alertTransitions } from '../model/alert-transitions';
import type { QueueAlert } from '../model/alerts';

/** Preferência salva no navegador (opt-in). */
const STORAGE_KEY = 'flow-notify';

export type NotifyStatus = 'unsupported' | 'denied' | 'off' | 'on';

const supported = () => typeof window !== 'undefined' && 'Notification' in window;

function initialStatus(): NotifyStatus {
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return Notification.permission === 'granted' && window.localStorage.getItem(STORAGE_KEY) === 'on' ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

function remember(on: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // Sem localStorage (modo privado): vale só nesta aba.
  }
}

/**
 * Notificações do navegador quando uma fila ganha um alerta novo (opt-in). Só funcionam com a aba
 * aberta: a amostragem vem do polling da topologia. `ready` = a primeira topologia chegou; os alertas
 * que já existiam nela não notificam. O botão só aparece com a topologia carregada, então ler a
 * preferência no primeiro render não causa diferença de hidratação.
 */
export function useAlertNotifications(alerts: readonly QueueAlert[], ready: boolean, connectionName: string) {
  const { t } = useI18n();
  const [status, setStatus] = useState<NotifyStatus>(initialStatus);
  const previous = useRef<readonly QueueAlert[] | null>(null);
  const notified = useRef(new Map<string, number>());

  useEffect(() => {
    if (!ready) return;
    const result = alertTransitions(previous.current, alerts, notified.current, Date.now());
    previous.current = alerts;
    notified.current = result.lastNotified;
    if (status !== 'on') return;
    const show = (title: string, body: string, tag: string) => {
      try {
        new Notification(title, { body, tag });
      } catch {
        // Alguns navegadores (Android) só notificam via service worker: ignora em silêncio.
      }
    };
    for (const alert of result.notify) {
      show(t('notify.title', { queue: alert.queue, alert: t(`alert.${alert.kind}`) }), `${connectionName} · ${t(`alert.${alert.kind}.hint`)}`, `${alert.queue}|${alert.kind}`);
    }
    if (result.more > 0) show(t('notify.more', { count: result.more, connection: connectionName }), '', 'flow-more');
  }, [alerts, ready, status, t, connectionName]);

  /** Pede a permissão (precisa vir de um clique do usuário, exigência do Firefox e do Safari). Devolve o estado final. */
  const enable = useCallback(async (): Promise<NotifyStatus> => {
    let next: NotifyStatus = 'unsupported';
    if (supported()) {
      const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      next = permission === 'granted' ? 'on' : permission === 'denied' ? 'denied' : 'off';
    }
    if (next === 'on') remember(true);
    setStatus(next);
    return next;
  }, []);

  const disable = useCallback(() => {
    remember(false);
    setStatus('off');
  }, []);

  return { status, enable, disable };
}
