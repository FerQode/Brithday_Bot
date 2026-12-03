//src/reintentos.js
// Un fallo de red de unos segundos no debería costar un cumpleaños.
// El 5 de septiembre de 2026 una sola lectura de Google Sheets se colgó
// tres minutos y el bot terminó sin volver a intentarlo.

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Error que no tiene sentido reintentar (configuración mal puesta, hoja
 * que no existe, permiso denegado...). conReintentos lo lanza de inmediato.
 */
export class ErrorDefinitivo extends Error {
    constructor(mensaje) {
        super(mensaje);
        this.name = 'ErrorDefinitivo';
        this.definitivo = true;
    }
}

/**
 * ¿El error es una respuesta clara de "no" (y por tanto la operación no se hizo)?
 * Un tiempo agotado o un corte de red NO lo son: ahí no se sabe si llegó.
 */
export function esDefinitivo(err) {
    if (err?.definitivo) return true;
    const estado = Number(err?.response?.status ?? err?.status);
    // 400 petición mal formada, 401/403 credenciales o permisos, 404 no existe
    return [400, 401, 403, 404].includes(estado);
}

function conLimiteDeTiempo(promesa, ms, etiqueta) {
    let temporizador;
    const limite = new Promise((_, reject) => {
        temporizador = setTimeout(
            () => reject(new Error(`${etiqueta}: sin respuesta en ${Math.round(ms / 1000)} s`)),
            ms
        );
    });
    return Promise.race([promesa, limite]).finally(() => clearTimeout(temporizador));
}

/**
 * Ejecuta fn y, si falla por algo pasajero, lo reintenta esperando cada vez más.
 *
 * @param {() => Promise<T>} fn
 * @param {object} [opciones]
 * @param {number} [opciones.intentos=4]      Intentos en total.
 * @param {number} [opciones.esperaBaseMs=3000] Espera tras el 1.er fallo; se duplica en cada intento.
 * @param {number} [opciones.limiteMs=45000]  Tiempo máximo de cada intento.
 * @param {string} [opciones.etiqueta]        Nombre de la operación para los logs.
 * @param {object} [opciones.logger]          Logger con .warn().
 * @returns {Promise<T>}
 * @template T
 */
export async function conReintentos(fn, opciones = {}) {
    const {
        intentos = 4,
        esperaBaseMs = 3000,
        limiteMs = 45_000,
        etiqueta = 'operación',
        logger
    } = opciones;

    let ultimoError;
    for (let intento = 1; intento <= intentos; intento++) {
        try {
            return await conLimiteDeTiempo(Promise.resolve().then(fn), limiteMs, etiqueta);
        } catch (err) {
            ultimoError = err;
            if (esDefinitivo(err) || intento === intentos) break;
            const espera = esperaBaseMs * 2 ** (intento - 1);
            logger?.warn(
                `⚠️  ${etiqueta} falló (intento ${intento} de ${intentos}): ${err.message}. ` +
                `Reintento en ${Math.round(espera / 1000)} s.`
            );
            await esperar(espera);
        }
    }
    throw ultimoError;
}
