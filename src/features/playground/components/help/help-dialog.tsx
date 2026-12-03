'use client';

import { Button, Modal } from '@/ui';
import { HelpContent } from './help-content';

export function HelpDialog({ onClose }: { onClose(): void }) {
  return (
    <Modal title="Como usar" onClose={onClose} footer={<Button onClick={onClose}>Entendi</Button>}>
      <HelpContent />
    </Modal>
  );
}
