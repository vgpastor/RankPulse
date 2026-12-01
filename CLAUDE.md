# CLAUDE.md

> Guía operativa para agentes de IA (Claude Code, Cursor, etc.) que trabajen
> sobre este repositorio. Resume **principios, arquitectura, convenciones y
> comandos** que NO se pueden inferir leyendo el código en frío.
>
> Si modificas algo que invalide este fichero, **actualízalo en el mismo PR**.

---

## 1. Qué es RankPulse

Plataforma open-source self-hosted de inteligencia SEO **multi-proyecto,
multi-dominio, multi-país**. Sustituye a Ahrefs/Semrush para monitorización
multi-proyecto a una fracción del coste. Licencia **AGPL-3.0**.

- Backend: **NestJS 11 + TypeScript estricto**, Postgres 16 + TimescaleDB
  (Drizzle ORM), Redis + BullMQ.
- Frontend: **React 19 + Vite + TanStack Router/Query + Tailwind v4 + shadcn/ui**.
- Monorepo: **pnpm workspaces + Turborepo + Biome**.
- Node `>=24`, pnpm `>=10`. Usa **Corepack** o `npm i -g pnpm@10.33.2`.

---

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

### 2.4 Atomic Design en la UI

- `packages/ui` es la librería compartida. Estructura:
  - `atoms/` — `button`, `input`, `label`, `badge`, `spinner`, `select`, `textarea`.
  - `molecules/` — `card`, `data-table`, `drawer`, `empty-state`, `form-field`, `modal`.
  - `organisms/` — composición de moléculas (cuando exista, crear carpeta).
  - `templates/` — layouts de página.
- `apps/web/src/pages/*.page.tsx` son **pages** (Atomic Design); compone organismos.
- `apps/web/src/components/*-drawer.tsx` son organismos de feature; deben usar
  átomos/moléculas de `@rankpulse/ui` y **nunca** redefinir un átomo localmente.
- Si necesitas un átomo nuevo, créalo en `packages/ui/src/atoms/` y expórtalo
  desde `packages/ui/src/index.ts`.

### 2.5 Mobile-first

- Tailwind: estilos base sin breakpoint = mobile. Escala con `sm:`, `md:`,
  `lg:`, `xl:`. **Nunca** al revés.
- Diseña layouts con `flex-col` por defecto; cambia a `lg:flex-row` cuando haga
  falta. Tablas: `data-table` debe tener vista colapsada o scroll horizontal en
  pantallas pequeñas.
- Cualquier organismo nuevo debe verse correcto a **375px** (iPhone SE) antes
  de mergear. Verifícalo manualmente o con la pestaña device de DevTools.
- Toques accesibles: targets `min-h-11 min-w-11` (44px) en controles.

### 2.6 API auto-funcional (OpenAPI-first)

> Lo principal del proyecto: **la API tiene que estar viva y autodocumentada
> sin intervención manual.**

- Toda ruta nueva en `apps/api/src/modules/<contexto>/*.controller.ts` debe:
  1. Estar registrada con prefijo `api/v1` (lo aplica `main.ts`).
  2. Validar entrada con **Zod** (los DTOs viven en `@rankpulse/contracts`).
  3. Declarar `summary`, `description`, request/response examples y `tags` en
     el spec OpenAPI 3.1 (`apps/api/src/openapi/spec.ts`).
  4. Pasar el lint Spectral (CI lo ejecuta).
- El SDK TypeScript (`packages/sdk`) se **autogenera** desde el OpenAPI; no se
  edita a mano. Si cambias un endpoint, regenera el SDK y commitea el diff.
- Healthchecks (`/healthz`, `/readyz`) y `/openapi.json` + `/docs` están
  excluidos del prefijo `api/v1` por diseño — **no los muevas**.
- El **shutdown** debe ser ordenado: `app.enableShutdownHooks()` ya está
  activo; no añadas listeners de `SIGTERM`/`SIGINT` paralelos.

### 2.7 Escalabilidad por defecto

- **Cache + dedupe en cada petición externa.** Cada endpoint de proveedor
  declara `cacheTtl` e `idempotencyWindow`. La misma SERP query para 10
  proyectos = **1** llamada externa. Si añades una integración y no defines
  estos campos, CI debería rechazarlo.
- **Time-series por contexto**: hypertables TimescaleDB + continuous aggregates.
  Nunca metas observaciones en una tabla relacional plana.
- **Rate-limit en API**: `ThrottlerModule` define tres throttlers — `default`
  (600/min), `auth` (20/min), `bulk` (6000/min). Endpoints de bulk-write deben
  optar explícitamente con `@Throttle({ bulk: ... })`.
- **Stateless API + workers escalables**: cualquier estado mutable vive en
  Postgres o Redis, **nunca** en memoria del proceso. Permite `pm2 reload` sin
  drama y escalado horizontal.
- **Multi-scope credentials** (`org` → `portfolio` → `project` → `domain`):
  resuelve en el resolver del contexto `provider-connectivity`. No hardcodees
  scope en use cases.

