'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useI18n } from '@/i18n/react';
import { Button, Field, Input, Modal } from '@/ui';
import type { FormRequest, FormValues } from '../../model/form-spec';
import { FormDialog } from './form-dialog';

export interface ConfirmRequest {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  /** Exige digitar este texto (ex.: o nome do recurso) para habilitar a confirmação. */
  requireText?: string;
}

export interface Dialogs {
  /** Abre um formulário; resolve com os valores ou `null` se cancelado. */
  ask(request: FormRequest): Promise<FormValues | null>;
  confirm(request: ConfirmRequest): Promise<boolean>;
}

type OpenDialog =
  | { kind: 'form'; request: FormRequest; resolve(values: FormValues | null): void }
  | { kind: 'confirm'; request: ConfirmRequest; resolve(ok: boolean): void };

const DialogContext = createContext<Dialogs | null>(null);

/** Diálogos baseados em Promise, para encadear fluxos sem estado espalhado pelos componentes. */
export function DialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<OpenDialog | null>(null);

  const ask = useCallback<Dialogs['ask']>((request) => new Promise((resolve) => setOpen({ kind: 'form', request, resolve })), []);
  const confirm = useCallback<Dialogs['confirm']>((request) => new Promise((resolve) => setOpen({ kind: 'confirm', request, resolve })), []);
  const dialogs = useMemo(() => ({ ask, confirm }), [ask, confirm]);

  const close = <T,>(resolve: (value: T) => void, value: T) => {
    setOpen(null);
    resolve(value);
  };

  return (
    <DialogContext.Provider value={dialogs}>
      {children}
      {open?.kind === 'form' && (
        <FormDialog {...open.request} onSubmit={(values) => close(open.resolve, values)} onCancel={() => close(open.resolve, null)} />
      )}
      {open?.kind === 'confirm' && (
        <ConfirmDialog request={open.request} onDone={(ok) => close(open.resolve, ok)} />
      )}
    </DialogContext.Provider>
  );
}

export function useDialogs(): Dialogs {
  const dialogs = useContext(DialogContext);
  if (!dialogs) throw new Error('useDialogs precisa estar dentro de <DialogProvider>');
  return dialogs;
}

function ConfirmDialog({ request, onDone }: { request: ConfirmRequest; onDone(ok: boolean): void }) {
  const [typed, setTyped] = useState('');
  const { t } = useI18n();
  const required = request.requireText;
  const ready = required === undefined || typed === required;

  return (
    <Modal
      title={request.title}
      onClose={() => onDone(false)}
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) onDone(true);
      }}
      footer={
        <>
          <Button onClick={() => onDone(false)}>{t('common.cancel')}</Button>
          <Button type="submit" variant={request.danger ? 'danger' : 'primary'} autoFocus={required === undefined} disabled={!ready}>
            {request.confirmLabel ?? t('common.confirm')}
          </Button>
        </>
      }
    >
      <div>{request.message}</div>
      {required !== undefined && (
        <Field label={<>{t('confirm.typePrefix')} <code>{required}</code> {t('confirm.typeSuffix')}</>}>
          <Input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
        </Field>
      )}
    </Modal>
  );
}
