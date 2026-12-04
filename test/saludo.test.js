// Lo más delicado del bot: no enviar dos veces y no perder un envío en silencio.
// Se prueba con WhatsApp y Google Sheets simulados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saludar, redactarMensaje, telefonoDestino, nombreCompletoDe } from '../src/saludo.js';

const MARCA_HOY = '2026-10-25 10:17:00';
const MARCA_VIEJA = '2025-10-25 09:00:00';
const errorDeRed = () => new Error('socket hang up');
const errorHttp = (status) => Object.assign(new Error(`Google API error - [${status}]`), { response: { status } });

/**
 * Monta un contacto y unas dependencias de mentira.
 * `fallos` indica qué operaciones fallan: { marcar: errorDeRed } falla siempre;
 * { marcar: [errorDeRed] } falla solo la primera vez.
 */
function preparar({ campos = {}, fallos = {}, crearCupon } = {}) {
    const celdas = { Fecha_Ultimo_Envio: MARCA_VIEJA };
    const rowRef = { get: (columna) => celdas[columna], set: (columna, valor) => { celdas[columna] = valor; } };
    const person = {
        ID_Interno: '7', Nombre: 'María', Apellido: 'Ejemplo',
        Celular_Estudiante: '593991234567', Celular_Representante: '593987654321',
        Rol: 'Estudiante', Edad_Actual: 20, Categoria_Edad: '18 a 25',
        rowRef, ...campos
    };
    const pasos = [];
    const enviados = [];
    const historial = [];
    const logs = [];

    const quizaFallar = (operacion) => {
        const fallo = fallos[operacion];
        if (!fallo) return;
        if (Array.isArray(fallo)) {
            const siguiente = fallo.shift();
            if (siguiente) throw siguiente();
            return;
        }
        throw fallo();
    };

    const tarjetas = [];

    const deps = {
        esperaBaseMs: 1,
        crearCupon,
        generarTarjeta: async (nombre, edad, rol, extra) => {
            pasos.push('tarjeta'); quizaFallar('tarjeta');
            tarjetas.push(extra);
            return Buffer.from(`tarjeta:${nombre}:${edad}:${rol}`);
        },
        marcar: async (ref) => {
            pasos.push('marcar'); quizaFallar('marcar');
            ref.set('Fecha_Ultimo_Envio', MARCA_HOY);
        },
        desmarcar: async (ref, anterior) => {
            pasos.push('desmarcar'); quizaFallar('desmarcar');
            ref.set('Fecha_Ultimo_Envio', anterior);
        },
        enviar: async (telefono, tarjeta, texto) => {
            pasos.push('enviar'); quizaFallar('enviar');
            enviados.push({ telefono, tarjeta: tarjeta.toString(), texto });
        },
        registrar: async (fila) => {
            pasos.push(`registrar:${fila.Estado}`); quizaFallar('registrar');
            historial.push(fila);
        },
        logger: { info: (m) => logs.push(m), warn: (m) => logs.push(m), error: (m) => logs.push(m) }
    };
    return { person, deps, pasos, enviados, historial, logs, celdas, tarjetas };
}

const CUPON = {
    texto: 'Una clase gratis', codigo: 'DEMO-7K3M9Q', dias: 30,
    vence: { anio: 2026, mes: 11, dia: 24 }, venceCorto: '24 nov 2026', venceLargo: '24 de noviembre de 2026'
};

const config = {
    nombre_escuela: 'Academia Demo',
    mensaje_estudiante: '¡Feliz cumpleaños {{Nombre}}! Ya son {{Edad}} en {escuela}.',
    mensaje_default: 'Felicidades, {{NombreCompleto}}.'
};

