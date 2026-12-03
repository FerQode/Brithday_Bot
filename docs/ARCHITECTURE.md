# Arquitectura del Sistema

El "Birthday Bot" sigue un enfoque **Serverless / Cron-driven**, diseñado para maximizar el uso del nivel gratuito de la nube (GitHub Actions).

## Flujo de una ejecución

1. **Disparo**: GitHub Actions lanza el workflow 5 veces al día (13:17, 15:17, 17:17, 20:17 y 23:17 UTC; en Ecuador 08:17, 10:17, 12:17, 15:17 y 18:17) en un entorno Ubuntu. También se puede lanzar a mano. Nunca corren dos a la vez (`concurrency`).
2. **Preparación**: se instalan las dependencias (`npm ci`) y se inyectan los secretos.
3. **Descifrado**: `scripts/decrypt-auth.js` restaura `auth_info/auth.enc` en `auth_info_baileys/` con la clave `AUTH_ENCRYPTION_KEY`.
4. **Ejecución** (`src/index.js`):
   1. Lee `Configuracion` y `Contactos` de Google Sheets, con reintentos y tiempo máximo por intento.
   2. `contactos.js` decide, con la fecha de Ecuador (UTC-5): quién cumple hoy y está pendiente, quién ya fue atendido, quién está inactivo y **quién cumplió ayer y se quedó sin saludo**.
   3. Si hay pendientes pero la hora está fuera de 07:00–21:00, no envía: lo hará la siguiente ejecución.
   4. Se conecta a WhatsApp si hay algo que enviar **o** si toca comprobar la sesión (cada 7 días, la víspera de un cumpleaños, tras un fallo o en una ejecución manual).
   5. Por cada persona (`saludo.js`): genera la tarjeta → **reserva** el turno en `Fecha_Ultimo_Envio` → comprueba que el número tenga WhatsApp → envía → anota en `Historial_Envios`. Si el envío falla, libera la reserva.
   6. Escribe un resumen en la página de la ejecución y termina con código 1 si algo no salió bien.
5. **Cifrado**: `scripts/encrypt-auth.js` vuelve a cifrar la sesión. Si no cambió, `auth.enc` queda idéntico.
6. **Commit**: solo si `auth_info/` cambió (sesión o `status.json`).
7. **Avisos**: si la ejecución falló, se abre un issue (`bot-alerta`) con la causa y los pasos; si terminó bien, se cierran los que hubiera abiertos.

## Módulos

| Archivo | Responsabilidad |
|---|---|
| `src/index.js` | Flujo principal, horario de envío, resumen y código de salida. |
| `src/saludo.js` | El saludo a una persona: reserva, envío, registro. Sin dependencias externas directas (se le inyectan), para poder probarlo. |
| `src/contactos.js` | Clasifica las filas de la hoja. No toca la red. |
| `src/estadoSesion.js` | `auth_info/status.json`: cuándo se verificó la sesión por última vez y cuándo toca de nuevo. |
| `src/whatsappSender.js` | Conexión con Baileys, errores con código (`SESION_CERRADA`, `VERSION_RECHAZADA`...) y envío. |
| `src/authManager.js` | Cifra y descifra la sesión. |
| `src/sheetReader.js`, `sheetWriter.js`, `configReader.js` | Google Sheets. |
| `src/cardGenerator.js` | Tarjeta con `sharp`: SVG sobre una plantilla elegida al azar. |
| `src/reintentos.js` | Reintentos con espera creciente y tiempo máximo por intento. |
| `src/horaEcuador.js` | Todas las fechas, en UTC-5, iguales en GitHub y en tu PC. |
| `src/privacidad.js` | Oculta nombres, teléfonos e identificadores en logs y avisos. |

## Garantías y cómo se consiguen

- **No repetir un saludo.** El turno se reserva en la hoja *antes* de enviar. Si no se puede escribir en la hoja, no se envía. Con varias ejecuciones al día, enviar primero y anotar después habría multiplicado los saludos cada vez que la hoja fallara.
- **No perder un saludo en silencio.** Si el envío falla, la reserva se libera y la siguiente ejecución del día lo reintenta. Lo que no llegó a salir se detecta al día siguiente (`perdidosAyer`) y genera un aviso. Si ni siquiera se pudo restaurar la fila, el caso queda como "en duda" y pide una revisión manual.
- **No descubrir tarde que la sesión murió.** WhatsApp cierra los dispositivos vinculados tras 30 días sin conexión. El bot se conecta al menos cada 7 días y la víspera de cada cumpleaños, de modo que un cierre se ve con margen para volver a vincular.
- **No depender de un único canal de aviso.** El aviso principal es un issue de GitHub (no necesita contraseñas). El correo por SMTP es un extra que puede fallar sin afectar al resto.

## Formato de `auth.enc`

```
"BBS2" | sal (16 bytes) | iv (12) | etiqueta de autenticación (16) | datos
```

- Contenido: JSON canónico `{ v: 2, archivos: { ruta: { t: texto } | { b: base64 } } }`, comprimido con deflate.
- Clave: `scrypt(AUTH_ENCRYPTION_KEY, sal)`. Cifrado: AES-256-GCM (cualquier modificación del archivo se detecta).
- Antes de escribir se compara con lo ya guardado: **si la sesión no cambió, el archivo no se toca** y no hay commit. La versión anterior cifraba con un valor aleatorio distinto cada día y subía 1,8 MB diarios aunque nada hubiera cambiado.
- El formato antiguo (`ivHex:datosHex`, AES-256-CBC) se sigue leyendo.

## Decisiones Técnicas
- **Baileys sobre Puppeteer/Wwebjs**: Baileys usa el protocolo WebSocket nativo de WhatsApp Web. No requiere instalar un navegador completo (Chromium), lo cual lo hace ligero y compatible con contenedores y GitHub Actions. Contrapartida: es una librería no oficial y WhatsApp deja de aceptar versiones antiguas, así que hay que actualizarla de vez en cuando (el bot avisa con el código `VERSION_RECHAZADA`).
- **Sharp sobre Jimp**: Sharp es un wrapper de libvips, mucho más rápido que Jimp. Las tarjetas se componen con un SVG como capa dinámica.
- **Sesión cifrada en el repo**: el repositorio es público y Baileys genera claves privadas del protocolo de WhatsApp; no pueden subirse en claro. `auth.enc` solo se puede abrir con un secreto que vive en GitHub Secrets.
- **Varias ejecuciones al día en vez de una**: GitHub no garantiza la puntualidad de `schedule`. Con una sola, en 2026 hubo ejecuciones a la 1:33 de la madrugada y días sin ejecución.
- **Looker Studio + Sheets**: elimina la necesidad de crear un front-end o una base de datos.