---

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

---

## 4. Convenciones de código y estilo

- **Formato**: Biome (`pnpm format`, `pnpm lint:fix`). Indentación = `tab`,
  ancho 2, comillas simples, semicolons, trailing commas. Markdown/YAML/JSON
  usan **espacios** (ver `.editorconfig`).
- **TypeScript estricto**: ya activado en `tsconfig.base.json`
  (`strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`,
  `noFallthroughCasesInSwitch`). No bajes flags.
- **ESM puro**: `"type": "module"` en todos los packages. Imports relativos
  con extensión `.js` (no `.ts`) — lo exige NodeNext y los compilados.
- **Sin `any` salvo justificación**. Biome lo marca como warning; no merguees
  PRs con `any` nuevos sin comentario explicando el porqué.
- **Imports**: `useImportType: warn` y `useNodejsImportProtocol: error` —
  importa tipos como `import type` y módulos node como `node:fs`.

### Naming

| Cosa | Convención | Ejemplo |
|---|---|---|
| Entidad / Aggregate root | `PascalCase` | `TrackedKeyword`, `Project` |
| Value object | `PascalCase` | `Position`, `SearchEngine`, `Device` |
| Use case | `PascalCase` + `UseCase` suffix | `RecordRankingObservationUseCase` |
| Puerto (interfaz) | `PascalCase` + dominio | `RankingObservationRepository` |
| Evento de dominio | Verbo en pasado | `KeywordPositionChanged` |
| Fichero TS | `kebab-case` | `record-ranking-observation.use-case.ts` |
| Test unitario | mismo nombre + `.spec.ts` | `record-ranking-observation.use-case.spec.ts` |
| Componente React | `PascalCase` componente, `kebab-case` archivo | `Button` en `button.tsx`, `AddDomainDrawer` en `add-domain-drawer.tsx` |

---

## 5. Testing

- **Vitest** para unit + integration. **Playwright** para e2e (cuando exista).
  **Testcontainers** para integration con Postgres/Redis reales.
- **Mock solo en los bordes (puertos)**: los unit tests de use cases usan
  entidades reales y adapters in-memory de `packages/testing`. Si te ves
  mockeando algo interno al use case, **extrae un puerto**.
- **Asserts sobre comportamiento observable**, no sobre llamadas internas.
  Prefiere `expect(repo.findById(...)).toEqual(...)` sobre
  `expect(repo.save).toHaveBeenCalledWith(...)`.
- Cobertura mínima implícita: cada use case nuevo trae su `.spec.ts`.
- Comandos:
  - `pnpm test` — toda la suite (turbo).
  - `pnpm test:unit` — unit tests aislados.
  - `pnpm test:integration` — integración con servicios.
  - `pnpm --filter @rankpulse/<paquete> test` — un paquete concreto.

---

## 6. Comandos clave

> Ejecuta siempre desde la raíz del repo salvo nota explícita.

### Setup inicial

```bash
pnpm install
docker compose -f docker-compose.dev.yml up -d postgres redis
cp .env.example .env       # rellena .env.local con secretos reales
pnpm --filter @rankpulse/infrastructure db:migrate
```

### Desarrollo (3 terminales)

```bash
pnpm --filter @rankpulse/api dev      # http://localhost:3000  (docs: /docs)
pnpm --filter @rankpulse/worker dev
pnpm --filter @rankpulse/web dev      # http://localhost:5173
```

### Validación pre-commit (corre todo lo que CI ejecuta)

```bash
pnpm lint       # biome
pnpm typecheck  # tsc --noEmit en todos los packages
pnpm test       # vitest
pnpm build      # tsc -p tsconfig.build.json + vite build
```

### Drizzle

```bash
pnpm --filter @rankpulse/infrastructure db:generate   # nuevas migraciones
pnpm --filter @rankpulse/infrastructure db:migrate    # aplicar
```

### Limpieza

```bash
pnpm clean      # borra dist/.turbo/*.tsbuildinfo de todos los packages
```

---

## 7. Cómo añadir cosas (recetas)

### 7.1 Nuevo use case

1. Define o reutiliza la entidad/VO en `packages/domain/src/<contexto>/`.
2. Si necesita un repo nuevo, declara la interfaz en `…/ports/` (sin
   implementación).
3. Crea el use case en `packages/application/src/<contexto>/use-cases/<nombre>.use-case.ts`
   inyectando los puertos por constructor.
4. Test unitario `<nombre>.use-case.spec.ts` con adapters in-memory de
   `packages/testing`.
5. Implementa los puertos en `packages/infrastructure/src/persistence/...`
   (Drizzle) y registra el binding en `apps/api/src/composition/`.
6. Expón en HTTP creando/actualizando un controller en
   `apps/api/src/modules/<contexto>/`.
7. Añade el endpoint al spec en `apps/api/src/openapi/spec.ts` (summary,
   description, examples, tags) y regenera el SDK.

