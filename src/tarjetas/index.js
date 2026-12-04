//src/tarjetas/index.js
// Tarjetas 2.0: decide el diseño de cada persona, reúne lo que lleva la tarjeta
// (marca del negocio, frase, cupón) y la dibuja.
//
// Todo se ajusta desde la hoja Configuracion, sin tocar código:
//   tarjeta_diseno         auto (por defecto) | confeti | editorial | pase | variado | clasica
//   tarjeta_diseno_<rol>   lo mismo, solo para ese rol (p. ej. tarjeta_diseno_profesor)
//   tarjeta_frase[_<rol>]  la frase corta de la tarjeta
//   marca_nombre, marca_siglas, marca_color, marca_color_2, marca_color_3, marca_logo
//
// El logo del negocio va en assets/marca/logo.png. Mientras no exista, las
// tarjetas llevan el logo de ejemplo "Tu logo aquí" (assets/marca/tu-logo-aqui.png),
// que marca el sitio donde irá el del cliente.
import path from 'path';
import { existsSync } from 'fs';
import { DIR_ASSETS, renderizar, logoSinFondo, esColor, aleatorioCon } from './motor.js';
import { confeti, editorial, pase } from './disenos.js';
import { generateCard as tarjetaClasica } from '../cardGenerator.js';

const DISENOS = { confeti, editorial, pase };
export const NOMBRES_DISENO = [...Object.keys(DISENOS), 'clasica'];

// Colores por defecto, neutros: cada negocio pone los suyos en la hoja.
export const MARCA_POR_DEFECTO = Object.freeze({
    primario: '#3D5A80',
    secundario: '#F2B134',
    acento: '#E4572E',
    tinta: '#1B1B1F'
});

export const LOGO_DEL_NEGOCIO = 'logo.png';
export const LOGO_DE_EJEMPLO = path.join(DIR_ASSETS, 'marca', 'tu-logo-aqui.png');
const CARPETA_DE_MARCA = path.join(DIR_ASSETS, 'marca');

const FRASES = {
    estudiante: 'Que este nuevo año te traiga muchos logros y aprendizajes.',
    profesor: 'Gracias por inspirarnos cada día. ¡Que tengas un año maravilloso!',
    representante: 'Te deseamos un año lleno de alegría, salud y momentos en familia.',
    _: 'Te deseamos un año lleno de alegría, salud y nuevos logros.'
};

const APAGADO = /^(no|ninguno|ninguna|-|0)$/i;
const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'da', 'do', 'dos', 'van', 'von']);

const limpio = (valor) => String(valor ?? '').replace(/\s+/g, ' ').trim();
const sinTildes = (texto) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '');
const claveDeRol = (rol) => limpio(rol).toLowerCase();

/**
 * Texto apto para la tarjeta: sin emojis (las fuentes de la tarjeta no los
 * tienen; en el mensaje de WhatsApp sí se ven), sin las marcas de formato de
 * WhatsApp (*negrita*, _cursiva_, ~tachado~) y sin espacios de sobra.
 */
