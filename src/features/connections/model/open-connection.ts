import type { ConnectionsPage, ConnectionSummary } from '@/shared/contracts';

/**
 * A conexão já está ativa no servidor, no vhost em que seria aberta (o último usado ou, sem ele,
 * o que estiver ativo: abrir pela tela inicial não troca o vhost escolhido no canvas).
 * Recebe a página recém-lida: a lista na tela pode estar velha (outra aba trocou a conexão).
 */
export const isAlreadyOpen = (page: Pick<ConnectionsPage, 'activeId' | 'activeVhost'>, connection: Pick<ConnectionSummary, 'id' | 'lastVhost'>): boolean =>
  page.activeId === connection.id && (connection.lastVhost === null || page.activeVhost === connection.lastVhost);
