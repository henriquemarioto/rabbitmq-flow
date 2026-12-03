import type { Layout, NodeKind, Position } from '@/domain/layout';
import { nodeId } from '@/domain/layout';
import type { LayoutRepository } from '../ports';

export class LayoutService {
  constructor(private readonly repository: LayoutRepository) {}

  get(): Layout {
    return this.repository.get();
  }

  save(positions: Layout): void {
    this.repository.merge(positions);
  }

  place(kind: NodeKind, key: string, position: Position): void {
    this.repository.merge({ [nodeId(kind, key)]: position });
  }

  clear(): void {
    this.repository.clear();
  }
}
