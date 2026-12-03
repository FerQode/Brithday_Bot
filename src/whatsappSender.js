//src/whatsappSender.js
// Baileys usa named exports — import * as es la forma correcta.
import * as baileys from '@whiskeysockets/baileys';
import pino from 'pino';
import path from 'path';
import fs from 'fs/promises';
import qrcode from 'qrcode-terminal';

// Extraer funciones desde named exports
const { makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers, fetchLatestWaWebVersion } = baileys;

// Validación en tiempo de arranque
if (typeof makeWASocket !== 'function') {
    throw new Error('makeWASocket no encontrado en @whiskeysockets/baileys. Verifica la versión instalada.');
}
if (typeof useMultiFileAuthState !== 'function') {
    throw new Error('useMultiFileAuthState no encontrado en @whiskeysockets/baileys. Verifica la versión instalada.');
}

const logger = pino({ level: 'info' });
const AUTH_DIR = path.resolve('auth_info_baileys');

// Máximo de intentos antes de fallar definitivamente
const MAX_REINTENTOS = 5;
// Delays de backoff incremental en ms: intento 2→2s, 3→4s, 4→6s, 5→8s
const BACKOFF_DELAYS = [2000, 4000, 6000, 8000, 10000];
// Pausa simple
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Error de conexión con un código estable, para que quien llama pueda
 * decidir qué hacer y explicar al dueño del bot qué tiene que arreglar.
 *
 *   SESION_CERRADA     WhatsApp cerró la sesión (401). Hay que volver a vincular.
 *   SIN_SESION         No hay sesión guardada (WhatsApp pide un QR).
 *   VERSION_RECHAZADA  WhatsApp no acepta la versión de protocolo (405). Hay que actualizar Baileys.
 *   CUENTA_BLOQUEADA   WhatsApp rechazó la cuenta (403).
 *   SIN_CONEXION       No se logró conectar (red, tiempo agotado...). Puede ser pasajero.
 */
export class ErrorWhatsApp extends Error {
    constructor(codigo, mensaje) {
        super(mensaje);
        this.name = 'ErrorWhatsApp';
        this.codigo = codigo;
    }
}

/**
 * Conecta a WhatsApp usando Baileys con:
 * - Límite de MAX_REINTENTOS intentos (no bucle infinito)
 * - Timeout global único que NO se resetea entre reintentos
 * - Backoff incremental entre reintentos
 *
 * NOTA SOBRE EL PATRÓN USADO (Opción B):
 * startSocket NO es async y recibe el mismo contexto en cada reintento.
 * Cuando connection === 'open', resuelve con el socket REAL.
 * Cuando hay un error transitorio, llama a startSocket(intento+1, ctx) pasando
 * el MISMO contexto — no crea Promises intermedias que puedan resolverse
 * antes del evento. Esto elimina el bug "sock is undefined".
 *
 * @param {object}  [opciones]
 * @param {boolean} [opciones.permitirQr=false]  true solo en `npm run setup`. En una ejecución
 *        normal, que WhatsApp pida un QR significa que no hay sesión: se falla de inmediato
 *        en vez de imprimir un QR en un log público y esperar a que caduque.
 * @param {number}  [opciones.limiteMs]  Tiempo total máximo (60 s normal, 180 s con QR, 10 min con código).
 * @param {string}  [opciones.telefonoParaCodigo]  Solo en `npm run setup`: en vez de un QR, pide un
 *        código de 8 caracteres para vincular escribiéndolo en el teléfono (sin cámara ni pantalla aparte).
 */
