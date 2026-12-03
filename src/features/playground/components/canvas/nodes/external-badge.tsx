'use client';

import { useI18n } from '@/i18n/react';
import { Badge } from '@/ui';

/** Marca recursos que não foram criados por este dashboard (protegidos por padrão). */
export function ExternalBadge() {
  const { t } = useI18n();
  return (
    <Badge tone="outline" color="gray" title={t('node.externalTitle')}>
      {t('node.external')}
    </Badge>
  );
}
