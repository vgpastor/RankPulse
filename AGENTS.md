# RankPulse — guía para agentes de IA

Plataforma open-source self-hosted de inteligencia SEO multi-proyecto, multi-dominio, multi-país (panel "Decision Cockpit"). Licencia AGPL-3.0.
Si tu cambio invalida algo de estos ficheros, actualízalos en el mismo PR.

## Stack y estructura
- Backend: NestJS 11 + TypeScript estricto, Postgres 16 + TimescaleDB (Drizzle), Redis + BullMQ.
- Frontend: React 19 + Vite + TanStack Router/Query + Tailwind v4 + shadcn/ui.
- Monorepo pnpm workspaces + Turborepo + Biome. Node `>=24`, pnpm `>=10` (Corepack o `npm i -g pnpm@10.33.2`).
- Raíz: `.github`, `apps` (api, worker, web), `docker`, `docs` (adr, recipes, superpowers), `ops`, `packages`
  (shared, domain, application, infrastructure, providers/*, contracts, sdk, ui, testing).

## Comandos (desde la raíz)
- `pnpm install` · `pnpm --filter @rankpulse/infrastructure db:migrate`
- Dev: `pnpm --filter @rankpulse/{api,worker,web} dev` (api :3000, docs en `/docs`; web :5173)
- Pre-commit: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`; `pnpm format` / `lint:fix`
- Más (Drizzle, tests por paquete, clean): ver docs/ai/convenciones-testing-comandos.md

## Reglas duras
- Contextos DDD por lenguaje de negocio; prohibido `metrics`, `data`, `utils`, `core` nuevos. Detalle: docs/ai/arquitectura-dominio.md
- `domain` y `application` NO importan NestJS, Drizzle, ioredis, helmet, jose ni BullMQ: define un puerto e impleméntalo en `infrastructure`.
- Dependencias entre paquetes: shared ← domain ← application ← infrastructure ← providers; `ui` sin lógica de negocio.
- UI: nunca redefinir un átomo localmente (usa `@rankpulse/ui`); mobile-first, correcto a 375px; sin strings hardcodeados (i18n en `apps/web/src/i18n.ts`). Detalle: docs/ai/ui-atomic-mobile-first.md
- Toda ruta nueva: prefijo `api/v1`, validación Zod (DTOs en `@rankpulse/contracts`), spec OpenAPI en `apps/api/src/openapi/spec.ts` y Spectral. El SDK es autogenerado: regenéralo, no lo edites. `/healthz`, `/readyz`, `/openapi.json`, `/docs` quedan fuera de `api/v1`. Detalle: docs/ai/api-openapi-escalabilidad.md
- No añadas listeners de `SIGTERM`/`SIGINT` (ya hay `enableShutdownHooks()`); nada de estado mutable en memoria (Postgres/Redis) por el `pm2 reload`.
- Cada endpoint de proveedor declara `cacheTtl` e `idempotencyWindow`; observaciones en hypertables TimescaleDB, nunca en tabla plana; bulk-write con `@Throttle({ bulk: ... })`.
- TS: ESM puro, imports relativos con `.js`, sin `any` sin justificar, `import type`, `node:fs`; no bajes flags de `tsconfig.base.json`. Indentación tab (Markdown/YAML/JSON con espacios). Detalle: docs/ai/convenciones-testing-comandos.md
- Tests: Vitest; mock solo en puertos (adapters in-memory de `packages/testing`); cada use case nuevo trae su `.spec.ts`.
- Módulo con auto-schedule: pasa `...autoScheduleSurface` en el `compose` del composition root y declárala ANTES (TDZ) o la API crashea en silencio al primer evento. Detalle: docs/ai/receta-auto-schedule.md y docs/ai/gotchas-ingesta-scheduler.md
- Scheduling BullMQ: una identidad única por definición (`upsertJobScheduler(definition.id, ...)`); tras deploy `pnpm --filter @rankpulse/api reconcile:schedules`.
- Handlers `<context>:ingest-*`: usa `systemParams.projectId as string` directamente; un PATCH 200 de job-definitions no garantiza persistencia de `systemParams`.
- Agregaciones read-model por proyecto: agrupa por entidad (p. ej. `gsc_property_id`), no solo por `query`. Detalle: docs/ai/gotchas-cockpit-ai-radar.md
- Proveedor sin crédito = defs auto-pausadas que no se reactivan solas; tras recargar, `PATCH ... { enabled: true }` y `run-now`. Detalle: docs/ai/gotchas-cockpit-ai-radar.md
- Nunca commitees `.env.local` ni `.env.*.local`; credenciales cifradas con `RANKPULSE_MASTER_KEY`; logs con `Logger` de NestJS, no `console.log`. Detalle: docs/ai/seguridad-despliegue.md
- Trunk-based, Conventional Commits con scope = bounded context, PRs focales. Nunca `--no-verify` ni `--force` a `main`.
- Tareas solo en GitHub (sin `BACKLOG.md`/`TODO.md`/`ROADMAP.md`): reclama la issue (assignee + label `wip` + comentario) antes de tocar código; si ya está reclamada, no empieces. Detalle: docs/ai/git-issues-ci.md
- Sin dependencias nuevas sin justificación (licencia AGPL-compatible). Tarea que cruza ≥ 3 contextos: pregunta o planifica antes.
- Idioma: comentarios y docs nuevas en inglés; no traduzcas el código. Este fichero y el backlog, en español.

## Documentación detallada
Léelos antes de la tarea indicada (todos en `docs/ai/`):
- `docs/ai/protocolo-agente.md` — antes de empezar o cerrar cualquier tarea no trivial (protocolo, cheatsheet).
- `docs/ai/arquitectura-dominio.md` — antes de crear contextos, puertos o imports entre paquetes (DDD, SOLID, dependencias).
- `docs/ai/ui-atomic-mobile-first.md` — antes de tocar `packages/ui` o `apps/web` (Atomic Design, mobile-first, recetas UI).
- `docs/ai/api-openapi-escalabilidad.md` — antes de añadir rutas o integraciones externas (OpenAPI, cache, throttling).
- `docs/ai/convenciones-testing-comandos.md` — antes de escribir código/tests o ejecutar setup, migraciones o validación.
- `docs/ai/receta-use-case.md` — antes de añadir un use case de extremo a extremo.
- `docs/ai/receta-provider.md` — antes de crear o tocar un provider externo.
- `docs/ai/receta-auto-schedule.md` — antes de añadir auto-schedule por eventos o editar el composition root.
- `docs/ai/seguridad-despliegue.md` — antes de tocar auth, credenciales, CORS, PM2 o el pipeline de release.
- `docs/ai/git-issues-ci.md` — antes de commitear, abrir PR o reclamar una issue.
- `docs/ai/gotchas-ingesta-scheduler.md` — antes de tocar workers de ingesta, BullMQ o job-definitions.
- `docs/ai/gotchas-cockpit-ai-radar.md` — antes de tocar agregaciones del Cockpit/GSC o el AI Brand Radar.
Otros docs del repo (ADR, recetas, specs) están en `docs/`; consulta `docs/` si la tarea los menciona.
