//src/tarjetas/disenos.js
// Los tres diseños de tarjeta. Cada uno es una idea distinta, no el mismo con otro color:
//
//   confeti    Festivo. Degradado de la marca, confeti distinto para cada persona,
//              la edad como sticker. Pensado para estudiantes y clientes jóvenes.
//   editorial  Sobrio. Papel crema, nombre en letra de revista, la edad gigante de
//              fondo. Pensado para profesores, personal y clientes adultos.
//   pase       Un "pase de abordar" de cumpleaños: de 24 a 25 años, puerta, asiento
//              y un código. El cupón de regalo encaja como el código del pase.
//
// Todos reciben los mismos datos (ver crearTarjeta en index.js).
import {
    LADO, h, img, tamanoQueCabe, aleatorioCon, mezclar, conAlfa, svgComoDataUri, encajar
} from './motor.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
    'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export const fechaLarga = ({ dia, mes, anio }) => `${dia} de ${MESES[mes - 1]} de ${anio}`;
const anos = (n) => (Number(n) === 1 ? 'año' : 'años');
export const fechaCorta = ({ dia, mes, anio }) =>
    `${String(dia).padStart(2, '0')} ${MESES[mes - 1].slice(0, 3).toUpperCase()} ${anio}`;

// ─────────────────────────────────────────────────────────────────────────────
// 1. CONFETI
// ─────────────────────────────────────────────────────────────────────────────
export function confeti(d) {
    const { marca } = d;
    const profundo = mezclar(marca.primario, '#000000', 0.5);
    const conCupon = Boolean(d.cupon);
    // El nombre va en una línea si cabe con letra grande; si no, en dos.
    const enUnaLinea = tamanoQueCabe(d.nombre, { ancho: 840, maximo: 118, minimo: 40, proporcion: 0.64 });
    const tamNombre = enUnaLinea >= 76
        ? enUnaLinea
        : tamanoQueCabe(d.nombre, { ancho: 840, maximo: 96, minimo: 46, proporcion: 0.64, lineas: 2 });
    const colores = [marca.secundario, marca.acento, '#FFFFFF', mezclar(marca.primario, '#FFFFFF', 0.55)];
    // Arriba a la izquierda, el logo; sin logo, el nombre del negocio en la misma etiqueta.
    const tamMarca = tamanoQueCabe(marca.nombre, { ancho: 380, maximo: 28, minimo: 18, proporcion: 0.58 });
    const anchoMarca = d.logo
        ? encajar(d.logo, 230, 86).width + 56
        : Math.min(436, Math.round(marca.nombre.length * tamMarca * 0.58) + 56);

    return h('div', {
        display: 'flex', position: 'relative', width: LADO, height: LADO, fontFamily: 'Poppins',
        backgroundImage: `linear-gradient(160deg, ${profundo} 0%, ${marca.primario} 100%)`
    },
        img(svgComoDataUri(svgConfeti(d.semilla, colores, 48 + anchoMarca)), { position: 'absolute', top: 0, left: 0, width: LADO, height: LADO }),

        (d.logo || marca.nombre) && h('div', {
            position: 'absolute', top: 48, left: 48, display: 'flex', alignItems: 'center',
            padding: d.logo ? '16px 28px' : '18px 28px', backgroundColor: '#FFFFFF', borderRadius: 999
        },
            d.logo
                ? img(d.logo.uri, encajar(d.logo, 230, 86))
                : h('div', { display: 'flex', fontSize: tamMarca, fontWeight: 600, color: profundo }, marca.nombre)
        ),

        // La edad, como un sticker pegado en la esquina.
        h('div', {
            position: 'absolute', top: 40, right: 52, width: 204, height: 204, borderRadius: 999,
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            backgroundColor: marca.secundario, border: '8px solid #FFFFFF', transform: 'rotate(10deg)'
        },
            h('div', { display: 'flex', fontSize: 88, fontWeight: 800, lineHeight: 1, color: marca.tinta }, String(d.edad)),
            h('div', { display: 'flex', fontSize: 24, fontWeight: 600, letterSpacing: 4, color: marca.tinta }, anos(d.edad).toUpperCase())
        ),

        h('div', {
            position: 'absolute', top: 250, left: 60, right: 60, bottom: conCupon ? 250 : 80,
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center'
        },
            h('div', { display: 'flex', fontFamily: 'Dancing Script', fontSize: 112, lineHeight: 1.1, color: '#FFFFFF' }, '¡Feliz cumpleaños!'),
            h('div', {
                display: 'flex', marginTop: 14, textAlign: 'center', justifyContent: 'center', textWrap: 'balance',
                fontSize: tamNombre, fontWeight: 800, lineHeight: 1.04, color: '#FFFFFF', textTransform: 'uppercase'
            }, d.nombre),
            h('div', { display: 'flex', marginTop: 28, width: 120, height: 8, borderRadius: 4, backgroundColor: marca.secundario }),
            h('div', {
                display: 'flex', marginTop: 26, maxWidth: 820, textAlign: 'center', justifyContent: 'center', textWrap: 'balance',
                fontSize: tamanoQueCabe(d.frase, { ancho: 820, maximo: 34, minimo: 24, proporcion: 0.5, lineas: 3 }),
                lineHeight: 1.35, color: conAlfa('#FFFFFF', 0.92)
            }, d.frase)
        ),

        conCupon && ticketConfeti(d)
    );
}