### 7.2 Nuevo provider externo

> **Patrón actual (post-ADR 0002):** declarativo via `ProviderManifest`.
> Recipe completo en [`docs/recipes/adding-a-provider.md`](docs/recipes/adding-a-provider.md).
> Los 14 providers existentes son ejemplos de copy-paste según su estilo de auth.

1. `mkdir packages/providers/<name>` y declara su `package.json` con
   `"name": "@rankpulse/provider-<name>"`.
2. **Crea `<name>HttpClient extends BaseHttpClient`** (de
   `@rankpulse/provider-core`) overriding `request<T>` para cap de body
   y/o auth no-estándar. La default `applyAuth` cubre `bearer-token`,
   `api-key-header`, `basic`, `oauth-token`. Casos especiales (custom,
   service-account-jwt, polymorphic) requieren override completo de
   `request` — revisa los providers existentes como template:
   - **Bearer simple**: Clarity, OpenAI, Perplexity.
   - **API key en header (no Authorization)**: Anthropic (`x-api-key`),
     Brevo (`api-key`), Google AI Studio (`x-goog-api-key`).
   - **API key en query string**: Bing (`?apikey=`), Meta (`?access_token=`).
   - **Service Account JWT mint**: GSC, GA4.
   - **Polimórfico (api-key OR SA-JWT)**: PageSpeed.
   - **No auth (public)**: Wikipedia.
3. **Crea `manifest.ts` exportando `<name>ProviderManifest: ProviderManifest`**
   con `id`, `displayName`, `http: { baseUrl, auth, defaultTimeoutMs }`,
   `endpoints[]` (cada uno con `descriptor`, `fetch` adapter via
   `buildLegacyShim`, e `ingest: IngestBinding | null`),
   `validateCredentialPlaintext`, y opcional `isQuotaExhausted` si el
   provider señaliza quota con códigos no-default (e.g. 402 además de 429).
4. **Tests**: `http.spec.ts` cubriendo header/auth emission, status
   preservation, network error, body cap, credential pre-flight.
5. Regístralo en `pnpm-workspace.yaml` (ya cubierto por `packages/providers/*`).
6. Importa el manifest en `apps/api/src/app.module.ts` y `apps/worker/...`.
   *(Activación completa via IngestRouter está en proceso — fases Phase 5/6
   del refactor; mientras tanto el dispatch en worker sigue por if-else
   en `provider-fetch.processor.ts`.)*
7. Abre la issue de seguimiento con etiquetas `provider` + `free-source`
   o `paid-source`, y reclámala antes de empezar (ver "Claim de issues").

### 7.3 Nuevo módulo de aplicación con auto-schedule (event-driven scheduling)

> Patrón cuando un evento de dominio (ej. `CompetitorAdded`,
> `GscPropertyLinked`, `Ga4PropertyLinked`) debe **auto-crear** uno o
> varios `JobDefinition`s. Documentado por experiencia: si saltas el
> paso 4, la API arranca pero crashea silenciosamente al primer evento
> (PR #156 lo demostró tirando producción 10 min — los handlers se
> construyen con `deps` incompleto).

1. **Crea el config** `packages/application/src/<contexto>/event-handlers/auto-schedule.config.ts`:
   - Exporta `<contexto>AutoScheduleConfigs: readonly AutoScheduleConfig[]`.
   - Para schedules estáticos por evento: `schedule: AutoScheduleSpec`.
   - Para fan-out dinámico (N locales, M provider creds): `dynamicSchedules: (event, deps) => Promise<AutoScheduleSpec[]>`.
   - Cada `AutoScheduleSpec` declara `providerId`, `endpointId`, `cron`,
     `systemParamKey` (la clave de idempotencia), `paramsBuilder`,
     `systemParamsBuilder`. Ejemplos canónicos:
     - Estático mono-evento: `search-console-insights/event-handlers/auto-schedule.config.ts`.
     - Dinámico fan-out con repos: `ai-search-insights/event-handlers/auto-schedule.config.ts`.
     - Multi-evento + fan-out por locales: `competitor-intelligence/event-handlers/auto-schedule.config.ts`.

2. **Wírealo en el módulo** (`packages/application/src/<contexto>/module.ts`):
   ```ts
   import { buildAutoScheduleHandlers } from '../_core/auto-schedule.js';
   import { <contexto>AutoScheduleConfigs } from './event-handlers/auto-schedule.config.js';

   eventHandlers: buildAutoScheduleHandlers(deps, <contexto>AutoScheduleConfigs),
   ```

3. **Tipa los deps que el config necesita** extendiendo `SharedDeps`
   con la(s) repo(s) que `dynamicSchedules` lea (ej. `projectRepo`,
   `credentialRepo`). El cast a `SharedDeps` en composition-root no
   te avisa de campos faltantes — esa es la trampa.

