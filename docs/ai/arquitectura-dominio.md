# Arquitectura, DDD/SOLID y reglas de dependencia

> Léelo antes de tocar `packages/domain`, `application`, `infrastructure`, crear un contexto o añadir imports entre paquetes.

## 2. Principios no negociables

Toda contribución (humana o IA) debe respetar estos principios. Si una tarea te
empuja a romperlos, **detente y pregunta**.

### 2.1 DDD por dominios funcionales SEO

- Bounded contexts nombrados por **lenguaje del negocio**, no por tecnología:
  `rank-tracking`, `search-console-insights`, `provider-connectivity`,
  `project-management`, `identity-access`, `entity-awareness`,
  `traffic-analytics`, `web-performance`, `bing-webmaster-insights`,
  `macro-context`.
- **Prohibido** crear contextos genéricos tipo `metrics`, `data`, `utils`,
  `core` (más allá del shared-kernel ya existente). Cada contexto posee sus
  propias entidades, value objects, eventos y puertos.
- Un contexto nuevo se añade como carpeta hermana en `packages/domain/src/<contexto>`
  con la estructura: `entities/`, `value-objects/`, `events/`, `ports/`, `index.ts`.
- Si dos contextos necesitan compartir un concepto, va a `shared-kernel` solo si
  es **ubicuo** (IDs, Clock, Result). Si no, duplica — el coste de duplicar es
  menor que el de un acoplamiento equivocado.

### 2.2 SOLID

- **S** — Cada use case hace **una** cosa. Si un comando coordina más de un
  agregado, parte el use case o emite eventos de dominio.
- **O** — Para añadir un proveedor nuevo no se toca el core; se crea un paquete
  en `packages/providers/<name>` que implementa el contrato `Provider`.
- **L** — Las implementaciones de un puerto (`*-repository`, `Clock`,
  `EventPublisher`) deben ser intercambiables sin que el caller cambie.
- **I** — Puertos pequeños y específicos (un repo por agregado). Nada de
  "GodRepository".
- **D** — `domain` y `application` dependen **solo** de abstracciones. NestJS,
  Drizzle, ioredis, helmet, jose, etc. viven en `infrastructure`/`apps`.

### 2.3 Clean Code

- Nombres de dominio: si el negocio dice "tracked keyword", el código dice
  `TrackedKeyword`, **no** `Item`, `Record`, `Data`.
- Funciones cortas, una sola razón para cambiar.
- Comentarios explican el **por qué**, nunca el **qué**.
- Borra código muerto y `// removed`-comments. Sin "por si acaso".
- Prefiere errores tipados (`Result`, excepciones de dominio en
  `shared-kernel`) sobre `throw new Error("...")`.


## 3. Reglas de dependencia (impuestas en code review)

```
shared        → (nada)
domain        → shared
application   → shared, domain
infrastructure→ shared, domain, application
providers/*   → shared, domain, application, infrastructure
contracts     → (independiente, lo consumen api y web)
sdk           → autogenerado desde OpenAPI
ui            → react + tailwind (sin lógica de negocio)
testing       → adapters in-memory de los puertos
apps/api      → wire-up de todo lo anterior + NestJS
apps/worker   → wire-up + NestJS + BullMQ
apps/web      → contracts + sdk + ui
```

- **NestJS, Drizzle, ioredis, helmet, jose, BullMQ NO pueden importarse en
  `domain` ni `application`.** Si lo necesitas, define un puerto en
  `domain/<contexto>/ports/` e implémentalo en `infrastructure/`.
- Composition root: `apps/api/src/composition/composition-root.ts` cablea
  puertos→adapters. Use cases se exponen vía tokens (`composition/tokens.ts`)
  para que los módulos NestJS los inyecten.