test('envío normal: tarjeta → reserva → envío → registro', async () => {
    const t = preparar();
    const resultado = await saludar(t.person, config, t.deps);

    assert.deepEqual(resultado, { estado: 'enviado', anotado: true });
    assert.deepEqual(t.pasos, ['tarjeta', 'marcar', 'enviar', 'registrar:EXITO']);
    assert.equal(t.celdas.Fecha_Ultimo_Envio, MARCA_HOY);
    assert.deepEqual(t.enviados, [{
        telefono: '593991234567',
        tarjeta: 'tarjeta:María Ejemplo:20:Estudiante',
        texto: '¡Feliz cumpleaños María! Ya son 20 en Academia Demo.'
    }]);
    assert.deepEqual(t.historial, [{
        Nombre_Completo: 'María Ejemplo', Telefono_Destino: '593991234567', Tipo_Contacto: 'Estudiante',
        Edad_Cumplida: 20, Rango_Edad: '18 a 25', Estado: 'EXITO', Mensaje_Error: '', Cupon: ''
    }]);
    assert.deepEqual(t.tarjetas, [{ nombreCorto: 'María', cupon: null }]);
});

test('con cupón: el regalo va en el mensaje y en la tarjeta, y el código queda en Historial_Envios', async () => {
    let pedido;
    const t = preparar({ crearCupon: (persona, telefono) => { pedido = { persona, telefono }; return CUPON; } });
    const resultado = await saludar(t.person, config, t.deps);

    assert.deepEqual(resultado, { estado: 'enviado', anotado: true });
    assert.equal(pedido.telefono, '593991234567', 'el cupón se calcula con el número de destino');
    assert.equal(
        t.enviados[0].texto,
        '¡Feliz cumpleaños María! Ya son 20 en Academia Demo.\n\n' +
        '🎁 *Tu regalo de cumpleaños:* Una clase gratis\nCódigo: *DEMO-7K3M9Q* · válido hasta el 24 de noviembre de 2026.'
    );
    assert.deepEqual(t.tarjetas, [{ nombreCorto: 'María', cupon: CUPON }]);
    assert.equal(t.historial[0].Cupon, 'DEMO-7K3M9Q');
    assert.ok(!t.logs.join('\n').includes('DEMO-7K3M9Q'), 'el código no sale en los logs públicos');
});

test('si no se puede crear el cupón, el saludo sale igual, sin cupón', async () => {
    const t = preparar({ crearCupon: () => { throw new Error('Falta la clave'); } });
    const resultado = await saludar(t.person, config, t.deps);

    assert.deepEqual(resultado, { estado: 'enviado', anotado: true });
    assert.equal(t.enviados[0].texto, '¡Feliz cumpleaños María! Ya son 20 en Academia Demo.');
    assert.equal(t.historial[0].Cupon, '');
    assert.ok(t.logs.some((linea) => /sin cupón/.test(linea)));
});

test('la plantilla puede colocar el cupón donde quiera; si no lo nombra, se añade al final', () => {
    const persona = { Nombre: 'María', Apellido: 'Ejemplo', Edad_Actual: 20, Rol: 'Estudiante' };
    const conMarcas = { mensaje_estudiante: 'Hola {{Nombre}}: te regalamos {{Regalo}} con el código {{Cupón}} hasta el {{Vence}}.' };
    assert.equal(
        redactarMensaje(persona, conMarcas, CUPON),
        'Hola María: te regalamos Una clase gratis con el código DEMO-7K3M9Q hasta el 24 de noviembre de 2026.'
    );
    assert.match(redactarMensaje(persona, config, CUPON), /Ya son 20 en Academia Demo\.\n\n🎁 \*Tu regalo/);
    assert.equal(redactarMensaje(persona, config, null), '¡Feliz cumpleaños María! Ya son 20 en Academia Demo.');
});

