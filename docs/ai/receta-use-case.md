# Receta: nuevo use case

> Léelo antes de añadir un use case de extremo a extremo.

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
