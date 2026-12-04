//src/cupon.js
// Cupón de cumpleaños: un regalo del negocio (lo escribe el dueño en la hoja
// Configuracion) con un código único por persona y año. El código queda anotado
// en Historial_Envios para comprobarlo cuando la persona lo presente.
//
// El código se calcula con una clave secreta: no se puede adivinar leyendo el
// repositorio (que es público) y, si el bot repite el intento, sale el mismo.
import { createHmac } from 'crypto';

// Sin 0/O, 1/I/L ni U: así nadie los confunde al leerlos o dictarlos.
const ALFABETO = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const LARGO_CODIGO = 6;
const APAGADO = /^(no|ninguno|ninguna|-|0)$/i;
const DIAS_POR_DEFECTO = 30;

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
    'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const limpio = (valor) => String(valor ?? '').trim();
const claveDeRol = (rol) => limpio(rol).toLowerCase();

/** Qué se regala (cupon_texto_<rol> o cupon_texto). Vacío = sin cupón. */
export function textoDelCupon(config = {}, rol) {
    const porRol = limpio(config[`cupon_texto_${claveDeRol(rol)}`]);
    const texto = porRol || limpio(config.cupon_texto);
    return !texto || APAGADO.test(texto) ? '' : texto;
}

export function diasDeValidez(valor) {
    const dias = Number.parseInt(limpio(valor), 10);
    return Number.isFinite(dias) && dias >= 1 ? Math.min(dias, 365) : DIAS_POR_DEFECTO;
}

/** Prefijo del código: letras y números, en mayúsculas, como mucho 6. */
export function prefijoCupon(valor, respaldo = 'CUMPLE') {
    const prefijo = limpio(valor).normalize('NFD').replace(/[̀-ͯ]/g, '')
        .toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    return prefijo || respaldo;
}

/** PREFIJO-XXXXXX, siempre el mismo para la misma clave y el mismo secreto. */
export function codigoCupon({ prefijo, clave, secreto }) {
    // Subclave propia de los cupones: el secreto no se usa tal cual para otra cosa.
    const subclave = createHmac('sha256', String(secreto)).update('birthday-bot/cupones/v1').digest();
    const resumen = createHmac('sha256', subclave).update(String(clave)).digest();
    let cuerpo = '';
    for (let i = 0; i < LARGO_CODIGO; i++) cuerpo += ALFABETO[resumen[i] % ALFABETO.length];
    return `${prefijo}-${cuerpo}`;
}

export function sumarDias({ anio, mes, dia }, dias) {
    const fecha = new Date(Date.UTC(anio, mes - 1, dia + dias));
    return { anio: fecha.getUTCFullYear(), mes: fecha.getUTCMonth() + 1, dia: fecha.getUTCDate() };
}

export const fechaLarga = ({ dia, mes, anio }) => `${dia} de ${MESES[mes - 1]} de ${anio}`;
export const fechaCorta = ({ dia, mes, anio }) => `${dia} ${MESES[mes - 1].slice(0, 3)} ${anio}`;

/**
 * El cupón de una persona, o null si el negocio no regala nada a su rol.
 *
 * @param {object} datos
 * @param {object} datos.config          Hoja Configuracion como { clave: valor }.
 * @param {string} datos.rol
 * @param {string} datos.nombreCompleto
 * @param {string} datos.telefono        Número de destino (distingue a dos personas con el mismo nombre).
 * @param {{anio:number, mes:number, dia:number}} datos.hoy  Fecha de Ecuador.
 * @param {string} datos.secreto         CUPON_SECRETO o, si no hay, AUTH_ENCRYPTION_KEY.
 * @param {string} [datos.prefijo]       Prefijo por defecto (las siglas de la marca).
 */
export function cuponPara({ config = {}, rol, nombreCompleto, telefono, hoy, secreto, prefijo }) {
    const texto = textoDelCupon(config, rol);
    if (!texto) return null;
    if (!limpio(secreto)) {
        throw new Error('Falta la clave para crear los códigos de los cupones (CUPON_SECRETO o AUTH_ENCRYPTION_KEY).');
    }
    const dias = diasDeValidez(config.cupon_dias);
    const vence = sumarDias(hoy, dias);
    const clave = [limpio(nombreCompleto).toLowerCase(), String(telefono ?? '').replace(/\D/g, ''), hoy.anio].join('|');
    return {
        texto,
        codigo: codigoCupon({ prefijo: prefijoCupon(config.cupon_prefijo, prefijoCupon(prefijo)), clave, secreto }),
        dias,
        vence,
        venceCorto: fechaCorta(vence),
        venceLargo: fechaLarga(vence)
    };
}

/** Las líneas del cupón que se añaden al mensaje de WhatsApp. */
export function lineaDelCupon(cupon) {
    return `🎁 *Tu regalo de cumpleaños:* ${cupon.texto}\n` +
        `Código: *${cupon.codigo}* · válido hasta el ${cupon.venceLargo}.`;
}
