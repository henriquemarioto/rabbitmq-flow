'use client';

import type { DragEvent, ReactNode } from 'react';
import type { NodeKind } from '@/domain/layout';
import type { MessageKey } from '@/i18n';
import { useI18n } from '@/i18n/react';
import { ConsumerIcon, ExchangeIcon, ProducerIcon, QueueIcon } from '@/ui';
import { NODE_COLORS } from '../../model/theme';
import styles from './sidebar.module.css';

/** MIME type usado no drag & drop da paleta para o canvas. */
export const PALETTE_DRAG_TYPE = 'application/x-rabbit-kind';

const ITEMS: ReadonlyArray<{ kind: NodeKind; label: string; description: MessageKey; icon: ReactNode }> = [
  { kind: 'producer', label: 'Producer', description: 'palette.producer', icon: <ProducerIcon size={18} /> },
  { kind: 'exchange', label: 'Exchange', description: 'palette.exchange', icon: <ExchangeIcon size={18} /> },
  { kind: 'queue', label: 'Queue', description: 'palette.queue', icon: <QueueIcon size={18} /> },
  { kind: 'consumer', label: 'Consumer', description: 'palette.consumer', icon: <ConsumerIcon size={18} /> },
];

interface PaletteProps {
  /** Tipos exibidos, na ordem da paleta. */
  kinds: readonly NodeKind[];
  onCreate(kind: NodeKind): void;
  disabled?: boolean;
}

export function Palette({ kinds, onCreate, disabled = false }: PaletteProps) {
  const { t } = useI18n();
  const startDrag = (kind: NodeKind) => (event: DragEvent) => {
    event.dataTransfer.setData(PALETTE_DRAG_TYPE, kind);
    event.dataTransfer.effectAllowed = 'move';
  };

  return (
    <>
      {ITEMS.filter((item) => kinds.includes(item.kind)).map((item) => (
        <button
          key={item.kind}
          type="button"
          draggable={!disabled}
          disabled={disabled}
          className={styles.paletteItem}
          onDragStart={startDrag(item.kind)}
          onClick={() => onCreate(item.kind)}
        >
          <span className={styles.paletteIcon} style={{ background: NODE_COLORS[item.kind] }}>
            {item.icon}
          </span>
          <span>
            <span className={styles.paletteLabel}>{item.label}</span>
            <br />
            <span className={styles.paletteDesc}>{t(item.description)}</span>
          </span>
        </button>
      ))}
    </>
  );
}
