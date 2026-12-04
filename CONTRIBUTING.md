# Contribuindo

Obrigado pelo interesse! Issues e pull requests são bem-vindos.

## Ambiente

```bash
docker compose up -d rabbitmq   # broker local
cp .env.example .env.local
npm install
npm run dev                     # http://localhost:3000
```

Antes de abrir o PR:

```bash
npm run lint && npm run typecheck && npm test
# mudanças na interface: também os testes de ponta a ponta (precisa do RabbitMQ local)
npm run build && npm run e2e
```

## Arquitetura e convenções

- Clean Architecture (veja a seção **Arquitetura** do README): `domain` não depende de nada; `application`
  só de `domain` e dos ports; a infraestrutura implementa os ports.
- **Toda operação que altera o broker passa pelo `AccessGuard`** (`src/application/access`). Novas rotas
  que escrevem no broker precisam respeitar `READ_ONLY`, recursos externos e `PROTECTED_RESOURCES`, e ter teste
  (veja `src/application/broker/protection.test.ts`).
- Operações que apagam dados exigem confirmação explícita do nome do recurso (`?confirm=<nome>`).
- Entradas HTTP são validadas com zod em `src/shared/api/schemas.ts`.
- Textos de interface e comentários em português.