export async function connectToWhatsApp({ permitirQr = false, limiteMs, telefonoParaCodigo } = {}) {
    await fs.mkdir(AUTH_DIR, { recursive: true });
    const conCodigo = permitirQr && Boolean(telefonoParaCodigo);
    const limite = limiteMs ?? (conCodigo ? 600_000 : permitirQr ? 180_000 : 60_000);

    return new Promise((resolveOuter, rejectOuter) => {
        const ctx = {
            permitirQr,
            telefonoParaCodigo: conCodigo ? String(telefonoParaCodigo).replace(/\D/g, '') : null,
            terminado: false,
            socketActual: null,
            // Primero se usa la versión de protocolo que trae Baileys. Si WhatsApp la
            // rechaza (405), se reintenta con la versión vigente de WhatsApp Web.
            usarVersionVigente: false,
            resolver(sock) {
                if (ctx.terminado) return;
                ctx.terminado = true;
                clearTimeout(globalTimeout);
                resolveOuter(sock);
            },
            rechazar(err) {
                if (ctx.terminado) return;
                ctx.terminado = true;
                clearTimeout(globalTimeout);
                // Cerrar el socket que quedara abierto para no dejar conexiones colgadas.
                try { ctx.socketActual?.end(undefined); } catch { /* ya estaba cerrado */ }
                rejectOuter(err);
            }
        };

        // El timeout global se crea UNA sola vez aquí, fuera de startSocket.
        // No se resetea entre reintentos.
        const globalTimeout = setTimeout(() => {
            const plazo = limite >= 120_000 ? `${Math.round(limite / 60_000)} minutos` : `${limite / 1000} segundos`;
            const pista = conCodigo
                ? '\n  → Nadie escribió el código a tiempo. Cuando tengas el teléfono a mano: npm run setup -- --codigo'
                : permitirQr
                    ? '\n  → ¿Escaneaste el QR antes de que caducara? Ejecuta npm run setup de nuevo.'
                    : '';
            ctx.rechazar(new ErrorWhatsApp('SIN_CONEXION', `No se estableció conexión con WhatsApp en ${plazo}.${pista}`));
        }, limite);

        // Arrancar desde el intento 1
        startSocket(1, ctx);
    });
}

/** Borra una vinculación a medias y abre una conexión nueva. */
function reiniciarVinculacion(intento, ctx) {
    (async () => {
        await fs.rm(AUTH_DIR, { recursive: true, force: true });
        await fs.mkdir(AUTH_DIR, { recursive: true });
        startSocket(intento + 1, ctx);
    })().catch((err) => ctx.rechazar(err));
}

/** Muestra el código de vinculación (8 caracteres) como lo pide WhatsApp: ABCD-1234. */
function mostrarCodigo(codigo) {
    const texto = String(codigo).replace(/^(.{4})(.{4})$/, '$1-$2');
    console.log('\n══════════════════════════════════════════════════');
    console.log(`   CODIGO DE VINCULACION:  ${texto}`);
    console.log('══════════════════════════════════════════════════');
    console.log('   En el teléfono: WhatsApp → Dispositivos vinculados → Vincular un dispositivo');
    console.log('   → "Vincular con el número de teléfono" → escribe el código.\n');
}

/** Versión vigente de WhatsApp Web, o undefined si no se pudo consultar. */
async function versionVigente() {
    try {
        const { version, isLatest } = await fetchLatestWaWebVersion();
        if (isLatest && Array.isArray(version)) return version;
    } catch { /* sin red hacia web.whatsapp.com: se usa la que trae Baileys */ }
    return undefined;
}

/**
 * Crea un socket de Baileys y espera el evento connection.update.
 * NO es async — retorna void. Se comunica hacia afuera exclusivamente
 * a través de ctx.resolver/ctx.rechazar para garantizar que el socket
 * real (connection === 'open') es lo que se resuelve, nunca undefined.
 *
 * @param {number} intento - Número de intento actual (empieza en 1)
 * @param {object} ctx     - Contexto compartido por todos los intentos
 */
