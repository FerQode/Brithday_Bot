// Un fallo de red de unos segundos no debe costar un cumpleaños.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conReintentos, ErrorDefinitivo, esDefinitivo } from '../src/reintentos.js';

const rapido = { esperaBaseMs: 1 };

test('si funciona a la primera, no reintenta', async () => {
    let llamadas = 0;
    const resultado = await conReintentos(async () => { llamadas++; return 'ok'; }, rapido);
    assert.equal(resultado, 'ok');
    assert.equal(llamadas, 1);
});

test('un fallo pasajero se reintenta hasta que funciona, avisando en el log', async () => {
    let llamadas = 0;
    const avisos = [];
    const resultado = await conReintentos(
        async () => { if (++llamadas < 3) throw new Error('ECONNRESET'); return 42; },
        { ...rapido, etiqueta: 'Leer hoja Contactos', logger: { warn: (m) => avisos.push(m) } }
    );
    assert.equal(resultado, 42);
    assert.equal(llamadas, 3);
    assert.equal(avisos.length, 2);
    assert.match(avisos[0], /Leer hoja Contactos falló \(intento 1 de 4\): ECONNRESET/);
});

test('se rinde tras el número de intentos y lanza el último error', async () => {
    let llamadas = 0;
    await assert.rejects(
        conReintentos(async () => { llamadas++; throw new Error(`fallo ${llamadas}`); }, { ...rapido, intentos: 3 }),
        /fallo 3/
    );
    assert.equal(llamadas, 3);
});

test('un error definitivo (hoja que no existe, mala configuración) no se reintenta', async () => {
    let llamadas = 0;
    await assert.rejects(
        conReintentos(async () => { llamadas++; throw new ErrorDefinitivo('La hoja "Contactos" no existe.'); }, rapido),
        /no existe/
    );
    assert.equal(llamadas, 1);
});

test('un 403 de la API no se reintenta; un 503 sí', async () => {
    const conEstado = (status) => Object.assign(new Error(`HTTP ${status}`), { response: { status } });

    let llamadas = 0;
    await assert.rejects(conReintentos(async () => { llamadas++; throw conEstado(403); }, rapido), /HTTP 403/);
    assert.equal(llamadas, 1);

    llamadas = 0;
    await assert.rejects(conReintentos(async () => { llamadas++; throw conEstado(503); }, { ...rapido, intentos: 3 }), /HTTP 503/);
    assert.equal(llamadas, 3);
});

test('cada intento tiene un tiempo máximo: una petición colgada no bloquea el bot', async () => {
    // El 5 de septiembre de 2026 una lectura de Google Sheets se quedó colgada 3 minutos.
    let llamadas = 0;
    await assert.rejects(
        conReintentos(
            () => { llamadas++; return new Promise(() => {}); },
            { ...rapido, limiteMs: 20, intentos: 2, etiqueta: 'Leer hoja Contactos' }
        ),
        /Leer hoja Contactos: sin respuesta/
    );
    assert.equal(llamadas, 2);
});

test('un error lanzado de forma síncrona también se captura y se reintenta', async () => {
    let llamadas = 0;
    const resultado = await conReintentos(() => {
        if (++llamadas === 1) throw new Error('síncrono');
        return 'recuperado';
    }, rapido);
    assert.equal(resultado, 'recuperado');
    assert.equal(llamadas, 2);
});

test('esDefinitivo distingue un "no" claro de un corte de red', () => {
    assert.equal(esDefinitivo(new ErrorDefinitivo('x')), true);
    assert.equal(esDefinitivo({ status: 404 }), true);
    assert.equal(esDefinitivo({ response: { status: 401 } }), true);
    assert.equal(esDefinitivo(new Error('socket hang up')), false);
    assert.equal(esDefinitivo({ response: { status: 500 } }), false);
    assert.equal(esDefinitivo({ response: { status: 429 } }), false);
    assert.equal(esDefinitivo(undefined), false);
});
