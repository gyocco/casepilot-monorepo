# 0024 — Carpetas raíz cerradas del frontend (`app/`, `core/`, `shared/`, `features/`)

- Estado: aceptada.
- Fecha: 2026-12-02.
- Alcance: `src/apps/casepilot/casepilot-web/src/`, catálogo normativo `FRT` y validadores en `tools/frontend-architecture/`.
- Evoluciona: [ADR 0020](0020-frontend-foundation-and-theming.md).

## Contexto

La estructura inicial de `casepilot-web/src/` colocaba seis directorios en el primer nivel: `app/`, `shell/`, `theme/`, `core/`, `shared/` y `features/`. Aunque `FRT-001` restringía las carpetas válidas, tener `shell/` y `theme/` como carpetas de primer nivel al lado de las capas estructurales generaba ambigüedad sobre dónde colocar futuras capacidades transversales (por ejemplo `notifications/` o `messages/`) y abría el riesgo de proliferación de carpetas raíz por concern. Además, `shared/` no existía permanentemente en el repositorio y el grafo no bloqueaba de forma explícita `features/` → `app/` ni `core/` → `shared/`.

## Decisión

Cerrar de forma permanente el primer nivel de `src/apps/casepilot/casepilot-web/src/` a **exactamente 4 carpetas raíz**:

1. `app/` — Raíz de composición (`app.component.ts`, `app.config.ts`, `app.routes.ts`) y el layout/navegación transversal en `app/shell/`.
2. `core/` — Infraestructura técnica y configuración global sin componentes UI (`core/auth/`, `core/config/`, `core/http/`, `core/platform/`, `core/theme/`).
3. `shared/` — UI y capacidades transversales específicas de CasePilot usadas por dos o más features o por `app/shell/` (`shared/<capability>/`, por ejemplo `shared/notifications/` o `shared/messages/`). Permanece presente en el repositorio con su `README.md` de fronteras.
4. `features/` — Slices verticales de casos de uso lazy-loaded y aislados entre sí (`features/<feature>/`).

No se permite agregar nuevas carpetas en el primer nivel de `src/` ni eliminar ninguna de estas 4 carpetas. Los archivos sueltos en `src/` se restringen exclusivamente a los entrypoints `main.ts`, `index.html`, `styles.css` y `material.scss`.

Se establecen además estas fronteras verificables:

- `shell/` se mueve a `app/shell/` y `theme/` se mueve a `core/theme/`.
- `core/` NO contiene componentes Angular (`@Component`) y NO puede depender de `shared/`, `features/` ni `app/`.
- `core/theme/` es únicamente datos declarativos de tema y recursos: queda excluido del permiso HTTP/`fetch` de `core/<capability>/`.
- `shared/` NO puede depender de `features/` ni `app/`.
- `features/` NO puede depender de `app/` (incluyendo `app/shell/`) ni de otras features.
- `app/shell/` NO puede depender de `features/`.

## Alternativas

- **Mantener las 6 carpetas raíz (`app`, `shell`, `theme`, `core`, `shared`, `features`):** evita mover 3 archivos pero mantiene excepciones de primer nivel que enturbian el modelo mental cuando crezca la SPA.
- **Mover `shell/` dentro de `core/shell/`:** mezclar UI de layout con infraestructura técnica sin UI rompe la separación de responsabilidades e introduce excepciones artificiales para que `core/shell/` consuma `shared/` y para impedir que `features/` importe `core/shell/`.
- **Crear `shared/` solo cuando exista el primer archivo `.ts`:** impide exigir la presencia permanente del conjunto cerrado de 4 carpetas en el gate de filesystem.

## Consecuencias

- Todo código nuevo tiene un destino inequívoco documentado en la matriz de decisión de [arquitectura frontend](../architecture/frontend-architecture.md).
- El gate de arquitectura (`tools/frontend-architecture/`) valida directamente en disco que existan exactamente las 4 carpetas `app/`, `core/`, `features/` y `shared/` (rechazando tanto carpetas extra —incluso vacías— como la eliminación de cualquiera de las 4), además de la dirección estricta de dependencias del DAG de 4 capas.
- Las reglas `FRT-001`, `FRT-002`, `FRT-004`, `FRT-007` y `FRT-009`, los validadores, las regresiones en `tests/architecture/frontend/` y las instrucciones en `.agents/` quedan sincronizados en este mismo cambio.
