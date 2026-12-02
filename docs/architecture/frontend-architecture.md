# Arquitectura frontend de CasePilot

- Estado: base Angular, kit, validadores, 4 carpetas raíz cerradas e integración mínima de autenticación/perfil implementados; despliegue remoto pendiente.
- Fecha: 2026-10-04.
- Revisión: 2026-12-02.
- Normativa: [reglas FRT](frontend-architecture-rules.md).
- Decisiones: [ADR 0020](../adr/0020-frontend-foundation-and-theming.md), [ADR 0022](../adr/0022-firebase-authentication-and-application-authorization.md) y [ADR 0024](../adr/0024-frontend-closed-root-folders.md).

La SPA pertenece a `src/apps/casepilot/casepilot-web/`; el kit visual reusable a `src/libs/frontend/pilot-ui-kit/`. Angular 21 es la rama LTS más reciente verificada el 2026-10-04; framework, CLI, Material y herramientas mantienen revisiones exactas compatibles en manifests/lockfile. La SPA es cliente estático, sin SSR ni despliegue remoto en esta etapa, e integra Firebase Authentication y perfil mínimo contra la API según [ADR 0022](../adr/0022-firebase-authentication-and-application-authorization.md).

## Organización por responsabilidad (4 carpetas raíz cerradas)

El primer nivel de `casepilot-web/src/` es un conjunto **cerrado y permanente de exactamente 4 carpetas**: `app/`, `core/`, `shared/` y `features/`. **No se pueden agregar nuevas carpetas raíz** (como `shell/`, `theme/`, `notifications/`, `messages/` o `utils/`) **ni eliminar ninguna de estas 4** ([ADR 0024](../adr/0024-frontend-closed-root-folders.md)). Los archivos directos en `src/` se limitan a los entrypoints `main.ts`, `index.html`, `styles.css` y `material.scss`.

```text
casepilot-web/
├── src/
│   ├── app/                # composición raíz: bootstrap, providers, rutas raíz y layout transversal
│   │   ├── app.component.ts
│   │   ├── app.config.ts
│   │   ├── app.routes.ts
│   │   └── shell/          # layout y navegación transversal (header, nav, router-outlet)
│   ├── core/               # infraestructura técnica y configuración global sin componentes UI
│   │   ├── auth/           # Firebase Auth adapter, facade, guards, interceptor y modelos de sesión
│   │   ├── config/         # configuración pública de runtime
│   │   ├── http/           # providers HTTP y mapeo Problem Details
│   │   └── theme/          # nombres lógicos de recursos y manifiestos de temas (*.theme.ts)
│   ├── shared/             # UI y capacidades transversales específicas de CasePilot (notifications/, messages/, ...)
│   ├── features/           # slices verticales lazy-loaded y aislados entre sí
│   │   ├── auth/
│   │   └── profile/
│   ├── index.html
│   ├── main.ts
│   ├── material.scss
│   └── styles.css
├── public/themes/          # archivos instalados por la app
├── test/                   # unitarias y e2e de la SPA
└── angular.json / package.json / tsconfig*.json

pilot-ui-kit/
├── src/
│   ├── components/         # UI general sobre Material y renderer de recursos
│   ├── theme/              # contratos, tokens, registro, servicio y host DOM
│   ├── styles/             # roles Material y puente semántico Tailwind
│   └── public-api.ts
└── test/                   # comportamiento del kit
```

Cuando exista contenido, cada feature agrega `pages/`, `components/`, `state/`, `data-access/` y `models/`. `state/` orquesta interacción de UI; `data-access/` encapsula clientes/mappers y depende de modelos, no de páginas. Las reglas de negocio y autorización permanecen en backend; no se duplica el dominio de NestJS.

## Matriz de decisión: ¿Dónde va cada cosa?

