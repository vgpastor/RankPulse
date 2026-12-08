# API OpenAPI-first y escalabilidad

> Léelo antes de añadir o cambiar rutas/controllers, cache de proveedores, time-series, rate-limit o credenciales multi-scope.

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
