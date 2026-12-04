# 🎉 Birthday Bot (WhatsApp Automatizado)

Sistema automatizado de envío de tarjetas de cumpleaños por WhatsApp, con la marca del negocio y un cupón de regalo opcional, diseñado como un micro-SaaS replicable y de bajo costo (Serverless).

| Confeti | Editorial | Pase de cumpleaños |
|---|---|---|
| ![Tarjeta confeti con cupón](docs/img/tarjeta-confeti.jpg) | ![Tarjeta editorial](docs/img/tarjeta-editorial.jpg) | ![Tarjeta pase de cumpleaños con cupón](docs/img/tarjeta-pase.jpg) |

<sub>Ejemplos con nombres ficticios y el logo de ejemplo «Tu logo aquí», que se cambia por el del negocio que contrate el servicio.</sub>

## Stack Tecnológico
- **Core**: Node.js 22, ES Modules
- **WhatsApp**: `@whiskeysockets/baileys` 7 (conexión directa por WebSocket)
- **Generación de Imágenes**: `satori` (cada diseño se describe con cajas y estilos, como una página web) + `@resvg/resvg-js` (lo convierte en imagen) + `sharp` (JPEG). Las fuentes van dentro del repositorio, así que la tarjeta sale igual en tu PC y en GitHub.
- **Base de Datos**: Google Sheets API v4 (`google-spreadsheet` + JWT auth)
- **Infraestructura**: GitHub Actions (cron serverless)
- **Dashboard**: Google Looker Studio
- **Seguridad**: la sesión de WhatsApp vive en el repositorio cifrada con AES-256-GCM.

## Cómo se comporta

- **Corre 5 veces al día** (08:17, 10:17, 12:17, 15:17 y 18:17, hora de Ecuador). GitHub no garantiza la hora de un cron: puede retrasarlo horas o saltárselo. La primera ejecución que cae dentro del horario permitido (07:00–21:00) envía los saludos; las demás ven la marca en la hoja y no repiten nada.
- **No envía dos veces.** Antes de enviar reserva el turno en la columna `Fecha_Ultimo_Envio`; si el envío falla, libera la reserva y la siguiente ejecución del día lo reintenta.
- **Vigila su propia sesión.** WhatsApp cierra los dispositivos vinculados que pasan 30 días sin conectarse, así que el bot se conecta al menos una vez por semana y la víspera de cada cumpleaños, aunque no tenga nada que enviar.
- **Si algo falla, se entera alguien.** La ejecución termina en rojo y se abre un *issue* en el repositorio, asignado al dueño, con la causa y los pasos para arreglarlo. Cuando el bot se recupera, el issue se cierra solo. También detecta los cumpleaños de ayer que se quedaron sin saludo.
- **Los logs no muestran datos personales** (el repositorio es público): solo el `ID_Interno`, las iniciales y los 3 últimos dígitos del teléfono.

## 🎨 Tarjetas y cupones

- **Tres diseños propios**, no plantillas recoloreadas: *Confeti* (festivo), *Editorial* (sobrio) y *Pase de cumpleaños* (de 24 a 25 años, con puerta, asiento y código). Por defecto el bot elige según la persona: con cupón, el pase; sin cupón, confeti a los menores de 30 y editorial al resto. También se puede fijar un diseño para todos o por rol, o seguir con las plantillas clásicas.
- **Con la marca del negocio**: logo (`assets/marca/logo.png`), nombre y colores, todo desde la hoja `Configuracion`. Cambiar de cliente no exige tocar código. Mientras el negocio no ponga su logo, las tarjetas llevan uno de ejemplo («Tu logo aquí») que marca dónde irá.
- **Cupón de regalo con código único** (opcional): el dueño escribe qué regala (`cupon_texto`) y cada cumpleañero recibe un código como `DEMO-7K3M9Q` en la tarjeta y en el mensaje. El código queda anotado en `Historial_Envios` para comprobarlo cuando lo presenten, y no se puede adivinar porque se calcula con la clave secreta del bot.
- **Nombres sin sorpresas**: se ajusta el tamaño de la letra a nombres largos, se arreglan los escritos todo en mayúsculas y se quitan los emojis y los `*` de negrita de WhatsApp que la tarjeta no puede mostrar.
- **Nunca sin tarjeta**: si un diseño fallara por algo inesperado, sale la tarjeta clásica (tres fondos propios, dibujados con código: globos, serpentinas y luces, con el logo del negocio arriba).

