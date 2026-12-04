//src/tarjetas/motor.js
// Motor de las tarjetas. Cada diseño se describe como cajas con estilos, igual
// que una página web (flexbox); satori lo convierte en SVG con las fuentes que
// van dentro del repositorio y resvg lo pasa a imagen. Así la tarjeta sale
// idéntica en tu PC y en GitHub, sin depender de las fuentes instaladas.
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

export const LADO = 1080;
export const DIR_ASSETS = fileURLToPath(new URL('../../assets/', import.meta.url));

// Fuentes con licencia SIL Open Font License (ver assets/fuentes/OFL-*.txt).
const FUENTES = [
    ['Poppins', 400, 'normal', 'poppins-latin-400-normal.woff'],
    ['Poppins', 600, 'normal', 'poppins-latin-600-normal.woff'],
    ['Poppins', 800, 'normal', 'poppins-latin-800-normal.woff'],
    ['Fraunces', 400, 'italic', 'fraunces-latin-400-italic.woff'],
    ['Fraunces', 700, 'normal', 'fraunces-latin-700-normal.woff'],
    ['Fraunces', 900, 'normal', 'fraunces-latin-900-normal.woff'],
    ['Dancing Script', 700, 'normal', 'dancing-script-latin-700-normal.woff'],
    ['Space Mono', 400, 'normal', 'space-mono-latin-400-normal.woff'],
    ['Space Mono', 700, 'normal', 'space-mono-latin-700-normal.woff']
];

let fuentesCargadas;
function fuentes() {
    fuentesCargadas ??= Promise.all(FUENTES.map(async ([name, weight, style, archivo]) => ({
        name, weight, style,
        data: await fs.readFile(path.join(DIR_ASSETS, 'fuentes', archivo))
    })));
    return fuentesCargadas;
}

/** Una caja: h('div', { estilos }, hijo1, hijo2...). Los hijos vacíos se ignoran. */
export function h(type, style = {}, ...hijos) {
    const children = hijos.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== '');
    const props = { style };
    if (children.length === 1) props.children = children[0];
    else if (children.length > 1) props.children = children;
    return { type, props };
}

/** Una imagen (src: data URI). */
export function img(src, style) {
    return { type: 'img', props: { src, width: style.width, height: style.height, style } };
}

/** Convierte el diseño en imagen: JPEG (para WhatsApp) o PNG. */
export async function renderizar(arbol, { formato = 'jpeg' } = {}) {
    const svg = await satori(arbol, { width: LADO, height: LADO, fonts: await fuentes() });
    const png = new Resvg(svg, {
        fitTo: { mode: 'width', value: LADO },
        font: { loadSystemFonts: false } // el texto ya viene convertido en trazos
    }).render().asPng();
    if (formato === 'png') return png;
    return sharp(png).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
}

/**
 * Tamaño de letra para que un texto quepa en `ancho` px en como mucho `lineas`
 * líneas. `proporcion` es el ancho medio de un carácter respecto al tamaño de la
 * letra (depende de la fuente). La palabra más larga tiene que caber en una línea.
 */
export function tamanoQueCabe(texto, { ancho, maximo, minimo, proporcion = 0.6, lineas = 1 }) {
    const t = String(texto ?? '').trim() || ' ';
    const palabraMasLarga = Math.max(...t.split(/\s+/).map((p) => p.length), 1);
    const porPalabra = ancho / (palabraMasLarga * proporcion);
    // Al partir en líneas nunca se aprovecha el 100 % del ancho: margen del 15 %.
    const porTotal = (ancho * lineas * (lineas > 1 ? 0.85 : 1)) / (t.length * proporcion);
    return Math.round(Math.max(minimo, Math.min(maximo, porPalabra, porTotal)));
}

/** Números al azar pero repetibles: la misma semilla da siempre la misma tarjeta. */
export function aleatorioCon(semilla) {
    let x = 2166136261;
    for (const c of String(semilla)) {
        x ^= c.codePointAt(0);
        x = Math.imul(x, 16777619);
    }
    let a = x >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Mezcla dos colores #RRGGBB: t=0 → el primero, t=1 → el segundo. */
export function mezclar(color1, color2, t) {
    const a = rgb(color1);
    const b = rgb(color2);
    return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

/** El mismo color con transparencia (0–1), para estilos. */
export function conAlfa(color, alfa) {
    const [r, g, b] = rgb(color);
    return `rgba(${r}, ${g}, ${b}, ${alfa})`;
}

function rgb(color) {
    const limpio = String(color).replace('#', '');
    const hex = limpio.length === 3 ? limpio.split('').map((c) => c + c).join('') : limpio;
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) throw new Error(`Color no válido: "${color}". Usa el formato #RRGGBB.`);
    return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

export function esColor(valor) {
    return /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(String(valor ?? '').trim());
}

export function svgComoDataUri(svg) {
    return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

const logosCargados = new Map();

/**
 * Logo con el fondo blanco convertido en transparencia, para ponerlo sobre
 * cualquier color. Devuelve la imagen (PNG y data URI) y su tamaño.
 */
export function logoSinFondo(ruta) {
    if (!logosCargados.has(ruta)) {
        logosCargados.set(ruta, (async () => {
            const { data, info } = await sharp(ruta).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
            for (let i = 0; i < data.length; i += 4) {
                const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
                const alfa = Math.max(255 - r, 255 - g, 255 - b) / 255;
                if (alfa === 0) {
                    data[i + 3] = 0;
                    continue;
                }
                // Quitar la parte de blanco que tenía mezclada cada píxel del borde.
                data[i] = Math.round((r - (1 - alfa) * 255) / alfa);
                data[i + 1] = Math.round((g - (1 - alfa) * 255) / alfa);
                data[i + 2] = Math.round((b - (1 - alfa) * 255) / alfa);
                data[i + 3] = Math.round(alfa * data[i + 3]);
            }
            const png = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
            return { png, uri: `data:image/png;base64,${png.toString('base64')}`, ancho: info.width, alto: info.height };
        })());
    }
    return logosCargados.get(ruta);
}

/** Tamaño del logo para que entre en una caja de ancho × alto sin deformarse. */
export function encajar(logo, anchoMax, altoMax) {
    const escala = Math.min(anchoMax / logo.ancho, altoMax / logo.alto);
    return { width: Math.round(logo.ancho * escala), height: Math.round(logo.alto * escala) };
}
