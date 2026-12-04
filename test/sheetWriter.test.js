// La columna Cupon se añade sola a Historial_Envios la primera vez que hace falta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asegurarColumna } from '../src/sheetWriter.js';

function hojaDePrueba(cabecera, columnas) {
    const llamadas = [];
    return {
        llamadas,
        headerValues: [...cabecera],
        columnCount: columnas,
        rowCount: 50,
        loadHeaderRow: async () => llamadas.push('leer'),
        resize: async (tamano) => { llamadas.push(['ampliar', tamano]); },
        setHeaderRow: async (nueva) => { llamadas.push(['cabecera', nueva]); }
    };
}

const CABECERA = ['Fecha_Envio', 'Nombre_Completo', 'Estado'];

test('si falta la columna, se añade al final sin tocar las demás', async () => {
    const hoja = hojaDePrueba(CABECERA, 5);
    await asegurarColumna(hoja, 'Cupon');
    assert.deepEqual(hoja.llamadas, ['leer', ['cabecera', [...CABECERA, 'Cupon']]]);
});

test('si la hoja no tiene sitio, primero se amplía', async () => {
    const hoja = hojaDePrueba(CABECERA, 3);
    await asegurarColumna(hoja, 'Cupon');
    assert.deepEqual(hoja.llamadas, [
        'leer',
        ['ampliar', { rowCount: 50, columnCount: 4 }],
        ['cabecera', [...CABECERA, 'Cupon']]
    ]);
});

test('si la columna ya existe, no se escribe nada', async () => {
    const hoja = hojaDePrueba([...CABECERA, 'Cupon'], 4);
    await asegurarColumna(hoja, 'Cupon');
    assert.deepEqual(hoja.llamadas, ['leer']);
});
