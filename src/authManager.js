//src/authManager.js
// Guarda la sesión de WhatsApp (la carpeta auth_info_baileys/, en texto plano)
// dentro de un único archivo cifrado (auth_info/auth.enc) que sí puede vivir
// en un repositorio público.
//
// Dos cosas que este archivo hace a propósito:
//
// 1. Solo reescribe auth.enc si la sesión cambió de verdad. Antes se cifraba
//    con un valor aleatorio en cada ejecución, el archivo salía distinto todos
//    los días aunque nada hubiera cambiado y el workflow lo subía igual:
//    más de 200 commits y más de 200 MB en siete meses.
// 2. Comprime antes de cifrar, para que cada versión guardada pese mucho menos.
//
// Formato v2 (binario):  "BBS2" | sal (16) | iv (12) | etiqueta (16) | datos
//   - clave: scrypt(AUTH_ENCRYPTION_KEY, sal)
//   - cifrado: AES-256-GCM (detecta cualquier modificación del archivo)
// Los archivos del formato anterior (texto "iv:datos" en AES-256-CBC) se siguen leyendo.

import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import zlib from 'zlib';
import pino from 'pino';

const logger = pino({ level: 'info' });

const ENCRYPTED_AUTH_DIR = path.resolve('auth_info');
const AUTH_DIR = path.resolve('auth_info_baileys');
const ARCHIVO_CIFRADO = path.join(ENCRYPTED_AUTH_DIR, 'auth.enc');

const MAGIA = Buffer.from('BBS2'); // Birthday Bot Session, versión 2
const LARGO_SAL = 16;
const LARGO_IV = 12;
const LARGO_ETIQUETA = 16;

function obtenerClave(clave = process.env.AUTH_ENCRYPTION_KEY) {
    if (!clave) {
        throw new Error('AUTH_ENCRYPTION_KEY no está definida en las variables de entorno.');
    }
    return String(clave);
}

/** Clave del formato antiguo (se mantiene solo para poder leer archivos viejos). */
function claveV1(clave) {
    const hash = crypto.createHash('sha256').update(clave).digest('base64').substring(0, 32);
    return Buffer.from(hash);
}

function claveV2(clave, sal) {
    return crypto.scryptSync(clave, sal, 32);
}

/** Lee todos los archivos de la carpeta de sesión → Map(rutaRelativa → Buffer). */
async function leerCarpeta(dir) {
    const archivos = new Map();
    async function recorrer(actual) {
        const entradas = await fs.readdir(actual, { withFileTypes: true });
        for (const entrada of entradas) {
            const completa = path.join(actual, entrada.name);
            if (entrada.isDirectory()) {
                await recorrer(completa);
            } else {
                // Siempre "/" para que el resultado sea igual en Windows y en Linux.
                const relativa = path.relative(dir, completa).split(path.sep).join('/');
                archivos.set(relativa, await fs.readFile(completa));
            }
        }
    }
    await recorrer(dir);
    return archivos;
}

/**
 * Convierte los archivos en un JSON siempre igual para el mismo contenido
 * (rutas ordenadas). Eso permite comparar dos sesiones con una simple huella.
 */
function serializar(archivos) {
    const ordenado = {};
    for (const ruta of [...archivos.keys()].sort()) {
        const contenido = archivos.get(ruta);
        const texto = contenido.toString('utf8');
        // Los archivos de Baileys son JSON; como texto se comprimen mucho mejor.
        // Si alguno no fuera UTF-8 válido, se guarda en base64 sin perder nada.
        ordenado[ruta] = Buffer.from(texto, 'utf8').equals(contenido)
            ? { t: texto }
            : { b: contenido.toString('base64') };
    }
    return Buffer.from(JSON.stringify({ v: 2, archivos: ordenado }), 'utf8');
}

function deserializar(plano) {
    const datos = JSON.parse(plano.toString('utf8'));
    const archivos = new Map();
    if (datos && datos.v === 2 && datos.archivos) {
        for (const [ruta, valor] of Object.entries(datos.archivos)) {
            archivos.set(ruta, 't' in valor ? Buffer.from(valor.t, 'utf8') : Buffer.from(valor.b, 'base64'));
        }
    } else {
        // Formato antiguo: { rutaRelativa: contenidoEnBase64 }
        for (const [ruta, base64] of Object.entries(datos)) {
            archivos.set(ruta.split('\\').join('/'), Buffer.from(base64, 'base64'));
        }
    }
    return archivos;
}

const huella = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

function cifrar(plano, clave) {
    const sal = crypto.randomBytes(LARGO_SAL);
    const iv = crypto.randomBytes(LARGO_IV);
    const cipher = crypto.createCipheriv('aes-256-gcm', claveV2(clave, sal), iv);
    cipher.setAAD(MAGIA);
    const datos = Buffer.concat([cipher.update(zlib.deflateRawSync(plano, { level: 9 })), cipher.final()]);
    return Buffer.concat([MAGIA, sal, iv, cipher.getAuthTag(), datos]);
}

