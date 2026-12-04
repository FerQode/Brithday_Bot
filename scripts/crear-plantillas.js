//scripts/crear-plantillas.js
// Dibuja las imágenes base de las tarjetas:
//   assets/plantilla_1.jpg         tarjeta clásica: globos
//   assets/plantilla_2.jpg         tarjeta clásica: serpentinas
//   assets/plantilla_3.jpg         tarjeta clásica: luces
//   assets/marca/tu-logo-aqui.png  logo de ejemplo, hasta que el negocio ponga el suyo
// Son dibujos propios hechos con código: sin fotos de bancos de imágenes ni
// logos de nadie. En las plantillas, el centro queda libre para el texto que
// escribe src/cardGenerator.js y la parte de arriba para la placa con el logo.
//
//   node scripts/crear-plantillas.js            → las guarda en assets/
//   node scripts/crear-plantillas.js <carpeta>  → las guarda en otra carpeta (para revisarlas)
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';
import fs from 'fs/promises';
import path from 'path';
import { DIR_ASSETS, aleatorioCon, h, img, svgComoDataUri } from '../src/tarjetas/motor.js';

const L = 1080;
const COLORES = ['#F2B134', '#E4572E', '#4EA8DE', '#FF6F91', '#5DD39E'];

// Zonas que se dejan limpias: las tres líneas de texto y la placa del logo.
const TEXTO = { x1: 30, y1: 405, x2: 1050, y2: 735 };
const LOGO = { x1: 300, y1: 30, x2: 780, y2: 300 };
const dentro = (z, x, y, m) => x > z.x1 - m && x < z.x2 + m && y > z.y1 - m && y < z.y2 + m;
const libre = (x, y, m = 0) => !dentro(TEXTO, x, y, m) && !dentro(LOGO, x, y, m);

const n = (v) => Number(v.toFixed(1));
const elegir = (azar, lista) => lista[Math.floor(azar() * lista.length)];

/** Puntos al azar (repetibles) fuera de las zonas limpias. */
function puntosLibres(azar, cantidad, margen) {
    const puntos = [];
    for (let intentos = 0; puntos.length < cantidad && intentos < cantidad * 80; intentos++) {
        const x = azar() * L;
        const y = azar() * L;
        if (libre(x, y, margen)) puntos.push([x, y]);
    }
    return puntos;
}

function confeti(azar, cantidad, colores = COLORES) {
    return puntosLibres(azar, cantidad, 12).map(([x, y]) => {
        const color = elegir(azar, colores);
        const giro = Math.round(azar() * 180);
        const forma = azar();
        if (forma < 0.45) {
            const ancho = 10 + azar() * 10;
            const alto = 6 + azar() * 4;
            return `<rect x="${n(x - ancho / 2)}" y="${n(y - alto / 2)}" width="${n(ancho)}" height="${n(alto)}" rx="2" fill="${color}" transform="rotate(${giro} ${n(x)} ${n(y)})"/>`;
        }
        if (forma < 0.8) return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(3.5 + azar() * 4)}" fill="${color}"/>`;
        return `<path d="M ${n(x - 16)} ${n(y)} q 8 -9 16 0 t 16 0" stroke="${color}" stroke-width="4" fill="none" stroke-linecap="round" transform="rotate(${giro} ${n(x)} ${n(y)})"/>`;
    }).join('');
}

/** Estrellita de cuatro puntas. */
function destello(x, y, r, color, opacidad) {
    const k = r * 0.25;
    return `<path d="M ${n(x)} ${n(y - r)} Q ${n(x + k)} ${n(y - k)} ${n(x + r)} ${n(y)} Q ${n(x + k)} ${n(y + k)} ${n(x)} ${n(y + r)} ` +
        `Q ${n(x - k)} ${n(y + k)} ${n(x - r)} ${n(y)} Q ${n(x - k)} ${n(y - k)} ${n(x)} ${n(y - r)} Z" fill="${color}" opacity="${n(opacidad)}"/>`;
}

function destellos(azar, cantidad, colores) {
    return puntosLibres(azar, cantidad, 20)
        .map(([x, y]) => destello(x, y, 7 + azar() * 9, elegir(azar, colores), 0.55 + azar() * 0.4))
        .join('');
}

function lienzo(defs, contenido) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${L}" viewBox="0 0 ${L} ${L}"><defs>${defs}</defs>${contenido}</svg>`;
}

// ── 1. Globos ────────────────────────────────────────────────────────────────

