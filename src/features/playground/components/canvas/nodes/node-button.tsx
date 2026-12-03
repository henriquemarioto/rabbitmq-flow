import type { MouseEvent, ReactNode } from 'react';
import { Button, type ButtonVariant } from '@/ui';

interface NodeButtonProps {
  title: string;
  onClick(): void;
  variant?: ButtonVariant;
  /** Motivo pelo qual a ação não é permitida (desabilita o botão e vira o tooltip). */
  denied?: string | null;
  children: ReactNode;
}

/** Botão dentro de um nó: não inicia arrasto nem seleciona o nó. */
export function NodeButton({ title, onClick, variant = 'secondary', denied, children }: NodeButtonProps) {
  const handle = (event: MouseEvent) => {
    event.stopPropagation();
    onClick();
  };
  return (
    <Button size="xs" variant={variant} title={denied ?? title} disabled={!!denied} className="nodrag" onClick={handle}>
      {children}
    </Button>
  );
}