4. **Composition root — paso CRÍTICO**: en
   `apps/api/src/composition/composition-root.ts`, el módulo debe
   recibir `...autoScheduleSurface` (objeto `{ scheduleEndpointFetch,
   logger }`) en su `compose({...})`:
   ```ts
   const <contexto> = <Contexto>UseCases.<contexto>Module.compose({
     clock: SystemClock,
     ids: SystemIdGenerator,
     events: eventPublisher,
     // ...repos del contexto...
     ...autoScheduleSurface,   // ← OBLIGATORIO si el módulo tiene auto-schedule
   } as <Contexto>Deps as unknown as SharedDeps);
   ```
   Si tu módulo es el **primero del fichero** que necesita
   `autoScheduleSurface`, **muévelo** (la const `autoScheduleSurface`)
   por encima de su `compose(...)` — el orden importa por TDZ. Caso
   real: PR #156 movió la declaración para `competitor-intelligence`.

5. **Tests**: `auto-schedule.config.spec.ts` con eventos sintéticos +
   un fake `projectRepo`/`credentialRepo`. Asserts típicos:
   - Mono-locale → N specs esperados.
   - Multi-locale → fan-out × N.
   - Datos faltantes (proyecto sin locations, países no mapeados) →
     skip silencioso, no excepción.
   - `systemParamsBuilder` produce el campo de idempotencia esperado
     (`brandPromptId`, `targetDomain`, `intersectionScheduleKey`, …).

6. **Verificación post-deploy** (irrenunciable):
   ```bash
   # Antes
   curl … /providers/job-definitions/by-project/<id> | jq 'length'
   # Disparar el evento (ej. POST /projects/<id>/competitors)
   curl -X POST … /projects/<id>/competitors -d '{"domain":"test-…com"}'
   # Esperar 5s y volver a contar
   ```
   Si el delta es 0 sin error visible → revisa logs PM2; muy
   probablemente faltó `autoScheduleSurface` en el compose (paso 4)
   y los handlers están registrados pero crashean silenciosamente al
   resolver la dep.