/** Un globo; devuelve el dibujo y el punto del nudo (donde empieza la cuerda). */
function globo(x, y, color, escala = 1, giro = 0) {
    const rx = 62 * escala;
    const ry = 76 * escala;
    const base = y + ry;
    const rad = (giro * Math.PI) / 180;
    const largoNudo = 11 * escala;
    const brillo = [x - rx * 0.38, y - ry * 0.42];
    return {
        nudo: [x - largoNudo * Math.sin(rad), base + largoNudo * Math.cos(rad)],
        svg: `<g transform="rotate(${giro} ${n(x)} ${n(base)})">` +
            `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${color}"/>` +
            `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="url(#volumen)"/>` +
            `<ellipse cx="${n(brillo[0])}" cy="${n(brillo[1])}" rx="${n(rx * 0.18)}" ry="${n(ry * 0.26)}" fill="#FFFFFF" opacity="0.45" transform="rotate(-25 ${n(brillo[0])} ${n(brillo[1])})"/>` +
            `<path d="M ${n(x - 8 * escala)} ${n(base + largoNudo)} L ${n(x)} ${n(base - 3)} L ${n(x + 8 * escala)} ${n(base + largoNudo)} Z" fill="${color}"/>` +
            '</g>'
    };
}

/** Un ramo de globos atados con un lazo. */
function ramo(globos, [ax, ay], colorLazo) {
    const dibujos = globos.map((g) => globo(...g));
    const cuerdas = dibujos.map(({ nudo: [kx, ky] }, i) => {
        const cx = (kx + ax) / 2 + (i % 2 ? 16 : -16);
        return `<path d="M ${n(kx)} ${n(ky)} Q ${n(cx)} ${n((ky + ay) / 2)} ${ax} ${ay}" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="2.5" fill="none"/>`;
    }).join('');
    const lazo = `<path d="M ${ax} ${ay} C ${ax - 22} ${ay - 15} ${ax - 26} ${ay + 11} ${ax} ${ay} Z M ${ax} ${ay} C ${ax + 22} ${ay - 15} ${ax + 26} ${ay + 11} ${ax} ${ay} Z" fill="${colorLazo}"/>` +
        `<path d="M ${ax} ${ay} q -4 12 -11 22 M ${ax} ${ay} q 4 12 9 23" stroke="${colorLazo}" stroke-width="4" stroke-linecap="round" fill="none"/>`;
    return cuerdas + dibujos.map((d) => d.svg).join('') + lazo;
}

/** Globo que sube desde abajo, con la cuerda saliendo de la tarjeta. */
function globoQueSube(x, y, color, escala, giro) {
    const { svg, nudo: [kx, ky] } = globo(x, y, color, escala, giro);
    return `<path d="M ${n(kx)} ${n(ky)} q -14 40 0 80 t 0 80" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="2.5" fill="none"/>` + svg;
}

function plantillaGlobos() {
    const azar = aleatorioCon('plantilla|globos');
    const defs =
        '<linearGradient id="fondo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22365F"/><stop offset="1" stop-color="#0E1731"/></linearGradient>' +
        '<radialGradient id="halo" cx="0.5" cy="0.55" r="0.5"><stop offset="0" stop-color="#3B5A9A" stop-opacity="0.5"/><stop offset="1" stop-color="#3B5A9A" stop-opacity="0"/></radialGradient>' +
        '<radialGradient id="volumen" cx="0.35" cy="0.3" r="0.8"><stop offset="0.5" stop-color="#000000" stop-opacity="0"/><stop offset="1" stop-color="#000000" stop-opacity="0.3"/></radialGradient>';
    return lienzo(defs,
        `<rect width="${L}" height="${L}" fill="url(#fondo)"/><rect width="${L}" height="${L}" fill="url(#halo)"/>` +
        destellos(azar, 14, ['#FFFFFF', '#F2B134']) +
        confeti(azar, 70) +
        ramo([[106, 150, '#E4572E', 1, -12], [224, 128, '#F2B134', 0.9, 10], [170, 250, '#4EA8DE', 0.82, 2]], [176, 382], '#F2B134') +
        ramo([[974, 150, '#4EA8DE', 1, 12], [856, 128, '#FF6F91', 0.9, -10], [910, 250, '#5DD39E', 0.82, -2]], [904, 382], '#FF6F91') +
        globoQueSube(210, 1040, '#5DD39E', 0.8, 14) +
        globoQueSube(880, 1050, '#FF6F91', 0.8, -12) +
        globoQueSube(92, 995, '#F2B134', 1.2, 10) +
        globoQueSube(992, 985, '#E4572E', 1.15, -8)
    );
}

// ── 2. Serpentinas ───────────────────────────────────────────────────────────

