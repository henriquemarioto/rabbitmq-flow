'use client';

import { useI18n } from '@/i18n/react';
import { Button, Modal } from '@/ui';
import { HelpContent } from './help-content';

export function HelpDialog({ onClose }: { onClose(): void }) {
  const { t } = useI18n();
  return (
    <Modal title={t('help.title')} onClose={onClose} footer={<Button onClick={onClose}>{t('help.ok')}</Button>}>
      <HelpContent />
    </Modal>
  );
}
