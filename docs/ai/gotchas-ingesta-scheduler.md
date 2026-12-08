# Gotchas de producción: ingesta, scheduling y composition root

> Léelo antes de tocar workers de ingesta, job-definitions, BullMQ, composition-root o auto-schedule.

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
