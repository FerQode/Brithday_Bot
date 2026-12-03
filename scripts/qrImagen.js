//scripts/qrImagen.js
// Guarda el QR de vinculación como imagen PNG, para escanearlo desde otra pantalla
// (por ejemplo, si te lo envían por un chat). Sin dependencias nuevas: usa el
// codificador QR que ya trae qrcode-terminal y el compresor de Node.
import { createRequire } from 'module';
import zlib from 'zlib';
import fs from 'fs/promises';
import path from 'path';

const require = createRequire(import.meta.url);
const QRCode = require('qrcode-terminal/vendor/QRCode');
const QRErrorCorrectLevel = require('qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel');

/** Un bloque del formato PNG: longitud, tipo, datos y CRC. */
function bloquePng(tipo, datos) {
    const longitud = Buffer.alloc(4);
    longitud.writeUInt32BE(datos.length);
    const tipoYDatos = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(tipoYDatos) >>> 0);
    return Buffer.concat([longitud, tipoYDatos, crc]);
}

/**
 * Imagen PNG (blanco y negro) del texto dado como código QR.
 * @param {string} texto
 * @param {{escala?: number, margen?: number}} [opciones] píxeles por módulo y módulos de borde blanco
 */
export function qrComoPng(texto, { escala = 10, margen = 4 } = {}) {
    const qr = new QRCode(-1, QRErrorCorrectLevel.M);
    qr.addData(texto);
    qr.make();
    const modulos = qr.getModuleCount();
    const lado = (modulos + margen * 2) * escala;

    const filas = [];
    for (let y = 0; y < lado; y++) {
        const fila = Buffer.alloc(1 + lado, 0xff); // 1 byte de filtro + píxeles (blanco)
        fila[0] = 0;
        const my = Math.floor(y / escala) - margen;
        if (my >= 0 && my < modulos) {
            for (let x = 0; x < lado; x++) {
                const mx = Math.floor(x / escala) - margen;
                if (mx >= 0 && mx < modulos && qr.modules[my][mx]) fila[1 + x] = 0;
            }
        }
        filas.push(fila);
    }

    const cabecera = Buffer.alloc(13);
    cabecera.writeUInt32BE(lado, 0);
    cabecera.writeUInt32BE(lado, 4);
    cabecera[8] = 8; // 8 bits por píxel
    cabecera[9] = 0; // escala de grises
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        bloquePng('IHDR', cabecera),
        bloquePng('IDAT', zlib.deflateSync(Buffer.concat(filas))),
        bloquePng('IEND', Buffer.alloc(0))
    ]);
}

/** Escribe el QR en `archivo` (PNG) y devuelve la ruta. */
export async function guardarQrPng(texto, archivo) {
    await fs.mkdir(path.dirname(archivo), { recursive: true });
    await fs.writeFile(archivo, qrComoPng(texto));
    return archivo;
}
