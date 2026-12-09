# RabbitMQ Flow 🐇

[English](README.md) · **Português**

Uma **ferramenta local de gerenciamento do RabbitMQ, com um playground**. Salve conexões com seus brokers (guardadas criptografadas), abra uma e trabalhe no vhost dela num canvas interativo: inspecione e altere **exchanges, filas, bindings e DLX/DLQ**, teste para onde uma mensagem seria roteada, navegue e republique mensagens, verifique a saúde do broker e compare ambientes. Uma seção **Playground** traz producers e consumers simulados e cenários prontos para aprender e demonstrar como o RabbitMQ funciona.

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

O dashboard abre na **tela inicial de conexões**. O broker local já aparece como a conexão *Environment (.env)* (definida pela `RABBITMQ_URL` do `docker-compose.yml`) e é aberto no primeiro início; clique em **Abrir** para ir ao canvas, ou em **Nova conexão** para adicionar outro broker.

Para parar: `docker compose down` (adicione `-v` para apagar os dados do broker, as conexões salvas e o layout salvo). As portas ficam presas a `127.0.0.1`.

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

Funciona com qualquer RabbitMQ 3.12+ / 4.x com o plugin **management** ativo (self-hosted, Kubernetes, CloudAMQP, Amazon MQ…). Há dois jeitos de apontar o dashboard para ele:

- **Pela interface:** na tela inicial, **Nova conexão** → cole uma URL AMQP (ou preencha os campos), informe a URL da Management API, o ambiente (`dev`/`staging`/`prod`), as proteções e o TLS (CA própria ou, só para testes, ignorar a verificação) → **Testar conexão** → **Salvar** → **Abrir**. As conexões ficam criptografadas em `DATA_DIR`; as senhas nunca voltam pela API.
- **Pelo `.env`:** defina `RABBITMQ_URL` (e, se quiser, `RABBITMQ_MGMT_URL`, `RABBITMQ_USER`/`RABBITMQ_PASS`) para ter uma conexão *Environment (.env)*, somente leitura, na tela inicial.

```bash
cp .env.example .env      # edite: RABBITMQ_URL (opcional), AUTH_*, CONNECTIONS_ENCRYPTION_KEY, proteções
docker compose -f docker-compose.external.yml up -d --build
```

Sem Docker (Node 22+): `npm ci && npm run build && npm start`, com as variáveis no ambiente ou em `.env.local`.

