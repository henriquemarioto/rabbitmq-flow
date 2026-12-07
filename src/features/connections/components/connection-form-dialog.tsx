'use client';

import { useId, useState, type ChangeEvent } from 'react';
import { AMQP_SCHEMES, ENVIRONMENTS } from '@/domain/connections';
import type { Message } from '@/i18n';
import { useI18n } from '@/i18n/react';
import type { ConnectionSummary } from '@/shared/contracts';
import { Badge, Button, Checkbox, Field, Input, Modal, Select, Textarea } from '@/ui';
import type { ConnectionCommands } from '../commands/use-connection-commands';
import {
  describeTestResult,
  emptyForm,
  environmentColor,
  formFromSummary,
  formFromUrl,
  updateForm,
  type CheckView,
  type ConnectionForm,
  type TestResultView,
} from '../model/connection-form';
import styles from './connections.module.css';

interface ConnectionFormDialogProps {
  /** `null` = nova conexão. */
  editing: ConnectionSummary | null;
  commands: ConnectionCommands;
  onClose(): void;
}

/** Formulário de conexão: colar URL, campos, proteções, TLS e "testar conexão". */
export function ConnectionFormDialog({ editing, commands, onClose }: ConnectionFormDialogProps) {
  const { t, f } = useI18n();
  const [form, setForm] = useState<ConnectionForm>(() => (editing ? formFromSummary(editing) : emptyForm()));
  const [urlError, setUrlError] = useState<Message | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<TestResultView | null>(null);
  const [vhosts, setVhosts] = useState<string[] | null>(null);
  const vhostListId = useId();
  const id = editing?.id ?? null;

  const set = <K extends keyof ConnectionForm>(key: K, value: ConnectionForm[K]) => {
    setForm((current) => updateForm(current, key, value));
    // O resultado do teste anterior não vale mais para os campos novos.
    setResult(null);
  };
  const text = (key: keyof ConnectionForm) => ({
    value: String(form[key]),
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(key, e.target.value as never),
  });

  const [urlText, setUrlText] = useState('');
  /** Lê a URL colada (ou digitada, ao sair do campo) e limpa o campo: a senha não fica à vista. */
  const applyUrl = (value: string) => {
    if (!value.trim()) return setUrlError(null);
    const parsed = formFromUrl(form, value);
    setUrlError(parsed.error);
    if (!parsed.error) {
      setForm(parsed.form);
      setResult(null);
      setUrlText('');
    }
  };

  const runTest = async () => {
    setTesting(true);
    setError(null);
    try {
      setResult(describeTestResult(await commands.test(form, id)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setTesting(false);
    }
  };

  const loadVhosts = async () => {
    setError(null);
    try {
      setVhosts(await commands.listVhosts(form, id));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const loadCaFile = async (file: File | undefined) => {
    if (file) set('caPem', await file.text());
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await commands.save(form, editing);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  return (
    <Modal
      size="lg"
      title={t(editing ? 'connection.form.title.edit' : 'connection.form.title.create')}
      onClose={onClose}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {t('connection.save')}
          </Button>
        </>
      }
    >
      <Field label={t('connection.form.pasteUrl')} hint={urlError ? <span className={styles.error}>{f(urlError)}</span> : t('connection.form.pasteUrlHint')}>
        {/* Sem `name`: o navegador não guarda a URL (que pode ter senha) no histórico do formulário. */}
        <Input
          placeholder="amqp://user:password@host:5672/vhost"
          autoComplete="off"
          spellCheck={false}
          value={urlText}
          onChange={(e) => {
            setUrlText(e.target.value);
            setUrlError(null);
          }}
          onPaste={(e) => {
            e.preventDefault();
            const pasted = e.clipboardData.getData('text');
            setUrlText(pasted);
            applyUrl(pasted);
          }}
          onBlur={() => applyUrl(urlText)}
          aria-label={t('connection.form.pasteUrl')}
        />
      </Field>

      <Field label={t('connection.form.name')}>
        <Input {...text('name')} required maxLength={100} />
      </Field>

      <div className={styles.row}>
        <Field label={t('connection.form.scheme')}>
          <Select {...text('scheme')} options={AMQP_SCHEMES.map((s) => ({ value: s, label: s }))} />
        </Field>
        <Field label={t('connection.form.host')}>
          <Input {...text('host')} required maxLength={253} spellCheck={false} />
        </Field>
        <Field label={t('connection.form.port')}>
          <Input {...text('port')} required inputMode="numeric" />
        </Field>
      </div>

      <div className={styles.row2}>
        <Field label={t('connection.form.username')}>
          <Input {...text('username')} required maxLength={255} autoComplete="off" spellCheck={false} />
        </Field>
        <Field label={t('connection.form.password')} hint={editing ? t('connection.form.passwordEditHint') : undefined}>
          <Input
            {...text('password')}
            type="password"
            autoComplete="new-password"
            required={!editing}
            maxLength={1024}
            placeholder={editing?.hasPassword ? t('connection.passwordSaved') : undefined}
          />
        </Field>
      </div>

      <Field
        label={t('connection.form.vhost')}
        hint={vhosts ? t('connection.form.vhostsFound', { count: vhosts.length }) : undefined}
      >
        <span className={styles.inline}>
          <Input {...text('vhost')} list={vhostListId} maxLength={255} spellCheck={false} />
          <Button size="sm" onClick={() => void loadVhosts()}>
            {t('connection.form.listVhosts')}
          </Button>
        </span>
        <datalist id={vhostListId}>
          {vhosts?.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      </Field>

      <Field label={t('connection.form.managementUrl')} hint={t('connection.form.managementUrlHint')}>
        <Input {...text('managementUrl')} required type="url" spellCheck={false} />
      </Field>

      <Field label={t('connection.form.environment')}>
        <span className={styles.inline}>
          <Select {...text('environment')} options={ENVIRONMENTS.map((env) => ({ value: env, label: t(`environment.${env}`) }))} />
          <Badge color={environmentColor(form.environment)}>{t(`environment.${form.environment}`)}</Badge>
        </span>
      </Field>

      <fieldset className={styles.group}>
        <legend>{t('connection.form.protections')}</legend>
        <Checkbox
          label={t('connection.form.readOnly')}
          hint={form.environment === 'prod' ? t('connection.form.readOnlyProdHint') : undefined}
          checked={form.readOnly}
          onChange={(e) => set('readOnly', e.target.checked)}
        />
        <Checkbox
          label={t('connection.form.allowUnmanaged')}
          hint={t('connection.form.allowUnmanagedHint')}
          checked={form.allowUnmanagedWrites}
          onChange={(e) => set('allowUnmanagedWrites', e.target.checked)}
        />
        <Field label={t('connection.form.protected')} hint={t('connection.form.protectedHint')}>
          <Input {...text('protectedPatterns')} maxLength={2000} spellCheck={false} />
        </Field>
      </fieldset>

      <fieldset className={styles.group}>
        <legend>{t('connection.form.tls')}</legend>
        <Field label={t('connection.form.caPem')} hint={form.hasSavedCa && !form.removeCa ? t('connection.form.caSaved') : t('connection.form.caPemHint')}>
          <Textarea {...text('caPem')} rows={3} placeholder="-----BEGIN CERTIFICATE-----" spellCheck={false} />
        </Field>
        <span className={styles.inline}>
          <label className={styles.fileButton}>
            {t('connection.form.caFile')}
            <input type="file" accept=".pem,.crt,.cer,text/plain" hidden onChange={(e) => void loadCaFile(e.target.files?.[0])} />
          </label>
          {form.hasSavedCa && (
            <Checkbox label={t('connection.form.caRemove')} checked={form.removeCa} onChange={(e) => set('removeCa', e.target.checked)} />
          )}
        </span>
        <Checkbox label={t('connection.form.skipVerify')} checked={form.skipVerify} onChange={(e) => set('skipVerify', e.target.checked)} />
        {form.skipVerify && <p className={styles.danger}>{t('connection.skipVerifyWarning')}</p>}
      </fieldset>

      <div className={styles.testBox}>
        <Button variant="accent" onClick={() => void runTest()} disabled={testing}>
          {t(testing ? 'connection.test.testing' : 'connection.test.button')}
        </Button>
        {result && (
          <ul className={styles.checks} aria-live="polite">
            <CheckRow label={t('connection.test.amqp')} check={result.amqp} />
            <CheckRow label={t('connection.test.management')} check={result.management} />
            {result.warnings.map((warning) => (
              <li key={warning.key} className={styles.warning}>
                {f(warning)}
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}

function CheckRow({ label, check }: { label: string; check: CheckView }) {
  const { f } = useI18n();
  return (
    <li className={styles.check}>
      <Badge color={check.ok ? 'green' : 'red'}>{label}</Badge>
      <span>
        <b>{f(check.message)}</b>
        {check.detail && <small className={styles.detail}>{check.detail}</small>}
      </span>
    </li>
  );
}
