# Seguridad, observabilidad y despliegue

> Léelo antes de tocar auth, credenciales, CORS, logs, PM2, nginx o el pipeline de release.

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