> **systemParams que son seguros de asumir presentes en el handler**
> (stamped por `ScheduleEndpointFetchUseCase`):
> `organizationId`, `projectId`. Defensivamente, el `IngestRouter`
> también inyecta `projectId` desde `definition.projectId` si el
> schedule legacy no lo tenía (PR #152). Cualquier otro
> systemParam (gscPropertyId, targetDomain, etc.) lo pone tu
> `systemParamsBuilder` y solo existe si lo metes ahí.

### 7.4 Nuevo átomo / molécula UI

1. Crea el componente en `packages/ui/src/atoms/<name>.tsx` (o `molecules/`).
2. Usa `class-variance-authority` (`cva`) para variantes y `cn()` (de `lib/cn`).
3. Exporta desde `packages/ui/src/index.ts`.
4. Usa **mobile-first** Tailwind y respeta tokens de `styles.css`.
5. (Cuando tengamos Storybook configurado) añade el `.stories.tsx`.

### 7.5 Nueva página web

1. Crea `apps/web/src/pages/<feature>.page.tsx`.
2. Registra la ruta en `apps/web/src/router.tsx`.
3. Consume datos vía `@rankpulse/sdk` + `@tanstack/react-query`.
4. Compón con átomos/moléculas de `@rankpulse/ui`. Layout mobile-first.
5. i18n: añade claves en `apps/web/src/i18n.ts` — **no hardcodees strings**.

---

## 8. Seguridad y observabilidad

- **Nunca commitees `.env.local`** ni cualquier `.env.*.local` (gitignored ya).
  `.env` solo lleva valores **dev/safe**.
- Credenciales de proveedor cifradas con `RANKPULSE_MASTER_KEY` (32 bytes hex).
  Generación / rotación documentadas en `SECURITY.md`.
- Auth: JWT con `jose`, guard global `JwtAuthGuard` (configurado en
  `app.module.ts`). Las rutas públicas usan el decorador correspondiente.
- CORS: solo orígenes en `env.CORS_ORIGINS`. CSP relajada únicamente para
  `/docs` (Swagger) por diseño.
- Logs estructurados: usa `Logger` de NestJS con un contexto identificable
  (e.g. `RankTrackingController`). No `console.log`.

---

## 9. Git, branches y CI

- Trunk-based: rama `main` siempre verde.
- Convención de commits: **Conventional Commits** con scope = bounded context.
  Ejemplos:
  - `feat(rank-tracking): publish KeywordPositionChanged on observation ingest`
  - `fix(provider-connectivity): cascade credentials when domain scope is empty`
  - `test(project-management): cover invalid-domain rejection`
- PRs **focales** (un contexto o un cross-cutting concern). Antes de pedir
  review: `pnpm lint && pnpm typecheck && pnpm test`.
- CI (`.github/workflows/ci.yml`): lint → typecheck → unit → build → docker
  build (api/worker/web). Si rompes uno, arréglalo, no lo silencies.

### Gestión de tareas — **solo GitHub**

> **No usamos `BACKLOG.md` ni ficheros de planificación dentro del repo.**
> Todo el trabajo pendiente, decisiones y discusiones viven en GitHub.

- **Issues** (`gh issue list`, `gh issue create`) — única fuente de verdad del backlog.
- **Milestones** — agrupan issues por release / sprint (ej: `v1.1 — Free providers expansion`).
- **Projects (board)** — vista kanban / roadmap; mueve tarjetas en lugar de
  reordenar listas en markdown.
- **Labels** estándar:
  - `provider` — integración de un nuevo data provider.
  - `free-source` / `paid-source` — coste de la fuente.
  - `architecture` — decisión arquitectónica transversal.
  - `dx` — developer experience / tooling.
  - `user-action` — requiere acción del product owner (creds, billing).
  - `enhancement` / `bug` / `documentation` — tipo de cambio.
  - `wip` — issue actualmente en curso (ver "Claim de issues" abajo).
- **Discussions** — para RFCs y debates abiertos, no en Issues.
- **PRs** — referencian la issue con `Closes #123` para auto-cerrarla al merge.

#### Claim de issues (evitar trabajo duplicado)

> **Regla dura, válida tanto para humanos como para agentes IA:** antes de
> escribir una sola línea de código sobre una issue, **recláma­la**. Si ya
> está reclamada por otro, **NO empieces** — escoge otra o coordina en el
> hilo de la issue.

Procedimiento de claim:

1. Asígnate la issue: `gh issue edit <id> --add-assignee @me`.
2. Añádele el label `wip`: `gh issue edit <id> --add-label wip`.
3. Deja un comentario corto: `gh issue comment <id> --body "Tomando esto"`
   (opcionalmente con ETA).

Antes de empezar, comprueba que **nadie** la haya reclamado ya:

```bash
gh issue view <id> --json assignees,labels,comments
gh issue list --label wip --state open   # qué hay en vuelo ahora mismo
```

Si la issue tiene `assignees` no vacío **o** lleva el label `wip`, **abandona**
y elige otra. Solo se "roba" una issue si han pasado >7 días de inactividad y
el assignee no responde en el hilo en 24h.

Al terminar (PR mergeado): el `Closes #N` cierra la issue, y el label `wip` se
retira automáticamente al cierre (o quítalo a mano si la issue queda abierta
por otra razón).

**Reglas para el agente IA:**

1. Antes de crear código nuevo significativo, **busca o abre una issue**
   (`gh issue create` o el MCP de GitHub). Enlaza el PR con `Closes #N`.
2. **Recláma la issue antes de tocar código** (asignación + label `wip` +
   comentario). Si otra persona/agente ya la tiene, **no la cojas** — busca
   otra. Esta regla es absoluta.
3. **No** crees ni edites `BACKLOG.md`, `TODO.md`, `ROADMAP.md` ni similares
   dentro del repo. Si encuentras uno antiguo, propon su retirada en una issue.
4. Las decisiones técnicas se documentan en Discussions o en un ADR
   (`docs/adr/NNNN-titulo.md`) — **nunca** en un fichero suelto en raíz.
5. Para descubrir trabajo pendiente:
   ```bash
   gh issue list --state open --search "no:assignee -label:wip"  # libres
   gh issue list --label provider
   gh issue list --milestone "v1.1 — Free providers expansion"
   gh issue view <id>
   ```

---

## 10. Despliegue (resumen para no romperlo)

Producción en `srv07`: **PM2 (host) + Plesk Docker (storage)**. Detalles
exhaustivos en `ops/DEPLOY.md`.

- API y worker corren con PM2 (cluster + fork) bajo el vhost user
  `ingenierosweb`. Manifest en `ops/ecosystem.config.cjs`.
- Postgres (TimescaleDB) y Redis en contenedores Docker gestionados por Plesk
  con bind-mounts dentro del vhost (backups Plesk los cubren).
- Web SPA = build estático Vite en `httpdocs/`. nginx de Plesk sirve estáticos
  y proxya `/api/*`, `/healthz`, `/readyz`, `/docs`, `/openapi.json` a PM2.
- Pipeline: push a `main` → build SPA → SSH a srv07 → `git pull` →
  `pnpm install` → `drizzle-kit migrate` → swap `httpdocs/` →
  `pm2 reload --update-env`. Workflow: `.github/workflows/release.yml`.

> No introduzcas estado local en API/worker que rompa el `pm2 reload`.
> Cualquier estado mutable a Redis o Postgres.

---

## 11. Para el agente IA: protocolo de trabajo

1. **Lee `CONTRIBUTING.md` y este `CLAUDE.md`** antes de tocar código.
2. Si una tarea cruza ≥ 3 contextos, **pregunta o spawnea un plan** antes de
   implementar.
3. **No introduzcas dependencias nuevas** sin justificación; revisa el bundle
   y la licencia (AGPL-compatible).
4. Cambios en API → actualiza spec OpenAPI **en el mismo PR** y regenera SDK.
5. Cambios en UI → verifica mobile (375px) **y** desktop antes de cerrar la
   tarea.
6. Cambios en `domain` → ejecuta `pnpm test:unit` del paquete afectado y de
   `application` (acoplado).
7. Si tu cambio invalida algo de este fichero, **edítalo en el mismo PR**.
8. Nunca uses `git --no-verify`, `--force` a `main`, ni borres ramas ajenas.
9. Idioma: comentarios y docs nuevas en **inglés** (alineado con el código
   existente). El backlog y este CLAUDE.md están en español por preferencia
   del maintainer — no traduzcas el código.

---

## 12. Atajos mentales (cheatsheet)

- ¿Necesito un servicio nuevo? → ¿Es de negocio? `domain`. ¿Coordina? `application`.
  ¿Habla con el mundo? `infrastructure` o `providers/*`.
- ¿Llamo a una API externa? → ¿Tiene `cacheTtl` + `idempotencyWindow`? Si no,
  defínelos.
- ¿Mockeo algo en un test? → ¿Es un puerto? OK. ¿Es interno? Refactoriza.
- ¿Hardcodeo un string visible? → No. i18n.
- ¿Estilo solo desktop? → No. Mobile-first.
- ¿Doy de alta una ruta? → ¿Está en el spec OpenAPI? ¿Validada con Zod?

---

## 13. TIL — gotchas que NO se ven en el código

> Lecciones de bugs reales en producción. Cada entrada lista síntoma,
> causa raíz y la PR/issue que lo cerró, para que el siguiente que
> tropiece tarde minutos en lugar de horas.

### 13.1 Runs `succeeded` con `rawPayloadId` pero tablas read-model vacías

**Síntoma**: un job-definition de provider devuelve `runId`, el run
termina `status: 'succeeded'` con `rawPayloadId` poblado, pero la
tabla read-model correspondiente (`ranked_keywords_observations`,
`competitor_keyword_gaps`, etc.) sigue vacía. Sin error visible al
operador.

**Causa raíz**: los worker handlers `<context>:ingest-*` exigen
`systemParams.projectId` y hacen `logger.warn + return` silencioso si
falta. Los `JobDefinition` creados antes de PR #152 vía la ruta manual
`POST /endpoints/.../schedule` nunca llevaban `projectId` en
`systemParams` (el controller solo stampa `organizationId`).

**Fix permanente** (#147 → PR #152): `ScheduleEndpointFetchUseCase`
stampea `projectId` siempre en los params persistidos. **Defensa**:
`IngestRouter` también inyecta `projectId` desde `definition.projectId`
en runtime para defs legacy.

**Para el agente**: si añades un nuevo `<context>:ingest-*` handler en
`apps/worker/src/main.ts`, **no** repitas el patrón "if (!projectId)
return" — usa `systemParams.projectId as string` directamente. Está
garantizado por el use case + router. Los demás systemParams (FK del
contexto) sí necesitan validación.

### 13.2 Run en 17 ms con `rawPayloadId` idéntico entre llamadas

**Síntoma**: dispar­ar `run-now` repetidamente devuelve siempre el
mismo `rawPayloadId`, runs duran <50 ms (vs los 5–15 s típicos de una
llamada DataForSEO real), y la tabla read-model no cambia.

**Causa raíz**: `provider-fetch.processor.ts` cachea raw_payloads por
`requestHash` (`(providerId, endpointId, params, dateBucket)`).
Anteriormente la rama de "idempotent skip" salt­aba **fetch + ingest**
con un `return`. Si la primera run del día tuvo un bug silencioso de
ingest (#147), las posteriores nunca recuperaban los datos porque la
cache hit las cortocircuitaba antes de llegar al `IngestRouter`.

**Fix permanente** (#151 → PR #154): la rama de skip ahora **replays**
el ingest sobre el payload cacheado (`ingestRouter.dispatch({
fetchResult: existing.payload, … })`). Coste 0, hace el sistema
self-healing — un fix futuro de un bug de ingest se aplica
retroactivamente al siguiente `run-now` sin tocar nada en BD.

**Para el agente**: si encuentras `succeeded` con duración patológica,
**no concluyas** que la API externa respondió rápido — confirma con
`SELECT length(payload::text) FROM raw_payloads WHERE id = '<id>'`.
Si el payload es real y grande pero el read-model está vacío, es un
bug de ACL o ingest, no de fetch.

### 13.3 PATCH `/job-definitions/{id}` acepta `systemParams` pero lo descarta

**Síntoma**: `PATCH /providers/<p>/job-definitions/<d>` con body
`{ systemParams: {...} }` devuelve 200 OK con la def, pero el campo
no se persiste — el processor sigue fallando con
`INGEST_PRECONDITION_FAILED`.

**Causa raíz**: el zod schema del PATCH solo permite
`{ cron, params, enabled }`. Cualquier otra clave se ignora
silenciosamente (no hay `.strict()`). Issue #149 abierta.

**Workaround**: pasar systemParams en el `POST .../schedule` original
o usar `params` (que SÍ es modificable en PATCH; el processor lee la
fusion `validatedParams + systemParams` que se almacena en
`definition.params`).

**Para el agente**: nunca asumas que un PATCH 200 implica que tus
campos se persistieron. Verifica con `GET` si el campo es crítico, o
añade `.strict()` al schema cuando refactorices.

### 13.4 Auto-schedule handler crashea API en bootstrap

**Síntoma**: deploy completa migraciones, PM2 reporta `online` con 4
instancias y 0 restarts, pero el health check `:3200/healthz` falla
durante 18 s y el deploy aborta. La API queda 502 en producción.

**Causa raíz**: PR #155 añadió auto-schedule a `competitor-intelligence`
pero la composition root no le pasaba `scheduleEndpointFetch` y
`logger` en los deps. Los `EventHandler` se construyen OK al compose
(no toca esos campos), pero al llegar el primer evento crashean
porque `deps.scheduleEndpointFetch.execute` es `undefined`. PM2 no
reinicia porque el bootstrap **completa** antes del primer evento; la
crash llega después y mata el listener silenciosamente.

**Fix permanente** (PR #156): `...autoScheduleSurface` añadido al
spread de deps de `competitor-intelligence` + bloque movido por encima
del `compose(...)` para evitar TDZ.

**Para el agente**: ver receta 7.3 paso 4. **Antes de mergear** un
módulo con auto-schedule, ejecuta `pnpm --filter @rankpulse/api dev`
localmente y dispara el evento que el handler escucha — si la
respuesta del use case que emite el evento es 200 pero los logs
muestran `TypeError: Cannot read properties of undefined (reading
'execute')`, te falta el spread.

### 13.5 Endpoints DataForSEO Labs + country → location_code

**Síntoma**: nuevo proyecto en un país no soportado (ej. JP, KR, IN)
no genera schedules de auto-discover de competidores aunque el evento
emite correctamente.

**Causa raíz**: `DATAFORSEO_LOCATION_CODES` en
`competitor-intelligence/event-handlers/auto-schedule.config.ts` mapea
13 países (5 mercados PT + 8 LATAM/EU comunes). Locations con country
no mapeado se **skip-ean silenciosamente** (decisión deliberada — un
país no soportado no debe bloquear el resto del fan-out de un proyecto
multi-locale).

**Para añadir un país**: una línea en el `Record<string, number>`. Las
referencias de DataForSEO están en
https://docs.dataforseo.com/v3/serp/google/locations/.

### 13.6 Composition root: orden importa (TDZ)

**Síntoma**: `ReferenceError: Cannot access 'autoScheduleSurface'
before initialization` al compilar/arrancar.

**Causa raíz**: bloques `const` en el composition-root tienen TDZ
(temporal dead zone). Si un módulo usa `...autoScheduleSurface` antes
de su declaración, falla. La declaración estaba al lado de los
módulos que históricamente la usaban (`searchConsoleInsights`, etc.) —
añadir un módulo nuevo más arriba (ej. `competitorIntelligence`) sin
mover el bloque rompe el orden.

**Para el agente**: cuando edites el composition-root, mira los
`grep -n` de las consts compartidas (`autoScheduleSurface`,
`autoScheduleLogger`, `scheduleEndpointFetch`) y muévelas al **top**
del bloque "compose modules" si añades un consumer nuevo arriba. No
asumas orden histórico.

### 13.7 Scheduler collapse: N JobDefinitions con (provider, cron) idéntico ejecutan solo 1

**Síntoma**: varias `ProviderJobDefinition` del mismo provider con el
mismo cron quedan congeladas mientras una sola sigue corriendo. Caso
real (#194): la propiedad GSC `sc-domain:patroltech.online` enlazada a
4 proyectos (ES/EN/FR/MX) — solo ES recibía datos frescos; EN/FR/MX se
congelaron a principios de mayo. En producción: **15 defs GSC con cron
`0 5 * * *` → 1 sola repeatable en Redis** (`ZCARD
bull:provider-google-search-console:repeat = 1`). El mismo colapso
afectaba a TODOS los providers (dataforseo ~390 defs → 20 repeatables,
anthropic 52 → 1, openai 51 → 1, …): el nº de repeatables ≈ nº de crons
distintos, no de defs.

**Causa raíz**: `BullMqJobScheduler.register` encolaba la repeatable con
`queue.add(name, data, { repeat: { pattern } })` **sin `jobId`**. BullMQ
identifica una repeatable por `(queue, name, schedulerId | cron)`; al
omitir el id, todas las defs que comparten `providerId` (misma cola) +
mismo `name` (`provider-fetch`) + mismo `cron` colapsan a **una** entrada.
El `definitionId` viajaba solo en `data`, que NO entra en la clave. El
aislamiento de datos aguas abajo (requestHash, ingest, PK del read-model)
era correcto — el bug era puramente que las defs nunca se encolaban.

**Fix permanente** (#194): migrar a **Job Schedulers** de BullMQ —
`queue.upsertJobScheduler(definition.id, { pattern }, { name, data, opts })`
y `queue.removeJobScheduler(definition.id)`. Cada def tiene su propio
scheduler keyeado por `definition.id`. Test de regresión: 2 defs con
mismo provider+cron y distinto id → 2 schedulers (no colapso).

**Recuperación de estado** (irrenunciable tras el deploy): el estado ya
colapsado en Redis NO se auto-cura — **no hay reconciliación en boot**.
Ejecutar `pnpm --filter @rankpulse/api reconcile:schedules` (re-registra
todas las defs habilitadas + limpia las repeatables legacy). Idempotente
y seguro en cada deploy.

**Para el agente**: si añades scheduling, NUNCA encoles repeatables sin
una identidad única por definición. Si N entidades comparten provider y
cron, deben producir N schedulers. Verifica en Redis con `ZCARD
bull:provider-<id>:repeat` que el nº de repeatables = nº de defs
habilitadas de ese provider, no el nº de crons. Sigue pendiente (gap
conocido): reconciliación automática en boot ante pérdida de estado Redis.

### 13.8 Cockpit: agregaciones por proyecto que cruzan varias GSC properties

**Síntoma**: en proyectos con varias GSC properties enlazadas, los
widgets del Decision Cockpit (Lost-Opportunity, Quick-Win ROI,
CTR-Anomaly) muestran casi solo las queries de la property dominante por
volumen y **ocultan** las de las hermanas. Caso real (#196): PatrolTech
EN con `sc-domain:patroltech.online` (~90% de impresiones, incluidas sus
queries healthcare/hospitales) tapando a `guardtour.app` /
`securityguardtour.com` / `rondasoffline.com`.

**Causa raíz**: el read-model compartido
`GscCockpitReadModel.aggregateByQuery` agregaba `gsc_observations` sobre
**todas** las properties del proyecto y hacía `GROUP BY query` —
mezclando dominios. Dos efectos: (1) el top-N global + `minImpressions`
alto (100) filtraba a las hermanas de bajo tráfico por completo; (2) la
posición impression-weighted se fundía entre dominios y `bestPage`
apuntaba al de más clics. **No** era un fallo del pipeline de datos ni
del scheduler (#194) — era puramente la capa de lectura del cockpit.

**Fix permanente** (#196): `aggregateByQuery` agrupa por
`(gsc_property_id, query)` y devuelve `siteUrl`; los use cases hacen
top-N **por property** (`application/.../lib/top-n-per-property.ts`) con
un `minImpressions` bajo (el filtro `lostClicks >= 1` es el umbral real);
las 3 row DTOs llevan `siteUrl` y la web secciona por property.

**Para el agente**: cualquier agregación read-model por proyecto que
cruce varias GSC properties (o, en general, varias entidades del mismo
tipo) debe agrupar **por la entidad**, no colapsar a la dimensión de
negocio (`query`). Si un proyecto puede tener N properties, el widget
debe representar a las N — nunca dejar que la de mayor volumen monopolice
un top-N global. Verifícalo con un proyecto multi-property (PatrolTech EN
= 5 properties): cada property debe aparecer con sus propias filas.

### 13.9 AI Brand Radar: proveedor sin crédito = parada silenciosa

**Síntoma**: `llm_answers` deja de recibir filas de un proveedor
(OpenAI desde el 20-oct-2026, 6 semanas sin que nadie se enterase) y
todas las respuestas guardadas tenían `mentions: []` (#229, #227).

**Causa raíz**: (1) sin crédito, OpenAI responde 429
`credit_balance_exhausted` y el processor **auto-pausa** cada
job-definition (`definition.disable()`); nada volvía a correr y no había
aviso. Anthropic avisa del saldo vacío con un **400** ("credit balance is
too low"), así que fallaba a diario sin pausarse. (2) El extractor de
menciones era un LLM-judge que solo corría con `ANTHROPIC_API_KEY` en el
worker, que producción nunca tuvo → no-op.

**Fix permanente** (#229): extractor léxico determinista
(`LexicalMentionExtractor`, sin LLM ni secretos); backfill idempotente
`pnpm --filter @rankpulse/api recalculate:ai-mentions` en cada deploy;
alerta `ProviderStalled` en `/ai-search/alerts` (48 h, o hueco máximo del
cron + 24 h); el manifest de Anthropic trata el 400 de saldo como cuota.

**Para el agente**: tras recargar crédito de un proveedor, las defs
auto-pausadas **no se reactivan solas**: `PATCH
/providers/<p>/job-definitions/<id>` con `{ enabled: true }` y un
`run-now` para comprobar. El nombre de la marca propia sale del nombre
del proyecto ("PatrolTech EN" → "PatrolTech"); los dominios propios son
alias.

_Última actualización: 2026-12-01. Mantén este archivo vivo._
