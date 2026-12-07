/** Conexão que a interface está vendo; escritas no broker são recusadas se ela não for a ativa. */
export const CONNECTION_ID_HEADER = 'X-Connection-Id';
/** Vhost em `encodeURIComponent` (headers só aceitam ASCII). */
export const CONNECTION_VHOST_HEADER = 'X-Connection-Vhost';
