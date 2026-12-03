import test from 'node:test';
import assert from 'node:assert/strict';
import { nuevoCodigoVinculacion } from '../src/whatsappSender.js';

// El código de vinculación se escribe a mano en el teléfono: 8 caracteres del
// mismo alfabeto que usa WhatsApp (sin 0, I, O ni U, que se confunden).
test('el código de vinculación tiene 8 caracteres del alfabeto de WhatsApp', () => {
    for (let i = 0; i < 500; i++) {
        assert.match(nuevoCodigoVinculacion(), /^[1-9A-HJ-NP-TV-Z]{8}$/);
    }
});

test('cada vinculación recibe un código distinto', () => {
    const codigos = new Set(Array.from({ length: 50 }, () => nuevoCodigoVinculacion()));
    assert.equal(codigos.size, 50);
});

// libsignal imprime el estado de las sesiones cifradas con sus claves privadas.
// Los logs de GitHub Actions de este repositorio son públicos.
test('no se imprimen las claves de las sesiones cifradas', () => {
    const escrito = [];
    const salida = process.stdout.write;
    const errores = process.stderr.write;
    process.stdout.write = (trozo) => { escrito.push(String(trozo)); return true; };
    process.stderr.write = (trozo) => { escrito.push(String(trozo)); return true; };
    try {
        console.info('Closing session:', { privKey: 'secreto' });
        console.info('Opening session:', { rootKey: 'secreto' });
        console.info('Removing old closed session:', { privKey: 'secreto' });
        console.warn('Session already closed', { privKey: 'secreto' });
        console.info('mensaje normal');
    } finally {
        process.stdout.write = salida;
        process.stderr.write = errores;
    }
    assert.equal(escrito.join(''), 'mensaje normal\n');
});
