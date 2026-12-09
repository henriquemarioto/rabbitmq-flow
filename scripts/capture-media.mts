/**
 * Gera as imagens do README (docs/images/*.png) e o GIF de demonstração (docs/images/demo.gif).
 *
 * Autossuficiente e seguro: cria um vhost temporário (`flow-media`), sobe o dashboard numa porta
 * própria apontando para ele, simula uma aplicação real conectada, captura tudo e apaga o vhost.
 * Requisitos: RabbitMQ local (docker compose up -d rabbitmq), `npm run build`, ffmpeg (para o GIF)
 * e o Chromium do Playwright (`npx playwright install chromium`).
 *
 *   npm run media
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from '@playwright/test';
import amqp from 'amqplib';

const OUT = path.resolve('docs/images');
const PORT = Number(process.env.MEDIA_PORT ?? 3211);
const BASE = `http://localhost:${PORT}`;
const VHOST = 'flow-media';
const AMQP_URL = process.env.MEDIA_RABBITMQ_URL ?? 'amqp://guest:guest@localhost:5672';
const MGMT = { url: process.env.MEDIA_RABBITMQ_MGMT_URL ?? 'http://localhost:15672', user: process.env.MEDIA_RABBITMQ_USER ?? 'guest', pass: process.env.MEDIA_RABBITMQ_PASS ?? 'guest' };
const VIEWPORT = { width: 1600, height: 950 };
/** CSRF, a conexão que as escritas esperam ativa (a do `.env`, no vhost da captura) e o epoch da sessão dela. */
async function writeHeaders(): Promise<Record<string, string>> {
  const topology = (await (await fetch(`${BASE}/api/topology`)).json()) as { settings: { connection: { epoch: string } } };
  return { 'X-Requested-With': 'rabbitmq-flow', 'X-Connection-Id': 'env', 'X-Connection-Vhost': encodeURIComponent(VHOST), 'X-Connection-Session': topology.settings.connection.epoch };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function management(method: string, apiPath: string, body?: unknown): Promise<void> {
  const response = await fetch(`${MGMT.url}/api${apiPath}`, {
    method,
    headers: { Authorization: `Basic ${Buffer.from(`${MGMT.user}:${MGMT.pass}`).toString('base64')}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok && response.status !== 404) throw new Error(`${method} ${apiPath}: ${response.status} ${await response.text()}`);
}

const vhostUrl = (url: string) => `${url.replace(/\/[^/]*$/, '').replace(/\/$/, '')}/${encodeURIComponent(VHOST)}`;

/** Recursos "de terceiros" (criados fora do dashboard), para a imagem mostrar externos e alertas. */
async function prepareBroker(): Promise<void> {
  const v = encodeURIComponent(VHOST);
  await management('DELETE', `/vhosts/${v}`);
  await management('PUT', `/vhosts/${v}`, { description: 'RabbitMQ Flow media capture (temporary)' });
  await management('PUT', `/permissions/${v}/${encodeURIComponent(MGMT.user)}`, { configure: '.*', write: '.*', read: '.*' });
  await management('PUT', `/queues/${v}/invoices`, { durable: true });
  await management('PUT', `/queues/${v}/legacy.reports`, { durable: true, arguments: { 'x-max-length': 10 } });
  for (let i = 0; i < 9; i++) {
    await management('POST', `/exchanges/${v}/amq.default/publish`, { properties: {}, routing_key: 'legacy.reports', payload: `{"report":${i}}`, payload_encoding: 'string' });
  }
}

/** Uma "aplicação real": consome `invoices` e publica nela, com nome de conexão próprio. */
async function startFakeApp(): Promise<() => Promise<void>> {
  const connection = await amqp.connect(vhostUrl(AMQP_URL), { clientProperties: { connection_name: 'billing-api' } });
  const consumer = await connection.createChannel();
  await consumer.prefetch(15);
  // O ack atrasado pode cair depois do fechamento da conexão: ignorado.
  const ack = (msg: amqp.ConsumeMessage) => setTimeout(() => {
    try {
      consumer.ack(msg);
    } catch {
      // conexão fechada
    }
  }, 40);
  await consumer.consume('invoices', (msg) => msg && ack(msg));
  const publisher = await connection.createChannel();
  const timer = setInterval(() => publisher.sendToQueue('invoices', Buffer.from('{"invoice":1}')), 150);
  return async () => {
    clearInterval(timer);
    await connection.close().catch(() => undefined);
  };
}

async function startDashboard(dataDir: string): Promise<ChildProcess> {
  // Grupo de processos próprio: no fim, o grupo inteiro é encerrado (o next pode criar filhos).
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], {
    detached: true,
    env: { ...process.env, RABBITMQ_URL: AMQP_URL, RABBITMQ_VHOST: VHOST, RABBITMQ_MGMT_URL: MGMT.url, RABBITMQ_USER: MGMT.user, RABBITMQ_PASS: MGMT.pass, DATA_DIR: dataDir },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) {
    const ready = await fetch(`${BASE}/api/ready`).then((r) => r.ok).catch(() => false);
    if (ready) return server;
    await sleep(1000);
  }
  stopDashboard(server);
  throw new Error(`dashboard did not become ready on ${BASE} (did you run npm run build?)`);
}

function stopDashboard(server: ChildProcess): void {
  try {
    if (server.pid) process.kill(-server.pid, 'SIGTERM');
  } catch {
    // já terminou
  }
}

async function newPage(browser: Browser, locale: 'en' | 'pt', video?: string): Promise<Page> {
  const context = await browser.newContext({ viewport: VIEWPORT, recordVideo: video ? { dir: video, size: VIEWPORT } : undefined });
  await context.addCookies([{ name: 'flow-locale', value: locale, url: BASE }]);
  const page = await context.newPage();
  await page.goto(`${BASE}/canvas`);
  await page.locator('.react-flow__node').first().waitFor();
  await sleep(1200); // enquadramento inicial
  return page;
}

const node = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);
const select = (page: Page, id: string) => node(page, id).getByText(id.slice(id.indexOf(':') + 1), { exact: true }).first().click();
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(OUT, `${name}.png`) });

/** Cenários são aditivos: limpa antes para cada captura mostrar só um (com o número 1). */
async function loadScenario(key: string): Promise<void> {
  await fetch(`${BASE}/api/reset`, { method: 'POST', headers: await writeHeaders() });
  const response = await fetch(`${BASE}/api/scenarios/${key}`, { method: 'POST', headers: await writeHeaders() });
  if (!response.ok) throw new Error(`scenario ${key}: ${response.status}`);
}

async function screenshots(browser: Browser): Promise<void> {
  await loadScenario('dlq');
  await sleep(9000); // mensagens fluindo, DLQ enchendo, taxas calculadas

  const page = await newPage(browser, 'en');
  await sleep(6000); // taxas precisam de duas amostras (inclusive a da aplicação conectada)
  await shot(page, 'canvas');

  await select(page, 'queue:payments.dlq-1');
  await sleep(500);
  await shot(page, 'inspector');

  await page.getByRole('button', { name: 'Move messages…' }).click();
  await sleep(400);
  await shot(page, 'move-messages');
  await page.keyboard.press('Escape');
  // Fecha o painel de detalhes (clique no fundo do canvas) para os alertas aparecerem sobre o canvas inteiro.
  await page.locator('.react-flow__pane').click({ position: { x: 300, y: 500 } });
  await sleep(400);

  await page.getByRole('button', { name: /alert/ }).first().click();
  await sleep(400);
  await shot(page, 'alerts');
  await page.keyboard.press('Escape');
  await page.context().close();

  const pt = await newPage(browser, 'pt');
  await shot(pt, 'canvas-pt');
  await pt.context().close();

  await loadScenario('topic');
  await sleep(5000);
  const topic = await newPage(browser, 'en');
  await topic.getByPlaceholder(/Filter by name/).fill('orders*');
  await sleep(1500);
  await topic.getByRole('button', { name: 'Fit view', exact: true }).click();
  await sleep(800);
  await shot(topic, 'filter');
  await topic.context().close();
}

/** Vídeo curto: carregar um cenário, ver o fluxo e mover as mensagens da DLQ de volta. */
async function demo(browser: Browser, tmp: string): Promise<void> {
  await fetch(`${BASE}/api/reset`, { method: 'POST', headers: await writeHeaders() });
  const page = await newPage(browser, 'en', tmp);
  await page.getByRole('button', { name: /Playground/ }).click(); // a seção começa fechada
  await page.getByRole('button', { name: /Dead Letter Queue/ }).click();
  await sleep(9000);
  await select(page, 'queue:payments.dlq-1');
  await sleep(1500);
  await page.getByRole('button', { name: 'Move messages…' }).click();
  await sleep(1200);
  await page.getByRole('dialog').getByRole('button', { name: 'Continue' }).click();
  await sleep(600);
  await page.getByRole('dialog').locator('input').pressSequentially('payments.dlq-1', { delay: 60 });
  await sleep(500);
  await page.getByRole('dialog').getByRole('button', { name: 'Move messages' }).click();
  await sleep(3500);
  await page.context().close(); // grava o vídeo

  const video = readdirSync(tmp).find((f) => f.endsWith('.webm'));
  if (!video) throw new Error('no video recorded');
  const gif = path.join(OUT, 'demo.gif');
  const filters = 'fps=8,scale=880:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle';
  const result = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '1', '-i', path.join(tmp, video), '-vf', filters, gif], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error('ffmpeg failed (is it installed?)');
}

async function main(): Promise<void> {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'flow-media-'));
  let server: ChildProcess | undefined;
  let stopApp: (() => Promise<void>) | undefined;
  let browser: Browser | undefined;
  try {
    await prepareBroker();
    server = await startDashboard(path.join(tmp, 'data'));
    stopApp = await startFakeApp();
    browser = await chromium.launch();
    await screenshots(browser);
    await demo(browser, path.join(tmp, 'video'));
    console.log(`Media written to ${path.relative(process.cwd(), OUT)}/`);
  } finally {
    await browser?.close();
    await stopApp?.();
    if (server) stopDashboard(server);
    await management('DELETE', `/vhosts/${encodeURIComponent(VHOST)}`).catch(() => undefined);
    rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