function startSocket(intento, ctx) {
    if (ctx.terminado) return;

    if (intento > MAX_REINTENTOS) {
        ctx.rechazar(new ErrorWhatsApp(
            'SIN_CONEXION',
            `No se pudo conectar a WhatsApp después de ${MAX_REINTENTOS} intentos.\n` +
            '  Posibles causas:\n' +
            '  1. Problema de red pasajero → la siguiente ejecución lo vuelve a intentar\n' +
            '  2. Sesión corrupta → ejecuta npm run setup para crear una nueva\n' +
            '  3. Otra copia del bot está usando la misma sesión al mismo tiempo'
        ));
        return;
    }

    // Backoff antes de reconectar (no aplica al primer intento)
    const backoffMs = intento > 1 ? (BACKOFF_DELAYS[intento - 2] ?? 10000) : 0;

    const iniciar = async () => {
        if (intento > 1) {
            logger.info(`⏳ Intento ${intento} de ${MAX_REINTENTOS}... esperando ${backoffMs / 1000}s antes de reconectar.`);
            await delay(backoffMs);
            if (ctx.terminado) return;
        }

        try {
            const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
            const version = ctx.usarVersionVigente ? await versionVigente() : undefined;

            const sock = makeWASocket({
                auth: state,
                // Sin `version` fija: la versión que se había dejado escrita aquí en abril de 2026
                // dejó de ser aceptada por WhatsApp (error 405) unos meses después.
                ...(version ? { version } : {}),
                // Browsers.ubuntu es el preset oficial — más estable que un array custom
                browser: Browsers.ubuntu('Chrome'),
                logger: pino({ level: 'silent' }),
                // El bot se conecta unos segundos y se va: no necesita el historial de chats
                // ni aparecer "en línea" (eso silenciaría las notificaciones del teléfono).
                syncFullHistory: false,
                shouldSyncHistoryMessage: () => false,
                markOnlineOnConnect: false
            });
            ctx.socketActual = sock;
            let codigoPedido = false;

            sock.ev.on('connection.update', (update) => {
                if (ctx.terminado) return;
                const { connection, lastDisconnect, qr } = update;

                if (qr) {
                    if (!ctx.permitirQr) {
                        // WhatsApp solo ofrece un QR cuando no reconoce ninguna sesión.
                        ctx.rechazar(new ErrorWhatsApp(
                            'SIN_SESION',
                            'No hay una sesión de WhatsApp guardada (WhatsApp pidió vincular con QR).\n' +
                            '  → Ejecuta npm run setup en tu PC y sube auth_info/ al repositorio.'
                        ));
                        return;
                    }
                    if (ctx.telefonoParaCodigo) {
                        // Vincular con código. WhatsApp exige esperar al primer QR antes de
                        // pedirlo, y se pide una sola vez por conexión.
                        if (!codigoPedido) {
                            codigoPedido = true;
                            sock.requestPairingCode(ctx.telefonoParaCodigo)
                                .then(mostrarCodigo)
                                .catch((err) => ctx.rechazar(new ErrorWhatsApp(
                                    'SIN_CONEXION',
                                    `WhatsApp no entregó el código de vinculación: ${err.message}`
                                )));
                        }
                    } else {
                        // Mostrar QR en terminal cuando Baileys lo genere
                        logger.info('📱 Escanea este QR con WhatsApp → Dispositivos vinculados → Vincular dispositivo:');
                        qrcode.generate(qr, { small: true });
                    }
                }

                if (connection === 'close') {
                    const statusCode = lastDisconnect?.error?.output?.statusCode;
                    logger.info(`🔌 Conexión cerrada (código: ${statusCode ?? 'desconocido'}) — intento ${intento}/${MAX_REINTENTOS}`);

                    // Durante la vinculación (setup), un cierre antes de completarla deja la
                    // sesión a medias: con el código de vinculación Baileys ya anotó el número,
                    // y el siguiente intento recibiría un 401. Se vuelve a empezar de cero,
                    // con un QR o un código nuevos.
                    if (ctx.permitirQr && !state.creds?.account) {
                        if (ctx.telefonoParaCodigo) {
                            logger.info('⌛ El código caducó sin usarse. Se pide uno nuevo.');
                        }
                        reiniciarVinculacion(intento, ctx);
                        return;
                    }

                    if (statusCode === DisconnectReason.loggedOut) {
                        // Sesión explícitamente cerrada — no reintentar
                        ctx.rechazar(new ErrorWhatsApp(
                            'SESION_CERRADA',
                            'WhatsApp cerró la sesión del bot (401 loggedOut).\n' +
                            '  → Ejecuta npm run setup en tu PC para vincular de nuevo y sube auth_info/ al repositorio.'
                        ));
                        return;
                    }

                    if (statusCode === DisconnectReason.forbidden) {
                        ctx.rechazar(new ErrorWhatsApp(
                            'CUENTA_BLOQUEADA',
                            'WhatsApp rechazó la conexión de esta cuenta (403).\n' +
                            '  → Abre WhatsApp en el teléfono y revisa si la cuenta tiene alguna restricción.'
                        ));
                        return;
                    }

                    if (statusCode === 405) {
                        if (!ctx.usarVersionVigente) {
                            // Reintentar una vez con la versión vigente de WhatsApp Web.
                            logger.info('↪️  WhatsApp rechazó la versión de protocolo (405). Reintentando con la versión vigente.');
                            ctx.usarVersionVigente = true;
                            startSocket(intento + 1, ctx);
                            return;
                        }
                        ctx.rechazar(new ErrorWhatsApp(
                            'VERSION_RECHAZADA',
                            'WhatsApp no acepta la versión de protocolo de esta librería (405).\n' +
                            '  → Actualiza Baileys: npm install @whiskeysockets/baileys@latest, prueba y sube los cambios.'
                        ));
                        return;
                    }

                    // Error transitorio (red, 515 tras vincular, etc.) — reconectar con el MISMO contexto.
                    // NO encadenamos .then() porque startSocket no retorna una Promise.
                    startSocket(intento + 1, ctx);

                } else if (connection === 'open') {
                    // ✅ Conexión exitosa — resolver con el socket REAL (nunca undefined)
                    logger.info('✅ Conexión con WhatsApp establecida.');
                    ctx.resolver(sock);
                }
            });

            sock.ev.on('creds.update', saveCreds);

        } catch (err) {
            // Error al inicializar el socket (ej: archivos corruptos en auth state)
            logger.error(`Error al inicializar socket (intento ${intento}): ${err.message}`);
            startSocket(intento + 1, ctx);
        }
    };

    // Ejecutar el proceso de inicio sin perder errores inesperados
    iniciar().catch((err) => ctx.rechazar(err));
}

