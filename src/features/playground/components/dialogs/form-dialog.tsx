'use client';

import { useState, type FormEvent } from 'react';
import { Button, Checkbox, Field, Input, Modal, Select, Textarea } from '@/ui';
import { initialValues, type FieldSpec, type FieldValue, type FormRequest, type FormValues } from '../../model/form-spec';

export interface FormDialogProps extends FormRequest {
  onSubmit(values: FormValues): void;
  onCancel(): void;
}

/** Formulário genérico guiado por especificação de campos. */
export function FormDialog({ title, subtitle, fields, initial, submitLabel = 'Salvar', onSubmit, onCancel }: FormDialogProps) {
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
          <Button onClick={onCancel}>Cancelar</Button>
          <Button type="submit" variant="primary">
            {submitLabel}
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
  const textValue = typeof value === 'string' ? value : '';

  switch (field.type) {
    case 'checkbox':
      return <Checkbox label={field.label} hint={field.hint} checked={value === true} onChange={(e) => onChange(field.name, e.target.checked)} />;
    case 'select':
      return (
        <Field label={field.label} hint={field.hint}>
          <Select options={field.options} value={textValue} onChange={(e) => onChange(field.name, e.target.value)} />
        </Field>
      );
    case 'textarea':
      return (
        <Field label={field.label} hint={field.hint}>
          <Textarea
            rows={field.rows ?? 4}
            autoFocus={autoFocus}
            value={textValue}
            placeholder={field.placeholder}
            onChange={(e) => onChange(field.name, e.target.value)}
          />
        </Field>
      );
    default:
      return (
        <Field label={field.label} hint={field.hint}>
          <Input
            type={field.type ?? 'text'}
            autoFocus={autoFocus}
            value={textValue}
            placeholder={field.placeholder}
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
