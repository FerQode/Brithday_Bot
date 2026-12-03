// El repositorio y sus logs son públicos: nada de nombres ni teléfonos completos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ocultarTelefono, iniciales, limpiarParaLog, etiquetaContacto } from '../src/privacidad.js';

test('ocultarTelefono deja solo los 3 últimos dígitos', () => {
    assert.equal(ocultarTelefono('593991234567'), '***567');
    assert.equal(ocultarTelefono('+593 99 123-4567'), '***567');
    assert.equal(ocultarTelefono(593991234567), '***567');
    assert.equal(ocultarTelefono('123'), '***');
    assert.equal(ocultarTelefono(''), '***');
    assert.equal(ocultarTelefono(undefined), '***');
});

test('iniciales', () => {
    assert.equal(iniciales('María José', 'Ejemplo'), 'M. E.');
    assert.equal(iniciales(' ana', undefined), 'A.');
    assert.equal(iniciales('', ''), '?');
});

test('etiquetaContacto identifica la fila sin decir quién es', () => {
    assert.equal(etiquetaContacto({ ID_Interno: 12, Nombre: 'María', Apellido: 'Ejemplo' }), 'contacto #12 (M. E.)');
    assert.equal(etiquetaContacto({ Nombre: 'María' }), 'contacto #s/n (M.)');
    assert.equal(etiquetaContacto(undefined), 'contacto #s/n (?)');
});

test('limpiarParaLog oculta los teléfonos que vengan dentro de un mensaje de error', () => {
    assert.equal(
        limpiarParaLog('fallo con 593991234567@s.whatsapp.net'),
        'fallo con ***567@s.whatsapp.net'
    );
    assert.equal(limpiarParaLog('Conexión cerrada (código: 401)'), 'Conexión cerrada (código: 401)');
    assert.equal(limpiarParaLog(undefined), '');
});

test('limpiarParaLog oculta el identificador de la hoja y la cuenta de servicio', () => {
    const guardado = { ...process.env };
    process.env.GOOGLE_SHEET_ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz_demo';
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = 'bot-demo@proyecto-demo.iam.gserviceaccount.com';
    try {
        const limpio = limpiarParaLog(
            'GET https://sheets.googleapis.com/v4/spreadsheets/1AbCdEfGhIjKlMnOpQrStUvWxYz_demo falló ' +
            'para bot-demo@proyecto-demo.iam.gserviceaccount.com'
        );
        assert.ok(!limpio.includes('1AbCdEfGhIjKlMnOpQrStUvWxYz_demo'));
        assert.ok(!limpio.includes('bot-demo@proyecto-demo'));
        assert.match(limpio, /spreadsheets\/\*\*\* falló para \*\*\*/);
    } finally {
        process.env = guardado;
    }
});
