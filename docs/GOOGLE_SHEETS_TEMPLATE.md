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
- Variables que el bot reemplaza: `{{Nombre}}`, `{{NombreCompleto}}`, `{{Edad}}` y `{escuela}`.
- `delay_min_seg` y `delay_max_seg`: segundos de espera (al azar entre ambos) entre un mensaje y el siguiente. Si faltan, se usa 3–7.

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
