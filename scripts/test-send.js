//scripts/test-send.js
// Envía una tarjeta de prueba a UN número, para comprobar de punta a punta que
// la sesión de WhatsApp funciona: consulta si el número existe, genera la
// tarjeta y la envía. No lee ni escribe en la hoja de Google.
//
//   npm run test:send                    → te la envía a ti mismo (el WhatsApp vinculado)
//   npm run test:send -- 593991234567    → la envía a ese número
//
// Úsalo justo después de `npm run setup` (antes de subir auth_info/). El script
// vuelve a cifrar la sesión al terminar, porque enviar un mensaje cambia las
// claves guardadas.
import 'dotenv/config';
import { connectToWhatsApp, disconnectWhatsApp, sendBirthdayMessage } from '../src/whatsappSender.js';
import { encryptAuthState } from '../src/authManager.js';
import { guardarEstado } from '../src/estadoSesion.js';
import { crearTarjeta } from '../src/tarjetas/index.js';
import { enEcuador } from '../src/horaEcuador.js';
import { ocultarTelefono, limpiarParaLog } from '../src/privacidad.js';
import pino from 'pino';

const logger = pino({ level: 'info' });
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

const argumento = String(process.argv[2] ?? '').replace(/\D/g, '');
if (process.argv[2] && argumento.length < 10) {
    console.error('\nUso: npm run test:send -- <número con código de país>   (ej: 593991234567)');
    console.error('     npm run test:send                               (sin número: te lo envía a ti mismo)\n');
    process.exit(2);
}

/** Número de la cuenta vinculada: "593991234567:12@s.whatsapp.net" → "593991234567". */
function numeroPropio(sock) {
    return String(sock.user?.id ?? '').split('@')[0].split(':')[0].replace(/\D/g, '');
}

let sock;
let conectado = false;
let exitCode = 0;
try {
    sock = await connectToWhatsApp();
    conectado = true;
    await delay(3000);

    const telefono = argumento || numeroPropio(sock);
    if (!telefono) {
        throw new Error('No se pudo averiguar el número de la cuenta vinculada. Indica uno: npm run test:send -- 5939XXXXXXXX');
    }

    const tarjeta = await crearTarjeta(
        { nombre: 'Prueba del Bot', edad: 1, rol: 'Default', fecha: enEcuador(), diseno: 'confeti' },
        logger
    );
    logger.info(`✉️  Enviando tarjeta de prueba a ${argumento ? ocultarTelefono(telefono) : `tu propio número (${ocultarTelefono(telefono)})`}...`);
    await sendBirthdayMessage(sock, telefono, tarjeta, '🎂 Mensaje de prueba del Birthday Bot. Si lo ves, la sesión funciona.');
    logger.info('✅ Enviado. Revisa que haya llegado al teléfono.');
    await delay(5000);
} catch (err) {
    logger.error(`❌ La prueba falló: ${limpiarParaLog(err.message)}`);
    exitCode = 1;
} finally {
    if (sock) {
        await disconnectWhatsApp(sock);
    }
    if (conectado) {
        // La conexión funcionó (aunque el envío fallara): se guarda la sesión tal como quedó.
        await encryptAuthState();
        await guardarEstado({ resultado: 'ok', ultimaVerificacionOk: new Date().toISOString() });
    }
}
process.exit(exitCode);
