# RabbitMQ Flow 🐇

[English](README.md) · **Português**

Uma **ferramenta local de gerenciamento do RabbitMQ, com um playground**. Salve conexões com seus brokers (guardadas criptografadas), abra uma e trabalhe no vhost dela num canvas interativo: inspecione e altere **exchanges, filas, bindings e DLX/DLQ**, teste para onde uma mensagem seria roteada, navegue e republique mensagens, verifique a saúde do broker e compare ambientes. Uma seção **Playground** traz producers e consumers simulados e cenários prontos para aprender e demonstrar como o RabbitMQ funciona.

![stack](https://img.shields.io/badge/stack-Next.js%2016%20%2B%20TypeScript%20%2B%20RabbitMQ-ff7a1a) ![license](https://img.shields.io/badge/license-MIT-blue)

![Carregando um cenário com DLQ, vendo as mensagens fluírem e movendo as mensagens mortas de volta](docs/images/demo.gif)

## Início rápido (broker local)

```bash
# requer git e Docker (com Compose)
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

Para parar: `docker compose down` (adicione `-v` para apagar os dados do broker, as conexões salvas e o layout salvo). As portas ficam presas a `127.0.0.1`. Para atualizar: `git pull && docker compose up -d --build`.

## Telas

| Topologia ao vivo, com alertas e aplicações reais | Inspector da DLQ |
| --- | --- |
| ![Canvas](docs/images/canvas.png) | ![Inspector](docs/images/inspector.png) |
| **Mover mensagens da DLQ de volta** | **Alertas, a um clique de cada fila** |
| ![Mover mensagens](docs/images/move-messages.png) | ![Alertas](docs/images/alerts.png) |

## Funcionalidades

Como cada funcionalidade se comporta, com seus limites (em inglês): [docs/product/features.md](docs/product/features.md).

- **Gerenciador de conexões:** conexões salvas num cofre criptografado, etiqueta de ambiente (`dev`/`staging`/`prod`), proteções e TLS por conexão, uma conexão ativa por vez com seletor de vhost.
- **Canvas ao vivo** de exchanges, filas, bindings e dead letter exchanges; crie, conecte e remova arrastando.
- **Inspector** com histórico da fila, estimativa de esvaziamento e diagnóstico, um **navegador de mensagens** (busca, agrupamento das mensagens mortas, download em NDJSON, editar e republicar) e **reprocessamento de DLQ** (devolve as mensagens para onde morreram).
- **Ferramentas:** testador de roteamento, painel de saúde do broker, diff de ambientes, exportação de `definitions.json` e código de declaração de uma fila ou exchange (Node.js, Python, Java, Go, .NET).
- **Alertas** nas filas (com notificações do navegador opcionais) e **aplicações reais** exibidas como nós somente leitura.
- **Exportar / importar** a topologia visível, busca por nome ou glob, paleta de comandos (`Ctrl+K`) e interface em inglês e português.
- **Playground:** producers e consumers simulados (taxas, taxa de falha, requeue) e [cenários prontos](docs/product/scenarios.md) que se somam ao que já existe.

## Usando com um RabbitMQ existente

Funciona com qualquer RabbitMQ 3.12+ / 4.x com o plugin **management** ativo (self-hosted, Kubernetes, CloudAMQP, Amazon MQ…). Aponte o dashboard para ele de um destes jeitos:

- **Pela interface:** na tela inicial, **Nova conexão** → cole uma URL AMQP → **Testar conexão** → **Salvar** → **Abrir**.
- **Pelo `.env`:** defina `RABBITMQ_URL` para ter uma conexão *Environment (.env)*, somente leitura, na tela inicial.

```bash
cp .env.example .env      # edite: RABBITMQ_URL (opcional), AUTH_*, CONNECTIONS_ENCRYPTION_KEY, proteções
docker compose -f docker-compose.external.yml up -d --build
# sem Docker (Node 22+), variáveis no ambiente ou em .env.local:
npm ci && npm run build && npm start
```

A `RABBITMQ_URL` não tem valor padrão: sem ela, o app abre na tela inicial sem conexão ativa ([detalhes](docs/reference/configuration.md#rabbitmq_url-has-no-default)). Principais variáveis: `RABBITMQ_URL` (conexão do ambiente), `AUTH_USERNAME`/`AUTH_PASSWORD` (login no dashboard), `CONNECTIONS_ENCRYPTION_KEY` (chave do cofre), `READ_ONLY` (só visualização) e `DATA_DIR` (estado local). Todas as variáveis, com padrões e validação: [docs/reference/configuration.md](docs/reference/configuration.md).

## Segurança

Pensado para poder ser apontado para um broker de produção sem apagar o que não deve ([modelo de segurança](docs/security/security-model.md)):

- Recursos que o app não criou são **somente leitura por padrão**, e **nomes protegidos** nunca são alterados.
- Apagar, esvaziar e mover mensagens exigem **digitar o nome do recurso**, e o servidor também confere.
- **Modo somente leitura** por conexão (conexões `prod` já começam assim) ou global, além de login **admin/leitor**.
- **Proteção contra CSRF e clickjacking**; escritas ficam presas à conexão que você está vendo; senhas salvas são só de escrita.

## Colocando em produção

Checklist, exemplo de Kubernetes e permissões no RabbitMQ: [docs/operations/deployment.md](docs/operations/deployment.md); probes e auditoria: [docs/operations/observability.md](docs/operations/observability.md).

- Ative **autenticação** (`AUTH_*` ou um proxy com SSO) e termine **HTTPS** num proxy reverso.
- Rode **uma réplica** por `DATA_DIR`, com **volume persistente** em `/app/data`.
- Defina **`CONNECTIONS_ENCRYPTION_KEY`** a partir de um segredo e guarde-a.
- Use **`/api/health`** (liveness) e **`/api/ready`** (readiness) como probes; colete o stdout para guardar a auditoria.

## Desenvolvimento local

```bash
docker compose up -d rabbitmq
cp .env.example .env.local   # opcional: define a RABBITMQ_URL do broker local
npm install
npm run dev                   # http://localhost:3000 (tela inicial; o canvas fica em /canvas)
```

Comandos, estrutura e testes: [Getting started](docs/development/getting-started.md) e [Testing](docs/development/testing.md).

## Arquitetura

Um único app **Next.js 16 (App Router) + TypeScript strict** serve a interface e a API (Route Handlers). O código segue **Clean Architecture**, e o processo mantém **uma sessão de conexão ativa**, recriada a cada ativação. Veja a [visão geral da arquitetura](docs/architecture/overview.md).

## Documentação

| Área | Comece por ([índice completo](docs/README.md), em inglês) |
| --- | --- |
| Produto | [Overview](docs/product/overview.md) · [Features](docs/product/features.md) · [Scenarios](docs/product/scenarios.md) |
| Arquitetura | [Overview](docs/architecture/overview.md) · [Decisões (ADRs)](docs/architecture/decisions/README.md) |
| Referência | [HTTP API](docs/reference/api.md) · [Configuration](docs/reference/configuration.md) · [Data model](docs/reference/data-model.md) |
| Operação | [Security model](docs/security/security-model.md) · [Deployment](docs/operations/deployment.md) · [Observability](docs/operations/observability.md) |
| Desenvolvimento | [Getting started](docs/development/getting-started.md) · [Testing](docs/development/testing.md) · [Workflow](docs/development/workflow.md) |

## Contribuindo

Veja [CONTRIBUTING.md](CONTRIBUTING.md). Notas de versão: [CHANGELOG.md](CHANGELOG.md). Para reportar vulnerabilidades, veja [SECURITY.md](SECURITY.md).

## Licença

[MIT](LICENSE)