/**
 * Envía un mensaje de cumpleaños (imagen + caption) a un número de WhatsApp.
 * Antes pregunta a WhatsApp si el número tiene cuenta: enviar a un número que
 * no existe no da ningún error, y el bot lo anotaría como éxito sin que nadie lo recibiera.
 *
 * @param {object} sock - Socket activo de Baileys
 * @param {string} telefono - Número con código de país (ej: 593991234567)
 * @param {Buffer} imageBuffer - Buffer de la tarjeta generada por Sharp
 * @param {string} caption - Texto del mensaje
 * @throws {Error} con .codigo = 'NUMERO_SIN_WHATSAPP' o 'NUMERO_INVALIDO' cuando aplica.
 *                 Los mensajes de error no incluyen el número (los logs son públicos).
 */
export async function sendBirthdayMessage(sock, telefono, imageBuffer, caption) {
    const cleanPhone = String(telefono ?? '').replace(/\D/g, '');
    if (!cleanPhone) {
        const err = new Error('El número de teléfono está vacío o no es válido.');
        err.codigo = 'NUMERO_INVALIDO';
        throw err;
    }

    let jid = `${cleanPhone}@s.whatsapp.net`;

    // Verificar que el número tenga WhatsApp activo antes de enviar.
    // Si la consulta en sí falla, no se bloquea el saludo: se envía igualmente.
    let consulta;
    try {
        consulta = await sock.onWhatsApp(jid);
    } catch (err) {
        logger.warn(`No se pudo comprobar si el número tiene WhatsApp (${err.message}). Se envía igualmente.`);
    }
    if (Array.isArray(consulta)) {
        const resultado = consulta[0];
        if (!resultado?.exists) {
            const err = new Error('WhatsApp no reconoce este número. Revisa el teléfono en la hoja Contactos.');
            err.codigo = 'NUMERO_SIN_WHATSAPP';
            throw err;
        }
        if (typeof resultado.jid === 'string' && resultado.jid.endsWith('@s.whatsapp.net')) {
            jid = resultado.jid;
        }
    }

    await sock.sendMessage(jid, {
        image: imageBuffer,
        caption: caption,
        mimetype: 'image/jpeg'
    });
}

/**
 * Desconecta el socket de WhatsApp de forma ordenada.
 * Usa sock.end() — API pública estable. NO usar sock.ws.close().
 * Espera un momento antes de volver: Baileys guarda las claves de la sesión
 * en disco de forma asíncrona y el proceso termina justo después.
 *
 * @param {object} sock - Socket activo de Baileys
 */
export async function disconnectWhatsApp(sock) {
    try {
        sock.end(undefined);
        await delay(2000);
        logger.info('🔌 Desconectado de WhatsApp correctamente.');
    } catch (err) {
        logger.warn(`Advertencia al desconectar: ${err.message}`);
    }
}
