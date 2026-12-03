/** Recorte do canvas escolhido pelo usuário (persistido no navegador). */
export interface ViewFilter {
  /** Termos separados por vírgula: trecho do nome ou glob (`orders.*`). */
  search: string;
  /** Só recursos criados por este dashboard. */
  managedOnly: boolean;
  /** Mostrar aplicações reais conectadas. */
  showClients: boolean;
}

export const EMPTY_FILTER: ViewFilter = { search: '', managedOnly: false, showClients: true };

const STORAGE_KEY = 'flow-view-filter';

export const isFiltering = (filter: ViewFilter) => filter.search.trim() !== '' || filter.managedOnly;

/** Query string de `GET /api/topology`. */
export function filterQuery(filter: ViewFilter): string {
  const params = new URLSearchParams();
  if (filter.search.trim()) params.set('filter', filter.search.trim());
  if (filter.managedOnly) params.set('scope', 'managed');
  if (!filter.showClients) params.set('clients', '0');
  const query = params.toString();
  return query ? `?${query}` : '';
}

export function loadFilter(): ViewFilter {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<ViewFilter> | null;
    return { search: typeof raw?.search === 'string' ? raw.search : '', managedOnly: raw?.managedOnly === true, showClients: raw?.showClients !== false };
  } catch {
    return EMPTY_FILTER;
  }
}

export function saveFilter(filter: ViewFilter): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(filter));
  } catch {
    // armazenamento indisponível (modo privado etc.): o filtro só não persiste
  }
}
