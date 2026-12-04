// El cupón de cumpleaños: código único, imposible de adivinar sin la clave y
// siempre el mismo para la misma persona y año (si el bot reintenta, no cambia).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    codigoCupon, cuponPara, textoDelCupon, diasDeValidez, prefijoCupon, sumarDias, lineaDelCupon
} from '../src/cupon.js';

const HOY = { anio: 2026, mes: 12, dia: 20 };
const base = {
    config: { cupon_texto: 'Una clase gratis' },
    rol: 'Estudiante',
    nombreCompleto: 'María Ejemplo',
    telefono: '593991234567',
    hoy: HOY,
    secreto: 'clave-de-prueba',
    prefijo: 'DEMO'
};

test('el código tiene el formato PREFIJO-XXXXXX, sin letras que se confundan', () => {
    const codigo = codigoCupon({ prefijo: 'DEMO', clave: 'maría|593991234567|2026', secreto: 'x' });
    assert.match(codigo, /^DEMO-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{6}$/);
});

test('mismo contacto, año y clave → mismo código; si cambia algo, cambia el código', () => {
    const a = cuponPara(base);
    assert.equal(cuponPara(base).codigo, a.codigo, 'un reintento del bot da el mismo código');
    assert.notEqual(cuponPara({ ...base, secreto: 'otra clave' }).codigo, a.codigo, 'sin la clave no se puede calcular');
    assert.notEqual(cuponPara({ ...base, nombreCompleto: 'Ana Ejemplo' }).codigo, a.codigo);
    assert.notEqual(cuponPara({ ...base, telefono: '593990000000' }).codigo, a.codigo, 'dos personas con el mismo nombre');
    assert.notEqual(cuponPara({ ...base, hoy: { ...HOY, anio: 2027 } }).codigo, a.codigo, 'cada año, un código nuevo');
});

test('el cupón completo: texto, código, días y fecha de vencimiento', () => {
    const cupon = cuponPara({ ...base, config: { ...base.config, cupon_dias: '30' } });
    assert.equal(cupon.texto, 'Una clase gratis');
    assert.match(cupon.codigo, /^DEMO-/);
    assert.equal(cupon.dias, 30);
    assert.deepEqual(cupon.vence, { anio: 2027, mes: 1, dia: 19 });
    assert.equal(cupon.venceLargo, '19 de enero de 2027');
    assert.equal(cupon.venceCorto, '19 ene 2027');
});

test('sin cupon_texto no hay cupón; sin clave, un error claro', () => {
    assert.equal(cuponPara({ ...base, config: {} }), null);
    assert.throws(() => cuponPara({ ...base, secreto: '' }), /CUPON_SECRETO o AUTH_ENCRYPTION_KEY/);
});

test('cada rol puede tener su regalo, o ninguno', () => {
    const config = { cupon_texto: 'Un café', cupon_texto_estudiante: 'Una clase gratis', cupon_texto_profesor: 'no' };
    assert.equal(textoDelCupon(config, 'Estudiante'), 'Una clase gratis');
    assert.equal(textoDelCupon(config, 'Profesor'), '', '"no" lo apaga para ese rol');
    assert.equal(textoDelCupon(config, 'Representante'), 'Un café');
    assert.equal(textoDelCupon({}, 'Estudiante'), '');
    assert.equal(textoDelCupon({ cupon_texto: 'ninguno' }, 'Estudiante'), '');
});

test('días de validez: 30 por defecto, entre 1 y 365', () => {
    assert.equal(diasDeValidez('15'), 15);
    assert.equal(diasDeValidez(''), 30);
    assert.equal(diasDeValidez('abc'), 30);
    assert.equal(diasDeValidez('-3'), 30);
    assert.equal(diasDeValidez('999'), 365);
});

test('el prefijo queda en letras y números, en mayúsculas, como mucho 6', () => {
    assert.equal(prefijoCupon('Café Ñandú 2'), 'CAFENA');
    assert.equal(prefijoCupon(''), 'CUMPLE');
    assert.equal(prefijoCupon('', 'DEMO'), 'DEMO');
    assert.equal(cuponPara({ ...base, config: { ...base.config, cupon_prefijo: 'promo' } }).codigo.slice(0, 6), 'PROMO-');
});

test('sumar días cruza meses y años', () => {
    assert.deepEqual(sumarDias({ anio: 2026, mes: 12, dia: 20 }, 30), { anio: 2027, mes: 1, dia: 19 });
    assert.deepEqual(sumarDias({ anio: 2028, mes: 2, dia: 28 }, 1), { anio: 2028, mes: 2, dia: 29 });
});

test('las líneas del cupón para WhatsApp', () => {
    const cupon = cuponPara(base);
    assert.equal(
        lineaDelCupon(cupon),
        `🎁 *Tu regalo de cumpleaños:* Una clase gratis\nCódigo: *${cupon.codigo}* · válido hasta el 19 de enero de 2027.`
    );
});
