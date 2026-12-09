---
title: Data flows
description: Sequence diagrams of the main runtime flows - request pipeline, boot, publishing, consuming, moving messages, topology read and import.
audience: contributors
sources:
  - src/proxy.ts
  - src/server/http/route-handler.ts
  - src/application/lifecycle.ts
  - src/application/simulation
  - src/application/broker/message-mover.ts
  - src/application/topology
  - src/infrastructure/rabbitmq/amqp-message-bus.ts
last_reviewed: 2026-12-07
---

# Data flows

These diagrams show how a request or a message moves through the layers. They complement the static view in the
[architecture overview](overview.md) and are the quickest way to find which classes a change touches.

## 1. HTTP request pipeline

Every API call follows the same path; only the service call in the middle changes.

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant P as proxy.ts
  participant R as route() wrapper
  participant S as Service (application)
  participant G as AccessGuard
  participant A as AuditLog
  B->>P: request (Basic auth, X-Requested-With on writes)
  P->>P: checkRequest(): public path? authenticate? CSRF header?
  alt denied
    P-->>B: 401 (WWW-Authenticate) or 403, translated error
  end
  P->>R: forward with x-flow-user / x-flow-role (client copies removed)
  R->>R: readSession(), lifecycle.start()
  alt write (non-safe method or writes: true)
    R->>R: viewer → 403; READ_ONLY → 403 (unless allowInReadOnly)
  end
  R->>R: zod parse body/query (ZodError → 400)
  R->>S: call use case
  S->>G: assertCanModify / assertCanDestroy / beforeCreate…
  G-->>S: ok or AppError(FORBIDDEN | PRECONDITION)
  S-->>R: result or AppError
  R->>R: map AppError → 400/403/404/409/502, other → 500 (generic)
  opt write
    R->>A: record {ts,user,role,method,path,outcome,status}
  end
  R-->>B: JSON
```

## 2. Boot and reconnection

```mermaid
sequenceDiagram
  participant N as Next.js
  participant I as instrumentation.ts
  participant C as container
  participant L as ApplicationLifecycle
  participant M as AmqpMessageBus
  participant CS as ConsumerService
  participant PS as ProducerService
  N->>I: register() (nodejs runtime)
  I->>C: getContainer() → loadConfig() (ConfigError → exit 1)
  I->>L: start()
  L->>M: connect(listener)
  loop until connected (every 2 s)
    M->>M: amqp.connect(url, connection_name)
  end
  alt READ_ONLY
    L->>L: log "simulation not resumed"
  else
    L->>CS: resume() (consumers with running = true)
    L->>PS: resume() (producers with autoStart = true)
  end
  Note over M: connection closes unexpectedly
  M->>L: onConnectionLost()
  L->>CS: forgetWorkers() (intent kept)
  M->>M: reconnect after 2 s
  M->>L: onReconnected()
  opt not READ_ONLY
    L->>CS: resume()
  end
```

## 3. Publishing (producer tick or manual publish)

```mermaid
sequenceDiagram
  participant T as Scheduler tick / API
  participant PS as ProducerService
  participant MP as MessagePublisher
  participant G as AccessGuard
  participant M as AmqpMessageBus
  participant RB as RabbitMQ
  participant E as EventLog
  T->>PS: publishNext(id) / publish(id, count ≤ 1000)
  PS->>PS: nextMessage(): render template, pick routing key
  PS->>MP: publish(message, producerName)
  MP->>G: assertCanPublish(exchange, routingKey)
  MP->>M: publish (confirm channel, mandatory, x-demo-producer header)
  M->>RB: basic.publish
  RB-->>M: confirm
  MP->>E: "published" event (payload preview)
  opt no binding matched
    RB-->>M: basic.return
    M->>E: "returned" event (via lifecycle listener)
  end
