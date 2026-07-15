# Política de Seguridad

Esta app maneja datos de una comunidad real (mensajería, autenticación por OTP, media de usuarios). Nos tomamos en serio cualquier vulnerabilidad.

## Reportar una vulnerabilidad

**No abras un issue público** para vulnerabilidades de seguridad (fugas de datos, bypass de autenticación/autorización, RLS mal configurada, inyección, exposición de secretos, etc.).

En su lugar, reportala en privado:

- Usá [GitHub Security Advisories](../../security/advisories/new) del repo, o
- Escribí al mail de contacto del proyecto (pedilo en el canal de la comunidad si no lo tenés).

Incluí, si es posible:

- Descripción del problema y su impacto.
- Pasos para reproducirlo.
- Versión/commit afectado.

## Qué esperar

- Confirmación de recepción a la brevedad.
- Coordinación de un fix antes de cualquier divulgación pública.
- Crédito en el changelog/release si así lo preferís, una vez resuelto.

## Alcance

Aplica a este repositorio (app móvil, edge functions y migraciones de Supabase). No incluye infraestructura de terceros (Supabase Cloud, Expo) — reportá esos casos directamente a esos proveedores.
