# Troubleshooting (Solución de Problemas)

Cuando algo falla, el bot termina la ejecución en rojo y abre un **issue** en el repositorio (etiqueta `bot-alerta`) con la causa y los pasos. Este documento amplía cada caso.

Para ver qué haría el bot sin enviar nada: `npm run simulacro` (o `npm run simulacro -- --fecha=AAAA-MM-DD`).

---

## 1. "WhatsApp cerró la sesión del bot" (401)

- **Qué significa**: WhatsApp desvinculó el dispositivo del bot. No puede enviar nada hasta que se vuelva a vincular.
- **Causas habituales**:
  - El dispositivo vinculado pasó **30 días sin conectarse**. (Le pasó a este bot en 2026: solo se conectaba los días con cumpleaños y estuvo 165 días sin ninguno. Ahora se conecta al menos una vez por semana.)
  - El teléfono principal estuvo más de 14 días sin abrir WhatsApp.
  - Alguien cerró la sesión desde el teléfono (*Dispositivos vinculados → Cerrar sesión*).
  - Se usó la misma sesión desde dos sitios a la vez (por ejemplo, `npm start` en tu PC mientras GitHub también la usa).
- **Solución** (2 minutos, en tu PC):
  1. `git pull`
  2. `npm install`
  3. `npm run setup` y escanea el QR (*WhatsApp → Dispositivos vinculados → Vincular un dispositivo*). Si no estás frente al PC, el QR también se guarda como imagen (la ruta sale en pantalla) para verlo en otra pantalla. `npm run setup -- --codigo` da un código para escribir en el teléfono, pero si el teléfono responde *"No se pudo vincular el dispositivo"*, vuelve al QR.
  4. Opcional: `npm run test:send` (te envía una tarjeta de prueba a tu propio WhatsApp).
  5. `git add auth_info` → `git commit -m "Nueva sesión de WhatsApp"` → `git push`

## 2. "WhatsApp no acepta la versión de protocolo" (405)

- **Qué significa**: la librería Baileys quedó demasiado antigua para WhatsApp.
- **Solución**: `npm install @whiskeysockets/baileys@latest`, luego `npm test`, `npm run setup` y sube los cambios (incluido `package-lock.json`).

## 3. "No se logró conectar a WhatsApp"

- Suele ser un problema de red pasajero: la siguiente ejecución del día lo reintenta sola.
- Si el aviso sigue abierto al día siguiente, crea una sesión nueva con `npm run setup`.

## 4. "No se pudo leer o escribir en Google Sheets"

El bot reintenta varias veces antes de rendirse. Si aun así falla, revisa:
- que la hoja siga **compartida con la cuenta de servicio con rol Editor**;
- que existan las pestañas `Contactos`, `Configuracion` e `Historial_Envios`, con esos nombres exactos;
- los secretos `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY` y `GOOGLE_SHEET_ID`. En `GOOGLE_PRIVATE_KEY` deben ir los `\n` literales, tal cual vienen en el JSON.

## 5. "Ayer hubo cumpleaños sin saludo"

- **Qué significa**: alguien cumplió ayer y no tiene la fecha de ayer en `Fecha_Ultimo_Envio`. El bot ya no puede arreglarlo solo.
- **Qué hacer**: felicítalo a mano. Después revisa los avisos anteriores para ver por qué no salió (sesión cerrada, hoja inaccesible, número incorrecto...).

## 6. "N saludo(s) de hoy terminaron con error"

- El detalle de cada uno está en la hoja `Historial_Envios`, columnas `Estado` y `Mensaje_Error`.
- **"WhatsApp no reconoce este número"**: el teléfono de la hoja no tiene WhatsApp. Debe llevar código de país y solo dígitos (`593991234567`). Corrígelo: la siguiente ejecución del día lo reintenta.
- **"El número de teléfono está vacío"**: falta `Celular_Estudiante` (adultos) o `Celular_Representante` (menores de 18).

## 7. "Revisa un saludo a mano" (etiqueta `revision-manual`)

