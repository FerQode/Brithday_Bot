//src/horaEcuador.js
// Ecuador continental usa UTC-5 todo el año (no tiene horario de verano).
// Todas las fechas del bot salen de aquí, así el resultado es el mismo
// en GitHub (que corre en UTC) y en tu PC (que corre en hora local).

const DESFASE_MS = 5 * 60 * 60 * 1000;
const DIA_MS = 24 * 60 * 60 * 1000;
const pad = (n) => String(n).padStart(2, '0');

let relojFijo = null;

/**
 * Solo para simulacros y pruebas: congela "ahora" en un instante dado.
 * Pasa null para volver al reloj real.
 */
export function fijarReloj(instante) {
    relojFijo = instante ? new Date(instante) : null;
}

/** El instante actual (o el fijado con fijarReloj). */
export function ahora() {
    return relojFijo ? new Date(relojFijo) : new Date();
}

/**
 * Descompone un instante en fecha y hora de Ecuador.
 * @returns {{anio:number, mes:number, dia:number, hora:number, minuto:number, segundo:number, fecha:string, fechaHora:string}}
 */
export function enEcuador(instante = ahora()) {
    const d = new Date(instante.getTime() - DESFASE_MS);
    const anio = d.getUTCFullYear();
    const mes = d.getUTCMonth() + 1;
    const dia = d.getUTCDate();
    const hora = d.getUTCHours();
    const minuto = d.getUTCMinutes();
    const segundo = d.getUTCSeconds();
    const fecha = `${anio}-${pad(mes)}-${pad(dia)}`;
    return {
        anio, mes, dia, hora, minuto, segundo,
        fecha,                                                       // 2026-04-28
        fechaHora: `${fecha} ${pad(hora)}:${pad(minuto)}:${pad(segundo)}` // 2026-04-28 09:41:05
    };
}

export function ayerEnEcuador(instante = ahora()) {
    return enEcuador(new Date(instante.getTime() - DIA_MS));
}

export function mananaEnEcuador(instante = ahora()) {
    return enEcuador(new Date(instante.getTime() + DIA_MS));
}

/**
 * Fecha y hora de Ecuador en el formato que ya usa la hoja Historial_Envios
 * (el que produce toLocaleString('es-EC')), sin depender de la zona de la máquina.
 */
export function fechaLegibleEcuador(instante = ahora()) {
    return new Date(instante.getTime() - DESFASE_MS).toLocaleString('es-EC', { timeZone: 'UTC' });
}

/**
 * Convierte "YYYY-MM-DD" o "YYYY-MM-DD HH:mm" (hora de Ecuador) en un instante.
 * Sin hora se asume el mediodía, que cae dentro del horario de envío.
 */
export function instanteDesdeEcuador(texto) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(String(texto).trim());
    if (!m) {
        throw new Error(`Fecha no válida: "${texto}". Usa YYYY-MM-DD o "YYYY-MM-DD HH:mm".`);
    }
    const [, anio, mes, dia, hora = '12', minuto = '00'] = m;
    const utc = Date.UTC(Number(anio), Number(mes) - 1, Number(dia), Number(hora), Number(minuto));
    return new Date(utc + DESFASE_MS);
}