Todas las opciones están en [docs/GOOGLE_SHEETS_TEMPLATE.md](docs/GOOGLE_SHEETS_TEMPLATE.md#tarjetas-y-marca-opcional). Para verlas antes de que salgan: `npm run test:card`.

## 🚀 Setup Rápido

1. Clona el repositorio.
2. Instala las dependencias:
   ```bash
   npm install
   ```
3. Crea un archivo `.env` en la raíz a partir de `.env.example` (ver `docs/SETUP.md`).
4. Pon el logo del negocio en `assets/marca/logo.png` (si falta, sale el de ejemplo «Tu logo aquí») y, si quieres, elige diseño, colores y cupón en la hoja `Configuracion`. Revisa el resultado con `npm run test:card`.
5. Prueba la conexión a Google Sheets:
   ```bash
   npm run test:sheet
   ```
6. Vincula WhatsApp escaneando el QR. Genera la sesión cifrada en `auth_info/`:
   ```bash
   npm run setup
   ```
7. Haz commit de la carpeta `auth_info/` y súbela. **Nunca subas tu `.env`.**
8. Configura los **GitHub Secrets** del repositorio (ver `docs/SETUP.md`).

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run setup` | Vincula WhatsApp con un QR y guarda la sesión cifrada en `auth_info/`. El QR también se guarda como imagen, para escanearlo desde otra pantalla. |
| `npm run setup -- --codigo` | Lo mismo, con un código de 8 caracteres que se escribe en el teléfono. Usa el número de la sesión anterior; para otro: `--codigo=5939XXXXXXXX`. Si el teléfono lo rechaza, usa el QR. |
| `npm run simulacro` | Lee la hoja y dice qué haría hoy, sin conectarse a WhatsApp ni escribir nada. |
| `npm run simulacro -- --fecha=2027-04-28` | Lo mismo, fingiendo que hoy es otra fecha. Admite hora: `"--fecha=2027-04-28 06:30"`. |
| `npm run test:send` | Envía una tarjeta de prueba a tu propio WhatsApp (o a otro número: `npm run test:send -- 593991234567`). Úsalo tras `npm run setup`, antes de subir `auth_info/`. |
| `npm run test:sheet` | Comprueba el acceso a Google Sheets. |
| `npm run test:card` | Genera en `output_tests/` los tres diseños (con y sin cupón) y la clásica con la marca de tu hoja, y la tarjeta real de quien cumpla hoy. No envía nada. Sin leer la hoja: `npm run test:card -- --sin-hoja`. |
| `npm test` | Pruebas automáticas (no usan la red). |
| `node scripts/crear-plantillas.js` | Vuelve a dibujar los fondos de la tarjeta clásica y el logo de ejemplo. Solo hace falta si se cambian esos dibujos. |
| `npm start` | Ejecución real. Es lo que corre GitHub Actions; en tu PC usa mejor el simulacro. |

## 📚 Documentación
- [Guía de Configuración Completa](docs/SETUP.md)
- [Arquitectura del Sistema](docs/ARCHITECTURE.md)
- [Plantilla de Google Sheets (Marketing)](docs/GOOGLE_SHEETS_TEMPLATE.md)
- [Configuración del Dashboard Looker Studio](docs/DASHBOARD.md)
- [Solución de Problemas](docs/TROUBLESHOOTING.md)
- [Roadmap de Mejoras](docs/ROADMAP.md)

## Créditos

Las tarjetas usan las fuentes Poppins, Fraunces, Dancing Script y Space Mono, con licencia [SIL Open Font License](assets/fuentes/) (los textos de la licencia están en `assets/fuentes/OFL-*.txt`).
