# `src/shared/` — Capacidades y UI transversales de CasePilot

Esta carpeta es una de las **4 carpetas raíz cerradas** de `casepilot-web/src/` (`app/`, `core/`, `features/`, `shared/`), conforme al [ADR 0024](../../../../../../docs/adr/0024-frontend-closed-root-folders.md) y [FRT-001 / FRT-002](../../../../../../docs/architecture/frontend-architecture-rules.md). No debe eliminarse ni reemplazarse por carpetas sueltas en la raíz de `src/`.

## Qué va aquí

- UI y capacidades transversales **específicas de CasePilot** reutilizadas por dos o más features o por `app/shell/`, agrupadas por capacidad en `shared/<capability>/` (por ejemplo `shared/notifications/`, `shared/messages/`, badges/formateadores de dominio o diálogos de producto compartidos).

## Qué NO va aquí

- Componentes visuales genéricos reutilizables entre aplicaciones (pertenecen a `@casepilot/pilot-ui-kit`).
- Singletons técnicos, adaptadores HTTP/Firebase/plataforma, guards, interceptores o manifiestos de tema (pertenecen a `core/<capability>/`).
- Páginas o casos de uso de una sola feature (pertenecen a `features/<feature>/`).
- Imports hacia `features/` o `app/`.

Consulta la matriz de decisión completa en [Arquitectura frontend](../../../../../../docs/architecture/frontend-architecture.md).
