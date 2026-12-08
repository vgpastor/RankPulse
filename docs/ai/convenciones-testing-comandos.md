# Convenciones de código, testing y comandos

> Léelo antes de escribir código/tests nuevos o ejecutar setup, dev, validación, Drizzle o limpieza.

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
