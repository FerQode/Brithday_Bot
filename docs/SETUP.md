# Guía de Configuración (SETUP)

Sigue estos pasos para poner a funcionar el Birthday Bot desde cero con presupuesto $0.

---

## Paso 1: Google Cloud Console — Crear Service Account

El bot necesita acceder a Google Sheets. Para eso creamos una Cuenta de Servicio (Service Account), que es como un "usuario robot" con sus propias credenciales.

1. Ve a [Google Cloud Console](https://console.cloud.google.com/) e inicia sesión.
2. Crea un **proyecto nuevo** (menú superior → "Seleccionar proyecto" → "Nuevo proyecto"). Nombre sugerido: `birthday-bot`.
3. Con el proyecto seleccionado, ve a la barra de búsqueda superior y busca **"Google Sheets API"**.
4. Haz clic en el resultado y luego en **"Habilitar"**.
5. En el menú lateral izquierdo, ve a **IAM y Administración → Cuentas de Servicio**.
6. Haz clic en **"+ Crear cuenta de servicio"**.
   - Nombre: `birthday-bot-reader` (o el que prefieras)
   - Haz clic en "Crear y continuar" → Omite los pasos opcionales → "Listo".
7. En la lista de cuentas de servicio, haz clic en la que acabas de crear.
8. Ve a la pestaña **"Claves"** → **"Agregar clave"** → **"Crear clave nueva"** → Formato **JSON**.
9. Se descargará automáticamente un archivo `.json`. **Guárdalo en un lugar seguro** — es tu única copia.

### Extraer las credenciales del JSON

Abre el archivo JSON descargado con un editor de texto. Necesitas dos campos:

```json
{
  "client_email": "birthday-bot-reader@tu-proyecto.iam.gserviceaccount.com",
  "private_key": "-----BEGIN PRIVATE KEY-----\nMIIEvgIB...RESTO DE LA LLAVE...\n-----END PRIVATE KEY-----\n"
}
```

- `client_email` → va en `GOOGLE_SERVICE_ACCOUNT_EMAIL` en tu `.env`
- `private_key` → va en `GOOGLE_PRIVATE_KEY` en tu `.env`

> ⚠️ **Importante con `private_key`**: Cópiala tal cual aparece en el JSON, **incluyendo los `\n` literales** y las comillas. No la pegues con saltos de línea reales o el bot fallará con error de autenticación.

---

## Paso 2: Preparar el Google Sheet

1. Crea una nueva Hoja de Cálculo en [Google Sheets](https://sheets.google.com).
2. Copia el **ID** desde la URL:
   ```
   https://docs.google.com/spreadsheets/d/ESTE_ES_EL_ID/edit
   ```
3. Haz clic en **"Compartir"** (arriba a la derecha) → pega el `client_email` del paso anterior → rol **"Editor"** → Enviar.
4. Crea las 3 hojas según la plantilla en [GOOGLE_SHEETS_TEMPLATE.md](GOOGLE_SHEETS_TEMPLATE.md).

---

## Paso 3: Archivo `.env` (entorno local)

Copia el archivo `.env.example` y renómbralo a `.env`:

```bash
# Windows PowerShell
copy .env.example .env
```

Luego edítalo con tus valores reales. Ver `.env.example` para ver qué va en cada campo.

---

## Paso 4: Tarjetas (logo, diseño y cupón)

Las tarjetas se dibujan solas con la marca del negocio. Solo hace falta el logo:

```
assets/marca/logo.png
```

Un PNG con fondo blanco o transparente; el blanco se vuelve transparente solo. Mientras no esté, las tarjetas llevan el logo de ejemplo «Tu logo aquí» (`assets/marca/tu-logo-aqui.png`) y el simulacro lo avisa: **ponlo antes de que el bot salude a clientes reales**. El diseño, la frase, los colores y el cupón de regalo se eligen en la hoja `Configuracion` (todo opcional, ver [GOOGLE_SHEETS_TEMPLATE.md](GOOGLE_SHEETS_TEMPLATE.md#tarjetas-y-marca-opcional)).

> Usa solo el logo del negocio que contrata el servicio, con su permiso. El repositorio no trae logos de terceros.

Para ver cómo quedan, sin enviar nada:

```bash
npm run test:card
```

Las imágenes salen en `output_tests/<fecha_hora>/`.

**Tarjetas clásicas** (opcional): pon `tarjeta_diseno` = `clasica` en la hoja. Vienen tres fondos propios (globos, serpentinas y luces, dibujados con `scripts/crear-plantillas.js`); el bot elige uno al azar, escribe el saludo en el centro y pone el logo arriba sobre una placa blanca. Si prefieres tus propias imágenes, reemplaza `assets/plantilla_1.jpg`, `plantilla_2.jpg`, `plantilla_3.jpg` (1080 × 1080 px, oscuras en el centro para que se lea el texto blanco y sin nada arriba al centro, donde va el logo). También se usan como respaldo si un diseño nuevo fallara.

---

## Paso 5: Prueba la conexión a Google Sheets

```bash
npm run test:sheet
```

Deberías ver un mensaje de éxito indicando cuántas filas se leyeron. Con `npm run simulacro` verás además qué haría el bot hoy, sin enviar nada.

---

## Paso 6: Autenticación de WhatsApp (QR)

Ejecuta el script de setup:

```bash
npm run setup
```

1. Aparecerá un código QR en la terminal. También se guarda como imagen (la ruta sale en pantalla): puedes abrirla o enviarla a otra pantalla si no estás frente al PC.
2. En tu celular, abre WhatsApp → **Configuración → Dispositivos vinculados → Vincular un dispositivo**.
3. Escanea el QR. Cada QR dura 1 minuto y se renueva solo (la imagen también); tienes 10 minutos.

Otra opción, sin escanear nada, es vincular con un código. **Ojo:** el 2026-12-03 el teléfono rechazó todos los códigos con *"No se pudo vincular el dispositivo"* (número correcto y versión de WhatsApp Web vigente), y el QR funcionó a la primera. Si te pasa, usa el QR.

```bash
npm run setup -- --codigo=5939XXXXXXXX
```

Aparece un código de 8 caracteres, que no cambia durante 30 minutos (puedes pasárselo por chat a quien tenga el teléfono). En el teléfono: **Dispositivos vinculados → Vincular un dispositivo → "Vincular con el número de teléfono"** y lo escribes. Si ya hubo una sesión antes, basta con `npm run setup -- --codigo`: usa el mismo número.
4. Una vez conectado, se generan `auth_info/auth.enc` (la sesión, cifrada) y `auth_info/status.json` (la fecha de la última verificación).

Opcional, pero recomendable: envíate una tarjeta de prueba para comprobar la sesión de punta a punta. Sin número la recibes en tu propio WhatsApp; para otro destino, `npm run test:send -- 5939XXXXXXXX`.

```bash
npm run test:send
```

> ⚠️ **Una sesión, un solo sitio.** Después de subir `auth_info/`, la sesión que vale es la que usa GitHub. No ejecutes `npm start` en tu PC: las dos copias dejarían de coincidir. Para probar en local usa `npm run simulacro`.
>
> Si algún día WhatsApp cierra la sesión, el bot te avisará con un issue: repite este paso y vuelve a subir `auth_info/`.

---

## Paso 7: Subir a GitHub

### ✅ SÍ debes subir al repositorio:
- `auth_info/` — `auth.enc` (sesión **cifrada**) y `status.json` (sin datos personales)
- `src/` — Todo el código fuente
- `scripts/` — Scripts de utilidad
- `test/` — Pruebas automáticas
- `assets/` — Logo (`marca/`), fuentes de las tarjetas (`fuentes/`) y plantillas clásicas
- `.github/workflows/birthday-bot.yml` — Workflow de automatización
- `package.json` y `package-lock.json`
- `docs/` — Documentación
- `README.md`

### ❌ NUNCA subas estos archivos:
- `auth_info_baileys/` — Credenciales de WhatsApp en **TEXTO PLANO** (agregado en `.gitignore`)
- `.env` — Contiene tus claves secretas (agregado en `.gitignore`)
- `node_modules/` — Dependencias instalables con `npm install`

---

## Paso 8: Configurar GitHub Secrets

Ve a tu repositorio en GitHub → **Settings → Secrets and variables → Actions → New repository secret**.

Añade los siguientes secretos con exactamente estos nombres:

| Nombre del Secret | Valor |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | El `client_email` del JSON |
| `GOOGLE_PRIVATE_KEY` | La `private_key` completa del JSON |
| `GOOGLE_SHEET_ID` | El ID de tu Google Sheet |
| `AUTH_ENCRYPTION_KEY` | La misma clave que usaste en tu `.env` local |
| `EMAIL_USER` *(opcional)* | Tu dirección de Gmail, para recibir además un correo cuando el bot falle |
| `EMAIL_APP_PASSWORD` *(opcional)* | Una **contraseña de aplicación** de Gmail (no tu contraseña normal) |

Los dos últimos son un extra: el aviso principal es un issue de GitHub y no necesita ninguna contraseña.

---

## Paso 9: Permisos y avisos

- **Permisos**: el workflow ya declara los que necesita (`contents: write` para guardar la sesión e `issues: write` para los avisos). No hay que cambiar nada en *Settings → Actions*.
- **Issues**: deben estar activados en el repositorio (*Settings → General → Features → Issues*), porque así avisa el bot.
- **Notificaciones**: comprueba en *github.com → Settings → Notifications* que recibes correo cuando te asignan un issue.

---

## ✅ Todo listo

El bot se ejecuta solo **5 veces al día** (08:17, 10:17, 12:17, 15:17 y 18:17, hora de Ecuador; GitHub puede retrasarlas). La primera que cae entre las 07:00 y las 21:00 envía los saludos del día; las demás no repiten nada.

- Para lanzarlo a mano: **Actions → 🎂 Birthday Bot — Envío Diario → Run workflow**. Una ejecución manual siempre comprueba la sesión de WhatsApp. Marca la casilla *simulacro* si solo quieres ver qué haría.
- Cada ejecución deja un resumen en su página (contactos revisados, saludos enviados, estado de la sesión).
- Si algo falla, recibirás un issue con la causa y los pasos. Ver [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

### Ajustes opcionales (en el workflow)

| Variable | Por defecto | Qué controla |
|---|---|---|
| `HORA_ENVIO_DESDE` | `7` | Primera hora (Ecuador) a la que se puede enviar. |
| `HORA_ENVIO_HASTA` | `21` | Hora a partir de la cual ya no se envía. |
| `VERIFICAR_SESION_CADA_DIAS` | `7` | Cada cuántos días se comprueba la sesión aunque no haya cumpleaños. No lo subas de 20: WhatsApp cierra la sesión a los 30 días sin conexión. |
