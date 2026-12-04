// Tarjetas 2.0: que cada diseño se dibuje bien con cualquier nombre, que la
// hoja Configuracion mande y que un fallo de dibujo nunca deje a nadie sin tarjeta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import fs from 'fs/promises';
import { existsSync } from 'fs';
import os from 'os';
import path from 'path';
import {
    crearTarjeta, disenoPara, marcaDesdeConfig, nombreBonito, siglasDe, textoParaTarjeta,
    fraseDesdeConfig, logoQueToca, logoDesdeConfig, MARCA_POR_DEFECTO, LOGO_DE_EJEMPLO
} from '../src/tarjetas/index.js';
import { cuponPara } from '../src/cupon.js';

const HOY = { anio: 2026, mes: 12, dia: 3 };
const CUPON = cuponPara({
    config: { cupon_texto: 'Un postre gratis en tu próxima visita' }, rol: 'Estudiante',
    nombreCompleto: 'María Ejemplo', telefono: '593990000000', hoy: HOY, secreto: 'prueba', prefijo: 'DEMO'
});

/** Una carpeta de marca vacía (como la de un negocio que aún no puso su logo). */
async function carpetaDeMarca(t) {
    const carpeta = await fs.mkdtemp(path.join(os.tmpdir(), 'marca-'));
    t.after(() => fs.rm(carpeta, { recursive: true, force: true }));
    return carpeta;
}

async function comprobarTarjeta(imagen) {
    assert.ok(Buffer.isBuffer(imagen));
    assert.deepEqual([...imagen.subarray(0, 3)], [0xff, 0xd8, 0xff], 'debe ser un JPEG');
    const { width, height } = await sharp(imagen).metadata();
    assert.deepEqual([width, height], [1080, 1080]);
}

for (const diseno of ['confeti', 'editorial', 'pase']) {
    test(`diseño ${diseno}: se dibuja con y sin cupón, también con nombres raros o muy largos`, async () => {
        const datos = { nombre: 'María Ejemplo', edad: 25, rol: 'Estudiante', fecha: HOY, diseno };
        await comprobarTarjeta(await crearTarjeta(datos));
        await comprobarTarjeta(await crearTarjeta({ ...datos, cupon: CUPON }));
        await comprobarTarjeta(await crearTarjeta({
            ...datos,
            nombre: 'Ana & José <Núñez> "D\'Ávila" Villacrés de la Torre Montalvo Hidalgo',
            edad: 104,
            config: { tarjeta_frase: '🎉 ¡Que lo pases genial! 🎂 ' + 'muy '.repeat(60) }
        }));
    });
}

test('la misma persona y año dan exactamente la misma tarjeta (el confeti no cambia al reintentar)', async () => {
    const datos = { nombre: 'María Ejemplo', edad: 25, rol: 'Estudiante', fecha: HOY, diseno: 'confeti' };
    const a = await crearTarjeta(datos);
    const b = await crearTarjeta(datos);
    assert.ok(a.equals(b));
});

test('si un diseño falla, sale la tarjeta clásica y queda un aviso', async () => {
    const avisos = [];
    const tarjeta = await crearTarjeta(
        { nombre: 'María Ejemplo', edad: 25, rol: 'Estudiante', fecha: HOY, diseno: 'no-existe' },
        { warn: (m) => avisos.push(m) }
    );
    await comprobarTarjeta(tarjeta);
    assert.match(avisos.join('\n'), /tarjeta clásica/);
});

test('qué diseño toca: auto, por rol, variado y valores mal escritos', () => {
    const avisos = [];
    const logger = { warn: (m) => avisos.push(m) };
    assert.equal(disenoPara({ edad: 25 }), 'confeti');
    assert.equal(disenoPara({ edad: 45 }), 'editorial');
    assert.equal(disenoPara({ edad: 45, cupon: CUPON }), 'pase', 'con cupón, el pase');
    assert.equal(disenoPara({ edad: 25, config: { tarjeta_diseno: 'Editorial' } }), 'editorial');
    assert.equal(disenoPara({ edad: 25, config: { tarjeta_diseno: 'clásica' } }), 'clasica');
    assert.equal(disenoPara({ edad: 25, config: { tarjeta_diseno: 'pase de abordar' } }), 'pase');
    assert.equal(
        disenoPara({ rol: 'Profesor', edad: 25, config: { tarjeta_diseno: 'confeti', tarjeta_diseno_profesor: 'editorial' } }),
        'editorial'
    );
    const variado = disenoPara({ edad: 25, config: { tarjeta_diseno: 'variado' }, semilla: 'maría|2026' });
    assert.ok(['confeti', 'editorial', 'pase'].includes(variado));
    assert.equal(disenoPara({ edad: 25, config: { tarjeta_diseno: 'variado' }, semilla: 'maría|2026' }), variado);

    assert.equal(disenoPara({ edad: 25, config: { tarjeta_diseno: 'brillante' } }, logger), 'confeti');
    assert.match(avisos.join('\n'), /no existe/);
});