test('si no se puede reservar el turno en la hoja, NO se envía', async () => {
    const t = preparar({ fallos: { marcar: errorDeRed } });
    const resultado = await saludar(t.person, config, t.deps);

    assert.equal(t.enviados.length, 0, 'sin reserva no puede haber envío: cada ejecución lo repetiría');
    assert.ok(!t.pasos.includes('enviar'));
    assert.equal(t.pasos.filter((p) => p === 'marcar').length, 3, 'la reserva se reintenta 3 veces');
    // Por si alguna escritura llegó a la hoja pese al error, se deja la celda como estaba.
    assert.ok(t.pasos.includes('desmarcar'));
    assert.equal(t.celdas.Fecha_Ultimo_Envio, MARCA_VIEJA);
    assert.deepEqual(resultado, { estado: 'fallido', anotado: false });
    assert.equal(t.historial[0].Estado, 'ERROR');
});

test('un fallo pasajero al reservar se reintenta y el saludo sale', async () => {
    const t = preparar({ fallos: { marcar: [errorDeRed] } });
    const resultado = await saludar(t.person, config, t.deps);

    assert.deepEqual(resultado, { estado: 'enviado', anotado: true });
    assert.deepEqual(t.pasos, ['tarjeta', 'marcar', 'marcar', 'enviar', 'registrar:EXITO']);
    assert.equal(t.enviados.length, 1);
});

test('si la hoja rechaza la reserva con un "no" claro, no se toca más la fila', async () => {
    const t = preparar({ fallos: { marcar: () => errorHttp(403) } });
    const resultado = await saludar(t.person, config, t.deps);

    assert.deepEqual(resultado, { estado: 'fallido', anotado: false });
    assert.equal(t.pasos.filter((p) => p === 'marcar').length, 1, 'un 403 no se reintenta');
    assert.ok(!t.pasos.includes('desmarcar'), 'no se escribió nada: no hay nada que deshacer');
    assert.equal(t.enviados.length, 0);
});

test('reserva fallida y la hoja sigue caída: queda en duda, para revisar a mano', async () => {
    const t = preparar({ fallos: { marcar: errorDeRed, desmarcar: errorDeRed, registrar: errorDeRed } });
    const resultado = await saludar(t.person, config, t.deps);

    assert.deepEqual(resultado, { estado: 'dudoso', anotado: false });
    assert.equal(t.enviados.length, 0);
    assert.ok(t.logs.some((linea) => /revisarla a mano/.test(linea)));
});

test('si el envío falla, se libera la reserva para que la siguiente ejecución lo reintente', async () => {
    const t = preparar({ fallos: { enviar: () => new Error('Connection Closed') } });
    const resultado = await saludar(t.person, config, t.deps);

    assert.deepEqual(resultado, { estado: 'fallido', anotado: false });
    assert.deepEqual(t.pasos, ['tarjeta', 'marcar', 'enviar', 'desmarcar', 'registrar:ERROR']);
    assert.equal(t.celdas.Fecha_Ultimo_Envio, MARCA_VIEJA, 'la celda vuelve al valor que tenía');
    assert.equal(t.historial[0].Estado, 'ERROR');
    assert.equal(t.historial[0].Mensaje_Error, 'Connection Closed');
});

test('envío fallido y no se puede liberar la reserva: queda en duda', async () => {
    const t = preparar({ fallos: { enviar: errorDeRed, desmarcar: errorDeRed } });
    const resultado = await saludar(t.person, config, t.deps);

    assert.deepEqual(resultado, { estado: 'dudoso', anotado: false });
    assert.equal(t.celdas.Fecha_Ultimo_Envio, MARCA_HOY, 'la marca se quedó puesta: hoy no se reintentaría');
});

test('enviado pero sin poder anotarlo: la reserva se mantiene para no repetir el saludo', async () => {
    const t = preparar({ fallos: { registrar: errorDeRed } });
    const resultado = await saludar(t.person, config, t.deps);

    assert.deepEqual(resultado, { estado: 'enviado', anotado: false });
    assert.equal(t.enviados.length, 1);
    assert.ok(!t.pasos.includes('desmarcar'));
    assert.equal(t.celdas.Fecha_Ultimo_Envio, MARCA_HOY);
});