function serpentina(d, color, grosor) {
    return `<path d="${d}" stroke="#000000" stroke-opacity="0.22" stroke-width="${grosor}" fill="none" stroke-linecap="round" transform="translate(0 5)"/>` +
        `<path d="${d}" stroke="${color}" stroke-width="${grosor}" fill="none" stroke-linecap="round"/>`;
}

function plantillaSerpentinas() {
    const azar = aleatorioCon('plantilla|serpentinas');
    const defs =
        '<linearGradient id="fondo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4B1E63"/><stop offset="1" stop-color="#8A2C5C"/></linearGradient>' +
        '<radialGradient id="luz" cx="0.15" cy="0.1" r="0.6"><stop offset="0" stop-color="#8E4FB8" stop-opacity="0.45"/><stop offset="1" stop-color="#8E4FB8" stop-opacity="0"/></radialGradient>';
    const esquina = (colores) =>
        serpentina('M -30 330 C 50 260, 20 170, 100 140 S 200 170, 215 95 S 265 15, 320 -25', colores[0], 15) +
        serpentina('M -30 175 C 30 205, 75 110, 135 85 S 180 0, 240 -30', colores[1], 13) +
        serpentina('M -30 380 C 40 350, 90 395, 140 350 S 175 265, 255 285', colores[2], 12);
    return lienzo(defs,
        `<rect width="${L}" height="${L}" fill="url(#fondo)"/><rect width="${L}" height="${L}" fill="url(#luz)"/>` +
        confeti(azar, 150) +
        destellos(azar, 10, ['#FFFFFF']) +
        esquina(['#F2B134', '#4EA8DE', '#FF6F91']) +
        `<g transform="translate(${L} 0) scale(-1 1)">${esquina(['#E4572E', '#5DD39E', '#F2B134'])}</g>` +
        serpentina('M -40 850 C 120 785, 260 925, 420 855 S 690 795, 830 870 S 1010 930, 1120 845', '#E4572E', 15) +
        serpentina('M -40 965 C 140 905, 300 1020, 470 960 S 750 905, 900 975 S 1050 1010, 1120 950', '#5DD39E', 13) +
        serpentina('M -40 1055 C 160 1010, 340 1090, 520 1045 S 820 1000, 1120 1060', '#F2B134', 11)
    );
}

// ── 3. Luces ─────────────────────────────────────────────────────────────────

function foco(x, y, color) {
    return `<circle cx="${n(x)}" cy="${n(y + 24)}" r="30" fill="${color}" opacity="0.45" filter="url(#brillo)"/>` +
        `<rect x="${n(x - 6)}" y="${n(y - 2)}" width="12" height="11" rx="2" fill="#2B2840"/>` +
        `<ellipse cx="${n(x)}" cy="${n(y + 24)}" rx="11" ry="15" fill="${color}"/>` +
        `<ellipse cx="${n(x - 4)}" cy="${n(y + 18)}" rx="3" ry="5" fill="#FFFFFF" opacity="0.7"/>`;
}

/** Guirnalda de focos colgada en una curva (p0 → p2, combada hacia p1). */
function guirnalda([p0, p1, p2], focos, colores, desfase = 0) {
    const punto = (t, i) => (1 - t) ** 2 * p0[i] + 2 * (1 - t) * t * p1[i] + t ** 2 * p2[i];
    let svg = `<path d="M ${p0[0]} ${p0[1]} Q ${p1[0]} ${p1[1]} ${p2[0]} ${p2[1]}" stroke="#4A4380" stroke-width="3" fill="none"/>`;
    for (let i = 0; i < focos; i++) {
        const t = (i + 0.5) / focos;
        svg += foco(punto(t, 0), punto(t, 1), colores[(i + desfase) % colores.length]);
    }
    return svg;
}