| Ubicación | Qué va aquí | Qué NO va aquí | Ejemplos |
| --- | --- | --- | --- |
| **`src/app/`** | Raíz de composición: `app.component.ts`, `app.config.ts`, `app.routes.ts` y marco visual global en `src/app/shell/` (header, sidebar, nav, footer, skip link, `<router-outlet />`). | Lógica de negocio, llamadas HTTP directas, páginas de features. Ninguna otra carpeta puede importar `app/`. | `app.routes.ts`, `app/shell/app-layout/` |
| **`src/core/<capability>/`** | Singletons técnicos, providers, guards, interceptores, adaptadores externos/plataforma, configuración pública y manifiestos de tema (`core/theme/`). Sin componentes Angular (`@Component`). | Componentes UI, lógica de una sola feature, imports hacia `shared/`, `features/` o `app/`. `core/theme/` tampoco puede usar HTTP/`fetch`. | `core/auth/`, `core/http/`, `core/config/`, `core/platform/`, `core/theme/` |
| **`src/shared/<capability>/`** | UI y utilidades **específicas de CasePilot** compartidas por 2+ features o por `app/shell/`. | Componentes visuales genéricos reutilizables entre apps (van en `pilot-ui-kit`), adaptadores HTTP/Firebase/plataforma, imports hacia `features/` o `app/`. | `shared/notifications/`, `shared/messages/`, badges/formateadores de dominio |
| **`src/features/<feature>/`** | Slices verticales de producto con `<feature>.routes.ts`, `pages/`, `components/`, `state/`, `data-access/`, `models/`. Cargadas de forma lazy. | Imports hacia otra feature o hacia `app/` (incluyendo `app/shell/`). `pages/` y `components/` no importan `data-access/` directamente. | `features/auth/`, `features/profile/`, `features/cases/` |
| **`pilot-ui-kit`** *(lib)* | Design system agnóstico de producto: primitivos sobre Material, tokens semánticos, renderer de recursos y motor de temas. | Reglas de CasePilot, auth, rutas, llamadas HTTP o imports desde `apps/`. | `pilot-button`, `pilot-asset`, `PilotThemeService` |

```mermaid
flowchart TD
    Composition["app/ (composición y rutas raíz)"] --> Shell["app/shell/ (layout transversal)"]
    Composition -. "lazy routes" .-> Feature["features/&lt;feature&gt;/"]
    Shell --> Shared["shared/ (UI transversal CasePilot)"]
    Shell --> Core["core/ (infraestructura técnica y theme)"]
    Shell --> Kit["pilot-ui-kit"]
    Feature --> Page["pages/ y components/"]
    Page --> State["state/ (fachadas)"]
    State --> Data["data-access/"]
    Data --> Core
    State --> Core
    Page --> Shared
    Page --> Core
    Page --> Kit
    Shared --> Core
    Shared --> Kit
    Core --> Kit
```

## Temas y recursos

El kit publica un contrato de roles de color, nombres CSS y referencias TypeScript. La paleta base es un único conjunto de datos; los componentes solo usan referencias semánticas. El servicio aplica los roles a `document.documentElement` mediante un host inyectable, para que el overlay de Material reciba el mismo tema. Material y Tailwind traducen sus roles a esas variables; las paletas Tailwind predeterminadas se eliminan.

La aplicación registra temas y nombres de recursos en `src/core/theme/`. Una variante puede sobrescribir colores y recursos, manteniendo el fallback de recursos del tema inicial. Cambiar de tema no cambia imports ni referencias de los consumidores: un logo sigue siendo `brand.logo`, aunque su archivo pertenezca a Christmas. Los temas se cambian desde composición/servicio.

El renderer acepta imágenes, iconos SVG, GIFs/animaciones de imagen y vídeos. Las imágenes animadas declaran un recurso estático para reduced motion; los vídeos tienen controles y no autoplay. Otros formatos, como Lottie, requieren un renderer/adaptador explícito antes de usarse. No se descarga ni inserta SVG remoto como HTML y no se omite sanitización.

## Validación y límites

El gate combina compilación Angular estricta, ESLint TypeScript/templates, grafo dependency-cruiser y análisis de estructura en disco/AST/templates/estilos. La [cobertura ejecutable](../../tools/frontend-architecture/README.md) identifica cada FRT, checker y regresión. Las pruebas del kit acreditan cambios de colores/recursos y fallback; las unitarias y e2e de la SPA acreditan rutas, autenticación, perfil, viewport y accesibilidad.

Las reglas de imports no prueban permisos ni secretos, y los análisis de estilo no comprueban los colores de imágenes binarias. El gate frontend no certifica Firebase, Cloud Run, Hosting, Neon ni Cloud SQL: esas integraciones mantienen su documentación en [infraestructura](infrastructure-providers.md) y [operación DEV](../operations/dev-deployment-and-iac.md).

El [workflow de calidad frontend](../../.github/workflows/frontend-quality.yml) está definido y usa `pnpm check:web`; no despliega ni requiere credenciales de proveedores.

## Referencias verificadas el 2026-10-04

- [Soporte y versiones Angular](https://angular.dev/reference/releases) y [compatibilidad](https://angular.dev/reference/versions).
- [Guía de estilo Angular](https://angular.dev/style-guide).
- [Temas Angular Material 21](https://v21.material.angular.dev/guide/theming).
- [Tailwind con Angular](https://tailwindcss.com/docs/installation/framework-guides/angular).
