# Receta: auto-schedule por eventos de dominio

> Léelo antes de añadir un módulo con auto-schedule o tocar el composition root.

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