- **Qué significa**: el bot no pudo dejar en la hoja el estado real de un saludo (la hoja falló justo en ese momento). La fila puede haber quedado marcada como enviada sin que el mensaje saliera.
- **Qué hacer**: busca al contacto por su `ID_Interno` en `Contactos`.
  - Si `Fecha_Ultimo_Envio` tiene la fecha de hoy y la persona **no** recibió el saludo, borra esa celda: el bot lo enviará en la siguiente ejecución.
  - Si la celda está vacía o tiene una fecha anterior, no hagas nada.
- Este aviso no se cierra solo: ciérralo tú cuando lo revises.

## 8. Hay un cumpleaños hoy y todavía no se ha enviado

- El bot solo envía entre las **07:00 y las 21:00** (hora de Ecuador). Fuera de ese horario lo deja para la siguiente ejecución.
- GitHub puede retrasar las ejecuciones programadas. Por eso hay cinco al día; puedes lanzar una a mano en **Actions → Birthday Bot → Run workflow**.

## 9. El workflow dejó de ejecutarse

- GitHub **desactiva los workflows programados de un repositorio público tras 60 días sin actividad**. El bot guarda su verificación semanal en el repo, lo que cuenta como actividad; pero si la sesión estuvo caída dos meses, puede haberse desactivado.
- **Solución**: pestaña **Actions** → selecciona el workflow → **Enable workflow**.

## 10. No me llegan los avisos

- El aviso principal es el **issue de GitHub**: revisa en *github.com → Settings → Notifications* que recibes correo cuando te asignan un issue.
- El correo adicional (paso opcional del workflow) necesita los secretos `EMAIL_USER` y `EMAIL_APP_PASSWORD`. Gmail exige una **contraseña de aplicación** vigente (Cuenta de Google → Seguridad → Verificación en dos pasos → Contraseñas de aplicaciones). Si Gmail responde `535 Username and Password not accepted`, genera una nueva y actualiza el secreto.

## 11. Tarjetas mal generadas

- **Síntoma**: en el log aparece `No se pudo dibujar el diseño "..." ... Se usa la tarjeta clásica`.
  - El saludo salió igual, con la tarjeta clásica. Revisa que existan `assets/fuentes/` y `assets/marca/` (no deben estar en `.gitignore`) y prueba con `npm run test:card`.
- **Síntoma**: `Falta el logo del negocio (assets/marca/logo.png). Va el logo de ejemplo "Tu logo aquí"`.
  - Todavía no se puso el logo del negocio. Cópialo a `assets/marca/logo.png` y súbelo al repositorio. Si el negocio no quiere logo, escribe `marca_logo` = `ninguno` en la hoja: la tarjeta lleva su nombre.
- **Síntoma**: `No encuentro el logo "..." en assets/marca/`.
  - El valor de `marca_logo` en la hoja no coincide con un archivo de `assets/marca/` (revisa mayúsculas y la extensión). Mientras tanto sale el logo de ejemplo.
- **Síntoma**: `tarjeta_diseno "..." no existe`.
  - Valores válidos: `auto`, `confeti`, `editorial`, `pase`, `variado`, `clasica`. Mientras tanto se usa `auto`.
- **Síntoma**: `No se encontró ninguna plantilla en assets/`.
  - Solo afecta a las tarjetas clásicas: debe existir al menos `assets/plantilla_1.jpg`, `plantilla_2.jpg`, `plantilla_3.jpg` o `plantilla.jpg`.
- **Síntoma**: `No se pudo crear el cupón ... el saludo sale sin cupón`.
  - Falta la clave secreta (`AUTH_ENCRYPTION_KEY` en GitHub Secrets). El saludo se envió, sin cupón.

## 12. Baneo de la cuenta de WhatsApp

- **Prevención**:
  - Entre mensaje y mensaje hay una espera aleatoria (`delay_min_seg` y `delay_max_seg` en la hoja `Configuracion`; por defecto 3–7 s).
  - No envíes más de 20 mensajes al día desde números nuevos.
  - Procura que quienes reciben el saludo tengan guardado el número que lo envía (evita reportes de spam).
