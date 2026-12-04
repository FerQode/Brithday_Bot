//src/saludo.js
// El saludo a UNA persona, de principio a fin.
//
// Está separado del flujo principal y recibe por parámetro todo lo que toca el
// exterior (WhatsApp, Google Sheets, la tarjeta). Así se puede probar sin red
// lo más delicado del bot: no enviar dos veces y no perder un envío en silencio.

import { conReintentos, esDefinitivo } from './reintentos.js';
import { etiquetaContacto, ocultarTelefono, limpiarParaLog } from './privacidad.js';
import { lineaDelCupon } from './cupon.js';

export function nombreCompletoDe(person) {
    return [person.Nombre, person.Apellido]
        .map((valor) => String(valor ?? '').trim())
        .filter(Boolean)
        .join(' ');
}

/** Cómo se le llama en la tarjeta: el primer nombre ("María José" → "María"). */
export function primerNombreDe(person) {
    return String(person.Nombre ?? '').trim().split(/\s+/)[0] ?? '';
}

/** Menores de 18 → celular del representante. Adultos → su propio celular. */
export function telefonoDestino(person) {
    return person.Edad_Actual < 18 ? person.Celular_Representante : person.Celular_Estudiante;
}

const MARCA_CUPON = /\{\{Cup[oó]n\}\}/g;

/**
 * Texto del mensaje: plantilla según el Rol (clave mensaje_<rol> de la hoja
 * Configuracion), con mensaje_default como respaldo.
 *
 * Con cupón, la plantilla puede colocarlo donde quiera con {{Regalo}}, {{Cupon}}
 * y {{Vence}}. Si no lo menciona, se añade al final.
 */
export function redactarMensaje(person, config, cupon = null) {
    const clave = `mensaje_${String(person.Rol ?? '').toLowerCase()}`;
    const plantilla = String(config[clave] || config['mensaje_default'] || '¡Feliz cumpleaños {{Nombre}}!');
    const escuela = config['nombre_escuela'] || 'la institución';
    // Se reemplaza con funciones para que un "$" en un nombre no se interprete como patrón.
    const texto = plantilla
        .replace(/\{\{Nombre\}\}/g, () => String(person.Nombre ?? '').trim())
        .replace(/\{\{NombreCompleto\}\}/g, () => nombreCompletoDe(person))
        .replace(/\{\{Edad\}\}/g, () => String(person.Edad_Actual))
        .replace(/\{\{escuela\}\}/g, () => escuela)   // doble llave
        .replace(/\{escuela\}/g, () => escuela)        // llave simple
        .replace(/\{\{Regalo\}\}/g, () => cupon?.texto ?? '')
        .replace(MARCA_CUPON, () => cupon?.codigo ?? '')
        .replace(/\{\{Vence\}\}/g, () => cupon?.venceLargo ?? '');
    const mencionaCupon = new RegExp(MARCA_CUPON.source).test(plantilla);
    return cupon && !mencionaCupon ? `${texto}\n\n${lineaDelCupon(cupon)}` : texto;
}

/**
 * Envía el saludo a una persona y lo deja registrado. Nunca lanza: un contacto
 * con problemas no debe impedir saludar a los demás.
 *
 * Orden de las operaciones (anti-duplicados):
 *   1. Se RESERVA el turno escribiendo la fecha de hoy en Fecha_Ultimo_Envio.
 *      El bot corre varias veces al día; si se enviara sin poder escribir la
 *      hoja, cada ejecución repetiría el saludo. Sin reserva no hay envío.
 *   2. Se envía.
 *   3. Si el envío falla, se LIBERA la reserva para que la siguiente ejecución
 *      del día lo reintente.
 *
 * @param {object} person  Contacto (con rowRef, la fila de Google Sheets).
 * @param {object} config  Hoja Configuracion como { clave: valor }.
 * @param {object} deps
 * @param {(telefono: string, tarjeta: Buffer, texto: string) => Promise<void>} deps.enviar
 * @param {(rowRef: object) => Promise<any>} deps.marcar
 * @param {(rowRef: object, valorAnterior: string) => Promise<any>} deps.desmarcar
 * @param {(fila: object) => Promise<any>} deps.registrar  Añade una fila a Historial_Envios.
 * @param {(nombre: string, edad: number, rol: string, extra: {nombreCorto: string, cupon: object|null}) => Promise<Buffer>} deps.generarTarjeta
 * @param {(person: object, telefono: string) => object|null} [deps.crearCupon]
 *        El cupón de regalo de esa persona (src/cupon.js), o null si no hay.
 * @param {object} deps.logger
 * @param {number} [deps.esperaBaseMs=3000]  Espera entre reintentos de la hoja.
 *
 * @returns {Promise<{estado: 'enviado'|'fallido'|'dudoso', anotado: boolean}>}
 *   enviado  El mensaje salió. `anotado` dice si quedó la fila en Historial_Envios.
 *   fallido  No salió y la fila quedó libre: la siguiente ejecución lo reintenta.
 *   dudoso   No salió y no se pudo dejar la fila como estaba: puede haber quedado
 *            marcada como enviada. Hay que revisarla a mano.
 */
