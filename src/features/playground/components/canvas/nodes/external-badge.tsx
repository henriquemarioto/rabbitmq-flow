import { Badge } from '@/ui';

/** Marca recursos que não foram criados por este dashboard (protegidos por padrão). */
export function ExternalBadge() {
  return (
    <Badge tone="outline" color="gray" title="Não foi criado por este dashboard: protegido contra alterações, a menos que ALLOW_UNMANAGED_WRITES=true">
      externo
    </Badge>
  );
}
