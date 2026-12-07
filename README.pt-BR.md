# RabbitMQ Flow 🐇

[English](README.md) · **Português**

Dashboard interativo para **visualizar e gerenciar** um RabbitMQ — local ou de produção — e para demonstrar seus conceitos: crie **exchanges, filas, bindings, producers, consumers, DLX/DLQ** arrastando e conectando blocos num canvas, e veja as mensagens fluindo em tempo real.

![stack](https://img.shields.io/badge/stack-Next.js%2016%20%2B%20TypeScript%20%2B%20RabbitMQ-ff7a1a) ![license](https://img.shields.io/badge/license-MIT-blue)

![Carregando um cenário com DLQ, vendo as mensagens fluírem e movendo as mensagens mortas de volta](docs/images/demo.gif)

## Início rápido (broker local)

Requisitos: git e Docker (com Compose).

```bash
git clone https://github.com/henriquemarioto/rabbitmq-flow.git
cd rabbitmq-flow
docker compose up -d --build
```

| Serviço             | URL                                  |
| ------------------- | ------------------------------------ |
| Dashboard           | http://localhost:8080                |
| RabbitMQ Management | http://localhost:15672 (guest/guest) |
| AMQP                | amqp://guest:guest@localhost:5672    |

Para parar: `docker compose down` (adicione `-v` para apagar os dados do broker e o layout salvo). As portas ficam presas a `127.0.0.1`.

Para atualizar: `git pull && docker compose up -d --build`.

## Telas

| Topologia ao vivo, com alertas e aplicações reais | Inspector da DLQ |
| --- | --- |
| ![Canvas](docs/images/canvas.png) | ![Inspector](docs/images/inspector.png) |
| **Mover mensagens da DLQ de volta** | **Busca por nome ou glob** |
| ![Mover mensagens](docs/images/move-messages.png) | ![Filtro](docs/images/filter.png) |
| **Alertas, a um clique de cada fila** | **Interface em português (seletor EN/PT)** |
| ![Alertas](docs/images/alerts.png) | ![Português](docs/images/canvas-pt.png) |

## Usando com um RabbitMQ existente

Funciona com qualquer RabbitMQ 3.12+ / 4.x com o plugin **management** ativo (self-hosted, Kubernetes, CloudAMQP, Amazon MQ…).

```bash
cp .env.example .env      # edite: RABBITMQ_URL, RABBITMQ_MGMT_URL, AUTH_*, proteções
docker compose -f docker-compose.external.yml up -d --build
```

Sem Docker (Node 22+): `npm ci && npm run build && npm start`, com as variáveis no ambiente ou em `.env.local`.

### Configuração

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `RABBITMQ_URL` | `amqp://guest:guest@localhost:5672` | URL AMQP (`amqps://` para TLS). Fonte da verdade para host, usuário, senha e vhost. Senha com caracteres especiais precisa de URL-encoding. |
| `RABBITMQ_VHOST` | vhost da URL ou `/` | Alternativa ao vhost na URL. Se os dois forem informados e divergirem, o app não sobe. |
| `RABBITMQ_MGMT_URL` | `http(s)://<host da URL>:15672/15671` | Management HTTP API. Pode ter caminho (`https://host/rabbitmq`). Em serviços gerenciados normalmente é `https://<host>`. |
| `RABBITMQ_USER` / `RABBITMQ_PASS` | os da `RABBITMQ_URL` | Credenciais diferentes para a Management API. |
| `RABBITMQ_HEARTBEAT` | `30` | Heartbeat AMQP (s), se a URL não tiver `?heartbeat=`. Evita que load balancers derrubem a conexão. |
| `RABBITMQ_CONNECTION_NAME` | `rabbitmq-flow` | Nome da conexão exibido no RabbitMQ. |
| `RABBITMQ_MGMT_TIMEOUT_MS` | `10000` | Timeout das chamadas à Management API. |
| `RABBITMQ_MGMT_CACHE_MS` | `1000` | Reaproveita as listagens da Management API por esse tempo (várias abas = uma leitura). `0` desliga. |
| `VISIBLE_RESOURCES` | — | Globs separados por vírgula: só filas/exchanges com esses nomes aparecem no dashboard. |
| `MAX_CANVAS_RESOURCES` | `300` | Máximo de filas + exchanges no canvas; acima disso a vista é truncada e a interface pede para refinar o filtro. |
| `MANAGEMENT_UI_URL` | — | Link "Management UI" no topo (endereço acessível pelo navegador). Sem valor, o botão some. |
| `READ_ONLY` | `false` | Somente visualização: nada é alterado no broker. |
| `ALLOW_UNMANAGED_WRITES` | `false` | Permite alterar recursos **não** criados pelo dashboard (veja abaixo). |
| `PROTECTED_RESOURCES` | — | Globs (`*`, `?`) separados por vírgula que nunca podem ser alterados, ex.: `orders.*,payments.*`. |
| `AUTH_USERNAME` / `AUTH_PASSWORD` | — | Habilita HTTP Basic auth no dashboard e na API (exceto `/api/health` e `/api/ready`). Este é o perfil **admin**. |
| `AUTH_VIEWER_USERNAME` / `AUTH_VIEWER_PASSWORD` | — | Perfil **leitor** (exige o admin): vê tudo, não altera nada. |
| `AUDIT_LOG_FILE` | — | Além do stdout, anexa a auditoria (JSON Lines) neste arquivo. |
| `DATA_DIR` | `./data` (`/app/data` no Docker) | Estado local: producers/consumers simulados, layout e o registro de recursos criados pelo app. |

A configuração é validada na inicialização: valores inválidos derrubam o processo com uma mensagem clara.

### Proteções

O dashboard foi pensado para poder ser apontado para um broker de produção sem risco de apagar o que não deve:

1. **Recursos externos são somente leitura por padrão.** O app registra as filas e exchanges que ele mesmo cria
   (marcadas como *gerenciadas*). As demais aparecem com o selo **externo** e não podem ser apagadas, esvaziadas,
   consumidas, receber mensagens, ganhar/perder bindings nem ter DLX alterada. Criar um recurso com o nome de um
   que já existe é recusado (o app nunca "adota" uma fila de produção). Para liberar, use `ALLOW_UNMANAGED_WRITES=true`.
2. **`PROTECTED_RESOURCES`** bloqueia nomes específicos mesmo com `ALLOW_UNMANAGED_WRITES=true`.
3. **Confirmação digitando o nome** para apagar ou esvaziar filas/exchanges. O servidor também exige a confirmação
   (`?confirm=<nome>`), então uma chamada acidental à API não apaga nada.
4. **"Limpar" só remove o que o app criou.** Recursos externos nunca são tocados, e cenários prontos nunca apagam nada.
5. **`READ_ONLY=true`** desliga qualquer escrita (inclusive os producers/consumers simulados).
6. Exchanges do sistema (`amq.*` e a default) nunca são apagadas. A DLX não é configurada em filas que já
   têm outra policy (o RabbitMQ aplica uma policy por fila, e a do app substituiria a existente).
7. Escritas na API exigem o header `X-Requested-With: rabbitmq-flow` (proteção CSRF). O dashboard não
   pode ser embutido em outro site (proteção contra clickjacking).

> "Espiar" mensagens usa get + requeue: as mensagens voltam para a fila marcadas como `redelivered`. Por isso segue as mesmas regras de alteração.

### Permissões no RabbitMQ

| Uso | Tags do usuário | Permissões no vhost (configure / write / read) |
| --- | --- | --- |
| Só visualizar (`READ_ONLY=true`) | `monitoring` | `^$` / `^$` / `.*` |
| Criar e simular (padrão) | `management`, `policymaker` | `.*` / `.*` / `.*` (ou restrinja a um prefixo, ex.: `^demo\..*`) |

`policymaker` é necessário para configurar DLX (feita por policy).

### Colocando em produção

- **Autenticação:** defina `AUTH_USERNAME`/`AUTH_PASSWORD` ou coloque o dashboard atrás de um proxy com SSO (OAuth2 Proxy, Cloudflare Access, VPN). Sem isso o app avisa nos logs ao iniciar.
- **HTTPS:** termine TLS num proxy reverso; Basic auth sem TLS expõe a senha.
- **Uma réplica por vhost.** A simulação e o estado (`DATA_DIR`) são locais ao processo; não escale horizontalmente.
- **Volume persistente** em `/app/data`: é lá que fica o registro do que o app criou (sem ele, o app perde a noção do que é "seu" e passa a tratar tudo como externo, o que é seguro).
- **Healthcheck:** `GET /api/health` (público, liveness) responde `{ ok, amqp }`. A imagem Docker já tem `HEALTHCHECK`.
- **Readiness:** `GET /api/ready` (público) responde 200 só com AMQP conectado e Management API respondendo, e 503 caso contrário. No Kubernetes:

  ```yaml
  livenessProbe:
    httpGet: { path: /api/health, port: 3000 }
  readinessProbe:
    httpGet: { path: /api/ready, port: 3000 }
    periodSeconds: 10
  ```
- **Auditoria:** cada ação que altera o broker ou o estado do app (e cada tentativa negada) gera uma linha `{"type":"audit",...}` no stdout com usuário, perfil, método, caminho e resultado. Payloads nunca são registrados.
- Em vhosts com muitas filas, as contagens em tempo real via AMQP são feitas só para as filas do app; as demais usam as estatísticas da Management API, que atualizam conforme o `collect_statistics_interval` do broker (padrão 5s).

## Desenvolvimento local

```bash
docker compose up -d rabbitmq
cp .env.example .env.local   # opcional: os padrões já apontam para localhost
npm install
npm run dev                   # http://localhost:3000
```

| Script              | O que faz                                  |
| ------------------- | ------------------------------------------ |
| `npm run dev`       | Next.js em modo desenvolvimento            |
| `npm run build`     | Build de produção                          |
| `npm start`         | Servidor de produção (após o build)        |
| `npm test`          | Testes unitários (Vitest)                  |
| `npm run typecheck` | Checagem de tipos (TypeScript strict)      |
| `npm run lint`      | ESLint (regras do Next + TypeScript)       |
| `npm run e2e`       | Testes de interface (Playwright), após o build |
| `npm run docs:check` | Verifica o padrão e os links da documentação em `docs/` |
| `npm run media`     | Regera as imagens e o GIF de `docs/images` (após o build; precisa de ffmpeg) |

Os testes de interface (`e2e/`) sobem o dashboard numa porta própria (3210) contra o RabbitMQ local, dentro de um vhost temporário `flow-e2e` que é criado e apagado a cada execução — nada fora dele é tocado. Na primeira vez, instale o navegador com `npx playwright install chromium`. Para outro broker: `E2E_RABBITMQ_URL`, `E2E_RABBITMQ_MGMT_URL`, `E2E_RABBITMQ_USER`, `E2E_RABBITMQ_PASS`.

## Como usar

- **Criar**: arraste um item da paleta (Producer, Exchange, Queue, Consumer) para o canvas — ou clique nele.
- **Conectar** (arraste da saída de um nó até a entrada de outro):
  | De → Para                       | O que acontece                                                                           |
  | ------------------------------- | ---------------------------------------------------------------------------------------- |
  | Producer → Exchange             | define o destino do publish (pede routing key / headers)                                 |
  | Producer → Fila                 | publica pela *default exchange* (routing key = nome da fila)                             |
  | Exchange → Fila                 | cria um **binding** (direct/topic pedem binding key; headers pedem `x-match` + headers) |
  | Exchange → Exchange             | binding exchange-to-exchange                                                             |
  | Fila → Consumer                 | o consumer passa a consumir da fila                                                      |
  | Fila (saída vermelha) → Exchange | define a **dead letter exchange** da fila (via policy)                                  |
- **Remover**: selecione nó ou conexão e aperte `Delete`/`Backspace`. Filas e exchanges pedem que você digite o nome para confirmar.
- **Inspecionar**: clique em um nó para ver detalhes, publicar mensagens, espiar a fila (get + requeue), purge, criar DLQ etc.
- **Reprocessar DLQ**: no inspector da fila, *Mover mensagens…* devolve cada mensagem à fila onde ela morreu (pelo `x-death`) ou a envia para outra fila. Cada mensagem só sai da origem depois que o broker confirma a publicação; as sem destino ou sem rota ficam na origem. Pede o nome da fila para confirmar.
- **Aplicações reais**: conexões de outras aplicações aparecem como nós *Aplicação* (rosa), ligados às filas que consomem, com prefetch, modo de ack e taxa de publicação. São só leitura. O agrupamento usa o `connection_name` da conexão (defina-o nas suas aplicações) ou, sem ele, biblioteca + host. Para ver conexões de outros usuários, o usuário da Management API precisa da tag `monitoring`.
- **Alertas**: filas com problema ganham avisos no próprio nó e no contador do topo (clique para ir até a fila): DLQ com mensagens, perto do `max-length` (≥ 80%), mensagens sem consumer e backlog crescendo (> 1000 mensagens entrando mais do que saindo).
- **Exportar / importar**: `Exportar` baixa a topologia visível (respeita a busca e o "só criados aqui") como JSON versionado, com producers, consumers e posições; `Importar` recria esse arquivo em outro vhost ou broker. A importação só cria recursos novos: se qualquer nome já existir, for protegido ou depender de um recurso externo somente leitura, nada é criado. Producers e consumers importados chegam parados. API: `GET /api/topology/export?filter=&scope=all|managed` e `POST /api/topology/import`.
- **Filtrar**: a busca no topo do canvas aceita trechos de nome ou globs (`orders.*, *.dlq`) e mostra também as conexões diretas do que casar; *Só criados aqui* esconde os recursos externos.
- **Idioma**: inglês por padrão; o seletor EN/PT no topo troca a interface inteira (a escolha fica num cookie).
- **Cenários prontos** na barra lateral: Work Queue, Pub/Sub (fanout), Topic, Headers, Dead Letter Queue e Retry com TTL + DLX. Os cenários são somados ao que já existe: cada um vai para baixo do canvas atual e ganha um número no fim dos nomes (`orders-1`, `orders-2`…), então dá para combinar vários ou carregar o mesmo duas vezes. Use "Limpar o que criei" para recomeçar.

### Producers e consumers simulados

Rodam dentro do servidor Next.js (amqplib):

- **Producer**: publica 1, 10, 100 ou continuamente (msg/s). Payload com variáveis `{{n}}`, `{{rand}}`, `{{ts}}`, `{{uuid}}`. Routing key aceita `a|b|c` para sortear. Publica com `mandatory`, então mensagens sem rota aparecem como **returned** no log.
- **Consumer**: prefetch (QoS), tempo de processamento, auto-ack e uma **taxa de falha** que faz `nack` com ou sem requeue — ótimo para ver DLQ e redelivery acontecendo. Mensagens vindas de dead-letter mostram o header `x-death` no log.

## Arquitetura

Um único app **Next.js 16 (App Router) + TypeScript strict**: a UI é servida pelo Next e a API são **Route Handlers** em `src/app/api`. A simulação (conexão AMQP, timers dos producers, canais dos consumers) é iniciada uma vez por processo em `src/instrumentation.ts`.

O código segue **Clean Architecture** — as dependências apontam sempre para dentro:

```
src/
├── domain/            Regras de negócio puras (sem I/O, sem frameworks)
│   ├── access/          Regras de proteção (gerenciado × externo, read-only, padrões protegidos)
│   ├── broker/          Exchange, Queue, Binding, mensagens, x-death, alertas, snapshots
│   ├── simulation/      Producer, Consumer, template de payload, decisão ack/nack
│   ├── events/          Eventos do log
│   ├── layout/          Posições e ids dos nós do canvas
│   └── shared/          AppError, padrões (globs), utilitários numéricos
├── application/       Casos de uso + ports (interfaces)
│   ├── ports/           BrokerAdmin, MessageBus, repositórios, EventLog, AuditLog, Scheduler…
│   ├── access/          AccessGuard: impõe as proteções e registra os recursos criados pelo app
│   ├── broker/          ExchangeService, QueueService, BindingService, MessageMover, BrokerReset
│   ├── simulation/      ProducerService, ConsumerService, ConsumerWorker, MessagePublisher
│   ├── topology/        GetTopology (visão consolidada) e TopologyTransfer (exportar/importar)
│   ├── scenarios/       Catálogo declarativo + ScenarioBuilder (DSL)
│   └── lifecycle.ts     Boot e reconexão
├── infrastructure/    Adaptadores concretos dos ports
│   ├── rabbitmq/        Management HTTP API, AMQP (amqplib), cálculo de taxas
│   ├── persistence/     Estado em JSON (debounce) + repositórios
│   ├── audit/           Auditoria (JSON Lines)
│   ├── events/          Buffer circular em memória
│   └── system/ config/  Timers, relógio, ids, variáveis de ambiente (zod)
├── server/            Composition root, adaptador HTTP, autenticação/CSRF (usado por src/proxy.ts)
├── shared/            Contratos entre servidor e cliente (DTOs + schemas zod)
├── app/               Next.js: layout, página e Route Handlers (controllers finos)
├── features/playground/  Frontend da funcionalidade
│   ├── api/             Cliente HTTP tipado
│   ├── model/           Grafo, regras de conexão, specs de formulário (funções puras)
│   ├── commands/        Ações do usuário (criar, conectar, remover, cenários)
│   ├── hooks/           Polling, sincronização do grafo, feed de eventos
│   └── components/      Canvas, nós, inspector, sidebar, log, diálogos
├── i18n/              Dicionários en/pt e tradução de mensagens (`{ key, params }`)
└── ui/                Componentes de interface reutilizáveis (Button, Badge, Field, Modal, Toast…); tokens em src/app/globals.css
```

Fora de `src/`: `e2e/` (testes Playwright) e `scripts/capture-media.mts` (imagens do README).

Princípios aplicados:

- **SRP**: cada serviço/componente tem um motivo para mudar (ex.: `ConsumerWorker` só processa entregas; `ConsumerService` só orquestra o ciclo de vida).
- **DIP / OCP**: a aplicação depende de interfaces (`BrokerAdmin`, `MessageBus`, `Scheduler`…); trocar o RabbitMQ Management por outra fonte, ou o JSON por um banco, não toca nos casos de uso. Novos cenários são só dados no catálogo.
- **ISP**: ports pequenos e focados (`InflightTracker`, `QueueDeletionListener`).
- **Validação na borda**: toda entrada HTTP passa por schemas zod em `src/shared/api/schemas.ts`; erros de domínio (`AppError`) viram 400/404/409/502.
- **Testabilidade**: tempo, aleatoriedade e ids são injetados; serviços são testados com dublês (`src/test`).

Detalhes do RabbitMQ:

- A DLX é configurada com **policies** (`demo-dlx.<fila>`) porque, ao contrário dos `x-arguments`, policies podem ser alteradas depois que a fila existe.
- As taxas (msg/s) são calculadas no servidor a partir dos contadores da Management API com relógio monotônico (em WSL/VMs o relógio do host pode oscilar e zerar as taxas do RabbitMQ).
- Contagens de mensagens vêm em tempo real via AMQP (`checkQueue`) e do próprio consumer (inflight), já que a Management API só atualiza a cada poucos segundos.
- Producers, consumers, posições dos nós e o registro de recursos criados pelo app ficam em `data/state.json` (volume `app-data` no Docker), gravado de forma atômica.

## Documentação

A documentação completa (funcionalidades, requisitos, arquitetura e ADRs, tecnologia, API, configuração, segurança,
operação e fluxo de desenvolvimento) está em [docs/](docs/README.md) (em inglês).

## Contribuindo

Veja [CONTRIBUTING.md](CONTRIBUTING.md). Para reportar vulnerabilidades, veja [SECURITY.md](SECURITY.md).

## Licença

[MIT](LICENSE)