test('sin teléfono no se reserva ni se envía, y queda anotado el error', async () => {
    const t = preparar({ campos: { Celular_Estudiante: '  ' } });
    const resultado = await saludar(t.person, config, t.deps);

    assert.deepEqual(resultado, { estado: 'fallido', anotado: false });
    assert.deepEqual(t.pasos, ['registrar:ERROR']);
    assert.equal(t.celdas.Fecha_Ultimo_Envio, MARCA_VIEJA);
    assert.match(t.historial[0].Mensaje_Error, /vacío o no es válido/);
});

test('si falla la tarjeta, no se llega a tocar la hoja de contactos', async () => {
    const t = preparar({ fallos: { tarjeta: () => new Error('plantilla dañada') } });
    const resultado = await saludar(t.person, config, t.deps);

    assert.deepEqual(resultado, { estado: 'fallido', anotado: false });
    assert.deepEqual(t.pasos, ['tarjeta', 'registrar:ERROR']);
});

test('los menores reciben el saludo en el celular del representante', async () => {
    assert.equal(telefonoDestino({ Edad_Actual: 17, Celular_Estudiante: '111', Celular_Representante: '222' }), '222');
    assert.equal(telefonoDestino({ Edad_Actual: 18, Celular_Estudiante: '111', Celular_Representante: '222' }), '111');

    const t = preparar({ campos: { Edad_Actual: 12 } });
    await saludar(t.person, config, t.deps);
    assert.equal(t.enviados[0].telefono, '593987654321');
});

test('el mensaje sale de la plantilla del rol, con mensaje_default de respaldo', () => {
    const persona = { Nombre: 'María', Apellido: 'Ejemplo', Edad_Actual: 20, Rol: 'Estudiante' };
    assert.equal(redactarMensaje(persona, config), '¡Feliz cumpleaños María! Ya son 20 en Academia Demo.');
    assert.equal(redactarMensaje({ ...persona, Rol: 'Profesor' }, config), 'Felicidades, María Ejemplo.');
    assert.equal(redactarMensaje(persona, {}), '¡Feliz cumpleaños María!');
    assert.equal(
        redactarMensaje(persona, { mensaje_estudiante: '{{escuela}} y {escuela}' }),
        'la institución y la institución'
    );
});

test('un "$" en los datos no se interpreta como patrón de reemplazo', () => {
    const persona = { Nombre: 'Ana $& $1', Apellido: '', Edad_Actual: 30, Rol: 'Estudiante' };
    assert.equal(
        redactarMensaje(persona, { mensaje_estudiante: 'Hola {{Nombre}} de {escuela}', nombre_escuela: 'Escuela $$' }),
        'Hola Ana $& $1 de Escuela $$'
    );
});

test('el nombre completo no arrastra "undefined" ni espacios sobrantes', () => {
    assert.equal(nombreCompletoDe({ Nombre: ' María ', Apellido: undefined }), 'María');
    assert.equal(nombreCompletoDe({ Nombre: 'María', Apellido: 'Ejemplo' }), 'María Ejemplo');
});

test('los logs (públicos en GitHub) no muestran nombres ni teléfonos completos', async () => {
    const t = preparar({
        fallos: { enviar: () => new Error('timeout enviando a 593991234567@s.whatsapp.net') }
    });
    await saludar(t.person, config, t.deps);
    const exito = preparar();
    await saludar(exito.person, config, exito.deps);

    const todo = [...t.logs, ...exito.logs].join('\n');
    assert.ok(!todo.includes('593991234567'), 'el teléfono completo no debe aparecer');
    assert.ok(!todo.includes('Ejemplo'), 'el apellido no debe aparecer');
    assert.ok(!todo.includes('María'), 'el nombre no debe aparecer');
    assert.ok(todo.includes('contacto #7 (M. E.)'));
    assert.ok(todo.includes('***567'));
});
