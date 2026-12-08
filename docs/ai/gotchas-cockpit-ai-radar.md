# Gotchas de producción: Cockpit y AI Brand Radar

> Léelo antes de tocar agregaciones del Decision Cockpit, GSC o el AI Brand Radar y sus proveedores.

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
