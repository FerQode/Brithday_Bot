//src/estadoSesion.js
// Guarda cuándo fue la última vez que el bot comprobó, conectándose de verdad,
// que la sesión de WhatsApp sigue viva.
//
// Por qué existe: el bot solo abría WhatsApp los días con cumpleaños. Entre el
// 13 de mayo y el 25 de octubre de 2026 no hubo ninguno: 165 días sin conectarse.
// WhatsApp cierra los dispositivos vinculados tras 30 días sin uso, así que lo
// más probable es que la sesión muriera a mediados de junio sin que nadie lo
// viera. El 25 de octubre, con el siguiente cumpleaños, ya estaba cerrada (401)
// y ese saludo se perdió.
//
// El archivo (auth_info/status.json) se sube al repo: no contiene datos personales.

import fs from 'fs/promises';
import path from 'path';

const ARCHIVO_ESTADO = path.resolve('auth_info', 'status.json');
const HORA_MS = 60 * 60 * 1000;

export async function leerEstado(archivo = ARCHIVO_ESTADO) {
    try {
        return JSON.parse(await fs.readFile(archivo, 'utf8'));
    } catch {
        return {}; // sin archivo o ilegible: se trata como "nunca verificado"
    }
}

export async function guardarEstado(estado, archivo = ARCHIVO_ESTADO) {
    await fs.mkdir(path.dirname(archivo), { recursive: true });
    await fs.writeFile(archivo, `${JSON.stringify(estado, null, 2)}\n`, 'utf8');
}

/** Horas desde la última verificación correcta, o Infinity si nunca hubo una. */
export function horasDesdeVerificacion(estado, instante = new Date()) {
    const ultima = Date.parse(estado?.ultimaVerificacionOk ?? '');
    if (Number.isNaN(ultima)) return Infinity;
    return (instante.getTime() - ultima) / HORA_MS;
}

/**
 * ¿Hay que conectarse hoy a WhatsApp aunque no haya nada que enviar?
 * Devuelve el motivo en texto, o null si no hace falta.
 *
 * @param {object} estado   Contenido de status.json.
 * @param {object} opciones
 * @param {Date}   opciones.instante       Momento actual.
 * @param {number} [opciones.cadaDias=7]   Verificación periódica.
 * @param {number} [opciones.cumplenManana=0] Activos que cumplen mañana.
 * @param {boolean} [opciones.forzar=false]   Ejecución manual.
 */
export function motivoParaVerificar(estado, { instante, cadaDias = 7, cumplenManana = 0, forzar = false }) {
    if (forzar) return 'ejecución manual';
    const horas = horasDesdeVerificacion(estado, instante);
    if (horas === Infinity) return 'la sesión nunca se ha verificado';
    if (estado.resultado !== 'ok') return 'la última verificación falló';
    if (horas >= cadaDias * 24) return `han pasado ${Math.floor(horas / 24)} días desde la última verificación`;
    // La víspera de un cumpleaños se comprueba la sesión: si está caída,
    // queda un día entero para volver a vincular antes de que haga falta.
    if (cumplenManana > 0 && horas >= 20) return 'mañana hay cumpleaños';
    return null;
}
