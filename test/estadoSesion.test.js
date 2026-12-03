// Cuándo hay que conectarse a WhatsApp aunque no haya cumpleaños,
// para que la sesión no muera por inactividad sin que nadie lo vea.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { leerEstado, guardarEstado, horasDesdeVerificacion, motivoParaVerificar } from '../src/estadoSesion.js';

const instante = new Date('2026-12-03T15:00:00Z');
const hace = (horas) => new Date(instante.getTime() - horas * 3600e3).toISOString();
const verificadaHace = (horas) => ({ resultado: 'ok', ultimaVerificacionOk: hace(horas) });

test('una sesión nunca verificada se comprueba en la primera ejecución', () => {
    assert.match(motivoParaVerificar({}, { instante }), /nunca se ha verificado/);
    assert.match(motivoParaVerificar({ resultado: 'ok', ultimaVerificacionOk: 'no-es-una-fecha' }, { instante }), /nunca/);
});

test('verificada hace poco y sin cumpleaños cerca: no hace falta conectarse', () => {
    assert.equal(motivoParaVerificar(verificadaHace(2), { instante }), null);
    assert.equal(motivoParaVerificar(verificadaHace(6 * 24 + 23), { instante }), null);
});

test('a los 7 días toca verificar', () => {
    assert.match(motivoParaVerificar(verificadaHace(7 * 24), { instante }), /han pasado 7 días/);
    assert.match(motivoParaVerificar(verificadaHace(9 * 24 + 5), { instante }), /han pasado 9 días/);
});

test('el caso real: 165 días sin conectarse ya no puede pasar inadvertido', () => {
    // Del 13 de mayo al 25 de octubre de 2026 el bot no se conectó ni una vez.
    assert.match(motivoParaVerificar(verificadaHace(165 * 24), { instante }), /han pasado 165 días/);
});

test('el intervalo se puede cambiar', () => {
    assert.equal(motivoParaVerificar(verificadaHace(4 * 24), { instante, cadaDias: 7 }), null);
    assert.match(motivoParaVerificar(verificadaHace(4 * 24), { instante, cadaDias: 3 }), /han pasado 4 días/);
});

test('la víspera de un cumpleaños se comprueba la sesión, pero no en cada ejecución del día', () => {
    assert.match(motivoParaVerificar(verificadaHace(30), { instante, cumplenManana: 2 }), /mañana hay cumpleaños/);
    assert.equal(motivoParaVerificar(verificadaHace(5), { instante, cumplenManana: 2 }), null);
});

test('si la última verificación falló, se vuelve a intentar en cada ejecución', () => {
    assert.match(
        motivoParaVerificar({ resultado: 'sesion_cerrada', ultimaVerificacionOk: hace(1), desde: hace(1) }, { instante }),
        /la última verificación falló/
    );
    assert.match(motivoParaVerificar({ resultado: 'error', ultimaVerificacionOk: hace(1) }, { instante }), /falló/);
});

test('una ejecución manual siempre comprueba la sesión', () => {
    assert.equal(motivoParaVerificar(verificadaHace(1), { instante, forzar: true }), 'ejecución manual');
});

test('horasDesdeVerificacion', () => {
    assert.equal(horasDesdeVerificacion(verificadaHace(48), instante), 48);
    assert.equal(horasDesdeVerificacion({}, instante), Infinity);
    assert.equal(horasDesdeVerificacion(undefined, instante), Infinity);
});

test('el estado se guarda y se vuelve a leer; un archivo ausente o dañado cuenta como "nunca verificado"', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'birthday-bot-estado-'));
    try {
        const archivo = path.join(tmp, 'auth_info', 'status.json');
        assert.deepEqual(await leerEstado(archivo), {});

        const estado = verificadaHace(3);
        await guardarEstado(estado, archivo);
        assert.deepEqual(await leerEstado(archivo), estado);
        assert.ok((await fs.readFile(archivo, 'utf8')).endsWith('}\n'));

        await fs.writeFile(archivo, '{ esto no es json');
        assert.deepEqual(await leerEstado(archivo), {});
    } finally {
        await fs.rm(tmp, { recursive: true, force: true });
    }
});
