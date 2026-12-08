# UI: Atomic Design, mobile-first y recetas de átomos/páginas

> Léelo antes de tocar `packages/ui` o `apps/web` (componentes, páginas, estilos).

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
