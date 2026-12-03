/** Perfis de acesso ao dashboard: o leitor vê tudo, mas nada altera. */
export const ROLES = ['admin', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

export interface Session {
  user: string;
  role: Role;
}

/** Sessão usada quando não há autenticação configurada. */
export const ANONYMOUS: Session = { user: 'anonymous', role: 'admin' };

export const isRole = (value: string | null | undefined): value is Role => (ROLES as readonly string[]).includes(value ?? '');
