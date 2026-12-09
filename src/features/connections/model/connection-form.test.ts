import { describe, expect, it } from 'vitest';
import type { ConnectionTestResult } from '@/shared/contracts';
import {
  describeTestResult,
  emptyForm,
  formFromSummary,
  formFromUrl,
  hasEndpoint,
  toCreateInput,
  toPatchInput,
  toTestInput,
  updateForm,
  type EditableConnection,
} from './connection-form';

const summary: EditableConnection = {
  id: 'c1',
  name: 'Orders',
  source: 'vault',
  editable: true,
  environment: 'staging',
  endpoint: {
    scheme: 'amqps',
    host: 'mq.example.com',
    port: 5671,
    username: 'app',
    managementUrl: 'https://mq.example.com:15671',
    tls: { hasCa: true, skipVerify: false },
  },
  vhost: 'orders',
  settings: { readOnly: false, allowUnmanagedWrites: false, protectedPatterns: ['a', 'b.*'] },
  effective: { readOnly: false, readOnlySource: null },
  hasPassword: true,
  lastUsedAt: null,
  lastVhost: null,
  active: false,
};

describe('formulário de conexão', () => {
  it('URL colada preenche os campos e a Management URL', () => {
    const { form, error } = formFromUrl(emptyForm(), 'amqps://app%40x:p%40ss@mq.example.com/orders');
    expect(error).toBeNull();
    expect(form).toMatchObject({
      scheme: 'amqps',
      host: 'mq.example.com',
      port: '5671',
      vhost: 'orders',
      username: 'app@x',
      password: 'p@ss',
      managementUrl: 'https://mq.example.com:15671',
      name: 'mq.example.com orders',
    });
  });

  it('URL inválida devolve o erro e mantém o formulário', () => {
    const before = emptyForm();
    const { form, error } = formFromUrl(before, 'http://x');
    expect(error?.key).toBe('connectionUrl.scheme');
    expect(form).toBe(before);
  });

  it('Management URL acompanha o host até o usuário editá-la', () => {
    let form = updateForm(emptyForm(), 'host', 'a.example');
    expect(form.managementUrl).toBe('http://a.example:15672');
    form = updateForm(form, 'managementUrl', 'http://mgmt.example:8080');
    form = updateForm(form, 'host', 'b.example');
    expect(form.managementUrl).toBe('http://mgmt.example:8080');
    expect(formFromUrl(form, 'amqp://c.example').form.managementUrl).toBe('http://mgmt.example:8080');
  });

  it('trocar o esquema troca a porta padrão (não uma porta escolhida)', () => {
    expect(updateForm(emptyForm(), 'scheme', 'amqps').port).toBe('5671');
    expect(updateForm({ ...emptyForm(), port: '6000' }, 'scheme', 'amqps').port).toBe('6000');
  });

  it('produção liga o modo leitura, a menos que o usuário tenha escolhido', () => {
    expect(updateForm(emptyForm(), 'environment', 'prod').readOnly).toBe(true);
    const chosen = updateForm(emptyForm(), 'readOnly', false);
    expect(updateForm(chosen, 'environment', 'prod').readOnly).toBe(false);
  });

  it('editar com senha vazia não envia o campo; CA: manter, remover ou trocar', () => {
    const form = formFromSummary(summary);
    expect(form.password).toBe('');
    const patch = toPatchInput(form);
    expect(patch).not.toHaveProperty('password');
    expect(patch.tls).toEqual({ skipVerify: false });
    expect(patch.protectedPatterns).toBe('a, b.*');
    expect(toPatchInput({ ...form, removeCa: true }).tls).toEqual({ caPem: null, skipVerify: false });
    expect(toPatchInput({ ...form, password: 'new' })).toMatchObject({ password: 'new' });
  });

  it('criação manda a porta como número e CA vazia como null; teste leva o id', () => {
    const form = { ...formFromSummary(summary), password: 'pw' };
    expect(toCreateInput(form)).toMatchObject({ port: 5671, password: 'pw', tls: { caPem: null, skipVerify: false } });
    expect(toTestInput(formFromSummary(summary), 'c1')).toMatchObject({ id: 'c1', host: 'mq.example.com' });
    expect(toTestInput(formFromSummary(summary), 'c1')).not.toHaveProperty('password');
  });

  it('describeTestResult traduz falhas e avisa sobre a tag monitoring', () => {
    const result: ConnectionTestResult = {
      amqp: { ok: false, failure: 'authFailed', detail: 'ACCESS_REFUSED', latencyMs: 4 },
      management: { ok: true, failure: null, detail: null, latencyMs: 9, version: '4.1.0', tags: ['management'], missingMonitoring: true },
    };
    const view = describeTestResult(result);
    expect(view.amqp).toEqual({ ok: false, message: { key: 'connectionFailure.authFailed' }, detail: 'ACCESS_REFUSED' });
    expect(view.management.message).toEqual({ key: 'connection.test.okVersion', params: { ms: 9, version: '4.1.0' } });
    expect(view.warnings.map((w) => w.key)).toEqual(['connection.test.monitoringWarning']);
    expect(describeTestResult({ ...result, amqp: { ok: false, failure: null, detail: null, latencyMs: 1 } }).amqp.message.key).toBe('connectionFailure.unknown');
  });

  it('hasEndpoint: só a conexão com endpoint (administrador) pode ir para o formulário de edição', () => {
    expect(hasEndpoint(summary)).toBe(true);
    const hidden = { ...summary, endpoint: null };
    expect(hasEndpoint(hidden)).toBe(false);
  });
});
