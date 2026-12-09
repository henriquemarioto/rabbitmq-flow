import { DEFAULT_AMQP_PORT, defaultManagementUrl, ENVIRONMENT_COLOR, parseAmqpUrl, type AmqpScheme, type CheckResult, type Environment } from '@/domain/connections';
import { msg, type Message } from '@/i18n';
import type { ConnectionCreateInput, ConnectionPatchInput, ConnectionTestInput } from '@/shared/api/schemas';
import type { ConnectionEndpoint, ConnectionSummary, ConnectionTestResult } from '@/shared/contracts';

/** Estado do formulário de conexão (tudo como texto, como nos inputs). */
export interface ConnectionForm {
  name: string;
  scheme: AmqpScheme;
  host: string;
  port: string;
  vhost: string;
  username: string;
  /** Vazio ao editar = manter a senha salva. */
  password: string;
  managementUrl: string;
  /** O usuário digitou a Management URL: ela deixa de acompanhar esquema e host. */
  managementUrlEdited: boolean;
  environment: Environment;
  readOnly: boolean;
  /** O usuário mexeu no modo leitura: trocar o ambiente não o altera mais. */
  readOnlyEdited: boolean;
  allowUnmanagedWrites: boolean;
  protectedPatterns: string;
  /** PEM novo (vazio = nenhum novo). */
  caPem: string;
  /** A conexão salva já tem uma CA. */
  hasSavedCa: boolean;
  /** Remover a CA salva. */
  removeCa: boolean;
  skipVerify: boolean;
}

export function emptyForm(): ConnectionForm {
  return {
    name: '',
    scheme: 'amqp',
    host: '',
    port: String(DEFAULT_AMQP_PORT.amqp),
    vhost: '/',
    username: '',
    password: '',
    managementUrl: '',
    managementUrlEdited: false,
    environment: 'dev',
    readOnly: false,
    readOnlyEdited: false,
    allowUnmanagedWrites: false,
    protectedPatterns: '',
    caPem: '',
    hasSavedCa: false,
    removeCa: false,
    skipVerify: false,
  };
}

/** Conexão com o endpoint visível (só administradores o recebem): a única que dá para editar. */
export type EditableConnection = ConnectionSummary & { endpoint: ConnectionEndpoint };

export const hasEndpoint = (connection: ConnectionSummary): connection is EditableConnection => connection.endpoint !== null;

/** Formulário de edição: a senha nunca vem do servidor (fica vazia = manter). */
export function formFromSummary(summary: EditableConnection): ConnectionForm {
  const { endpoint } = summary;
  return {
    ...emptyForm(),
    name: summary.name,
    scheme: endpoint.scheme,
    host: endpoint.host,
    port: String(endpoint.port),
    vhost: summary.vhost,
    username: endpoint.username,
    managementUrl: endpoint.managementUrl,
    managementUrlEdited: endpoint.managementUrl !== defaultManagementUrl(endpoint.scheme, endpoint.host),
    environment: summary.environment,
    readOnly: summary.settings.readOnly,
    readOnlyEdited: true,
    allowUnmanagedWrites: summary.settings.allowUnmanagedWrites,
    protectedPatterns: summary.settings.protectedPatterns.join(', '),
    hasSavedCa: endpoint.tls.hasCa,
    skipVerify: endpoint.tls.skipVerify,
  };
}

/** Management URL padrão para o esquema e host atuais, a menos que o usuário a tenha digitado. */
function withDerivedManagementUrl(form: ConnectionForm): ConnectionForm {
  if (form.managementUrlEdited || !form.host.trim()) return form;
  return { ...form, managementUrl: defaultManagementUrl(form.scheme, form.host.trim()) };
}

/**
 * Aplica a alteração de um campo, mantendo as regras do formulário:
 * a Management URL acompanha esquema e host; trocar o esquema troca a porta padrão;
 * produção liga o modo leitura (até o usuário escolher por conta própria).
 */
export function updateForm<K extends keyof ConnectionForm>(form: ConnectionForm, key: K, value: ConnectionForm[K]): ConnectionForm {
  let next: ConnectionForm = { ...form, [key]: value };
  if (key === 'managementUrl') next.managementUrlEdited = String(value).trim() !== '';
  if (key === 'readOnly') next.readOnlyEdited = true;
  if (key === 'scheme' && form.port === String(DEFAULT_AMQP_PORT[form.scheme])) next.port = String(DEFAULT_AMQP_PORT[value as AmqpScheme]);
  if (key === 'environment' && !form.readOnlyEdited) next.readOnly = value === 'prod';
  if (key === 'scheme' || key === 'host' || key === 'managementUrl') next = withDerivedManagementUrl(next);
  return next;
}

