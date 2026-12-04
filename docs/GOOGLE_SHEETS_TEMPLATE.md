# Manual de Google Sheets (Para Marketing)

El archivo de Google Sheets es el "cerebro" del bot. Debe tener **exactamente 3 hojas** con los siguientes nombres (respetando mayúsculas y guiones bajos).

## Hoja 1: "Contactos"
Aquí va la base de datos de las personas a saludar.

**Columnas (fila 1), con estos nombres exactos:**

| Columna | Para qué sirve | Ejemplo |
|---|---|---|
| `ID_Interno` | Número de la fila. Es lo único que aparece en los logs (junto a las iniciales). | `12` |
| `Nombre` | Nombre. | `Juan` |
| `Apellido` | Apellido. | `Pérez` |
| `Celular_Estudiante` | Teléfono de la persona. Se usa si tiene 18 años o más. | `593991234567` |
| `Celular_Representante` | Teléfono del representante. Se usa si es **menor de 18**. | `593981234567` |
| `Fecha_Nacimiento` | Fecha de nacimiento. | `25/04/2005` |
| `Rol` | Decide qué mensaje recibe (ver hoja Configuracion). | `Estudiante`, `Profesor`, `Representante` |
| `Dia_Cumple` | Día del cumpleaños, en número. | `25` |
| `Mes_Cumple` | Mes del cumpleaños, en número. | `4` |
| `Edad_Actual` | Edad que cumple. Aparece en la tarjeta. | `21` |
| `Categoria_Edad` | Texto libre para el historial y el dashboard. | `18 a 25` |
| `Fecha_Ultimo_Envio` | **La escribe el bot.** No la toques salvo que un aviso te lo pida. | `2026-04-25 08:17:42` |
| `Activo` | `TRUE` o `FALSE`. Con `FALSE` no se le envía nada. Vacío cuenta como `TRUE`. | `TRUE` |

`Dia_Cumple`, `Mes_Cumple` y `Edad_Actual` pueden calcularse con fórmulas a partir de `Fecha_Nacimiento` (por ejemplo `=DAY(F2)`, `=MONTH(F2)` y `=DATEDIF(F2; TODAY(); "Y")`). El bot solo lee el resultado.

**Reglas para los teléfonos:**
- Deben incluir el código de país (Ej. 593 para Ecuador).
- No uses espacios, guiones ni símbolos `+`. Ej. `593991234567`.
- El bot comprueba que el número tenga WhatsApp antes de enviar. Si no lo tiene, lo anota como error en `Historial_Envios` y avisa.

**Sobre `Fecha_Ultimo_Envio`:** es el seguro contra saludos repetidos. El bot corre varias veces al día y salta a quien ya tenga la fecha de hoy en esa celda. Si la borras a mano en el día del cumpleaños, el bot volverá a enviar el saludo en la siguiente ejecución.

**Nacidos un 29 de febrero:** el bot compara día y mes exactos, así que solo recibirían saludo en años bisiestos. Si tienes alguno, pon `28` en `Dia_Cumple`.

## Hoja 2: "Configuracion"
Parámetros del sistema.

**Columnas requeridas (fila 1):**
- `Clave`
- `Valor`

**Filas:**

| Clave | Valor de ejemplo |
|---|---|
| `nombre_escuela` | `Academia Demo` |
| `mensaje_estudiante` | `Hola {{Nombre}}, ¡feliz cumpleaños número {{Edad}}! Con cariño, {escuela}.` |
| `mensaje_profesor` | `Estimado/a {{NombreCompleto}}, le deseamos un excelente cumpleaños.` |
| `mensaje_representante` | `¡Feliz cumpleaños {{Nombre}}! Que este nuevo año esté lleno de bendiciones.` |
| `mensaje_default` | `¡Feliz cumpleaños {{Nombre}}!` |
| `delay_min_seg` | `3` |
| `delay_max_seg` | `7` |

- El mensaje se elige por el `Rol` del contacto: `mensaje_` + el rol en minúsculas. Si no existe esa clave, se usa `mensaje_default`.
- Variables que el bot reemplaza: `{{Nombre}}`, `{{NombreCompleto}}`, `{{Edad}}` y `{escuela}`. Si hay cupón de regalo (ver abajo), también `{{Regalo}}`, `{{Cupon}}` y `{{Vence}}`.
- `delay_min_seg` y `delay_max_seg`: segundos de espera (al azar entre ambos) entre un mensaje y el siguiente. Si faltan, se usa 3–7.

### Tarjetas y marca (opcional)

Todas estas filas son **opcionales**. Sin ellas, el bot usa el diseño automático, el logo de `assets/marca/logo.png` y unos colores neutros (azul pizarra, ámbar y coral). Si todavía no hay logo del negocio, las tarjetas llevan el logo de ejemplo «Tu logo aquí».

