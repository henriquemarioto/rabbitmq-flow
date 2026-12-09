'use client';

import { useRef, useState } from 'react';
import { useI18n } from '@/i18n/react';
import { Button, cn, Modal, useToast } from '@/ui';
import { CODEGEN_LANGUAGES, generateDeclaration, type CodegenLanguage, type CodegenTarget } from '../../model/codegen';
import styles from './code-dialog.module.css';

const LANGUAGE_KEY = 'flow-codegen-language';

/** Última linguagem escolhida (quem usa Go quer Go na próxima vez também). */
function savedLanguage(): CodegenLanguage {
  try {
    const saved = window.localStorage.getItem(LANGUAGE_KEY);
    return CODEGEN_LANGUAGES.find((l) => l === saved) ?? 'node';
  } catch {
    return 'node';
  }
}

/** Código para declarar a fila/exchange numa aplicação, com os argumentos exatos do broker. */
export function CodeDialog({ target, onClose }: { target: CodegenTarget; onClose(): void }) {
  const { t } = useI18n();
  const notify = useToast();
  const [language, setLanguage] = useState<CodegenLanguage>(savedLanguage);
  const codeRef = useRef<HTMLPreElement>(null);
  const name = target.kind === 'queue' ? target.queue.name : target.exchange.name;
  const policy = target.kind === 'queue' ? target.queue.policy : null;
  const code = generateDeclaration(target, language, {
    ...(policy ? { policy: t('codegen.policyComment', { policy }) } : {}),
    internalUnsupported: t('codegen.internalUnsupported'),
  });
  const hasBindingArgs = target.bindings.some((b) => Object.keys(b.arguments).length > 0);

  const choose = (next: CodegenLanguage) => {
    setLanguage(next);
    try {
      window.localStorage.setItem(LANGUAGE_KEY, next);
    } catch {
      // Sem localStorage (modo privado): só não lembra a escolha.
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      notify(t('codegen.copied'), 'ok');
    } catch {
      // A API de clipboard exige contexto seguro (HTTPS ou localhost): seleciona o texto para copiar à mão.
      const node = codeRef.current;
      const selection = window.getSelection();
      if (node && selection) {
        const range = document.createRange();
        range.selectNodeContents(node);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      notify(t('codegen.copyFailed'), 'info');
    }
  };

  return (
    <Modal
      size="lg"
      title={t('codegen.title', { name })}
      subtitle={t('codegen.subtitle')}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t('routing.close')}</Button>
          <Button variant="primary" onClick={() => void copy()}>
            {t('codegen.copy')}
          </Button>
        </>
      }
    >
      <div className={styles.tabs} role="tablist">
        {CODEGEN_LANGUAGES.map((l) => (
          <button key={l} type="button" role="tab" aria-selected={l === language} className={cn(styles.tab, l === language && styles.active)} onClick={() => choose(l)}>
            {t(`codegen.language.${l}`)}
          </button>
        ))}
      </div>
      <pre ref={codeRef} className={styles.code} data-testid="generated-code">
        {code}
      </pre>
      {policy && <p className={styles.note}>{t('codegen.policyNote', { policy })}</p>}
      {hasBindingArgs && <p className={styles.note}>{t('codegen.bindingArgsNote')}</p>}
    </Modal>
  );
}