function descifrar(contenido, clave) {
    if (contenido.subarray(0, MAGIA.length).equals(MAGIA)) {
        let pos = MAGIA.length;
        const sal = contenido.subarray(pos, pos += LARGO_SAL);
        const iv = contenido.subarray(pos, pos += LARGO_IV);
        const etiqueta = contenido.subarray(pos, pos += LARGO_ETIQUETA);
        const datos = contenido.subarray(pos);
        if (iv.length !== LARGO_IV || etiqueta.length !== LARGO_ETIQUETA || datos.length === 0) {
            throw new Error('El archivo auth.enc está incompleto o corrupto.');
        }
        const decipher = crypto.createDecipheriv('aes-256-gcm', claveV2(clave, sal), iv);
        decipher.setAAD(MAGIA);
        decipher.setAuthTag(etiqueta);
        let comprimido;
        try {
            comprimido = Buffer.concat([decipher.update(datos), decipher.final()]);
        } catch {
            throw new Error(
                'No se pudo descifrar auth.enc: la clave AUTH_ENCRYPTION_KEY no coincide con la que lo cifró, ' +
                'o el archivo fue modificado.'
            );
        }
        return zlib.inflateRawSync(comprimido);
    }

    // Formato antiguo: texto "ivHex:datosHex" (AES-256-CBC)
    const texto = contenido.toString('utf8').trim();
    const [ivHex, datosHex] = texto.split(':');
    if (!ivHex || !datosHex || !/^[0-9a-f]+$/i.test(ivHex) || !/^[0-9a-f]+$/i.test(datosHex)) {
        throw new Error('El archivo auth.enc está corrupto o no tiene un formato reconocido.');
    }
    try {
        const decipher = crypto.createDecipheriv('aes-256-cbc', claveV1(clave), Buffer.from(ivHex, 'hex'));
        return Buffer.concat([decipher.update(Buffer.from(datosHex, 'hex')), decipher.final()]);
    } catch {
        throw new Error('No se pudo descifrar auth.enc: la clave AUTH_ENCRYPTION_KEY no coincide con la que lo cifró.');
    }
}

async function existe(ruta) {
    try {
        await fs.access(ruta);
        return true;
    } catch {
        return false;
    }
}

/**
 * Cifra la carpeta de sesión en auth.enc, solo si cambió respecto a lo guardado.
 *
 * @param {object} [opciones]  Solo para pruebas: { dirSesion, archivoCifrado, clave }.
 * @returns {Promise<{escrito: boolean, motivo?: string, bytes?: number}>}
 */
export async function encryptAuthState(opciones = {}) {
    const { dirSesion = AUTH_DIR, archivoCifrado = ARCHIVO_CIFRADO, silencioso = false } = opciones;
    const log = silencioso ? { info() {}, error() {} } : logger;

    try {
        if (!(await existe(dirSesion))) {
            log.info('No hay carpeta de sesión que cifrar. No se cambia nada.');
            return { escrito: false, motivo: 'sin_sesion' };
        }
        const archivos = await leerCarpeta(dirSesion);
        if (archivos.size === 0) {
            log.info('La carpeta de sesión está vacía. No se cambia nada.');
            return { escrito: false, motivo: 'sin_sesion' };
        }

        const clave = obtenerClave(opciones.clave);
        const plano = serializar(archivos);

        // ¿Es la misma sesión que ya está guardada? Entonces no se toca el archivo:
        // sin cambio no hay commit.
        if (await existe(archivoCifrado)) {
            try {
                const guardado = serializar(deserializar(descifrar(await fs.readFile(archivoCifrado), clave)));
                if (huella(guardado) === huella(plano)) {
                    log.info('🔒 La sesión no cambió: auth.enc se deja como está.');
                    return { escrito: false, motivo: 'sin_cambios' };
                }
            } catch {
                // El archivo anterior no se pudo leer (clave distinta, corrupto...): se reemplaza.
            }
        }

        const cifrado = cifrar(plano, clave);
        await fs.mkdir(path.dirname(archivoCifrado), { recursive: true });
        await fs.writeFile(archivoCifrado, cifrado);
        log.info(`🔒 Sesión cifrada en auth.enc (${archivos.size} archivos, ${Math.round(cifrado.length / 1024)} KB).`);
        return { escrito: true, bytes: cifrado.length };
    } catch (err) {
        log.error(`Error cifrando la sesión: ${err.message}`);
        throw err;
    }
}

/**
 * Restaura la carpeta de sesión a partir de auth.enc.
 *
 * @param {object} [opciones]  Solo para pruebas: { dirSesion, archivoCifrado, clave }.
 * @returns {Promise<{restaurado: boolean, archivos?: number}>}
 */
export async function decryptAuthState(opciones = {}) {
    const { dirSesion = AUTH_DIR, archivoCifrado = ARCHIVO_CIFRADO, silencioso = false } = opciones;
    const log = silencioso ? { info() {}, error() {} } : logger;

    try {
        if (!(await existe(archivoCifrado))) {
            log.info('No hay auth.enc: todavía no existe una sesión guardada.');
            return { restaurado: false };
        }

        const clave = obtenerClave(opciones.clave);
        const archivos = deserializar(descifrar(await fs.readFile(archivoCifrado), clave));

        const raiz = path.resolve(dirSesion);
        await fs.mkdir(raiz, { recursive: true });
        for (const [ruta, contenido] of archivos) {
            const destino = path.resolve(raiz, ruta);
            if (destino !== raiz && !destino.startsWith(raiz + path.sep)) {
                throw new Error(`auth.enc contiene una ruta fuera de la carpeta de sesión: ${ruta}`);
            }
            await fs.mkdir(path.dirname(destino), { recursive: true });
            await fs.writeFile(destino, contenido);
        }

        log.info(`🔓 Sesión restaurada (${archivos.size} archivos).`);
        return { restaurado: true, archivos: archivos.size };
    } catch (err) {
        log.error(`Error restaurando la sesión: ${err.message}`);
        throw err;
    }
}
