import type { Message, MessageKey } from '@/i18n';

export type FieldValue = string | boolean;
export type FormValues = Record<string, FieldValue>;

/** Opção de select: o rótulo é traduzível (use `raw()` para nomes de recursos). */
export interface FieldOption {
  value: string;
  label: Message;
}

/** Textos dos campos são chaves de tradução (resolvidas pelo `FormDialog`). */
interface BaseField {
  name: string;
  label: MessageKey;
  hint?: MessageKey;
  placeholder?: MessageKey;
  required?: boolean;
  default?: FieldValue;
  /** Exibe o campo apenas quando a condição for verdadeira. */
  show?: (values: FormValues) => boolean;
}

export type FieldSpec = BaseField &
  (
    | { type?: 'text' }
    | { type: 'number'; min?: number; max?: number; step?: number }
    | { type: 'textarea'; rows?: number }
    | { type: 'select'; options: readonly FieldOption[] }
    | { type: 'checkbox' }
  );

/** `title`, `subtitle` e `submitLabel` já chegam traduzidos (quem abre o formulário conhece o contexto). */
export interface FormRequest {
  title: string;
  subtitle?: string;
  fields: readonly FieldSpec[];
  initial?: Partial<Record<string, unknown>>;
  submitLabel?: string;
}

export function initialValues(fields: readonly FieldSpec[], initial: FormRequest['initial'] = {}): FormValues {
  return Object.fromEntries(
    fields.map((field) => {
      const raw = initial[field.name];
      const fallback = field.default ?? (field.type === 'checkbox' ? false : '');
      if (raw === undefined || raw === null) return [field.name, fallback];
      return [field.name, typeof raw === 'boolean' ? raw : String(raw)];
    }),
  );
}

/** Leitura tipada dos valores do formulário. */
export const text = (values: FormValues, name: string): string => {
  const value = values[name];
  return typeof value === 'string' ? value : '';
};
export const flag = (values: FormValues, name: string): boolean => values[name] === true;
