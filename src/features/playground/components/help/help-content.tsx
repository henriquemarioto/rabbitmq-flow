'use client';

import { useI18n } from '@/i18n/react';
import { Kbd } from '@/ui';
import styles from './help-content.module.css';

/** Instruções de uso do playground. */
export function HelpContent() {
  const { t } = useI18n();
  return (
    <ol className={styles.help}>
      <li>
        <b>{t('help.dragLabel')}</b> {t('help.drag')}
      </li>
      <li>
        <b>{t('help.connectLabel')}</b> {t('help.connect')}
        <ul>
          <li>{t('help.connectProducer')}</li>
          <li>{t('help.connectExchange')}</li>
          <li>{t('help.connectQueue')}</li>
          <li>{t('help.connectDeadLetter')}</li>
        </ul>
      </li>
      <li>
        <b>{t('help.clickLabel')}</b> {t('help.click')} <Kbd>Delete</Kbd> / <Kbd>Backspace</Kbd> {t('help.delete')}
      </li>
      <li>{t('help.scenarios')}</li>
      <li>{t('help.external')}</li>
      <li>
        <b>{t('help.filterLabel')}</b> {t('help.filter')}
      </li>
      <li>
        <b>{t('help.alertsLabel')}</b> {t('help.alerts')}
      </li>
      <li>
        <b>{t('help.moveLabel')}</b> {t('help.move')}
      </li>
      <li>
        <b>{t('help.appsLabel')}</b> {t('help.apps')}
      </li>
      <li>
        <b>{t('help.transferLabel')}</b> {t('help.transfer')}
      </li>
      <li>{t('help.profiles')}</li>
    </ol>
  );
}