function ticketConfeti({ marca, cupon }) {
    return h('div', {
        position: 'absolute', left: 64, right: 64, bottom: 56, height: 168, display: 'flex', alignItems: 'center',
        padding: '0 36px', backgroundColor: '#FFFFFF', borderRadius: 28, border: `4px dashed ${marca.secundario}`
    },
        h('div', { display: 'flex', flexDirection: 'column', flexGrow: 1, flexShrink: 1, paddingRight: 24 },
            h('div', { display: 'flex', fontSize: 21, fontWeight: 600, letterSpacing: 4, color: marca.acento }, 'TU REGALO DE CUMPLEAÑOS'),
            h('div', {
                display: 'flex', marginTop: 6, fontWeight: 600, lineHeight: 1.2, color: marca.tinta,
                fontSize: tamanoQueCabe(cupon.texto, { ancho: 540, maximo: 36, minimo: 22, proporcion: 0.56, lineas: 2 })
            }, cupon.texto)
        ),
        h('div', { display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0 },
            h('div', {
                display: 'flex', padding: '10px 18px', borderRadius: 14, backgroundColor: mezclar(marca.secundario, '#FFFFFF', 0.72),
                fontWeight: 600, fontSize: 30, letterSpacing: 2, color: marca.tinta
            }, cupon.codigo),
            h('div', { display: 'flex', marginTop: 8, fontSize: 19, color: mezclar(marca.tinta, '#FFFFFF', 0.35) }, `Válido hasta el ${cupon.venceCorto}`)
        )
    );
}

/**
 * Confeti al azar pero fijo para cada persona y año. Deja libres el texto, la
 * edad y la etiqueta de la marca (que mide `finMarca` px desde la izquierda).
 */
