// La sesión cifrada: que se pueda restaurar tal cual, que no se reescriba si no
// cambió (eso generaba un commit de 1,8 MB al día) y que siga leyendo el formato antiguo.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { encryptAuthState, decryptAuthState } from '../src/authManager.js';

const CLAVE = 'clave-de-prueba-de-al-menos-32-caracteres';
let tmp;
let dirSesion;
let archivoCifrado;
let dirRestaurada;
const opciones = (extra = {}) => ({ dirSesion, archivoCifrado, clave: CLAVE, silencioso: true, ...extra });

beforeEach(async () => {
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'birthday-bot-auth-'));
    dirSesion = path.join(tmp, 'sesion');
    archivoCifrado = path.join(tmp, 'cifrado', 'auth.enc');
    dirRestaurada = path.join(tmp, 'restaurada');
    await fs.mkdir(path.join(dirSesion, 'sub'), { recursive: true });
    await fs.writeFile(path.join(dirSesion, 'creds.json'), JSON.stringify({ me: { id: 'x' }, registrationId: 123 }));
    await fs.writeFile(path.join(dirSesion, 'pre-key-1.json'), '{"keyPair":{"private":"AAAA","public":"BBBB"}}');
    // Un archivo que NO es texto UTF-8 válido: debe volver byte a byte.
    await fs.writeFile(path.join(dirSesion, 'sub', 'binario.bin'), Buffer.from([0xff, 0xfe, 0x00, 0x80, 0xc3, 0x28]));
});

afterEach(async () => {
    await fs.rm(tmp, { recursive: true, force: true });
});

/** Contenido de una carpeta como { 'ruta/relativa': hex }. */
async function leerCarpeta(dir, base = dir, salida = {}) {
    for (const entrada of await fs.readdir(dir, { withFileTypes: true })) {
        const completa = path.join(dir, entrada.name);
        if (entrada.isDirectory()) await leerCarpeta(completa, base, salida);
        else salida[path.relative(base, completa).split(path.sep).join('/')] = (await fs.readFile(completa)).toString('hex');
    }
    return salida;
}

/** Construye un archivo en el formato v2 a partir de su descripción en el código. */
function empaquetarV2(objeto, clave = CLAVE) {
    const magia = Buffer.from('BBS2');
    const sal = crypto.randomBytes(16);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', crypto.scryptSync(clave, sal, 32), iv);
    cipher.setAAD(magia);
    const datos = Buffer.concat([cipher.update(zlib.deflateRawSync(Buffer.from(JSON.stringify(objeto)))), cipher.final()]);
    return Buffer.concat([magia, sal, iv, cipher.getAuthTag(), datos]);
}

/** Construye un archivo como lo escribía la versión anterior del bot. */
function empaquetarV1(archivos, clave = CLAVE) {
    const claveV1 = Buffer.from(crypto.createHash('sha256').update(clave).digest('base64').substring(0, 32));
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-cbc', claveV1, iv);
    const cifrado = Buffer.concat([cipher.update(JSON.stringify(archivos), 'utf8'), cipher.final()]);
    return `${iv.toString('hex')}:${cifrado.toString('hex')}`;
}

test('cifrar y restaurar devuelve exactamente los mismos archivos', async () => {
    const cifrado = await encryptAuthState(opciones());
    assert.equal(cifrado.escrito, true);

    const restaurado = await decryptAuthState(opciones({ dirSesion: dirRestaurada }));
    assert.deepEqual(restaurado, { restaurado: true, archivos: 3 });
    assert.deepEqual(await leerCarpeta(dirRestaurada), await leerCarpeta(dirSesion));
});

test('el archivo cifrado no deja ver el contenido de la sesión', async () => {
    await encryptAuthState(opciones());
    const contenido = await fs.readFile(archivoCifrado);
    assert.equal(contenido.subarray(0, 4).toString(), 'BBS2');
    assert.ok(!contenido.includes('registrationId'));
    assert.ok(!contenido.includes('creds.json'));
});

