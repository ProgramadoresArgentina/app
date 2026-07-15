# Contribuir a Programadores Argentina

Gracias por querer sumar código a la app de la comunidad. Esta guía explica el flujo para que tu contribución llegue a `main` sin fricción.

## Antes de arrancar

1. Sumate al canal/grupo de la comunidad donde se coordina el desarrollo (preguntá si no tenés el link).
2. Revisá los [issues abiertos](../../issues) — si vas a encarar algo grande, abrí un issue o comentá en uno existente antes de ponerte a codear, para evitar laburo duplicado o PRs que no encajan con la dirección del proyecto.
3. Leé el [Código de Conducta](CODE_OF_CONDUCT.md). Se aplica a issues, PRs y cualquier canal de la comunidad.

## Cómo se contribuye

Este proyecto usa **fork + Pull Request** para la comunidad en general. Un grupo chico de maintainers de confianza puede tener acceso de escritura directo al repo, pero **nadie mergea directo a `main`**: todo pasa por PR, revisión y CI en verde, sin excepciones.

### 1. Fork y clonado

```bash
git clone https://github.com/<tu-usuario>/app.git
cd app
git remote add upstream https://github.com/ProgramadoresArgentina/app.git
```

### 2. Setup del proyecto

Instrucciones completas de entorno (Supabase, migraciones, variables) en el [`README.md`](README.md).

```bash
cd app
npm install --legacy-peer-deps
npx expo start
```

> Nota: hay un conflicto de peer-dependencies conocido entre `react-native` y `@types/react` — usá siempre `--legacy-peer-deps` al instalar.

### 3. Creá tu rama

Ramas desde `main` actualizado, con prefijo según el tipo de cambio:

| Prefijo | Uso |
|---|---|
| `feat/` | Funcionalidad nueva |
| `fix/` | Corrección de bug |
| `chore/` | Mantenimiento, dependencias, config |
| `docs/` | Solo documentación |
| `refactor/` | Cambios internos sin alterar comportamiento |

```bash
git checkout -b feat/nombre-descriptivo
```

### 4. Commits

Mensajes claros y en imperativo, describiendo el *por qué* cuando no sea obvio. No hace falta un formato estricto tipo Conventional Commits, pero sí que cada commit tenga sentido leído aislado (evitá `fix`, `wip`, `asdf`).

### 5. Antes de abrir el PR

```bash
cd app
npx tsc --noEmit   # typecheck, obligatorio en CI
```

Probá el flujo que tocaste en la app (Expo Go o simulador). Los cambios de UI/UX necesitan haber sido ejercitados a mano, no solo compilar.

### 6. Abrí el Pull Request

- Contra la rama `main` de `ProgramadoresArgentina/app`.
- Completá la plantilla del PR (qué cambia, por qué, cómo lo probaste).
- Un PR chico y enfocado en una sola cosa se revisa más rápido que uno gigante que mezcla temas.

### 7. Revisión y merge

Para que un PR se mergee necesita:

- ✅ Al menos **1 aprobación** de un maintainer.
- ✅ CI en verde (typecheck).

Un maintainer hace el merge una vez cumplidas las condiciones. Si te piden cambios, empujá commits nuevos a la misma rama — no hace falta cerrar y reabrir el PR.

## Reglas de estilo del código

- TypeScript en todo el código nuevo.
- Seguí los patrones ya existentes en el archivo/carpeta que estés tocando (theming, estructura de componentes, manejo de estado) antes de introducir uno nuevo.
- Nunca hardcodear colores: usar la paleta de `src/theme`.
- No subas secretos, tokens ni `.env` — usá `.env.example` como referencia.
- Si tu cambio toca la base de datos, agregá una migración nueva en `supabase/migrations/` (nunca edites una migración ya aplicada/mergeada).

## Reportar bugs o proponer features

Usá los templates de [Issues](../../issues/new/choose). Cuanto más contexto (pasos para reproducir, screenshots, versión de la app), más rápido se puede actuar.

## Seguridad

Si encontrás una vulnerabilidad, **no abras un issue público** — seguí el proceso de [`SECURITY.md`](SECURITY.md).

## Dudas

Si algo de este flujo no está claro, abrí un issue con la etiqueta `pregunta` o consultá en el canal de la comunidad.