export function textoParaTarjeta(valor, maximo = 140) {
    const texto = limpio(String(valor ?? '')
        .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}‍️]/gu, '')
        .replace(/[*_~`]/g, ''));
    return texto.length > maximo ? `${texto.slice(0, maximo - 1).trimEnd()}…` : texto;
}

/** "MARÍA JOSÉ DE LA TORRE" o "maría josé de la torre" → "María José de la Torre". */
export function nombreBonito(nombre) {
    const texto = limpio(nombre);
    const todoIgual = texto === texto.toUpperCase() || texto === texto.toLowerCase();
    if (!todoIgual) return texto; // escrito a mano con mayúsculas y minúsculas: se respeta
    return texto.toLowerCase().split(' ').map((palabra, i) =>
        i > 0 && PARTICULAS.has(palabra)
            ? palabra
            : palabra.replace(/(^|[-'])(\p{L})/gu, (_, antes, letra) => antes + letra.toUpperCase())
    ).join(' ');
}

/**
 * Siglas para la tarjeta: una palabra en mayúsculas dentro del nombre
 * ("Academia CIDE Norte" → "CIDE"); si el nombre es de una sola palabra, esa
 * palabra ("Zara" → "ZARA", "DEMO" → "DEMO"); si no, las iniciales.
 */
export function siglasDe(nombre) {
    const texto = limpio(nombre);
    const palabras = texto.split(' ').filter(Boolean);
    const importantes = palabras.filter((p) => !PARTICULAS.has(p.toLowerCase()));
    // Si todo el nombre está en mayúsculas, ninguna palabra destaca.
    const sigla = texto !== texto.toUpperCase()
        ? importantes.find((p) => /^[A-ZÁÉÍÓÚÑ0-9]{2,6}$/.test(p))
        : undefined;
    const resultado = sigla
        ?? (importantes.length === 1 ? importantes[0].slice(0, 6) : importantes.map((p) => p[0]).join('').slice(0, 4));
    return sinTildes(resultado).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function marcaDesdeConfig(config = {}) {
    // nombre_escuela suele llevar *asteriscos* para salir en negrita en WhatsApp.
    const nombre = textoParaTarjeta(limpio(config.marca_nombre) || limpio(config.nombre_escuela), 60);
    const color = (valor, respaldo) => {
        const texto = limpio(valor);
        return esColor(texto) ? (texto.startsWith('#') ? texto : `#${texto}`) : respaldo;
    };
    return {
        nombre,
        corto: siglasDe(limpio(config.marca_siglas) || nombre) || 'CUMPLE',
        primario: color(config.marca_color, MARCA_POR_DEFECTO.primario),
        secundario: color(config.marca_color_2, MARCA_POR_DEFECTO.secundario),
        acento: color(config.marca_color_3, MARCA_POR_DEFECTO.acento),
        tinta: MARCA_POR_DEFECTO.tinta
    };
}

/**
 * Qué logo toca:
 *   propio    assets/marca/logo.png, o el archivo que diga marca_logo.
 *   ejemplo   aún no hay logo del negocio: va "Tu logo aquí".
 *   ninguno   marca_logo = ninguno: sin logo (la tarjeta escribe el nombre del negocio).
 */
export function logoQueToca(config = {}, { carpeta = CARPETA_DE_MARCA } = {}) {
    const pedido = limpio(config.marca_logo);
    if (APAGADO.test(pedido)) return { tipo: 'ninguno', ruta: null };
    const propio = path.join(carpeta, path.basename(pedido || LOGO_DEL_NEGOCIO));
    if (existsSync(propio)) return { tipo: 'propio', ruta: propio };
    const aviso = pedido
        ? `⚠️  No encuentro el logo "${pedido}" en assets/marca/. Va el logo de ejemplo "Tu logo aquí".`
        : '⚠️  Falta el logo del negocio (assets/marca/logo.png). Va el logo de ejemplo "Tu logo aquí".';
    return { tipo: 'ejemplo', ruta: existsSync(LOGO_DE_EJEMPLO) ? LOGO_DE_EJEMPLO : null, aviso };
}

/** El logo listo para dibujar ({ png, uri, ancho, alto }), o null. */
export async function logoDesdeConfig(config = {}, logger, opciones) {
    const { ruta, aviso } = logoQueToca(config, opciones);
    if (aviso) avisarUnaVez(logger, aviso);
    return ruta ? logoSinFondo(ruta) : null;
}

// Cada aviso sale una sola vez por ejecución (por logger), no una vez por tarjeta.
const avisosDados = new WeakMap();
function avisarUnaVez(logger, mensaje) {
    if (typeof logger?.warn !== 'function') return;
    if (!avisosDados.has(logger)) avisosDados.set(logger, new Set());
    const dados = avisosDados.get(logger);
    if (dados.has(mensaje)) return;
    dados.add(mensaje);
    logger.warn(mensaje);
}

