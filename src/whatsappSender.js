//src/whatsappSender.js
// Baileys usa named exports — import * as es la forma correcta.
import * as baileys from '@whiskeysockets/baileys';
import pino from 'pino';
import path from 'path';
import fs from 'fs/promises';
import { randomInt } from 'crypto';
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

// libsignal (el cifrado que usa Baileys) imprime por consola el estado completo de las
// sesiones cifradas, claves privadas incluidas ("Closing session: SessionEntry {...}").
// El repositorio es público y sus logs de GitHub Actions también: esas líneas no salen.
const VOLCADOS_DE_SESION = /^(Closing session|Opening session|Removing old closed session|Session already closed)/;
for (const metodo of ['log', 'info', 'warn']) {
    const original = console[metodo].bind(console);
    console[metodo] = (...args) => {
        if (typeof args[0] === 'string' && VOLCADOS_DE_SESION.test(args[0])) return;
        original(...args);
    };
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
 * @param {number}  [opciones.limiteMs]  Tiempo total máximo (60 s normal, 3 min con QR, 30 min con código).
 * @param {string}  [opciones.telefonoParaCodigo]  Solo en `npm run setup`: en vez de un QR, pide un
 *        código de 8 caracteres para vincular escribiéndolo en el teléfono (sin cámara ni pantalla aparte).
 *        El código es el mismo durante todo el plazo, aunque la conexión se renueve por debajo.
 */
export async function connectToWhatsApp({ permitirQr = false, limiteMs, telefonoParaCodigo, alMostrarQr, qrTimeoutMs } = {}) {
    await fs.mkdir(AUTH_DIR, { recursive: true });
    const conCodigo = permitirQr && Boolean(telefonoParaCodigo);
    const limite = limiteMs ?? (conCodigo ? 1_800_000 : permitirQr ? 600_000 : 60_000);

    return new Promise((resolveOuter, rejectOuter) => {
        const ctx = {
            permitirQr,
            // Solo en setup: qué hacer con cada QR además de dibujarlo en la terminal
            // (guardarlo como imagen) y cuánto dura cada uno (Baileys: 60 s el primero, 20 s los demás).
            alMostrarQr: permitirQr ? alMostrarQr : undefined,
            qrTimeoutMs: permitirQr ? qrTimeoutMs : undefined,
            telefonoParaCodigo: conCodigo ? String(telefonoParaCodigo).replace(/\D/g, '') : null,
            // Un solo código para todo el plazo: quien lo recibe por otro medio (un chat,
            // una llamada) puede escribirlo cuando pueda, sin perseguir códigos nuevos.
            codigo: conCodigo ? nuevoCodigoVinculacion() : null,
            minutosCodigo: Math.round(limite / 60_000),
            codigoMostrado: false,
            terminado: false,
            socketActual: null,
            // En una ejecución normal se usa la versión de protocolo que trae Baileys y,
            // si WhatsApp la rechaza (405), se reintenta con la vigente de WhatsApp Web.
            // Al vincular (setup) se usa la vigente desde el principio: con una versión
            // desfasada WhatsApp sí entrega el QR o el código, pero el teléfono rechaza
            // la vinculación con "No se pudo vincular el dispositivo" (Baileys #2679).
            usarVersionVigente: permitirQr,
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

/**
 * Borra una vinculación a medias y abre una conexión nueva.
 * @param {number} siguienteIntento  1 si la anterior solo caducó (no cuenta como fallo).
 */
function reiniciarVinculacion(siguienteIntento, ctx) {
    (async () => {
        await fs.rm(AUTH_DIR, { recursive: true, force: true });
        await fs.mkdir(AUTH_DIR, { recursive: true });
        if (siguienteIntento === 1) await delay(2000);
        startSocket(siguienteIntento, ctx);
    })().catch((err) => ctx.rechazar(err));
}

// Mismo alfabeto que usa Baileys para sus códigos (Crockford, sin 0, I, O ni U).
const ALFABETO_CODIGO = '123456789ABCDEFGHJKLMNPQRSTVWXYZ';

/** Código de vinculación de 8 caracteres al azar. */
export function nuevoCodigoVinculacion() {
    let codigo = '';
    for (let i = 0; i < 8; i++) codigo += ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)];
    return codigo;
}

/** ABCD1234 → ABCD-1234, como lo muestra WhatsApp. */
const conGuion = (codigo) => String(codigo).replace(/^(.{4})(.{4})$/, '$1-$2');

/** Muestra el código de vinculación en pantalla. */
function mostrarCodigo(codigo, minutos) {
    console.log('\n══════════════════════════════════════════════════');
    console.log(`   CODIGO DE VINCULACION:  ${conGuion(codigo)}`);
    console.log('══════════════════════════════════════════════════');
    console.log('   En el teléfono: WhatsApp → Dispositivos vinculados → Vincular un dispositivo');
    console.log('   → "Vincular con el número de teléfono" → escribe el código.');
    console.log(`   Es el mismo durante ${minutos} minutos: si da error, vuelve a escribirlo.\n`);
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
            if (ctx.permitirQr && !ctx.versionAnunciada) {
                ctx.versionAnunciada = true;
                logger.info(version
                    ? `🧩 Versión de WhatsApp Web: ${version.join('.')} (la vigente).`
                    : '🧩 No se pudo consultar la versión vigente de WhatsApp Web: se usa la de Baileys.');
            }

            const sock = makeWASocket({
                auth: state,
                // Sin `version` fija: la versión que se había dejado escrita aquí en abril de 2026
                // dejó de ser aceptada por WhatsApp (error 405) unos meses después.
                ...(version ? { version } : {}),
                ...(ctx.qrTimeoutMs ? { qrTimeout: ctx.qrTimeoutMs } : {}),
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
            const abiertoEn = Date.now();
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
                            sock.requestPairingCode(ctx.telefonoParaCodigo, ctx.codigo)
                                .then(() => {
                                    if (ctx.codigoMostrado) return;
                                    ctx.codigoMostrado = true;
                                    mostrarCodigo(ctx.codigo, ctx.minutosCodigo);
                                })
                                .catch((err) => ctx.rechazar(new ErrorWhatsApp(
                                    'SIN_CONEXION',
                                    `WhatsApp no entregó el código de vinculación: ${err.message}`
                                )));
                        }
                    } else {
                        // Mostrar QR en terminal cuando Baileys lo genere
                        logger.info('📱 Escanea este QR con WhatsApp → Dispositivos vinculados → Vincular dispositivo:');
                        qrcode.generate(qr, { small: true });
                        if (ctx.alMostrarQr) {
                            Promise.resolve()
                                .then(() => ctx.alMostrarQr(qr))
                                .catch((err) => logger.warn(`No se pudo guardar el QR como imagen: ${err.message}`));
                        }
                    }
                }

                if (connection === 'close') {
                    const statusCode = lastDisconnect?.error?.output?.statusCode;
                    logger.info(`🔌 Conexión cerrada (código: ${statusCode ?? 'desconocido'}) — intento ${intento}/${MAX_REINTENTOS}`);

                    // Durante la vinculación (setup), un cierre antes de completarla deja la
                    // sesión a medias: con el código de vinculación Baileys ya anotó el número,
                    // y el siguiente intento recibiría un 401. Se vuelve a empezar de cero.
                    // Baileys cierra cada conexión de vinculación a los ~160 s (408): eso es
                    // una renovación normal, no un fallo. Un cierre rápido sí cuenta como fallo.
                    if (ctx.permitirQr && !state.creds?.account) {
                        const soloCaduco = Date.now() - abiertoEn > 60_000;
                        if (soloCaduco) {
                            logger.info(ctx.codigo
                                ? `↻ Conexión renovada. El código sigue siendo ${conGuion(ctx.codigo)}.`
                                : '↻ El QR caducó sin usarse. Aparece uno nuevo.');
                        }
                        reiniciarVinculacion(soloCaduco ? 1 : intento + 1, ctx);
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