function svgConfeti(semilla, colores, finMarca = 280) {
    const azar = aleatorioCon(`confeti|${semilla}`);
    const r1 = (n) => Math.round(n * 10) / 10;
    const piezas = [];
    for (let intento = 0; piezas.length < 70 && intento < 3000; intento++) {
        const x = azar() * LADO;
        const y = azar() * LADO;
        if (x > 80 && x < 1000 && y > 250 && y < 960) continue; // el texto
        if (x > 790 && y < 280) continue;                       // la edad
        if (x < finMarca + 30 && y < 200) continue;             // el logo o el nombre
        const color = colores[Math.floor(azar() * colores.length)];
        const giro = Math.round(azar() * 360);
        const mover = `transform="translate(${r1(x)} ${r1(y)}) rotate(${giro})"`;
        const tipo = azar();
        if (tipo < 0.4) {
            const an = 14 + azar() * 22;
            const al = 7 + azar() * 7;
            piezas.push(`<rect x="${r1(-an / 2)}" y="${r1(-al / 2)}" width="${r1(an)}" height="${r1(al)}" rx="2" fill="${color}" ${mover}/>`);
        } else if (tipo < 0.65) {
            piezas.push(`<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(4 + azar() * 8)}" fill="${color}"/>`);
        } else if (tipo < 0.85) {
            const s = 10 + azar() * 12;
            piezas.push(`<path d="M0 ${r1(-s)} L${r1(s * 0.87)} ${r1(s / 2)} L${r1(-s * 0.87)} ${r1(s / 2)} Z" fill="${color}" ${mover}/>`);
        } else {
            const s = 9 + azar() * 7;
            piezas.push(`<path d="M${r1(-2 * s)} 0 q${r1(s / 2)} ${r1(-s)} ${r1(s)} 0 t${r1(s)} 0 t${r1(s)} 0 t${r1(s)} 0" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" ${mover}/>`);
        }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${LADO}" height="${LADO}" viewBox="0 0 ${LADO} ${LADO}">${piezas.join('')}</svg>`;
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. EDITORIAL
// ─────────────────────────────────────────────────────────────────────────────
export function editorial(d) {
    const { marca } = d;
    const papel = '#F7F2E9';
    const conCupon = Boolean(d.cupon);
    const tintaSuave = mezclar(marca.tinta, papel, 0.38);
    const numero = String(d.edad);

    return h('div', {
        display: 'flex', position: 'relative', width: LADO, height: LADO, overflow: 'hidden',
        backgroundColor: papel, fontFamily: 'Fraunces', color: marca.tinta
    },
        // La edad, gigante y muy clara, asomando por la esquina.
        h('div', {
            position: 'absolute', right: -70, bottom: -170, display: 'flex',
            fontSize: numero.length > 2 ? 500 : 640, fontWeight: 900, lineHeight: 1, letterSpacing: -22,
            color: mezclar(marca.primario, papel, 0.74)
        }, numero),

        h('div', { position: 'absolute', top: 36, left: 36, right: 36, bottom: 36, display: 'flex', border: `2px solid ${mezclar(marca.tinta, papel, 0.72)}` }),

        h('div', {
            position: 'absolute', top: 104, left: 104, right: 104, bottom: 96,
            display: 'flex', flexDirection: 'column', justifyContent: 'space-between'
        },
            h('div', { display: 'flex', flexDirection: 'column' },
                h('div', { display: 'flex', fontFamily: 'Poppins', fontSize: 26, fontWeight: 600, letterSpacing: 10, color: marca.acento }, 'FELIZ CUMPLEAÑOS'),
                h('div', { display: 'flex', marginTop: 26, width: 110, height: 5, backgroundColor: marca.primario }),
                h('div', {
                    display: 'flex', marginTop: 34, maxWidth: 850, fontWeight: 700, lineHeight: 1.02, letterSpacing: -1, textWrap: 'balance',
                    fontSize: tamanoQueCabe(d.nombre, { ancho: 850, maximo: 128, minimo: 54, proporcion: 0.56, lineas: 2 })
                }, d.nombre),
                h('div', {
                    display: 'flex', marginTop: 30, maxWidth: 700, fontStyle: 'italic', fontWeight: 400, lineHeight: 1.3, color: tintaSuave, textWrap: 'pretty',
                    fontSize: tamanoQueCabe(d.frase, { ancho: 700, maximo: 40, minimo: 26, proporcion: 0.45, lineas: 3 })
                }, d.frase)
            ),
            h('div', { display: 'flex', flexDirection: 'column' },
                conCupon && cajaCuponEditorial(d, papel),
                h('div', { display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: conCupon ? 34 : 0 },
                    d.logo
                        ? img(d.logo.uri, encajar(d.logo, 240, 120))
                        : h('div', {
                            display: 'flex', maxWidth: 380, fontFamily: 'Poppins', fontWeight: 600, lineHeight: 1.2,
                            fontSize: tamanoQueCabe(marca.nombre, { ancho: 380, maximo: 28, minimo: 18, proporcion: 0.58, lineas: 2 })
                        }, marca.nombre),
                    h('div', { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', fontFamily: 'Poppins', fontSize: 21, letterSpacing: 4, color: tintaSuave },
                        h('div', { display: 'flex' }, `${d.edad} ${anos(d.edad).toUpperCase()}`),
                        h('div', { display: 'flex', marginTop: 4 }, fechaLarga(d.fecha).toUpperCase())
                    )
                )
            )
        )
    );
}

function cajaCuponEditorial({ marca, cupon }, papel) {
    return h('div', {
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '24px 30px', border: `2px solid ${marca.tinta}`, backgroundColor: papel
    },
        h('div', { display: 'flex', flexDirection: 'column', flexShrink: 1, paddingRight: 20 },
            h('div', { display: 'flex', fontFamily: 'Poppins', fontSize: 18, fontWeight: 600, letterSpacing: 6, color: marca.acento }, 'UN REGALO PARA TI'),
            h('div', {
                display: 'flex', marginTop: 6, fontWeight: 700, lineHeight: 1.2,
                fontSize: tamanoQueCabe(cupon.texto, { ancho: 480, maximo: 34, minimo: 22, proporcion: 0.5, lineas: 2 })
            }, cupon.texto)
        ),
        h('div', { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', flexShrink: 0 },
            h('div', { display: 'flex', fontFamily: 'Poppins', fontWeight: 600, fontSize: 30, letterSpacing: 2 }, cupon.codigo),
            h('div', { display: 'flex', marginTop: 4, fontFamily: 'Poppins', fontSize: 18, color: mezclar(marca.tinta, papel, 0.4) }, `Válido hasta el ${cupon.venceCorto}`)
        )
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. PASE DE ABORDAR
// ─────────────────────────────────────────────────────────────────────────────
const PASE = { arriba: 230, izquierda: 60, alto: 560, principal: 690 };
const ALTO_CABECERA = 96;
const MARGEN_SOMBRA = 90;

/**
 * El papel del pase: blanco, esquinas redondeadas, cabecera de color, sombra y
 * dos muescas semicirculares recortadas en la línea de corte (dejan ver el fondo).
 */
function svgPapelDelPase({ ancho, cabecera }) {
    const alto = PASE.alto;
    const corte = PASE.principal + 2; // centro de la perforación
    const r = 36;                     // radio de las esquinas
    const m = 22;                     // radio de las muescas
    const forma = `M${r} 0 H${corte - m} A${m} ${m} 0 0 0 ${corte + m} 0 H${ancho - r} ` +
        `A${r} ${r} 0 0 1 ${ancho} ${r} V${alto - r} A${r} ${r} 0 0 1 ${ancho - r} ${alto} ` +
        `H${corte + m} A${m} ${m} 0 0 0 ${corte - m} ${alto} H${r} A${r} ${r} 0 0 1 0 ${alto - r} ` +
        `V${r} A${r} ${r} 0 0 1 ${r} 0 Z`;
    const g = MARGEN_SOMBRA;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho + 2 * g}" height="${alto + 2 * g}" viewBox="${-g} ${-g} ${ancho + 2 * g} ${alto + 2 * g}">` +
        `<defs><filter id="sombra" x="-15%" y="-20%" width="130%" height="150%">` +
        `<feDropShadow dx="0" dy="22" stdDeviation="22" flood-color="#000000" flood-opacity="0.2"/></filter>` +
        `<clipPath id="forma"><path d="${forma}"/></clipPath></defs>` +
        `<path d="${forma}" fill="#FFFFFF" filter="url(#sombra)"/>` +
        `<rect x="0" y="0" width="${corte}" height="${ALTO_CABECERA}" fill="${cabecera}" clip-path="url(#forma)"/>` +
        `<path d="M${corte} ${m + 14} V${alto - m - 14}" stroke="#D9DCE1" stroke-width="4" stroke-dasharray="12 10"/>` +
        `</svg>`;
}

export function pase(d) {
    const { marca } = d;
    const conCupon = Boolean(d.cupon);
    const gris = '#8A8F98';
    const cabecera = mezclar(marca.primario, '#000000', 0.35);
    const anchoPase = LADO - 2 * PASE.izquierda;
    const codigo = d.cupon?.codigo ?? numeroDePase(d.semilla);
    const titulo = `¡Feliz cumpleaños, ${d.nombreCorto}!`;

    const etiqueta = (texto) => h('div', { display: 'flex', fontSize: 17, fontWeight: 600, letterSpacing: 3, color: gris }, texto);
    const campo = (texto, valor) => h('div', { display: 'flex', flexDirection: 'column' },
        etiqueta(texto),
        h('div', { display: 'flex', marginTop: 4, fontFamily: 'Space Mono', fontWeight: 700, fontSize: 27, color: marca.tinta }, valor)
    );
    const tramo = (texto, numero, color) => h('div', { display: 'flex', flexDirection: 'column' },
        etiqueta(texto),
        h('div', { display: 'flex', alignItems: 'flex-end' },
            h('div', { display: 'flex', fontSize: 78, fontWeight: 800, lineHeight: 1, color }, String(numero)),
            h('div', { display: 'flex', marginLeft: 8, marginBottom: 10, fontSize: 24, fontWeight: 600, color }, anos(numero))
        )
    );
    return h('div', {
        display: 'flex', position: 'relative', width: LADO, height: LADO, fontFamily: 'Poppins',
        backgroundImage: `linear-gradient(135deg, ${marca.secundario} 0%, ${marca.acento} 100%)`
    },
        h('div', { position: 'absolute', top: -160, right: -120, width: 460, height: 460, borderRadius: 999, display: 'flex', backgroundColor: conAlfa('#FFFFFF', 0.12) }),
        h('div', { position: 'absolute', bottom: -200, left: -140, width: 520, height: 520, borderRadius: 999, display: 'flex', backgroundColor: conAlfa('#FFFFFF', 0.1) }),

        h('div', {
            position: 'absolute', top: 70, left: 40, right: 40, display: 'flex', justifyContent: 'center',
            fontFamily: 'Dancing Script', color: '#FFFFFF',
            fontSize: tamanoQueCabe(titulo, { ancho: 980, maximo: 96, minimo: 56, proporcion: 0.44 })
        }, titulo),

        // El papel del pase (con sombra y las muescas recortadas de verdad) va
        // dibujado aparte; encima se colocan los textos.
        img(svgComoDataUri(svgPapelDelPase({ ancho: anchoPase, cabecera })), {
            position: 'absolute', top: PASE.arriba - MARGEN_SOMBRA, left: PASE.izquierda - MARGEN_SOMBRA,
            width: anchoPase + 2 * MARGEN_SOMBRA, height: PASE.alto + 2 * MARGEN_SOMBRA
        }),

        h('div', {
            position: 'absolute', top: PASE.arriba, left: PASE.izquierda, width: anchoPase, height: PASE.alto, display: 'flex'
        },
            h('div', { display: 'flex', flexDirection: 'column', width: PASE.principal },
                h('div', {
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    height: ALTO_CABECERA, padding: '0 40px'
                },
                    h('div', { display: 'flex', fontSize: 29, fontWeight: 800, letterSpacing: 5, color: '#FFFFFF' }, 'PASE DE CUMPLEAÑOS'),
                    h('div', { display: 'flex', fontFamily: 'Space Mono', fontSize: 22, fontWeight: 700, color: marca.secundario }, 'CLASE VIP')
                ),
                h('div', { display: 'flex', flexDirection: 'column', justifyContent: 'space-between', flexGrow: 1, padding: '32px 40px 36px' },
                    h('div', { display: 'flex', flexDirection: 'column' },
                        etiqueta('PASAJERO/A'),
                        h('div', {
                            display: 'flex', marginTop: 6, fontWeight: 800, lineHeight: 1.08, color: marca.tinta, textTransform: 'uppercase', textWrap: 'balance',
                            fontSize: tamanoQueCabe(d.nombre, { ancho: 600, maximo: 56, minimo: 30, proporcion: 0.74, lineas: 2 })
                        }, d.nombre)
                    ),
                    h('div', { display: 'flex', alignItems: 'flex-end' },
                        tramo('DESDE', Math.max(0, d.edad - 1), gris),
                        img(svgComoDataUri(svgFlecha(gris)), { width: 96, height: 32, margin: '0 26px 26px' }),
                        tramo('HACIA', d.edad, mezclar(marca.primario, '#000000', 0.12))
                    ),
                    h('div', { display: 'flex', justifyContent: 'space-between' },
                        campo('FECHA', fechaCorta(d.fecha)),
                        campo('PUERTA', marca.corto),
                        campo('ASIENTO', '1A')
                    )
                )
            ),
            h('div', { display: 'flex', width: 4 }), // la perforación (dibujada en el papel)
            h('div', { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', flexGrow: 1, padding: '36px 20px 30px' },
                d.logo
                    ? img(d.logo.uri, encajar(d.logo, 200, 116))
                    : h('div', {
                        display: 'flex', textAlign: 'center', justifyContent: 'center', textWrap: 'balance', lineHeight: 1.15,
                        fontWeight: 800, color: cabecera,
                        fontSize: tamanoQueCabe(marca.nombre || marca.corto, { ancho: 210, maximo: 30, minimo: 18, proporcion: 0.62, lineas: 2 })
                    }, marca.nombre || marca.corto),
                img(svgComoDataUri(svgCodigoBarras(codigo, marca.tinta)), { width: 200, height: 140 }),
                h('div', { display: 'flex', flexDirection: 'column', alignItems: 'center' },
                    etiqueta(conCupon ? 'CÓDIGO REGALO' : 'N.º DE PASE'),
                    h('div', {
                        display: 'flex', marginTop: 4, fontWeight: 600, letterSpacing: 1, color: marca.tinta,
                        fontSize: tamanoQueCabe(codigo, { ancho: 210, maximo: 25, minimo: 16, proporcion: 0.72 })
                    }, codigo)
                )
            )
        ),

        h('div', {
            position: 'absolute', top: PASE.arriba + PASE.alto + 30, left: 80, right: 80, bottom: 40,
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#FFFFFF'
        },
            conCupon
                ? [
                    h('div', { display: 'flex', fontSize: 21, fontWeight: 600, letterSpacing: 5, color: conAlfa('#FFFFFF', 0.92) }, 'PRESENTA ESTE PASE Y RECIBE'),
                    h('div', {
                        display: 'flex', marginTop: 8, textAlign: 'center', justifyContent: 'center', textWrap: 'balance', fontWeight: 800, lineHeight: 1.15,
                        fontSize: tamanoQueCabe(d.cupon.texto, { ancho: 900, maximo: 46, minimo: 26, proporcion: 0.62, lineas: 2 })
                    }, d.cupon.texto),
                    h('div', { display: 'flex', marginTop: 10, fontSize: 22, color: conAlfa('#FFFFFF', 0.92) }, `Válido hasta el ${d.cupon.venceLargo}`)
                ]
                : h('div', {
                    display: 'flex', textAlign: 'center', justifyContent: 'center', textWrap: 'balance', lineHeight: 1.35,
                    fontSize: tamanoQueCabe(d.frase, { ancho: 900, maximo: 34, minimo: 24, proporcion: 0.5, lineas: 3 })
                }, d.frase)
        )
    );
}

function numeroDePase(semilla) {
    const azar = aleatorioCon(`pase|${semilla}`);
    return `BB-${String(Math.floor(azar() * 9000) + 1000)}`;
}

function svgFlecha(color) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="32" viewBox="0 0 96 32">` +
        `<path d="M2 16 H78" stroke="${color}" stroke-width="5" stroke-linecap="round"/>` +
        `<path d="M70 4 L94 16 L70 28 Z" fill="${color}"/></svg>`;
}

/** Código de barras decorativo (no se escanea): cambia con el código del pase. */
function svgCodigoBarras(texto, color) {
    const azar = aleatorioCon(`barras|${texto}`);
    const barras = [];
    let x = 0;
    while (x < 196) {
        const ancho = 2 + Math.floor(azar() * 4) * 2;
        if (azar() > 0.3) barras.push(`<rect x="${x}" y="0" width="${ancho}" height="140" fill="${color}"/>`);
        x += ancho + 2 + Math.floor(azar() * 3) * 2;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="140" viewBox="0 0 200 140">${barras.join('')}</svg>`;
}