export async function saludar(person, config, deps) {
    const { enviar, marcar, desmarcar, registrar, generarTarjeta, crearCupon, logger, esperaBaseMs = 3000 } = deps;
    const reintentar = (fn, etiquetaOperacion, intentos = 3) =>
        conReintentos(fn, { intentos, esperaBaseMs, etiqueta: etiquetaOperacion, logger });

    const etiqueta = etiquetaContacto(person);
    const nombreCompleto = nombreCompletoDe(person);
    let telefono = '';
    let filaTocada = false;   // ¿se intentó escribir la reserva en la hoja?
    let reservado = false;    // ¿la reserva quedó escrita con seguridad?
    let valorAnterior = '';
    let cupon = null;

    try {
        // a. Destino: edad y categoría ya vienen calculadas en la hoja.
        telefono = telefonoDestino(person);
        if (!String(telefono ?? '').replace(/\D/g, '')) {
            throw new Error('El número de teléfono está vacío o no es válido.');
        }

        // b. Cupón (si el negocio regala algo), mensaje y tarjeta (con nombre
        //    COMPLETO), antes de tocar la hoja. Un problema con el cupón no
        //    deja a nadie sin saludo: sale sin cupón.
        if (crearCupon) {
            try {
                cupon = crearCupon(person, telefono) ?? null;
            } catch (errCupon) {
                logger.warn(`⚠️  No se pudo crear el cupón de ${etiqueta}; el saludo sale sin cupón. (${limpiarParaLog(errCupon.message)})`);
            }
        }
        const texto = redactarMensaje(person, config, cupon);
        const tarjeta = await generarTarjeta(nombreCompleto, person.Edad_Actual, person.Rol, {
            nombreCorto: primerNombreDe(person),
            cupon
        });

        // c. Reservar el turno.
        valorAnterior = person.rowRef.get('Fecha_Ultimo_Envio') || '';
        filaTocada = true;
        await reintentar(() => marcar(person.rowRef), 'Marcar Fecha_Ultimo_Envio');
        reservado = true;

        // d. Enviar imagen + texto por WhatsApp.
        logger.info(`✉️  Enviando a ${etiqueta} → ${ocultarTelefono(telefono)}...`);
        await enviar(telefono, tarjeta, texto);
        logger.info(`✅ Mensaje enviado a ${etiqueta}${cupon ? ', con su cupón de regalo' : ''}.`);

    } catch (err) {
        logger.error(`❌ Error con ${etiqueta}: ${limpiarParaLog(err.message)}`);

        // Dejar la fila como estaba. Se intenta también cuando falló la propia
        // reserva por un corte o un tiempo agotado: una escritura así puede haber
        // llegado a la hoja aunque aquí se vea como error. Si la hoja respondió
        // con un "no" claro (sin permiso, no existe...), no se escribió nada.
        let estado = 'fallido';
        const reservaRechazada = !reservado && esDefinitivo(err);
        if (filaTocada && !reservaRechazada) {
            try {
                await reintentar(() => desmarcar(person.rowRef, valorAnterior), 'Liberar Fecha_Ultimo_Envio');
            } catch (errLiberar) {
                estado = 'dudoso';
                logger.error(
                    `❌ No se pudo comprobar la fila de ${etiqueta}: puede haber quedado marcada como enviada ` +
                    `sin haberse enviado. Hay que revisarla a mano. (${limpiarParaLog(errLiberar.message)})`
                );
            }
        }

        // Dejar constancia del error en Historial_Envios (la hoja es privada).
        try {
            await reintentar(() => registrar({
                Nombre_Completo:  nombreCompleto,
                Telefono_Destino: telefono || 'Desconocido',
                Tipo_Contacto:    person.Rol || 'Desconocido',
                Edad_Cumplida:    person.Edad_Actual || 0,
                Rango_Edad:       person.Categoria_Edad || 'Error',
                Estado:           'ERROR',
                Mensaje_Error:    err.message
            }), 'Registrar el error en Historial_Envios', 2);
        } catch (errRegistro) {
            logger.warn(`⚠️  No se pudo registrar el error en Sheets: ${limpiarParaLog(errRegistro.message)}`);
        }
        return { estado, anotado: false };
    }

    // e. Enviado. Si ahora falla la anotación NO se libera la reserva:
    //    el mensaje ya salió y liberar provocaría un saludo repetido.
    try {
        await reintentar(() => registrar({
            Nombre_Completo:  nombreCompleto,
            Telefono_Destino: telefono,
            Tipo_Contacto:    person.Rol,
            Edad_Cumplida:    person.Edad_Actual,
            Rango_Edad:       person.Categoria_Edad,
            Estado:           'EXITO',
            Mensaje_Error:    '',
            Cupon:            cupon?.codigo ?? ''
        }), 'Escribir en Historial_Envios');
    } catch (errRegistro) {
        logger.error(
            `❌ El saludo a ${etiqueta} SÍ se envió, pero no se pudo anotar en Historial_Envios: ` +
            limpiarParaLog(errRegistro.message)
        );
        return { estado: 'enviado', anotado: false };
    }
    return { estado: 'enviado', anotado: true };
}
