# Contexto del proyecto y protocolo de trabajo del agente

> Léelo antes de empezar cualquier tarea no trivial, o antes de cerrarla.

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

_Última actualización: 2026-12-01. Mantén este archivo vivo._