test('la marca sale de la hoja, con colores neutros por defecto', () => {
    const porDefecto = marcaDesdeConfig({ nombre_escuela: '*Centro de Idiomas Ejemplo*' });
    assert.equal(porDefecto.primario, MARCA_POR_DEFECTO.primario);
    assert.equal(porDefecto.nombre, 'Centro de Idiomas Ejemplo', 'sin los asteriscos de negrita de WhatsApp');
    assert.equal(porDefecto.corto, 'CIE');

    const propia = marcaDesdeConfig({ marca_nombre: 'Barbería Don Lucho', marca_color: '1E3A8A', marca_color_2: '#fb0', marca_color_3: 'rojo' });
    assert.equal(propia.nombre, 'Barbería Don Lucho');
    assert.equal(propia.corto, 'BDL');
    assert.equal(propia.primario, '#1E3A8A');
    assert.equal(propia.secundario, '#fb0');
    assert.equal(propia.acento, MARCA_POR_DEFECTO.acento, 'un color mal escrito no rompe la tarjeta');
    assert.equal(marcaDesdeConfig({ marca_siglas: 'Mi Spa' }).corto, 'MS');
});

test('sin logo del negocio va el de ejemplo "Tu logo aquí", con un solo aviso por ejecución', async (t) => {
    const carpeta = await carpetaDeMarca(t);
    assert.ok(existsSync(LOGO_DE_EJEMPLO), 'el logo de ejemplo viene en el repositorio');
    const avisos = [];
    const logger = { warn: (m) => avisos.push(m) };

    assert.equal(logoQueToca({}, { carpeta }).tipo, 'ejemplo');
    const logo = await logoDesdeConfig({}, logger, { carpeta });
    assert.ok(logo.uri.startsWith('data:image/png;base64,'));
    assert.ok(Buffer.isBuffer(logo.png));
    await logoDesdeConfig({}, logger, { carpeta });
    assert.equal(avisos.length, 1, 'el aviso sale una vez, no en cada tarjeta');
    assert.match(avisos[0], /assets\/marca\/logo\.png.*Tu logo aquí/);
});

test('con el logo del negocio va ese; con marca_logo = ninguno, ninguno; un nombre mal escrito avisa', async (t) => {
    const carpeta = await carpetaDeMarca(t);
    await sharp({ create: { width: 40, height: 20, channels: 3, background: '#1E3A8A' } })
        .png().toFile(path.join(carpeta, 'logo.png'));
    const avisos = [];
    const logger = { warn: (m) => avisos.push(m) };

    assert.equal(logoQueToca({}, { carpeta }).tipo, 'propio');
    const logo = await logoDesdeConfig({}, logger, { carpeta });
    assert.deepEqual([logo.ancho, logo.alto], [40, 20]);
    assert.equal(logoQueToca({ marca_logo: 'Ninguno' }, { carpeta }).tipo, 'ninguno');
    assert.equal(await logoDesdeConfig({ marca_logo: 'no' }, logger, { carpeta }), null);
    assert.deepEqual(avisos, []);

    const malEscrito = logoQueToca({ marca_logo: 'logo-nuevo.png' }, { carpeta });
    assert.equal(malEscrito.tipo, 'ejemplo');
    assert.match(malEscrito.aviso, /"logo-nuevo\.png".*Tu logo aquí/);
});

test('los nombres escritos todo en mayúsculas o minúsculas se ven bien', () => {
    assert.equal(nombreBonito('MARÍA JOSÉ DE LA TORRE'), 'María José de la Torre');
    assert.equal(nombreBonito('  ana-maría   o\'neil '), 'Ana-María O\'Neil');
    assert.equal(nombreBonito('McDonald Pérez'), 'McDonald Pérez', 'si está escrito a mano, se respeta');
});

test('siglas: una palabra en mayúsculas del nombre, o las iniciales', () => {
    assert.equal(siglasDe('Academia de Idiomas CIDE'), 'CIDE');
    assert.equal(siglasDe('Escuela de Idiomas del Valle'), 'EIV');
    assert.equal(siglasDe('ACADEMIA DE INGLÉS'), 'AI', 'todo en mayúsculas: las iniciales');
    assert.equal(siglasDe('DEMO'), 'DEMO', 'una sola palabra: la palabra, no su inicial');
    assert.equal(siglasDe('Zara'), 'ZARA');
    assert.equal(siglasDe('La Casona'), 'CASONA');
    assert.equal(siglasDe('Panadería'), 'PANADE', 'como mucho 6 letras');
    assert.equal(marcaDesdeConfig({ marca_siglas: 'Demo' }).corto, 'DEMO');
    assert.equal(siglasDe(''), '');
});

test('el texto de la tarjeta va sin emojis y con un largo máximo', () => {
    assert.equal(textoParaTarjeta('🎉 ¡Feliz día! 🇪🇨 👨‍👩‍👧'), '¡Feliz día!');
    assert.equal(textoParaTarjeta('Con *negrita* y _cursiva_'), 'Con negrita y cursiva');
    const largo = textoParaTarjeta('a'.repeat(300), 140);
    assert.equal(largo.length, 140);
    assert.ok(largo.endsWith('…'));
});

test('la frase: la de la hoja (por rol o general) o una por defecto según el rol', () => {
    const marca = marcaDesdeConfig({ nombre_escuela: 'Academia Demo' });
    assert.match(fraseDesdeConfig({}, { rol: 'Profesor', nombre: 'Ana', marca }), /inspirarnos/);
    assert.equal(
        fraseDesdeConfig({ tarjeta_frase: 'Gracias por elegirnos, {{Nombre}}. — {escuela}' }, { rol: 'Cliente', nombre: 'Ana', marca }),
        'Gracias por elegirnos, Ana. — Academia Demo'
    );
    assert.equal(
        fraseDesdeConfig({ tarjeta_frase: 'General', tarjeta_frase_estudiante: 'Solo estudiantes' }, { rol: 'Estudiante', nombre: 'Ana', marca }),
        'Solo estudiantes'
    );
});