test('si la sesión no cambió, auth.enc no se toca (sin cambio no hay commit)', async () => {
    await encryptAuthState(opciones());
    const antes = await fs.readFile(archivoCifrado);

    const segunda = await encryptAuthState(opciones());
    assert.deepEqual(segunda, { escrito: false, motivo: 'sin_cambios' });
    assert.ok(antes.equals(await fs.readFile(archivoCifrado)));
});

test('si cambia, se añade o se borra un archivo de la sesión, auth.enc se reescribe', async () => {
    await encryptAuthState(opciones());

    await fs.writeFile(path.join(dirSesion, 'creds.json'), JSON.stringify({ me: { id: 'x' }, registrationId: 124 }));
    assert.equal((await encryptAuthState(opciones())).escrito, true);

    await fs.writeFile(path.join(dirSesion, 'pre-key-2.json'), '{}');
    assert.equal((await encryptAuthState(opciones())).escrito, true);

    await fs.rm(path.join(dirSesion, 'pre-key-1.json'));
    assert.equal((await encryptAuthState(opciones())).escrito, true);

    await decryptAuthState(opciones({ dirSesion: dirRestaurada }));
    assert.deepEqual(await leerCarpeta(dirRestaurada), await leerCarpeta(dirSesion));
});

test('con otra clave no se puede leer, y el error dice por qué', async () => {
    await encryptAuthState(opciones());
    await assert.rejects(
        decryptAuthState(opciones({ dirSesion: dirRestaurada, clave: 'otra-clave-distinta-de-mas-de-32-caracteres' })),
        /AUTH_ENCRYPTION_KEY no coincide/
    );
    assert.equal(existsSync(path.join(dirRestaurada, 'creds.json')), false);
});

test('un auth.enc manipulado o cortado se rechaza', async () => {
    await encryptAuthState(opciones());
    const original = await fs.readFile(archivoCifrado);

    const manipulado = Buffer.from(original);
    manipulado[manipulado.length - 1] ^= 0x01;
    await fs.writeFile(archivoCifrado, manipulado);
    await assert.rejects(decryptAuthState(opciones({ dirSesion: dirRestaurada })), /no coincide|modificado/);

    await fs.writeFile(archivoCifrado, original.subarray(0, 30));
    await assert.rejects(decryptAuthState(opciones({ dirSesion: dirRestaurada })), /incompleto o corrupto/);

    await fs.writeFile(archivoCifrado, 'esto no es una sesión');
    await assert.rejects(decryptAuthState(opciones({ dirSesion: dirRestaurada })), /corrupto o no tiene un formato reconocido/);
});

test('sin carpeta de sesión (o vacía) no se pisa el auth.enc que ya existe', async () => {
    await encryptAuthState(opciones());
    const antes = await fs.readFile(archivoCifrado);

    await fs.rm(dirSesion, { recursive: true });
    assert.deepEqual(await encryptAuthState(opciones()), { escrito: false, motivo: 'sin_sesion' });
    await fs.mkdir(dirSesion);
    assert.deepEqual(await encryptAuthState(opciones()), { escrito: false, motivo: 'sin_sesion' });

    assert.ok(antes.equals(await fs.readFile(archivoCifrado)));
});

test('sin auth.enc, restaurar no falla: simplemente no hay sesión guardada', async () => {
    assert.deepEqual(await decryptAuthState(opciones({ dirSesion: dirRestaurada })), { restaurado: false });
});

test('si el auth.enc anterior es ilegible (otra clave), se reemplaza por la sesión actual', async () => {
    await fs.mkdir(path.dirname(archivoCifrado), { recursive: true });
    await fs.writeFile(archivoCifrado, empaquetarV2({ v: 2, archivos: { 'creds.json': { t: '{}' } } }, 'clave-antigua-que-ya-no-se-usa-123456'));

    assert.equal((await encryptAuthState(opciones())).escrito, true);
    await decryptAuthState(opciones({ dirSesion: dirRestaurada }));
    assert.deepEqual(await leerCarpeta(dirRestaurada), await leerCarpeta(dirSesion));
});

