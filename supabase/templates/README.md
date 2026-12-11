# Plantillas de correo (Supabase › Authentication › Emails)

Copias de las plantillas que están puestas en Supabase. Si se cambian allá, actualizar aquí.

| Archivo | Plantilla en Supabase | Asunto |
|---|---|---|
| `magic_link.html` | Magic link or OTP | Tu enlace para entrar a Hair Style |
| `confirmation.html` | Confirm sign up | Activa tu tarjeta de Hair Style |
| `recovery.html` | Reset password | Cambia tu contraseña de Hair Style |

El botón apunta a la propia app (`{{ .SiteURL }}/?token_hash=…&type=…`) y no a supabase.co,
para que el correo no parezca sospechoso. La app canjea el código en `consumeEmailLink()`
(`src/services/authService.js`).
