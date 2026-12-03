// La tarjeta se monta con un SVG: un nombre con "&" o "<" no debe romperla.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { generateCard, tamanoParaNombre } from '../src/cardGenerator.js';

test('un nombre corto va a tamaño completo; uno largo se reduce para caber en la tarjeta', () => {
    assert.equal(tamanoParaNombre('María Ejemplo!'), 80);
    assert.equal(tamanoParaNombre('Blanca Quinapallo!'), 80);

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
