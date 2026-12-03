'use client';

import { useState, type FormEvent } from 'react';
import { useI18n } from '@/i18n/react';
import { Button, Checkbox, Field, Input, Modal, Select, Textarea } from '@/ui';
import { initialValues, type FieldSpec, type FieldValue, type FormRequest, type FormValues } from '../../model/form-spec';

export interface FormDialogProps extends FormRequest {
  onSubmit(values: FormValues): void;
  onCancel(): void;
}

/** Formulário genérico guiado por especificação de campos. */
export function FormDialog({ title, subtitle, fields, initial, submitLabel, onSubmit, onCancel }: FormDialogProps) {
  const { t } = useI18n();
  const [values, setValues] = useState(() => initialValues(fields, initial));
  const set = (name: string, value: FieldValue) => setValues((current) => ({ ...current, [name]: value }));
  const visible = fields.filter((field) => !field.show || field.show(values));
  const firstTextField = visible.find((f) => f.type !== 'checkbox' && f.type !== 'select')?.name;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit(values);
  };

  return (
    <Modal
      title={title}
      subtitle={subtitle}
      onClose={onCancel}
      onSubmit={submit}
      footer={
        <>
          <Button onClick={onCancel}>{t('common.cancel')}</Button>
          <Button type="submit" variant="primary">
            {submitLabel ?? t('common.save')}
          </Button>
        </>
      }
    >
      {visible.map((field) => (
        <FieldControl key={field.name} field={field} value={values[field.name]} autoFocus={field.name === firstTextField} onChange={set} />
      ))}
    </Modal>
  );
}

interface FieldControlProps {
  field: FieldSpec;
  value: FieldValue | undefined;
  autoFocus: boolean;
  onChange(name: string, value: FieldValue): void;
}

function FieldControl({ field, value, autoFocus, onChange }: FieldControlProps) {
  const { t, f } = useI18n();
  const textValue = typeof value === 'string' ? value : '';
  const label = t(field.label);
  const hint = field.hint && t(field.hint);
  const placeholder = field.placeholder && t(field.placeholder);

  switch (field.type) {
    case 'checkbox':
      return <Checkbox label={label} hint={hint} checked={value === true} onChange={(e) => onChange(field.name, e.target.checked)} />;
    case 'select':
      return (
        <Field label={label} hint={hint}>
          <Select options={field.options.map((o) => ({ value: o.value, label: f(o.label) }))} value={textValue} onChange={(e) => onChange(field.name, e.target.value)} />
        </Field>
      );
    case 'textarea':
      return (
        <Field label={label} hint={hint}>
          <Textarea
            rows={field.rows ?? 4}
            autoFocus={autoFocus}
            value={textValue}
            placeholder={placeholder}
            onChange={(e) => onChange(field.name, e.target.value)}
          />
        </Field>
      );
    default:
      return (
        <Field label={label} hint={hint}>
          <Input
            type={field.type ?? 'text'}
            autoFocus={autoFocus}
            value={textValue}
            placeholder={placeholder}
            required={field.required}
            min={field.type === 'number' ? field.min : undefined}
            max={field.type === 'number' ? field.max : undefined}
            step={field.type === 'number' ? (field.step ?? 'any') : undefined}
            onChange={(e) => onChange(field.name, e.target.value)}
          />
        </Field>
      );
  }
}