```

## 4. Consuming (simulated consumer)

```mermaid
sequenceDiagram
  participant CS as ConsumerService
  participant M as AmqpMessageBus
  participant W as ConsumerWorker
  participant RB as RabbitMQ
  participant E as EventLog
  CS->>CS: assertCanConsume(queue)
  CS->>M: consume(queue, {prefetch, autoAck, tag})
  M->>RB: new channel, basic.qos, basic.consume
  RB-->>W: delivery
  W->>E: "consumed" (with x-death if dead-lettered)
  Note over W: autoAck: counted as acked right away, no wait, no failure
  W->>W: wait processingMs (in-flight +1)
  W->>W: decideOutcome(failRate, failAction)
  alt ack
    W->>RB: ack
  else reject
    W->>RB: nack(requeue=false) → DLX if configured
  else requeue
    W->>RB: nack(requeue=true)
  end
  W->>E: acked / rejected / requeued; stats updated
  opt queue deleted
    RB-->>CS: consumer cancelled → stopped and logged
  end
```

## 5. Moving messages (DLQ reprocessing)

```mermaid
sequenceDiagram
  participant API as POST /api/queues/{name}/move?confirm=name
  participant MM as MessageMover
  participant G as AccessGuard
  participant M as AmqpMessageBus
  participant RB as RabbitMQ
  API->>MM: move(source, target, max, confirm)
  MM->>G: assertCanDestroy(queue, source, confirm)
  MM->>MM: source exists? target valid, writable and existing?
  MM->>M: moveMessages(source, {max, destination()})
  M->>RB: dedicated confirm channel
  loop up to max
    M->>RB: basic.get(source, noAck=false)
    alt no destination (no x-death, protected, same queue)
      M->>M: keep (skipped++)
    else
      M->>RB: publish to "" with routing key = destination (mandatory, original properties + x-flow-moved-from)
      RB-->>M: (return?) then confirm
      alt returned
        M->>M: keep (returned++)
      else confirmed
        M->>RB: ack source message (moved++)
      end
    end
  end
  M->>RB: nack(requeue) every kept message, close channel
  MM-->>API: { moved, skipped, returned }
```

Kept messages are returned only at the end so the loop does not read them again.

## 6. Reading the topology

```mermaid
sequenceDiagram
  participant UI as use-playground-graph
  participant GT as GetTopology
  participant BA as ManagementBrokerAdmin (TtlCache)
  participant M as AmqpMessageBus
  UI->>GT: GET /api/topology?filter&scope&clients
  par Management API (cached ~1 s)
    GT->>BA: listExchanges / listQueues / listBindings / listClientActivity
  end
  GT->>GT: prune managed names that disappeared
  GT->>GT: selectView(): visible globs, search + neighbours, scope, cap
  GT->>M: inspectQueues(visible managed queues) (checkQueue)
  GT->>GT: merge live ready/consumers + local in-flight
  GT->>GT: filter producers/consumers/client apps to the shown resources
  GT-->>UI: Topology + layout + settings + session
```

## 7. Importing a topology

```mermaid
sequenceDiagram
  participant API as POST /api/topology/import
  participant TT as TopologyTransfer
  participant BA as BrokerAdmin
  participant S as Exchange/Queue/Binding/Producer/Consumer services
  API->>API: snapshotSchema (format, version 1, size limits)
  API->>TT: import(snapshot)
  TT->>TT: assertWritable()
  TT->>BA: list all exchanges (incl. system) and queues
  TT->>TT: findImportConflicts()
  alt any conflict
    TT-->>API: 409 with the first 10 conflicts (+N)
  else
    TT->>S: create exchanges → queues (with DLX) → bindings → producers (stopped) → consumers (stopped)
    TT->>TT: place nodes at their exported positions
    TT-->>API: counts per kind
  end
```

## Related documents

- [Architecture overview](overview.md)
- [Backend architecture](backend.md)
- [Frontend architecture](frontend.md)
- [Security model](../security/security-model.md)
