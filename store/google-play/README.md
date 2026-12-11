# Google Play — IT Argentina

Todo lo necesario para publicar la app en Google Play. El checklist sale del
skill [`gplay-submission-checks`](https://github.com/tamtom/gplay-cli-skills/tree/main/skills/gplay-submission-checks)
(tamtom/gplay-cli-skills) y de las políticas de Google Play.

```
store/google-play/
├── listing/es-419/       títulos y descripciones (formato fastlane / gplay)
├── graphics/             ícono 512, feature graphic 1024×500
├── screenshots/phone/    8 capturas 1080×1920 (9:16)
└── mock/                 HTML de las capturas (regenerar con render.mjs)
```

## 1. Build y subida

| Paso | Comando / dónde |
|---|---|
| Build de producción (AAB firmado por EAS) | `cd app && eas build -p android --profile production` |
| Primera subida | **Manual** en Play Console → Pruebas internas → Crear versión → subir el `.aab` (la API de Google no permite la primera subida). |
| Siguientes subidas | `eas submit -p android --profile production` (va a la pista *internal* como borrador; necesita una service account JSON con permiso de Release Manager → `serviceAccountKeyPath` en `eas.json`). |

- `versionCode` lo maneja EAS (`appVersionSource: remote` + `autoIncrement`): siempre sube.
- Firma: dejar activado **Play App Signing** (Google guarda la clave de firma; EAS firma con la clave de subida).
- Cuentas personales nuevas: Google exige una **prueba cerrada con al menos 12 testers durante 14 días** antes de poder pasar a producción. Arrancá la prueba cerrada apenas esté el primer build.

## 2. Ficha de Play Store

| Campo | Valor | Límite |
|---|---|---|
| Nombre | `listing/es-419/title.txt` — IT Argentina: Comunidad IT | 30 |
| Descripción breve | `listing/es-419/short_description.txt` | 80 |
| Descripción completa | `listing/es-419/full_description.txt` | 4000 |
| Ícono | `graphics/icon-512.png` (512×512, PNG 32 bits) | ≤ 1 MB |
| Gráfico de funciones | `graphics/feature-graphic.png` (1024×500, sin transparencia) | ≤ 15 MB |
| Capturas de teléfono | `screenshots/phone/*.png` (8, 1080×1920) | 2 a 8 |
| Categoría | Social | |
| Email de contacto | programadoresargentina@gmail.com | |
| Sitio web | https://programadoresargentina.com | |
| Política de privacidad | https://programadoresargentina.com/privacidad | |

Reglas de metadatos de Google: el nombre, el ícono y las capturas no pueden
prometer rankings ("#1", "la mejor"), precios ni premios; nada de emojis ni
mayúsculas excesivas en el nombre; las capturas tienen que mostrar la app real.

## 3. Contenido de la app (Play Console → Política → Contenido de la app)

### Política de privacidad
https://programadoresargentina.com/privacidad

### Acceso a la app
La app requiere iniciar sesión con Google. Para la revisión, cargar en
"Acceso a la app" una cuenta de Google de prueba (usuario y contraseña) que
ya tenga perfil, o indicar que cualquier cuenta de Google puede ingresar.

### Anuncios
No contiene anuncios.

### Clasificación de contenido (cuestionario IARC)
- Categoría: *Redes sociales / comunicación*.
- Interacción entre usuarios: **sí** (chats, muro, comentarios).
- Compartir ubicación: no. Compras digitales: no.
- Violencia, sexo, drogas, apuestas: no.
- Resultado esperado: Adolescentes / PEGI 12 por la interacción entre usuarios.

### Público objetivo
**18 años o más** (así no aplica la política de Familias). No marcar que la
app atrae a niños.

### Eliminación de datos y cuenta
- En la app: Perfil → Info → **Eliminar cuenta** (borrado inmediato).
- Link público: https://programadoresargentina.com/eliminar-cuenta

### Contenido generado por usuarios (requisitos que ya cumple)
- Términos con reglas y tolerancia cero: https://programadoresargentina.com/terminos-app (se aceptan en el login).
- Reportar usuarios, mensajes y posts del muro.
- Bloquear usuarios.
- Cola de moderación para admins.

### Seguridad de los datos (formulario)

¿Recopila o comparte datos? **Recopila, no comparte** (los proveedores que
procesan datos por nosotros —Supabase, Google, Expo— no cuentan como
"compartir"). ¿Cifrado en tránsito? **Sí**. ¿Se pueden eliminar? **Sí**.

| Tipo de dato | Recopilado | Obligatorio | Para qué |
|---|---|---|---|
| Nombre | Sí | Sí | Funcionalidad de la app, gestión de la cuenta |
| Dirección de email | Sí | Sí | Gestión de la cuenta |
| IDs de usuario | Sí | Sí | Funcionalidad, gestión de la cuenta |
| Fotos y videos | Sí | No | Funcionalidad (perfil, chats, muro) |
| Grabaciones de voz | Sí | No | Funcionalidad (notas de voz) |
| Archivos y documentos | Sí | No | Funcionalidad (adjuntos en chats) |
| Mensajes en la app | Sí | No | Funcionalidad |
| Otro contenido generado por el usuario | Sí | No | Funcionalidad (posts, comentarios, eventos) |
| Interacciones en la app | Sí | No | Funcionalidad (seguidos, me gusta, eventos guardados) |
| IDs de dispositivo u otros | Sí | No | Notificaciones push |

No se recopilan: ubicación, contactos, datos financieros, salud, historial
web, ID de publicidad.

### Permisos
- `RECORD_AUDIO`: notas de voz (pedido al grabar).
- `CAMERA`: sacar fotos para compartir (lo agrega `expo-image-picker`).
- `POST_NOTIFICATIONS`: notificaciones de mensajes, menciones y eventos.
- **Sin** `READ_MEDIA_IMAGES` / `READ_MEDIA_VIDEO`: la galería usa el selector
  de fotos del sistema (política de permisos de fotos y videos de Google).
  Están bloqueados en `app.json` (`blockedPermissions`) junto con almacenamiento
  y ubicación.

### Nivel de API objetivo
Expo SDK 58 compila con el `targetSdkVersion` que pide Google este año. Si
Play Console rechaza el AAB por nivel de API, agregar `expo-build-properties`
con `android.targetSdkVersion`.

## 4. Antes de cada versión (checklist del skill)

- [ ] El `versionCode` es mayor al de todas las pistas (EAS lo incrementa).
- [ ] Nombre ≤ 30, descripción breve ≤ 80, completa ≤ 4000, UTF-8.
- [ ] 2 a 8 capturas de teléfono, PNG/JPEG, lado corto ≥ 320 px.
- [ ] Notas de la versión en el idioma por defecto (es-419).
- [ ] Formulario de Seguridad de los datos completo y coherente con la política de privacidad.
- [ ] Clasificación de contenido respondida.
- [ ] Permisos sensibles justificados o eliminados.
- [ ] Revisar el **informe previo al lanzamiento** (crashes, accesibilidad, rendimiento) que Google genera tras la subida.

Opcional: con [gplay CLI](https://github.com/tamtom/gplay-cli-skills) se puede
validar antes de subir: `gplay preflight --file app.aab` y
`gplay validate listing --dir store/google-play/listing`.
