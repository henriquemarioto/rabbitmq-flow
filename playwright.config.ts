import { defineConfig, devices } from '@playwright/test';
import { E2E } from './e2e/support/env';

/**
 * Testes de interface contra um RabbitMQ de verdade (o do `docker compose` ou o service container do CI).
 * Tudo acontece no vhost `flow-e2e`, criado e apagado pelo global setup: nada fora dele é tocado.
 * Rode `npm run build` antes (o servidor de teste é o `next start`).
 */
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/support/global-setup.ts',
  // Os testes compartilham o broker e o estado do dashboard: um de cada vez, na ordem.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: E2E.baseUrl,
    httpCredentials: E2E.admin,
    locale: 'en-US',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome'],
    viewport: { width: 1600, height: 950 },
  },
  webServer: {
    // Dados do dashboard (layout, simulação) sempre limpos, como o vhost.
    command: `node -e "require('fs').rmSync('${E2E.dataDir}',{recursive:true,force:true})" && npx next start -p ${E2E.port}`,
    url: `${E2E.baseUrl}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      RABBITMQ_URL: E2E.amqpUrl,
      RABBITMQ_VHOST: E2E.vhost,
      RABBITMQ_MGMT_URL: E2E.management.url,
      RABBITMQ_USER: E2E.management.user,
      RABBITMQ_PASS: E2E.management.password,
      DATA_DIR: E2E.dataDir,
      AUTH_USERNAME: E2E.admin.username,
      AUTH_PASSWORD: E2E.admin.password,
      AUTH_VIEWER_USERNAME: E2E.viewer.username,
      AUTH_VIEWER_PASSWORD: E2E.viewer.password,
      RABBITMQ_MGMT_CACHE_MS: '0',
    },
  },
});