test('lee el formato antiguo (AES-256-CBC en hexadecimal, rutas de Windows)', async () => {
    await fs.mkdir(path.dirname(archivoCifrado), { recursive: true });
    await fs.writeFile(archivoCifrado, empaquetarV1({
        'creds.json': Buffer.from('{"a":1}').toString('base64'),
        'sub\\clave.json': Buffer.from('{"b":2}').toString('base64')
    }));

    assert.deepEqual(await decryptAuthState(opciones({ dirSesion: dirRestaurada })), { restaurado: true, archivos: 2 });
    assert.equal(await fs.readFile(path.join(dirRestaurada, 'creds.json'), 'utf8'), '{"a":1}');
    assert.equal(await fs.readFile(path.join(dirRestaurada, 'sub', 'clave.json'), 'utf8'), '{"b":2}');
});

test('una sesión guardada en formato antiguo no se reescribe si no cambió; si cambia, pasa al formato nuevo', async () => {
    await fs.mkdir(path.dirname(archivoCifrado), { recursive: true });
    await fs.writeFile(archivoCifrado, empaquetarV1({ 'creds.json': Buffer.from('{"a":1}').toString('base64') }));
    await decryptAuthState(opciones({ dirSesion: dirRestaurada }));

    assert.deepEqual(
        await encryptAuthState(opciones({ dirSesion: dirRestaurada })),
        { escrito: false, motivo: 'sin_cambios' }
    );

    await fs.writeFile(path.join(dirRestaurada, 'creds.json'), '{"a":2}');
    assert.equal((await encryptAuthState(opciones({ dirSesion: dirRestaurada }))).escrito, true);
    assert.equal((await fs.readFile(archivoCifrado)).subarray(0, 4).toString(), 'BBS2');
});

test('lee un archivo v2 construido a partir de la descripción del formato', async () => {
    await fs.mkdir(path.dirname(archivoCifrado), { recursive: true });
    await fs.writeFile(archivoCifrado, empaquetarV2({
        v: 2,
        archivos: { 'a.json': { t: '{"hola":"ñandú"}' }, 'sub/b.bin': { b: Buffer.from([0, 255, 128]).toString('base64') } }
    }));

    await decryptAuthState(opciones({ dirSesion: dirRestaurada }));
    assert.equal(await fs.readFile(path.join(dirRestaurada, 'a.json'), 'utf8'), '{"hola":"ñandú"}');
    assert.deepEqual([...(await fs.readFile(path.join(dirRestaurada, 'sub', 'b.bin')))], [0, 255, 128]);
});

test('rechaza un auth.enc con rutas que se salen de la carpeta de sesión', async () => {
    await fs.mkdir(path.dirname(archivoCifrado), { recursive: true });
    await fs.writeFile(archivoCifrado, empaquetarV2({ v: 2, archivos: { '../fuera.txt': { t: 'no debería escribirse' } } }));

    await assert.rejects(decryptAuthState(opciones({ dirSesion: dirRestaurada })), /fuera de la carpeta de sesión/);
    assert.equal(existsSync(path.join(tmp, 'fuera.txt')), false);
});

test('sin clave falla con un mensaje claro', async () => {
    const guardada = process.env.AUTH_ENCRYPTION_KEY;
    delete process.env.AUTH_ENCRYPTION_KEY;
    try {
        await assert.rejects(
            encryptAuthState({ dirSesion, archivoCifrado, silencioso: true }),
            /AUTH_ENCRYPTION_KEY no está definida/
        );
    } finally {
        if (guardada !== undefined) process.env.AUTH_ENCRYPTION_KEY = guardada;
    }
});

test('comprime antes de cifrar', async () => {
    const repetitivo = JSON.stringify(Array.from({ length: 4000 }, (_, i) => ({ indice: i, valor: 'app-state-sync-version' })));
    await fs.writeFile(path.join(dirSesion, 'app-state.json'), repetitivo);

    const { bytes } = await encryptAuthState(opciones());
    assert.ok(bytes < repetitivo.length / 5, `ocupa ${bytes} bytes cifrado frente a ${repetitivo.length} en claro`);
});