| Clave | Para qué sirve | Ejemplo |
|---|---|---|
| `tarjeta_diseno` | Diseño de la tarjeta para todos. Ver la tabla de diseños. | `auto` |
| `tarjeta_diseno_<rol>` | Diseño solo para un rol. Manda sobre `tarjeta_diseno`. | `tarjeta_diseno_profesor` → `editorial` |
| `tarjeta_frase` | Frase corta que va en la tarjeta. Admite `{{Nombre}}` y `{escuela}`. Máximo ~140 caracteres. | `Gracias por ser parte de {escuela}.` |
| `tarjeta_frase_<rol>` | La frase solo para un rol. | `tarjeta_frase_estudiante` → `¡A por un año lleno de logros!` |
| `marca_nombre` | Nombre del negocio en la tarjeta. Si falta, se usa `nombre_escuela` (sin los `*` de negrita). | `Academia Demo` |
| `marca_siglas` | Siglas para el pase y el prefijo de los cupones. Si faltan, se sacan del nombre. | `DEMO` |
| `marca_color` | Color principal (formato `#RRGGBB`). Por defecto, `#3D5A80`. | `#1E3A8A` |
| `marca_color_2` | Segundo color (la edad, los detalles). Por defecto, `#F2B134`. | `#FBBF24` |
| `marca_color_3` | Color de acento (títulos pequeños, confeti). Por defecto, `#E4572E`. | `#DC2626` |
| `marca_logo` | Archivo del logo dentro de `assets/marca/` (PNG con fondo blanco o transparente). Si no existe, sale el logo de ejemplo «Tu logo aquí». `ninguno` para no poner logo (la tarjeta escribe el nombre del negocio). | `logo.png` |

**Diseños:**

| Valor | Cómo es |
|---|---|
| `auto` *(por defecto)* | Con cupón → `pase`. Sin cupón → `confeti` a los menores de 30 y `editorial` al resto. |
| `confeti` | Festivo: degradado con los colores de la marca, confeti (distinto para cada persona) y la edad como sticker. |
| `editorial` | Sobrio: papel crema, el nombre en letra de revista y la edad gigante de fondo. |
| `pase` | Un "pase de abordar" de cumpleaños: de 24 a 25 años, puerta, asiento y código. El cupón encaja como el código del pase. |
| `variado` | Uno de los tres, al azar pero fijo para cada persona y año. |
| `clasica` | Texto sobre uno de tres fondos (`assets/plantilla_1.jpg`...: globos, serpentinas o luces), con el logo arriba. |

Para ver cómo quedan antes de que salgan: `npm run test:card` (no envía nada).

### Cupón de regalo (opcional)

Si escribes `cupon_texto`, cada cumpleañero recibe un regalo con un **código único** (por ejemplo `DEMO-7K3M9Q`). El código sale en la tarjeta y en el mensaje, y queda anotado en `Historial_Envios` (columna `Cupon`) para que lo compruebes cuando lo presenten. Sin `cupon_texto` no hay cupón.

| Clave | Para qué sirve | Ejemplo |
|---|---|---|
| `cupon_texto` | Qué se regala. | `20 % de descuento en tu próxima compra` |
| `cupon_texto_<rol>` | El regalo de un rol. `no` para que ese rol no reciba cupón. | `cupon_texto_profesor` → `no` |
| `cupon_dias` | Días de validez desde el cumpleaños (1–365). Por defecto, 30. | `30` |
| `cupon_prefijo` | Inicio del código (letras y números, máximo 6). Por defecto, las siglas de la marca. | `CUMPLE` |

- En el mensaje, el cupón se añade al final. Si prefieres colocarlo tú, usa en la plantilla `{{Regalo}}`, `{{Cupon}}` (el código) y `{{Vence}}` (la fecha). Ejemplo: `Te regalamos {{Regalo}}. Código: {{Cupon}}, válido hasta el {{Vence}}.`
- El código se calcula con la clave secreta del bot: no se puede adivinar y, si el bot repite un intento, sale el mismo.
- **Antes de activarlo**, asegúrate de que el negocio puede cumplir el regalo: el bot lo promete en nombre del negocio.

## Hoja 3: "Historial_Envios"
Esta hoja se llena sola: una fila por cada saludo enviado (`EXITO`) o fallido (`ERROR`, con el motivo). No borres los encabezados.

**Columnas requeridas (fila 1):**
- `Fecha_Envio`
- `Nombre_Completo`
- `Telefono_Destino`
- `Tipo_Contacto`
- `Edad_Cumplida`
- `Rango_Edad`
- `Estado`
- `Mensaje_Error`
- `Cupon` *(opcional)*: el código del cupón de regalo. Si usas cupones y la columna no existe, el bot la añade solo la primera vez.
