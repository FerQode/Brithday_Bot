// GitHub corre en UTC y el bot decide en hora de Ecuador (UTC-5, sin horario de verano).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
    ahora, enEcuador, ayerEnEcuador, mananaEnEcuador,
    fijarReloj, instanteDesdeEcuador, fechaLegibleEcuador
} from '../src/horaEcuador.js';

afterEach(() => fijarReloj(null));

test('la ejecución del 1 de diciembre a las 06:33 UTC fue a la 1:33 de la madrugada en Ecuador', () => {
    const e = enEcuador(new Date('2026-12-01T06:33:47Z'));
    assert.equal(e.fecha, '2026-12-01');
    assert.equal(e.hora, 1);
    assert.equal(e.minuto, 33);
    assert.equal(e.fechaHora, '2026-12-01 01:33:47');
});

test('de madrugada en UTC, en Ecuador todavía es el día anterior', () => {
    const e = enEcuador(new Date('2027-01-01T03:00:00Z'));
    assert.equal(e.fecha, '2026-12-31');
    assert.deepEqual([e.dia, e.mes, e.anio, e.hora], [31, 12, 2026, 22]);
});

test('ayer y mañana cruzan bien los cambios de mes y de año', () => {
    const finDeAnio = instanteDesdeEcuador('2026-12-31');
    assert.equal(ayerEnEcuador(finDeAnio).fecha, '2026-12-30');
    assert.equal(mananaEnEcuador(finDeAnio).fecha, '2027-01-01');

    assert.equal(ayerEnEcuador(instanteDesdeEcuador('2026-03-01')).fecha, '2026-02-28');
    assert.equal(ayerEnEcuador(instanteDesdeEcuador('2028-03-01')).fecha, '2028-02-29'); // bisiesto
});

test('instanteDesdeEcuador: sin hora es el mediodía de Ecuador', () => {
    assert.equal(instanteDesdeEcuador('2026-10-25').toISOString(), '2026-10-25T17:00:00.000Z');
    assert.equal(instanteDesdeEcuador('2026-10-25 07:05').toISOString(), '2026-10-25T12:05:00.000Z');
    assert.equal(instanteDesdeEcuador('2026-10-25 23:30').toISOString(), '2026-10-26T04:30:00.000Z');
    assert.equal(enEcuador(instanteDesdeEcuador('2026-10-25 23:30')).fechaHora, '2026-10-25 23:30:00');
});

test('instanteDesdeEcuador rechaza formatos que no entiende', () => {
    assert.throws(() => instanteDesdeEcuador('25/10/2026'), /Fecha no válida/);
    assert.throws(() => instanteDesdeEcuador(''), /Fecha no válida/);
});

test('fijarReloj congela el reloj (para simulacros) y null lo devuelve al real', () => {
    fijarReloj(instanteDesdeEcuador('2026-10-25'));
    assert.equal(ahora().toISOString(), '2026-10-25T17:00:00.000Z');
    assert.equal(enEcuador().fecha, '2026-10-25');
    assert.equal(ayerEnEcuador().fecha, '2026-10-24');

    fijarReloj(null);
    assert.ok(Math.abs(ahora().getTime() - Date.now()) < 5000);
});

test('fechaLegibleEcuador usa la hora de Ecuador, no la de la máquina', () => {
    // 03:30 UTC del día 26 → 22:30 del día 25 en Ecuador.
    const texto = fechaLegibleEcuador(new Date('2026-10-26T03:30:00Z'));
    assert.match(texto, /25\/10\/2026/);
    assert.match(texto, /10:30/);
});