> **Mudança incompatível:** a `RABBITMQ_URL` não tem mais o padrão `amqp://guest:guest@localhost:5672`. Sem ela não há conexão do ambiente e o app abre na tela inicial. Defina-a (como faz o `.env.example`) ou adicione o broker pela interface. Um `data/state.json` existente é movido para a conexão do ambiente no primeiro início. Detalhes em [Configuration](docs/reference/configuration.md#breaking-change-rabbitmq_url-has-no-default).

### Configuração

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `RABBITMQ_URL` | — | *Conexão do ambiente* opcional (`amqps://` para TLS). Fonte da verdade para host, usuário, senha e vhost. Senha com caracteres especiais precisa de URL-encoding. Sem ela, o app abre na tela inicial. |
| `RABBITMQ_VHOST` | vhost da URL ou `/` | Alternativa ao vhost na URL. Se os dois forem informados e divergirem, o app não sobe. |
| `RABBITMQ_MGMT_URL` | `http(s)://<host da URL>:15672/15671` | Management HTTP API da conexão do ambiente. Pode ter caminho (`https://host/rabbitmq`). Em serviços gerenciados normalmente é `https://<host>`. |
| `RABBITMQ_USER` / `RABBITMQ_PASS` | os da `RABBITMQ_URL` | Credenciais diferentes para a Management API (só a conexão do ambiente). |
| `RABBITMQ_HEARTBEAT` | `30` | Heartbeat AMQP (s), se a URL não tiver `?heartbeat=`. Evita que load balancers derrubem a conexão. |
| `RABBITMQ_CONNECTION_NAME` | `rabbitmq-flow` | Nome da conexão exibido no RabbitMQ. |
| `RABBITMQ_MGMT_TIMEOUT_MS` | `10000` | Timeout das chamadas à Management API. |
| `RABBITMQ_MGMT_CACHE_MS` | `1000` | Reaproveita as listagens da Management API por esse tempo (várias abas = uma leitura). `0` desliga. |
| `VISIBLE_RESOURCES` | — | Globs separados por vírgula: só filas/exchanges com esses nomes aparecem no dashboard. |
| `MAX_CANVAS_RESOURCES` | `300` | Máximo de filas + exchanges no canvas; acima disso a vista é truncada e a interface pede para refinar o filtro. |
| `MANAGEMENT_UI_URL` | — | Link "Management UI" no topo para a conexão do ambiente (endereço acessível pelo navegador). Sem valor, o botão some. |
| `READ_ONLY` | `false` | Somente visualização para **todas** as conexões: nada é alterado no broker. |
| `ALLOW_UNMANAGED_WRITES` | `false` | Padrão para permitir alterar recursos **não** criados pelo dashboard (cada conexão salva tem a própria configuração; veja abaixo). |
| `PROTECTED_RESOURCES` | — | Globs (`*`, `?`) separados por vírgula que nunca podem ser alterados em nenhuma conexão, ex.: `orders.*,payments.*`. |
| `AUTH_USERNAME` / `AUTH_PASSWORD` | — | Habilita HTTP Basic auth no dashboard e na API (exceto `/api/health` e `/api/ready`). Este é o perfil **admin**. |
| `AUTH_VIEWER_USERNAME` / `AUTH_VIEWER_PASSWORD` | — | Perfil **leitor** (exige o admin): vê tudo, não altera nada. |
| `AUDIT_LOG_FILE` | — | Além do stdout, anexa a auditoria (JSON Lines) neste arquivo. |
| `DATA_DIR` | `./data` (`/app/data` no Docker) | Estado local: conexões salvas (criptografadas), conexão ativa e, por conexão e vhost, producers/consumers simulados, layout e o registro de recursos criados pelo app. |
| `CONNECTIONS_ENCRYPTION_KEY` | — (gerada em `DATA_DIR/connections.key`) | Chave que criptografa as conexões salvas: 32 bytes, hex ou base64 (`openssl rand -base64 32`). Defina em servidores e guarde-a; com outra chave as conexões salvas não podem ser lidas. |
| `ALLOW_CONNECTION_MANAGEMENT` | `true` | `false` = só a conexão do ambiente pode ser usada (sem criar, editar ou testar conexões). |

A configuração é validada na inicialização: valores inválidos derrubam o processo com uma mensagem clara. Referência completa: [docs/reference/configuration.md](docs/reference/configuration.md).

### Proteções

O dashboard foi pensado para poder ser apontado para um broker de produção sem risco de apagar o que não deve:

1. **Recursos externos são somente leitura por padrão.** O app registra as filas e exchanges que ele mesmo cria
   (marcadas como *gerenciadas*). As demais aparecem com o selo **externo** e não podem ser apagadas, esvaziadas,
   consumidas, receber mensagens, ganhar/perder bindings nem ter DLX alterada. Criar um recurso com o nome de um
   que já existe é recusado (o app nunca "adota" uma fila de produção). Para liberar, ative *Permitir alterar recursos não gerenciados* nas configurações da conexão (ou `ALLOW_UNMANAGED_WRITES=true` para a conexão do ambiente).
2. **Nomes protegidos** (`PROTECTED_RESOURCES` e a lista de cada conexão) ficam bloqueados mesmo quando alterar recursos não gerenciados é permitido.
3. **Confirmação digitando o nome** para apagar ou esvaziar filas/exchanges. O servidor também exige a confirmação
   (`?confirm=<nome>`), então uma chamada acidental à API não apaga nada.
4. **"Limpar" só remove o que o app criou.** Recursos externos nunca são tocados, e cenários prontos nunca apagam nada.
5. **Modo somente leitura** desliga qualquer escrita (inclusive os producers/consumers simulados): por conexão (conexões marcadas como `prod` já começam somente leitura) ou para todas com `READ_ONLY=true`.
6. Exchanges do sistema (`amq.*` e a default) nunca são apagadas. A DLX não é configurada em filas que já
   têm outra policy (o RabbitMQ aplica uma policy por fila, e a do app substituiria a existente).
7. Escritas na API exigem o header `X-Requested-With: rabbitmq-flow` (proteção CSRF). O dashboard não
   pode ser embutido em outro site (proteção contra clickjacking).
8. **Escritas ficam presas à conexão que você está vendo.** Se outra aba trocar a conexão ou o vhost (ou a conexão ativa for editada), escritas da tela antiga são recusadas e o canvas recarrega, dizendo qual conexão está ativa agora.
9. **Senhas salvas são só de escrita** e só são enviadas ao endereço com que foram salvas; saúde, exportação de definições e diff de ambientes são só para administradores.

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
- **Uma réplica por `DATA_DIR`.** A conexão ativa, a simulação e o estado são locais ao processo; não escale horizontalmente.
- **Volume persistente** em `/app/data`: é lá que ficam as conexões salvas e o registro do que o app criou (sem ele, o app perde a noção do que é "seu" e passa a tratar tudo como externo, o que é seguro).
- **Chave de criptografia:** defina `CONNECTIONS_ENCRYPTION_KEY` (a partir de um segredo) em vez de depender do `connections.key` gerado, e guarde-a. Use `ALLOW_CONNECTION_MANAGEMENT=false` para travar um servidor na conexão do ambiente (o teste de conexão alcança qualquer host e porta).
- **Healthcheck:** `GET /api/health` (público, liveness) responde `{ ok, amqp, connected, warnings }`. A imagem Docker já tem `HEALTHCHECK`.
- **Readiness:** `GET /api/ready` (público) responde 200 só com o AMQP da conexão ativa conectado e a Management API dela respondendo (ou quando não há conexão ativa), e 503 caso contrário. No Kubernetes:

  ```yaml
  livenessProbe:
    httpGet: { path: /api/health, port: 3000 }
  readinessProbe:
    httpGet: { path: /api/ready, port: 3000 }
    periodSeconds: 10
  ```
- **Auditoria:** cada ação que altera o broker ou o estado do app (e cada tentativa negada e cada diff de ambientes) gera uma linha `{"type":"audit",...}` no stdout com usuário, perfil, método, caminho, resultado e a conexão e o vhost ativos. Payloads nunca são registrados.
- Em vhosts com muitas filas, as contagens em tempo real via AMQP são feitas só para as filas do app; as demais usam as estatísticas da Management API, que atualizam conforme o `collect_statistics_interval` do broker (padrão 5s).

## Desenvolvimento local

```bash
docker compose up -d rabbitmq
cp .env.example .env.local   # opcional: define a RABBITMQ_URL do broker local
npm install
npm run dev                   # http://localhost:3000 (tela inicial; o canvas fica em /canvas)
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

Os testes de interface (`e2e/`) sobem o dashboard numa porta própria (3210) contra o RabbitMQ local, dentro de um vhost temporário `flow-e2e` e com um usuário temporário `flow-e2e-user` no RabbitMQ (senha aleatória), ambos criados e apagados a cada execução — nada fora deles é tocado (a execução para se esse usuário já existir). Na primeira vez, instale o navegador com `npx playwright install chromium`. Para outro broker: `E2E_RABBITMQ_URL`, `E2E_RABBITMQ_MGMT_URL`, `E2E_RABBITMQ_USER`, `E2E_RABBITMQ_PASS`.

## Como usar

- **Conexões**: a tela inicial lista a conexão do ambiente e as conexões salvas, com a etiqueta de ambiente (`dev`/`staging`/`prod`), o selo de somente leitura e o último uso. **Abrir** ativa uma delas (uma conexão ativa por vez; trocar não exige reiniciar). No topo do canvas, o seletor de vhost troca o vhost e **Conexões** volta para a lista. Leitores só podem abrir a conexão ativa.
- **Criar**: arraste *Exchange* ou *Queue* da paleta **Recursos** para o canvas — ou clique no item. *Producer* e *Consumer* ficam na seção recolhível **Playground**.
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
- **Inspecionar**: clique em um nó para ver detalhes, publicar mensagens, espiar a fila (get + requeue), purge, criar DLQ etc. As filas também mostram o histórico recente com uma estimativa de quando esvaziam, e um diagnóstico (sem consumers, consumers mais lentos que os publishers, unacked parados, prefetch ilimitado, sem dead-letter, sem limite).
- **Navegador de mensagens**: no inspector da fila, leia até 100 mensagens, pesquise, agrupe as mensagens mortas pelo motivo, baixe-as em NDJSON e edite e republique uma cópia (com as mesmas regras do publish).
- **Código de declaração**: no inspector da fila ou da exchange, código que declara o recurso e seus bindings com os argumentos exatos, em Node.js (amqplib), Python (pika), Java (Spring AMQP), Go (amqp091-go) e .NET (RabbitMQ.Client).
- **Menu Ferramentas**: *Testador de roteamento* (para onde iria uma mensagem com essa routing key e esses headers, com o caminho destacado e os bindings mais próximos quando nada casa), *Saúde* (verificações do broker e do vhost, com explicações), *Diff de ambientes* (este vhost × outra conexão salva ou outro vhost) e *Exportar definitions.json*. Saúde, diff e definições são só para administradores.
- **Paleta de comandos**: `Ctrl+K` / `Cmd+K` encontra filas, exchanges e ações.
- **Notificações**: o sino no topo ativa notificações do navegador para novos alertas de filas (só com a aba aberta).
- **Reprocessar DLQ**: no inspector da fila, *Mover mensagens…* devolve cada mensagem à fila onde ela morreu (pelo `x-death`) ou a envia para outra fila. Cada mensagem só sai da origem depois que o broker confirma a publicação; as sem destino ou sem rota ficam na origem. Pede o nome da fila para confirmar.
- **Aplicações reais**: conexões de outras aplicações aparecem como nós *Aplicação* (rosa), ligados às filas que consomem, com prefetch, modo de ack e taxa de publicação. São só leitura. O agrupamento usa o `connection_name` da conexão (defina-o nas suas aplicações) ou, sem ele, biblioteca + host. Para ver conexões de outros usuários, o usuário da Management API precisa da tag `monitoring`.
- **Alertas**: filas com problema ganham avisos no próprio nó e no contador do topo (clique para ir até a fila): DLQ com mensagens, perto do `max-length` (≥ 80%), mensagens sem consumer e backlog crescendo (> 1000 mensagens entrando mais do que saindo).
- **Exportar / importar**: `Exportar` baixa a topologia visível (respeita a busca e o "só criados aqui") como JSON versionado, com producers, consumers e posições; `Importar` recria esse arquivo em outro vhost ou broker. A importação só cria recursos novos: se qualquer nome já existir, for protegido ou depender de um recurso externo somente leitura, nada é criado. Producers e consumers importados chegam parados. API: `GET /api/topology/export?filter=&scope=all|managed` e `POST /api/topology/import`.
- **Filtrar**: a busca no topo do canvas aceita trechos de nome ou globs (`orders.*, *.dlq`) e mostra também as conexões diretas do que casar; *Só criados aqui* esconde os recursos externos.
- **Idioma**: inglês por padrão; o seletor EN/PT (na tela inicial e no topo) troca a interface inteira (a escolha fica num cookie).
- **Cenários prontos** na seção **Playground** da barra lateral: Work Queue, Pub/Sub (fanout), Topic, Headers, Dead Letter Queue e Retry com TTL + DLX. Os cenários são somados ao que já existe: cada um vai para baixo do canvas atual e ganha um número no fim dos nomes (`orders-1`, `orders-2`…), então dá para combinar vários ou carregar o mesmo duas vezes. Use "Limpar o que criei" para recomeçar.

### Producers e consumers simulados

Rodam dentro do servidor Next.js (amqplib):

- **Producer**: publica 1, 10, 100 ou continuamente (msg/s). Payload com variáveis `{{n}}`, `{{rand}}`, `{{ts}}`, `{{uuid}}`. Routing key aceita `a|b|c` para sortear. Publica com `mandatory`, então mensagens sem rota aparecem como **returned** no log.
- **Consumer**: prefetch (QoS), tempo de processamento, auto-ack e uma **taxa de falha** que faz `nack` com ou sem requeue — ótimo para ver DLQ e redelivery acontecendo. Mensagens vindas de dead-letter mostram o header `x-death` no log.

## Arquitetura

Um único app **Next.js 16 (App Router) + TypeScript strict**: a UI é servida pelo Next e a API são **Route Handlers** em `src/app/api`. O processo tem uma **conexão ativa**: tudo o que depende do broker (conexão AMQP, cliente da Management API, simulação, estado) é recriado como uma *sessão de conexão* a cada ativação; a última conexão ativa é restaurada na inicialização em `src/instrumentation.ts`.

O código segue **Clean Architecture** — as dependências apontam sempre para dentro:

```
src/
├── domain/            Regras de negócio puras (sem I/O, sem frameworks)
│   ├── access/          Regras de proteção (gerenciado × externo, read-only, padrões protegidos)
│   ├── broker/          Exchange, Queue, Binding, mensagens, x-death, alertas, snapshots, roteamento, saúde, diff
│   ├── connections/     Perfis de conexão, parsing de URL AMQP, proteções efetivas
│   ├── simulation/      Producer, Consumer, template de payload, decisão ack/nack
│   ├── events/          Eventos do log
│   ├── layout/          Posições e ids dos nós do canvas
│   └── shared/          AppError, padrões (globs), utilitários numéricos
├── application/       Casos de uso + ports (interfaces)
│   ├── ports/           BrokerAdmin, MessageBus, repositórios, EventLog, AuditLog, Scheduler…
│   ├── access/          AccessGuard: impõe as proteções e registra os recursos criados pelo app
│   ├── connections/     ConnectionService, ActiveConnectionManager, diff de ambientes
│   ├── broker/          ExchangeService, QueueService, BindingService, MessageMover, BrokerReset
│   ├── simulation/      ProducerService, ConsumerService, ConsumerWorker, MessagePublisher
│   ├── topology/        GetTopology, TopologyTransfer, testador de roteamento, histórico de filas, definições
│   ├── health/          Verificações do painel de saúde
│   ├── scenarios/       Catálogo declarativo + ScenarioBuilder (DSL)
│   └── lifecycle.ts     Boot e reconexão
├── infrastructure/    Adaptadores concretos dos ports
│   ├── rabbitmq/        Management HTTP API, AMQP (amqplib), testes de conexão, cálculo de taxas, cache
│   ├── connections/     Cofre de conexões criptografado, estado do app
│   ├── persistence/     Estado em JSON (debounce) + repositórios
│   ├── audit/           Auditoria (JSON Lines)
│   ├── events/          Buffer circular em memória
│   └── system/ config/  Timers, relógio, ids, variáveis de ambiente (zod)
├── server/            Composition root (container global + sessão por conexão), adaptador HTTP, auth/CSRF
├── shared/            Contratos entre servidor e cliente (DTOs + schemas zod)
├── app/               Next.js: layout, tela inicial, página do canvas e Route Handlers (controllers finos)
├── features/connections/ Tela inicial e formulário de conexão
├── features/playground/  Canvas, ferramentas e Playground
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
- As conexões salvas ficam em `data/connections.vault.json`, criptografadas com AES-256-GCM. Producers, consumers, posições dos nós e o registro de recursos criados pelo app ficam em um arquivo por conexão e vhost em `data/state/` (volume `app-data` no Docker), gravados de forma atômica.

## Documentação

A documentação completa (funcionalidades, requisitos, arquitetura e ADRs, tecnologia, API, configuração, segurança,
operação e fluxo de desenvolvimento) está em [docs/](docs/README.md) (em inglês).

## Contribuindo

Veja [CONTRIBUTING.md](CONTRIBUTING.md). Para reportar vulnerabilidades, veja [SECURITY.md](SECURITY.md).

## Licença

[MIT](LICENSE)