/**
 * Preenche o formulário a partir de uma URL colada (`amqp[s]://user:pass@host:port/vhost`).
 * A URL é lida aqui, no navegador: ela nunca vai inteira (com a senha) para o servidor.
 */
export function formFromUrl(form: ConnectionForm, text: string): { form: ConnectionForm; error: Message | null } {
  const parsed = parseAmqpUrl(text);
  if (!parsed.ok) return { form, error: parsed.error };
  const { scheme, host, port, vhost, username, password } = parsed.value;
  const next: ConnectionForm = {
    ...form,
    scheme,
    host,
    port: String(port),
    vhost,
    username: username || form.username,
    password: password || form.password,
    // Um nome útil por padrão, se o usuário ainda não deu um.
    name: form.name || (vhost === '/' ? host : `${host} ${vhost}`),
  };
  return { form: withDerivedManagementUrl(next), error: null };
}

const portNumber = (form: ConnectionForm): number => Number(form.port.trim());

/** Corpo de `POST /api/connections`. */
export function toCreateInput(form: ConnectionForm): ConnectionCreateInput {
  return {
    name: form.name.trim(),
    scheme: form.scheme,
    host: form.host.trim(),
    port: portNumber(form),
    vhost: form.vhost,
    username: form.username,
    password: form.password,
    managementUrl: form.managementUrl.trim(),
    environment: form.environment,
    readOnly: form.readOnly,
    allowUnmanagedWrites: form.allowUnmanagedWrites,
    protectedPatterns: form.protectedPatterns,
    tls: { caPem: form.caPem.trim() || null, skipVerify: form.skipVerify },
  };
}

/** CA no PATCH: texto novo substitui, "remover" limpa (`null`), nada mantém (ausente). */
function caPatch(form: ConnectionForm): { caPem?: string | null } {
  if (form.caPem.trim()) return { caPem: form.caPem.trim() };
  if (form.removeCa) return { caPem: null };
  return {};
}

/** Corpo de `PATCH /api/connections/<id>`: senha vazia = manter a salva (o campo não vai). */
export function toPatchInput(form: ConnectionForm): ConnectionPatchInput {
  const { password, tls, ...rest } = toCreateInput(form);
  return { ...rest, ...(password ? { password } : {}), tls: { ...caPatch(form), skipVerify: tls?.skipVerify ?? false } };
}

/** Corpo do teste e da lista de vhosts. Com `id`, o servidor completa com a senha salva. */
export function toTestInput(form: ConnectionForm, id: string | null): ConnectionTestInput {
  return { ...toPatchInput(form), ...(id ? { id } : {}) };
}

export const environmentColor = (environment: Environment) => ENVIRONMENT_COLOR[environment];

export interface CheckView {
  ok: boolean;
  /** Causa provável (ou "ok"), já como mensagem traduzível. */
  message: Message;
  /** Texto técnico sem credenciais (vem redigido do servidor). */
  detail: string | null;
}

export interface TestResultView {
  amqp: CheckView;
  management: CheckView;
  /** Avisos que não impedem o uso (ex.: usuário sem a tag monitoring). */
  warnings: Message[];
}

const checkView = (check: CheckResult): CheckView => ({
  ok: check.ok,
  message: check.ok ? msg('connection.test.ok', { ms: check.latencyMs }) : msg(`connectionFailure.${check.failure ?? 'unknown'}`),
  detail: check.ok ? null : check.detail,
});

/** Resultado do teste → linhas amigáveis (AMQP e Management) e avisos. */
export function describeTestResult(result: ConnectionTestResult): TestResultView {
  const warnings: Message[] = [];
  if (result.management.ok && result.management.missingMonitoring) warnings.push(msg('connection.test.monitoringWarning'));
  const management = checkView(result.management);
  if (result.management.ok && result.management.version) {
    management.message = msg('connection.test.okVersion', { ms: result.management.latencyMs, version: result.management.version });
  }
  return { amqp: checkView(result.amqp), management, warnings };
}
