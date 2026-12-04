// La tarjeta se monta con un SVG: un nombre con "&" o "<" no debe romperla.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { generateCard, tamanoParaNombre } from '../src/cardGenerator.js';
import { logoSinFondo } from '../src/tarjetas/motor.js';
import { LOGO_DE_EJEMPLO } from '../src/tarjetas/index.js';

test('un nombre corto va a tamaño completo; uno largo se reduce para caber en la tarjeta', () => {
    assert.equal(tamanoParaNombre('María Ejemplo!'), 80);
    assert.equal(tamanoParaNombre('Rosa María Pérez!'), 80);

    const largo = 'María Fernanda Ejemplo Villavicencio!';
    const tamano = tamanoParaNombre(largo);
    assert.ok(tamano < 80 && tamano >= 30, `tamaño ${tamano}`);
    assert.ok(largo.length * 0.68 * tamano <= 1000, 'el ancho estimado cabe en los 1000 px útiles');

    assert.equal(tamanoParaNombre('x'.repeat(200)), 30, 'nunca baja de un tamaño legible');
});

async function comprobarTarjeta(imagen) {
    assert.ok(Buffer.isBuffer(imagen));
    assert.deepEqual([...imagen.subarray(0, 3)], [0xff, 0xd8, 0xff], 'debe ser un JPEG');
    const { width, height } = await sharp(imagen).metadata();
    assert.deepEqual([width, height], [1080, 1080]);
}

test('genera una tarjeta JPEG de 1080×1080', async () => {
    await comprobarTarjeta(await generateCard('María Ejemplo', 20, 'Estudiante'));
});

test('un nombre con &, < o > no rompe la tarjeta', async () => {
    await comprobarTarjeta(await generateCard('Ana & José <Núñez> "D\'Ávila"', 30, 'Profesor'));
});

/** Color medio (R, G, B) de un cuadradito de la tarjeta. */
async function colorEn(imagen, x, y) {
    const { data } = await sharp(imagen).extract({ left: x, top: y, width: 12, height: 6 }).raw()
        .toBuffer({ resolveWithObject: true });
    const suma = [0, 0, 0];
    for (let i = 0; i < data.length; i += 3) for (let c = 0; c < 3; c++) suma[c] += data[i + c];
    return suma.map((v) => v / (data.length / 3));
}

test('con logo, la tarjeta clásica lo pone arriba al centro sobre una placa blanca', async () => {
    const logo = await logoSinFondo(LOGO_DE_EJEMPLO);
    const conLogo = await generateCard('María Ejemplo', 20, 'Estudiante', { logo });
    await comprobarTarjeta(conLogo);
    assert.ok((await colorEn(conLogo, 534, 70)).every((v) => v > 235), 'placa blanca arriba al centro');

    const sinLogo = await generateCard('María Ejemplo', 20, 'Estudiante');
    assert.ok((await colorEn(sinLogo, 534, 70)).some((v) => v < 150), 'sin logo, se ve el fondo de la plantilla');
});