export function fraseDesdeConfig(config = {}, { rol, nombre, marca }) {
    const plantilla = limpio(config[`tarjeta_frase_${claveDeRol(rol)}`]) || limpio(config.tarjeta_frase)
        || FRASES[claveDeRol(rol)] || FRASES._;
    return textoParaTarjeta(plantilla
        .replace(/\{\{Nombre\}\}/g, () => nombre)
        .replace(/\{\{escuela\}\}|\{escuela\}/g, () => marca.nombre || 'la institución'));
}

/** Semilla de las partes "al azar" de la tarjeta: fija para cada persona y año. */
export const semillaDe = (nombre, fecha) => `${limpio(nombre).toLowerCase()}|${fecha.anio}`;

/**
 * Qué diseño lleva cada persona.
 *   auto      con cupón → pase; sin cupón → confeti a los menores de 30 y editorial al resto.
 *   variado   uno de los tres, fijo para cada persona y año.
 */
export function disenoPara({ rol, edad, cupon, config = {}, semilla = '' }, logger) {
    const leer = (valor) => sinTildes(limpio(valor).toLowerCase()).split(' ')[0];
    const pedido = leer(config[`tarjeta_diseno_${claveDeRol(rol)}`]) || leer(config.tarjeta_diseno) || 'auto';
    if (NOMBRES_DISENO.includes(pedido)) return pedido;
    if (pedido === 'variado') {
        const nuevos = Object.keys(DISENOS);
        return nuevos[Math.floor(aleatorioCon(`diseno|${semilla}`)() * nuevos.length)];
    }
    if (pedido !== 'auto') {
        logger?.warn?.(`⚠️  tarjeta_diseno "${pedido}" no existe (usa: auto, ${NOMBRES_DISENO.join(', ')}, variado). Se usa auto.`);
    }
    if (cupon) return 'pase';
    return Number(edad) < 30 ? 'confeti' : 'editorial';
}

/**
 * Dibuja la tarjeta de una persona. Devuelve la imagen en JPEG.
 * Si un diseño nuevo fallara por algo inesperado, sale la tarjeta clásica:
 * nadie se queda sin saludo por un problema de dibujo.
 *
 * @param {object} datos
 * @param {string} datos.nombre        Nombre completo.
 * @param {string} [datos.nombreCorto] Cómo se le llama ("María"); por defecto, la primera palabra.
 * @param {number} datos.edad
 * @param {string} datos.rol
 * @param {object} [datos.cupon]       De cuponPara(), o null.
 * @param {object} [datos.config]      Hoja Configuracion.
 * @param {{anio:number, mes:number, dia:number}} datos.fecha  Hoy en Ecuador.
 * @param {string} [datos.diseno]      Para forzar un diseño (pruebas).
 * @param {object} [logger]
 */
export async function crearTarjeta(datos, logger) {
    const { edad, rol, cupon = null, config = {}, fecha } = datos;
    const nombre = textoParaTarjeta(nombreBonito(datos.nombre), 70) || 'Cumpleañero/a';
    const nombreCorto = textoParaTarjeta(nombreBonito(datos.nombreCorto || nombre.split(' ')[0]), 24);
    const semilla = semillaDe(datos.nombre, fecha);
    const diseno = datos.diseno ?? disenoPara({ rol, edad, cupon, config, semilla }, logger);

    let logo = null;
    try {
        logo = await logoDesdeConfig(config, logger);
    } catch (err) {
        logger?.warn?.(`⚠️  No se pudo leer el logo (${err.message}). La tarjeta sale sin logo.`);
    }

    if (diseno !== 'clasica') {
        try {
            const marca = marcaDesdeConfig(config);
            const arbol = DISENOS[diseno]({
                nombre,
                nombreCorto,
                edad: Number(edad),
                frase: fraseDesdeConfig(config, { rol, nombre: nombreCorto, marca }),
                fecha,
                semilla,
                marca,
                logo,
                cupon: cupon && { ...cupon, texto: textoParaTarjeta(cupon.texto, 90) }
            });
            return await renderizar(arbol);
        } catch (err) {
            logger?.warn?.(`⚠️  No se pudo dibujar el diseño "${diseno}" (${err.message}). Se usa la tarjeta clásica.`);
        }
    }
    return tarjetaClasica(nombre, edad, rol, { logo });
}
