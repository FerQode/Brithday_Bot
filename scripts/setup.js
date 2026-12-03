//scripts/setup.js
//
//   npm run setup                          → vincula escaneando un QR
//   npm run setup -- --codigo              → vincula con un código de 8 caracteres, para el
//                                            mismo número que la sesión anterior
//   npm run setup -- --codigo=593991234567 → código para ese número
//
// El código se escribe en el propio teléfono (WhatsApp → Dispositivos vinculados →
// Vincular un dispositivo → "Vincular con el número de teléfono"): no hace falta
// tener delante la pantalla del PC.
import 'dotenv/config';
import readline from 'readline';
import os from 'os';
import path from 'path';
import fs from 'fs/promises';
import { existsSync } from 'fs';
import { connectToWhatsApp, disconnectWhatsApp } from '../src/whatsappSender.js';
import { encryptAuthState, decryptAuthState } from '../src/authManager.js';
import { guardarEstado } from '../src/estadoSesion.js';
import { ocultarTelefono } from '../src/privacidad.js';
import { guardarQrPng } from './qrImagen.js';
import pino from 'pino';

const logger = pino({ level: 'info' });
const AUTH_DIR = path.resolve('auth_info_baileys');
// Copia del QR como imagen, para escanearlo desde otra pantalla (fuera del repositorio).
const RUTA_QR = path.join(os.tmpdir(), 'birthday-bot-qr.png');
const argCodigo = process.argv.slice(2).find((a) => a === '--codigo' || a.startsWith('--codigo='));

/** Número de la cuenta guardada en auth_info/auth.enc (la sesión anterior), o null. */
async function numeroDeSesionAnterior() {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'birthday-bot-sesion-'));
    try {
        const { restaurado } = await decryptAuthState({ dirSesion: tmp, silencioso: true });
        if (!restaurado) return null;
        const creds = JSON.parse(await fs.readFile(path.join(tmp, 'creds.json'), 'utf8'));
        return String(creds?.me?.id ?? '').split('@')[0].split(':')[0].replace(/\D/g, '') || null;
    } catch {
        return null;
    } finally {
        await fs.rm(tmp, { recursive: true, force: true });
    }
}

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
    if (argCodigo) {
        console.log('   1. Cuando aparezca el código de 8 caracteres, abre WhatsApp en tu celular.');
        console.log('   2. Ve a: Dispositivos vinculados → Vincular un dispositivo.');
        console.log('   3. Toca "Vincular con el número de teléfono" y escribe el código.');
        console.log('   El código no cambia durante 30 minutos: escríbelo cuando puedas.\n');
    } else {
        console.log('   1. Cuando aparezca el QR, abre WhatsApp en tu celular.');
        console.log('   2. Ve a: Configuración → Dispositivos vinculados → Vincular un dispositivo.');
        console.log('   3. Escanea el código QR. Cada QR dura 1 minuto y se renueva solo; tienes 10 minutos.');
        console.log(`   El QR también se guarda como imagen en ${RUTA_QR} (para verlo en otra pantalla).\n`);
    }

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

    // ── Número para el código de vinculación (antes de tocar nada) ───
    let telefonoParaCodigo;
    if (argCodigo) {
        telefonoParaCodigo = argCodigo.includes('=')
            ? argCodigo.slice(argCodigo.indexOf('=') + 1).replace(/\D/g, '')
            : await numeroDeSesionAnterior();
        if (!telefonoParaCodigo || telefonoParaCodigo.length < 10) {
            logger.error('❌ No se pudo saber el número. Indícalo con código de país: npm run setup -- --codigo=5939XXXXXXXX');
            process.exit(1);
        }
        logger.info(`🔑 Se pedirá un código de vinculación para el número ${ocultarTelefono(telefonoParaCodigo)}.`);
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
        sock = await connectToWhatsApp({
            permitirQr: true,
            telefonoParaCodigo,
            alMostrarQr: async (qr) => {
                await guardarQrPng(qr, RUTA_QR);
                logger.info(`🖼️  QR nuevo guardado como imagen: ${RUTA_QR}`);
            },
            qrTimeoutMs: 60_000
        });
        await fs.rm(RUTA_QR, { force: true });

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
