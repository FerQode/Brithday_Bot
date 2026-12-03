//scripts/setup.js
import 'dotenv/config';
import readline from 'readline';
import path from 'path';
import fs from 'fs/promises';
import { existsSync } from 'fs';
import { connectToWhatsApp, disconnectWhatsApp } from '../src/whatsappSender.js';
import { encryptAuthState } from '../src/authManager.js';
import { guardarEstado } from '../src/estadoSesion.js';
import pino from 'pino';

const logger = pino({ level: 'info' });
const AUTH_DIR = path.resolve('auth_info_baileys');

/**
 * Solicita al usuario un valor por terminal si falta una variable de entorno.
 */
function promptUser(question) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    return new Promise(resolve => {
        rl.question(question, (answer) => {
            rl.close();
            resolve(answer.trim());
        });
    });
}

/**
 * Espera a que WhatsApp termine de entregar las claves de la sesión recién
 * vinculada: se da por terminado cuando pasan 8 segundos sin novedades
 * (o 45 segundos en total, lo que ocurra primero).
 */
function esperarSincronizacion(sock) {
    return new Promise((resolve) => {
        let terminado = false;
        let calma;
        const terminar = (mensaje) => {
            if (terminado) return;
            terminado = true;
            clearTimeout(calma);
            clearTimeout(tope);
            logger.info(mensaje);
            resolve();
        };
        const reiniciarCalma = () => {
            clearTimeout(calma);
            calma = setTimeout(() => terminar('✅ Credenciales sincronizadas correctamente.'), 8_000);
        };
        const tope = setTimeout(() => terminar('⏩ Tiempo de espera agotado. Continuando con el estado actual...'), 45_000);

        // Baileys NO tiene sock.ev.once() — usamos sock.ev.on() con un flag.
        sock.ev.on('creds.update', () => {
            if (!terminado) reiniciarCalma();
        });
        reiniciarCalma();
    });
}

async function setup() {
    console.log('\n╔══════════════════════════════════════════════════╗');
    console.log('║         🎂  Birthday Bot — Setup Inicial         ║');
    console.log('╚══════════════════════════════════════════════════╝\n');
    console.log('📌 Instrucciones:');
    console.log('   1. Cuando aparezca el QR, abre WhatsApp en tu celular.');
    console.log('   2. Ve a: Configuración → Dispositivos vinculados → Vincular un dispositivo.');
    console.log('   3. Escanea el código QR. Tienes 3 minutos (el QR se renueva solo).\n');

    // ── Validar AUTH_ENCRYPTION_KEY ─────────────────────────────────
    if (!process.env.AUTH_ENCRYPTION_KEY) {
        logger.warn('⚠️  AUTH_ENCRYPTION_KEY no está definida en tu archivo .env');
        const key = await promptUser('🔑 Ingresa una clave de encriptación (mín. 32 caracteres): ');
        if (!key || key.length < 32) {
            logger.error('❌ La clave debe tener al menos 32 caracteres. Abortando.');
            process.exit(1);
        }
        process.env.AUTH_ENCRYPTION_KEY = key;
        logger.info('✅ Clave definida para esta sesión. Recuerda añadirla permanentemente a tu .env');
    }

    // ── Limpiar sesión anterior ANTES de conectar ────────────────────
    // El setup siempre crea una sesión NUEVA desde cero.
    // Archivos de sesiones previas o corruptas impiden vincular.
    if (existsSync(AUTH_DIR)) {
        logger.info('🧹 Limpiando sesión anterior en auth_info_baileys/...');
        await fs.rm(AUTH_DIR, { recursive: true, force: true });
        logger.info('✅ Directorio limpiado. Iniciando sesión nueva desde cero.');
    } else {
        logger.info('ℹ️  No hay sesión previa. Creando sesión nueva.');
    }

    let sock;
    let exitCode = 0;
    try {
        logger.info('🔗 Iniciando conexión con WhatsApp...\n');
        sock = await connectToWhatsApp({ permitirQr: true });

        logger.info('⏳ Esperando sincronización de credenciales (máximo 45 segundos)...');
        await esperarSincronizacion(sock);

        // Cerrar la conexión ANTES de cifrar, para que no cambie ningún archivo a medias.
        await disconnectWhatsApp(sock);
        sock = null;

        // Encriptar el estado de sesión para subirlo al repositorio de forma segura
        logger.info('🔒 Encriptando sesión de WhatsApp...');
        await encryptAuthState();
        // Anotar que la sesión se acaba de comprobar: el bot no necesita volver a
        // conectarse hasta la próxima verificación periódica o el próximo cumpleaños.
        await guardarEstado({ resultado: 'ok', ultimaVerificacionOk: new Date().toISOString() });

        console.log('\n╔══════════════════════════════════════════════════╗');
        console.log('║         ✅  Setup completado con éxito           ║');
        console.log('╚══════════════════════════════════════════════════╝');
        console.log('\n📁 Archivos generados: auth_info/auth.enc y auth_info/status.json');
        console.log('📤 Próximos pasos:');
        console.log('   1. git add auth_info');
        console.log('   2. git commit -m "Nueva sesión de WhatsApp"');
        console.log('   3. git push');
        console.log('   (La primera vez: configura también los GitHub Secrets, ver docs/SETUP.md)\n');
        console.log('⚠️  No ejecutes "npm start" en tu PC después de esto: la sesión que vale');
        console.log('   es la que queda en GitHub. Para probar en local usa "npm run simulacro".\n');

    } catch (err) {
        console.log('\n╔══════════════════════════════════════════════════╗');
        console.log('║             ❌  Error en el Setup                ║');
        console.log('╚══════════════════════════════════════════════════╝');
        logger.error(`\n${err.message}\n`);
        exitCode = 1;
    } finally {
        if (sock) {
            await disconnectWhatsApp(sock);
        }
    }

    process.exit(exitCode);
}

setup();
