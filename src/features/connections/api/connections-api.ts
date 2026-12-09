import type { ActivateInput, ConnectionCreateInput, ConnectionPatchInput, ConnectionTestInput } from '@/shared/api/schemas';
import { request } from '@/shared/api/http-client';
import type { ActiveConnectionInfo, ConnectionsPage, ConnectionSummary, ConnectionTestResult, VhostList } from '@/shared/contracts';

const seg = encodeURIComponent;
type Ok = { ok: true };

/** Cliente tipado das rotas de conexões. */
export const connectionsApi = {
  page: () => request<ConnectionsPage>('GET', '/connections'),
  create: (input: ConnectionCreateInput) => request<ConnectionSummary>('POST', '/connections', input),
  update: (id: string, input: ConnectionPatchInput) => request<ConnectionSummary>('PATCH', `/connections/${seg(id)}`, input),
  /** `confirm` precisa repetir o nome da conexão (exigido pelo servidor). */
  delete: (id: string, confirm: string) => request<Ok>('DELETE', `/connections/${seg(id)}?confirm=${seg(confirm)}`),
  test: (input: ConnectionTestInput) => request<ConnectionTestResult>('POST', '/connections/test', input),
  vhosts: (input: ConnectionTestInput) => request<VhostList>('POST', '/connections/vhosts', input),
  activate: (id: string, input: ActivateInput = {}) => request<ActiveConnectionInfo>('POST', `/connections/${seg(id)}/activate`, input),
  deactivate: () => request<Ok>('POST', '/connections/deactivate'),
};
