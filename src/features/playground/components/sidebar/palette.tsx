'use client';

import type { DragEvent, ReactNode } from 'react';
import type { NodeKind } from '@/domain/layout';
import { ConsumerIcon, ExchangeIcon, ProducerIcon, QueueIcon } from '@/ui';
import { NODE_COLORS } from '../../model/theme';
import styles from './sidebar.module.css';

/** MIME type usado no drag & drop da paleta para o canvas. */
export const PALETTE_DRAG_TYPE = 'application/x-rabbit-kind';

const ITEMS: ReadonlyArray<{ kind: NodeKind; label: string; description: string; icon: ReactNode }> = [
  { kind: 'producer', label: 'Producer', description: 'Publica mensagens', icon: <ProducerIcon size={18} /> },
  { kind: 'exchange', label: 'Exchange', description: 'Roteia mensagens', icon: <ExchangeIcon size={18} /> },
  { kind: 'queue', label: 'Queue', description: 'Armazena mensagens', icon: <QueueIcon size={18} /> },
  { kind: 'consumer', label: 'Consumer', description: 'Processa mensagens', icon: <ConsumerIcon size={18} /> },
];

export function Palette({ onCreate, disabled = false }: { onCreate(kind: NodeKind): void; disabled?: boolean }) {
  const startDrag = (kind: NodeKind) => (event: DragEvent) => {
    event.dataTransfer.setData(PALETTE_DRAG_TYPE, kind);
    event.dataTransfer.effectAllowed = 'move';
  };

  return (
    <>
      {ITEMS.map((item) => (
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
            <span className={styles.paletteDesc}>{item.description}</span>
          </span>
        </button>
      ))}
    </>
  );
}