function bokeh(azar, cantidad) {
    const colores = ['#FFD27A', '#FF8FB1', '#FFB38A', '#9FD8FF'];
    let svg = '';
    for (let puestos = 0, intentos = 0; puestos < cantidad && intentos < cantidad * 80; intentos++) {
        const r = 14 + azar() * 42;
        const x = azar() * L;
        const y = azar() * L;
        if (!libre(x, y, r)) continue;
        svg += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${elegir(azar, colores)}" opacity="${n(0.15 + azar() * 0.25)}" filter="url(#desenfoque)"/>`;
        puestos++;
    }
    return svg;
}

function plantillaLuces() {
    const azar = aleatorioCon('plantilla|luces');
    const defs =
        '<radialGradient id="fondo" cx="0.5" cy="0.45" r="0.8"><stop offset="0" stop-color="#2F2468"/><stop offset="1" stop-color="#100C26"/></radialGradient>' +
        '<filter id="desenfoque" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>' +
        '<filter id="brillo" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="9"/></filter>';
    const estrellas = puntosLibres(azar, 70, 4)
        .map(([x, y]) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(0.8 + azar() * 1.4)}" fill="#FFFFFF" opacity="${n(0.3 + azar() * 0.5)}"/>`)
        .join('');
    const focos = ['#FFD27A', '#FF6F91', '#5DD39E', '#4EA8DE', '#F2B134', '#E4572E'];
    return lienzo(defs,
        `<rect width="${L}" height="${L}" fill="url(#fondo)"/>` +
        estrellas +
        bokeh(azar, 36) +
        destellos(azar, 16, ['#FFFFFF', '#FFD27A']) +
        guirnalda([[-30, 50], [140, 330], [290, -30]], 5, focos) +
        guirnalda([[1110, 50], [940, 330], [790, -30]], 5, focos, 3) +
        guirnalda([[-30, 930], [540, 1130], [1110, 930]], 12, focos, 2) +
        guirnalda([[-30, 790], [540, 1010], [1110, 790]], 14, focos)
    );
}

// ── Logo de ejemplo ("Tu logo aquí") ─────────────────────────────────────────

async function logoDeEjemplo() {
    const fuente = (archivo) => fs.readFile(path.join(DIR_ASSETS, 'fuentes', archivo));
    const fonts = [
        { name: 'Poppins', weight: 600, style: 'normal', data: await fuente('poppins-latin-600-normal.woff') },
        { name: 'Poppins', weight: 800, style: 'normal', data: await fuente('poppins-latin-800-normal.woff') }
    ];
    const TINTA = '#2B3445';
    const GRIS = '#8A94A6';
    const icono = svgComoDataUri(
        '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">' +
        `<rect x="6" y="6" width="108" height="108" rx="24" fill="none" stroke="${TINTA}" stroke-width="7"/>` +
        '<circle cx="80" cy="40" r="12" fill="#F2B134"/>' +
        '<path d="M18 94 L46 58 L64 80 L78 64 L102 94 Z" fill="#E4572E"/></svg>'
    );
    const [ancho, alto] = [620, 280];
    // Marco punteado dibujado aparte (el borde punteado de satori se corta en los lados).
    const marco = svgComoDataUri(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}">` +
        `<rect x="12.5" y="12.5" width="${ancho - 25}" height="${alto - 25}" rx="34" fill="none" ` +
        `stroke="${GRIS}" stroke-width="5" stroke-dasharray="14 10" stroke-linecap="round"/></svg>`
    );
    const arbol = h('div', {
        display: 'flex', position: 'relative', width: ancho, height: alto,
        alignItems: 'center', justifyContent: 'center', fontFamily: 'Poppins'
    },
    img(marco, { position: 'absolute', left: 0, top: 0, width: ancho, height: alto }),
    img(icono, { width: 124, height: 124, marginRight: 30 }),
    h('div', { display: 'flex', flexDirection: 'column' },
        h('div', { fontSize: 66, fontWeight: 800, lineHeight: 1.05, color: TINTA }, 'TU LOGO'),
        h('div', { fontSize: 66, fontWeight: 800, lineHeight: 1.05, color: '#E4572E' }, 'AQUÍ'),
        h('div', { marginTop: 6, fontSize: 21, fontWeight: 600, letterSpacing: 2, color: GRIS }, 'LOGO DE TU EMPRESA')
    ));
    const svg = await satori(arbol, { width: ancho, height: alto, fonts });
    return new Resvg(svg, { fitTo: { mode: 'width', value: ancho }, font: { loadSystemFonts: false } }).render().asPng();
}

// ─────────────────────────────────────────────────────────────────────────────

const PLANTILLAS = [
    ['plantilla_1.jpg', plantillaGlobos],
    ['plantilla_2.jpg', plantillaSerpentinas],
    ['plantilla_3.jpg', plantillaLuces]
];

const destino = process.argv[2] ? path.resolve(process.argv[2]) : DIR_ASSETS;
await fs.mkdir(path.join(destino, 'marca'), { recursive: true });
for (const [archivo, dibujar] of PLANTILLAS) {
    const png = new Resvg(dibujar(), { fitTo: { mode: 'width', value: L } }).render().asPng();
    const jpg = await sharp(png).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
    await fs.writeFile(path.join(destino, archivo), jpg);
    console.log(`✅ ${path.join(destino, archivo)} (${Math.round(jpg.length / 1024)} KB)`);
}
const logo = await logoDeEjemplo();
await fs.writeFile(path.join(destino, 'marca', 'tu-logo-aqui.png'), logo);
console.log(`✅ ${path.join(destino, 'marca', 'tu-logo-aqui.png')} (${Math.round(logo.length / 1024)} KB)`);
