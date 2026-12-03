// A quién toca saludar hoy, según las filas de la hoja Contactos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clasificarContactos, estaActivo } from '../src/contactos.js';
import { enEcuador, ayerEnEcuador, mananaEnEcuador, instanteDesdeEcuador } from '../src/horaEcuador.js';

const fila = (datos) => ({ get: (columna) => datos[columna] });
const fechas = (texto) => {
    const instante = instanteDesdeEcuador(texto);
    return { hoy: enEcuador(instante), ayer: ayerEnEcuador(instante), manana: mananaEnEcuador(instante) };
};
const contacto = (id, dia, mes, extra = {}) => fila({
    ID_Interno: String(id), Nombre: `Nombre${id}`, Apellido: `Apellido${id}`,
    Celular_Estudiante: '593990000001', Celular_Representante: '593990000002',
    Dia_Cumple: dia, Mes_Cumple: mes, Edad_Actual: '20', Categoria_Edad: '18 a 25',
    Rol: 'Estudiante', Fecha_Ultimo_Envio: '', Activo: 'TRUE', ...extra
});
const ids = (lista) => lista.map((c) => c.ID_Interno);

test('quien cumple hoy y no tiene marca queda pendiente', () => {
    const r = clasificarContactos([contacto(1, 25, 10), contacto(2, 26, 10), contacto(3, 25, 11)], fechas('2026-10-25'));
    assert.deepEqual(ids(r.pendientes), ['1']);
    assert.equal(r.total, 3);
    assert.equal(r.cumplenManana, 1);
    assert.deepEqual(r.perdidosAyer, []);
});

test('quien ya tiene la marca de hoy no se repite (con o sin hora)', () => {
    const r = clasificarContactos([
        contacto(1, 25, 10, { Fecha_Ultimo_Envio: '2026-10-25' }),
        contacto(2, 25, 10, { Fecha_Ultimo_Envio: '2026-10-25 08:17:42' }),
        contacto(3, 25, 10, { Fecha_Ultimo_Envio: ' 2026-10-25 12:00:00 ' })
    ], fechas('2026-10-25'));
    assert.deepEqual(ids(r.pendientes), []);
    assert.deepEqual(ids(r.yaEnviadosHoy), ['1', '2', '3']);
});

test('la marca del año pasado no cuenta: este año se vuelve a saludar', () => {
    const r = clasificarContactos([contacto(1, 25, 10, { Fecha_Ultimo_Envio: '2025-10-25 09:00:00' })], fechas('2026-10-25'));
    assert.deepEqual(ids(r.pendientes), ['1']);
});

test('con Activo = FALSE no se envía, y se cuenta para poder avisarlo', () => {
    const r = clasificarContactos([
        contacto(1, 25, 10, { Activo: 'FALSE' }),
        contacto(2, 25, 10, { Activo: 'no' }),
        contacto(3, 25, 10, { Activo: 'TRUE' }),
        contacto(4, 25, 10, { Activo: '' }),
        contacto(5, 25, 10, { Activo: undefined })
    ], fechas('2026-10-25'));
    assert.deepEqual(ids(r.pendientes), ['3', '4', '5']);
    assert.equal(r.inactivosHoy, 2);
});

test('solo un "no" explícito desactiva: una celda vacía cuenta como activo', () => {
    for (const valor of ['FALSE', 'false', 'Falso', 'NO', '0', 'n', 'Inactivo', false, 0]) {
        assert.equal(estaActivo(valor), false, `"${valor}" debería desactivar`);
    }
    for (const valor of ['TRUE', 'true', 'Sí', 'x', '1', '', '   ', undefined, null, true]) {
        assert.equal(estaActivo(valor), true, `"${valor}" debería contar como activo`);
    }
});

test('quien cumplió ayer y no recibió saludo se detecta', () => {
    const r = clasificarContactos([
        contacto(1, 24, 10),                                              // sin marca → perdido
        contacto(2, 24, 10, { Fecha_Ultimo_Envio: '2025-10-24 09:00:00' }), // marca del año pasado → perdido
        contacto(3, 24, 10, { Fecha_Ultimo_Envio: '2026-10-24 18:17:05' }), // se envió ayer → bien
        contacto(4, 24, 10, { Activo: 'FALSE' })                          // inactivo → no se esperaba saludo
    ], fechas('2026-10-25'));
    assert.deepEqual(ids(r.perdidosAyer), ['1', '2']);
    assert.deepEqual(r.pendientes, []);
});

test('cumpleaños de mañana: solo cuentan los activos', () => {
    const r = clasificarContactos([
        contacto(1, 26, 10), contacto(2, 26, 10), contacto(3, 26, 10, { Activo: 'FALSE' })
    ], fechas('2026-10-25'));
    assert.equal(r.cumplenManana, 2);
});

test('funciona en el cambio de año', () => {
    const filas = [contacto(1, 31, 12), contacto(2, 1, 1), contacto(3, 2, 1)];
    const r = clasificarContactos(filas, fechas('2027-01-01'));
    assert.deepEqual(ids(r.perdidosAyer), ['1']);
    assert.deepEqual(ids(r.pendientes), ['2']);
    assert.equal(r.cumplenManana, 1);
});

test('día y mes pueden venir como número o como texto', () => {
    const r = clasificarContactos([contacto(1, '25', '10'), contacto(2, 25, 10), contacto(3, ' 25 ', '010')], fechas('2026-10-25'));
    assert.deepEqual(ids(r.pendientes), ['1', '2', '3']);
});

test('una fila vacía o con fecha inválida se ignora sin romper nada', () => {
    const r = clasificarContactos([
        fila({}), contacto(1, '', ''), contacto(2, 'abc', 'x'), contacto(3, 25, 10)
    ], fechas('2026-10-25'));
    assert.deepEqual(ids(r.pendientes), ['3']);
    assert.equal(r.total, 4);
});

test('el contacto conserva su fila (rowRef) y normaliza edad y rol', () => {
    const original = contacto(1, 25, 10, { Edad_Actual: '17', Rol: '' });
    const [persona] = clasificarContactos([original], fechas('2026-10-25')).pendientes;
    assert.equal(persona.rowRef, original);
    assert.equal(persona.Edad_Actual, 17);
    assert.equal(persona.Rol, 'Default');
    assert.equal(persona.Celular_Representante, '593990000002');
});
