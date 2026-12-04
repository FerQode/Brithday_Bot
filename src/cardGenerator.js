//src/cardGenerator.js
import sharp from 'sharp';
import fs from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';

// Plantillas en orden de preferencia. El bot elige una al azar entre las que existan.
// Si ninguna existe → error claro para que el usuario sepa qué archivo falta.
const TEMPLATE_CANDIDATES = [
    'plantilla_1.jpg',
    'plantilla_2.jpg',
    'plantilla_3.jpg',
    'plantilla.jpg'  // fallback para compatibilidad con versiones anteriores
];

/**
 * Elige una plantilla al azar entre las disponibles en assets/.
 * @returns {string} Ruta absoluta a la plantilla seleccionada
 * @throws {Error} Si no existe ninguna plantilla en assets/
 */
function selectTemplate() {
    const disponibles = TEMPLATE_CANDIDATES.filter(name =>
        existsSync(path.resolve('assets', name))
    );

    if (disponibles.length === 0) {
        throw new Error(
            'No se encontró ninguna plantilla en assets/.\n' +
            'Asegúrate de tener al menos uno de estos archivos:\n' +
            TEMPLATE_CANDIDATES.map(n => `  → assets/${n}`).join('\n')
        );
    }

    // Selección aleatoria entre las disponibles
    const seleccionada = disponibles[Math.floor(Math.random() * disponibles.length)];
    return { templatePath: path.resolve('assets', seleccionada), templateName: seleccionada };
}

/**
 * El nombre viene de la hoja y se inserta dentro de un SVG: un "&" o un "<"
 * sin escapar rompería la imagen y esa persona se quedaría sin tarjeta.
 */
function escaparXml(valor) {
    return String(valor ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

/**
 * Tamaño de letra para la línea del nombre. A 80 px caben unos 18 caracteres;
 * un nombre completo más largo se salía de la tarjeta por los dos lados.
 * Se reduce la letra lo justo para que quepa en el ancho útil.
 */
export function tamanoParaNombre(texto, { maximo = 80, minimo = 30, anchoUtil = 1000 } = {}) {
    // Ancho medio de un carácter en negrita, en proporción al tamaño de la letra.
    const ANCHO_MEDIO = 0.68;
    const cabe = Math.floor(anchoUtil / (Math.max(String(texto).length, 1) * ANCHO_MEDIO));
    return Math.max(minimo, Math.min(maximo, cabe));
}

/**
 * El logo del negocio sobre una placa blanca, arriba al centro: así se lee
 * sobre cualquier plantilla y las plantillas no llevan el logo de nadie.
 * @param {{png: Buffer, ancho: number, alto: number}} logo  De logoSinFondo().
 */
async function placaConLogo(logo, ladoTarjeta) {
    const RELLENO = 26;
    const SOMBRA = 24; // margen para que la sombra no se corte
    const escala = Math.min(420 / logo.ancho, 150 / logo.alto);
    const ancho = Math.max(1, Math.round(logo.ancho * escala));
    const alto = Math.max(1, Math.round(logo.alto * escala));
    const placa = { ancho: ancho + 2 * RELLENO, alto: alto + 2 * RELLENO };
    const izquierda = Math.round((ladoTarjeta - placa.ancho) / 2);
    const arriba = 64;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${placa.ancho + 2 * SOMBRA}" height="${placa.alto + 2 * SOMBRA}">
        <rect x="${SOMBRA}" y="${SOMBRA}" width="${placa.ancho}" height="${placa.alto}" rx="28" fill="#FFFFFF"
              filter="drop-shadow(0px 8px 10px rgba(0,0,0,0.35))"/>
    </svg>`;
    return [
        { input: Buffer.from(svg), left: izquierda - SOMBRA, top: arriba - SOMBRA },
        { input: await sharp(logo.png).resize(ancho, alto).png().toBuffer(), left: izquierda + RELLENO, top: arriba + RELLENO }
    ];
}

/**
 * Genera una tarjeta de cumpleaños superponiendo un SVG dinámico sobre una imagen base.
 * Elige aleatoriamente entre plantilla_1.jpg, plantilla_2.jpg, plantilla_3.jpg (si existen).
 *
 * @param {string} name - Nombre completo de la persona (ej: "María Ejemplo")
 * @param {number} age  - Edad que cumple
 * @param {string} type - Rol: Estudiante, Profesor, Representante
 * @param {object} [opciones]
 * @param {object} [opciones.logo] - Logo del negocio (de logoSinFondo()); sin él, la tarjeta va sin logo.
 * @returns {Promise<Buffer>} Buffer de la imagen generada (JPEG)
 */
export async function generateCard(name, age, type, { logo = null } = {}) {
    const { templatePath, templateName } = selectTemplate();

    // Verificar acceso al archivo seleccionado
    await fs.access(templatePath);

    // Dimensiones: deben coincidir con el tamaño de tus plantillas (1080×1080 recomendado)
    const width  = 1080;
    const height = 1080;

    // SVG dinámico superpuesto sobre la imagen base.
    // Ajusta las coordenadas x/y y el font-size según el diseño de tus plantillas.
    // La letra se nombra con una lista: con solo "sans-serif", en Windows salía
    // una letra de máquina de escribir. En GitHub (Ubuntu) sale DejaVu Sans.
    const letra = `'DejaVu Sans', Arial, Helvetica, sans-serif`;
    const svgOverlay = `
        <svg width="${width}" height="${height}">
            <style>
                .title    { fill: #ffffff; font-size: 80px; font-weight: bold; font-family: ${letra}; }
                .subtitle { fill: #fada5e; font-size: 50px; font-weight: bold; font-family: ${letra}; }
            </style>
            <!-- Línea 1: ¡Feliz Cumpleaños, -->
            <text x="540" y="500" text-anchor="middle" class="title"
                  filter="drop-shadow(3px 3px 2px rgba(0,0,0,0.6))">¡Feliz Cumpleaños,</text>
            <!-- Línea 2: Nombre completo -->
            <text x="540" y="600" text-anchor="middle" class="title" style="font-size: ${tamanoParaNombre(`${name}!`)}px"
                  filter="drop-shadow(3px 3px 2px rgba(0,0,0,0.6))">${escaparXml(name)}!</text>
            <!-- Línea 3: Edad -->
            <text x="540" y="700" text-anchor="middle" class="subtitle"
                  filter="drop-shadow(2px 2px 2px rgba(0,0,0,0.6))">¡Que disfrutes tus ${escaparXml(age)} años!</text>
        </svg>
    `;

    const capas = logo?.png ? await placaConLogo(logo, width) : [];
    capas.push({ input: Buffer.from(svgOverlay), top: 0, left: 0 });

    const imageBuffer = await sharp(templatePath)
        .resize(width, height, { fit: 'cover' })  // asegura dimensiones correctas
        .composite(capas)
        .jpeg({ quality: 90 })
        .toBuffer();

    return imageBuffer;
}
