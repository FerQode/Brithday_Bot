//src/index.js
import 'dotenv/config';
import fs from 'fs';
import { connectToWhatsApp, disconnectWhatsApp, sendBirthdayMessage } from './whatsappSender.js';
import { readContacts } from './sheetReader.js';
import { writeLog, markAsSent, unmarkAsSent } from './sheetWriter.js';
import { getConfig } from './configReader.js';
import { crearTarjeta, disenoPara, marcaDesdeConfig, semillaDe, logoQueToca } from './tarjetas/index.js';
import { cuponPara, textoDelCupon } from './cupon.js';
import { saludar, telefonoDestino, nombreCompletoDe } from './saludo.js';
import { conReintentos, ErrorDefinitivo } from './reintentos.js';
import { ahora, enEcuador, fijarReloj, instanteDesdeEcuador } from './horaEcuador.js';
import { etiquetaContacto, ocultarTelefono, limpiarParaLog } from './privacidad.js';
import { leerEstado, guardarEstado, motivoParaVerificar, horasDesdeVerificacion } from './estadoSesion.js';
import pino from 'pino';

const logger = pino({ level: 'info' });

// ── Opciones ────────────────────────────────────────────────────────────────
//   --simulacro           Lee la hoja y dice qué haría, sin conectar a WhatsApp ni escribir nada.
//   --fecha=YYYY-MM-DD    Solo con --simulacro: finge que hoy es esa fecha (hora de Ecuador).
//   --verificar           Comprueba la sesión de WhatsApp aunque no toque todavía.
const argumentos = process.argv.slice(2);
const SIMULACRO = argumentos.includes('--simulacro') || process.env.SIMULACRO === 'true';
const FORZAR_VERIFICACION = argumentos.includes('--verificar') || process.env.GITHUB_EVENT_NAME === 'workflow_dispatch';
const fechaSimulada = argumentos.find((a) => a.startsWith('--fecha='))?.slice('--fecha='.length);

const numeroEnv = (nombre, porDefecto) => {
    const valor = Number(process.env[nombre]);
    return process.env[nombre] && Number.isFinite(valor) ? valor : porDefecto;
};
// Horario permitido para enviar saludos (hora de Ecuador). GitHub puede ejecutar
// el cron con horas de retraso; nadie quiere una felicitación a la 1:33 de la madrugada.
const HORA_DESDE = numeroEnv('HORA_ENVIO_DESDE', 7);
const HORA_HASTA = numeroEnv('HORA_ENVIO_HASTA', 21);
// Cada cuántos días se comprueba la sesión aunque no haya cumpleaños.
// WhatsApp cierra los dispositivos vinculados que pasan 30 días sin conectarse.
const VERIFICAR_CADA_DIAS = numeroEnv('VERIFICAR_SESION_CADA_DIAS', 7);

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Explicación, para el dueño del bot, de cada tipo de fallo y qué hacer. */
const AYUDA = {
    SESION_CERRADA:
        'WhatsApp cerró la sesión del bot, así que no puede enviar nada hasta que se vuelva a vincular.\n\n' +
        '**Qué hacer** (2 minutos, en tu PC, dentro de la carpeta del proyecto):\n' +
        '1. `git pull`\n2. `npm install`\n3. `npm run setup` y escanea el QR con WhatsApp → Dispositivos vinculados\n' +
        '4. `git add auth_info` → `git commit -m "Nueva sesión de WhatsApp"` → `git push`',
    VERSION_RECHAZADA:
        'WhatsApp ya no acepta la versión de protocolo de la librería Baileys.\n\n' +
        '**Qué hacer:** `npm install @whiskeysockets/baileys@latest`, luego `npm test` y `npm run setup`, y sube los cambios.',
    CUENTA_BLOQUEADA:
        'WhatsApp rechazó la conexión de la cuenta (403).\n\n' +
        '**Qué hacer:** abre WhatsApp en el teléfono y revisa si la cuenta tiene alguna restricción.',
    SIN_CONEXION:
        'El bot no logró conectarse a WhatsApp en esta ejecución. Suele ser pasajero: la siguiente ejecución lo reintenta sola.\n\n' +
        'Si este aviso sigue abierto mañana, ejecuta `npm run setup` para crear una sesión nueva.',
    HOJA:
        'No se pudo leer o escribir en Google Sheets después de varios intentos.\n\n' +
        '**Qué revisar:** que la hoja siga compartida con la cuenta de servicio (rol Editor), que existan las pestañas ' +
        '`Contactos`, `Configuracion` e `Historial_Envios`, y los secretos `GOOGLE_*` del repositorio.',
    CUMPLE_PERDIDO:
        'Ayer hubo cumpleaños que se quedaron sin saludo (el bot no llegó a enviarlos).\n\n' +
        '**Qué hacer:** felicítalos a mano. Los identificas en la hoja `Contactos`: son los que cumplieron ayer y ' +
        'no tienen la fecha de ayer en `Fecha_Ultimo_Envio`.',
    ENVIO_FALLIDO:
        'Uno o más saludos de hoy no se pudieron enviar o registrar. El detalle de cada uno está en la hoja `Historial_Envios` ' +
        '(columnas `Estado` y `Mensaje_Error`).\n\n' +
        'Los que no se enviaron se reintentan solos en la siguiente ejecución del día.',
    ENVIO_DUDOSO:
        'No se pudo dejar en la hoja el estado real de uno o más saludos de hoy: la fila puede haber quedado ' +
        'marcada como enviada sin que el mensaje saliera, y en ese caso el bot ya no lo reintentaría.\n\n' +
        '**Qué hacer:** abre la hoja `Contactos` y busca a esos contactos por su `ID_Interno`.\n' +
        '- Si en `Fecha_Ultimo_Envio` aparece la fecha de hoy y la persona no recibió el saludo, borra esa celda: ' +
        'el bot lo enviará en la siguiente ejecución del día.\n' +
        '- Si la celda está vacía o tiene una fecha anterior, no hagas nada: se reintenta solo.\n\n' +
        'Este aviso no se cierra solo. Ciérralo cuando lo hayas revisado.',
    OTRO:
        'El bot terminó con un error inesperado. Revisa el log de la ejecución.'
};

/** Escribe el resumen en la página de la ejecución y deja el aviso listo para el paso de alerta. */
function publicarResultado({ resumen, codigoFallo, detalleFallo }) {
    const hoy = enEcuador();
    const filas = [
        ['Contactos revisados', resumen.total ?? '—'],
        ['Cumpleaños de hoy pendientes', resumen.pendientes ?? '—'],
        ['Saludos enviados', resumen.enviados],
        ['Saludos fallidos', resumen.dudosos > 0 ? `${resumen.fallidos} (${resumen.dudosos} por revisar a mano)` : resumen.fallidos],
        ['Sesión de WhatsApp', resumen.sesion],
        ['Resultado', codigoFallo ? `❌ ${detalleFallo}` : '✅ Sin errores']
    ];
    const tabla = [
        `### 🎂 Birthday Bot — ${hoy.fechaHora} (Ecuador)${SIMULACRO ? ' — SIMULACRO' : ''}`,
        '',
        '| | |',
        '|---|---|',
        ...filas.map(([nombre, valor]) => `| ${nombre} | ${valor} |`),
        ''
    ].join('\n');

    try {
        if (process.env.GITHUB_STEP_SUMMARY) {
            fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${tabla}\n`);
        }
        if (process.env.GITHUB_OUTPUT && codigoFallo) {
            const aviso = `**${detalleFallo}**\n\n${AYUDA[codigoFallo] ?? AYUDA.OTRO}`;
            fs.appendFileSync(
                process.env.GITHUB_OUTPUT,
                `codigo=${codigoFallo}\naviso<<__FIN_AVISO__\n${aviso}\n__FIN_AVISO__\n`
            );
        }
    } catch (err) {
        logger.warn(`No se pudo escribir el resumen de la ejecución: ${err.message}`);
    }
}

async function startBot() {
    if (fechaSimulada) {
        if (!SIMULACRO) {
            logger.fatal('--fecha solo se puede usar junto con --simulacro.');
            process.exit(2);
        }
        fijarReloj(instanteDesdeEcuador(fechaSimulada));
    }

    logger.info(`🚀 Iniciando proceso de Birthday Bot...${SIMULACRO ? ' (SIMULACRO: no se envía ni se escribe nada)' : ''}`);

    // exitCode controla el process.exit() final. Cualquier cosa que no haya
    // salido bien lo pone en 1, para que GitHub Actions marque la ejecución en rojo.
    let exitCode = 0;
    let codigoFallo = null;
    let detalleFallo = '';
    const fallar = (codigo, detalle) => {
        exitCode = 1;
        // Si hay varios problemas, el aviso explica el primero; el log los muestra todos.
        if (!codigoFallo) {
            codigoFallo = codigo;
            detalleFallo = detalle;
        }
    };

    let sock;
    let estado = await leerEstado();
    const resumen = { enviados: 0, fallidos: 0, dudosos: 0, sinAnotar: 0, sesion: '—' };

    try {
        // 1. Leer configuración y contactos (con reintentos: un fallo de red de
        //    unos segundos no debe tumbar la ejecución).
        let config;
        let contactos;
        try {
            config = await conReintentos(() => getConfig(), { etiqueta: 'Leer hoja Configuracion', logger });
            if (!config || Object.keys(config).length === 0) {
                throw new ErrorDefinitivo('La hoja "Configuracion" está vacía.');
            }
            // 2. Hoja "Contactos": quién cumple hoy (UTC-5 Ecuador), quién ya fue
            //    atendido, quién está inactivo y quién se quedó sin saludo ayer.
            contactos = await conReintentos(() => readContacts(), { etiqueta: 'Leer hoja Contactos', logger });
        } catch (err) {
            err.codigo = err.codigo ?? 'HOJA';
            throw err;
        }

        const { pendientes, yaEnviadosHoy, perdidosAyer, inactivosHoy, cumplenManana, total } = contactos;
        resumen.total = total;
        resumen.pendientes = pendientes.length;
        logger.info(`✅ Se revisaron ${total} filas de contactos.`);
        if (yaEnviadosHoy.length > 0) {
            logger.info(`🔒 ${yaEnviadosHoy.length} contacto(s) saltado(s): ya se les envió hoy.`);
        }
        if (inactivosHoy > 0) {
            logger.info(`⏸️  ${inactivosHoy} contacto(s) cumplen hoy pero están con Activo = FALSE: no se les envía.`);
        }

        // 3. ¿Estamos dentro del horario permitido?
        const hoy = enEcuador();
        const enHorario = hoy.hora >= HORA_DESDE && hoy.hora < HORA_HASTA;
        let aEnviar = pendientes;
        if (pendientes.length > 0 && !enHorario) {
            logger.warn(
                `🌙 Hay ${pendientes.length} cumpleañero(s) pendiente(s), pero son las ${hoy.fechaHora.slice(11, 16)} en Ecuador ` +
                `(horario de envío: ${HORA_DESDE}:00–${HORA_HASTA}:00). Se enviarán en la siguiente ejecución dentro del horario.`
            );
            aEnviar = [];
        } else if (pendientes.length > 0) {
            logger.info(`🎉 ¡Se encontraron ${pendientes.length} cumpleañero(s) para hoy!`);
        } else {
            logger.info('🎈 Hoy no hay cumpleañeros pendientes de envío.');
        }

        // 4. ¿Toca conectarse a WhatsApp? Sí cuando hay algo que enviar, y también
        //    cuando hace falta comprobar que la sesión sigue viva.
        const motivoVerificar = motivoParaVerificar(estado, {
            instante: ahora(),
            cadaDias: VERIFICAR_CADA_DIAS,
            cumplenManana,
            forzar: FORZAR_VERIFICACION
        });
        const horas = horasDesdeVerificacion(estado, ahora());
        const haceCuanto = horas === Infinity ? 'nunca' : horas < 48 ? `hace ${Math.round(horas)} h` : `hace ${Math.floor(horas / 24)} días`;

        if (aEnviar.length === 0 && !motivoVerificar) {
            resumen.sesion = `✅ verificada ${haceCuanto} (toca cada ${VERIFICAR_CADA_DIAS} días)`;
            logger.info(`📶 Sesión de WhatsApp verificada ${haceCuanto}. Hoy no hace falta conectarse.`);

        } else if (SIMULACRO) {
            resumen.sesion = `sin comprobar (simulacro); última verificación: ${haceCuanto}`;
            if (aEnviar.length > 0) {
                logger.info(`🧪 SIMULACRO: se conectaría a WhatsApp y enviaría ${aEnviar.length} saludo(s):`);
                const { aviso: avisoDelLogo } = logoQueToca(config);
                if (avisoDelLogo) logger.warn(avisoDelLogo);
                for (const person of aEnviar) {
                    const conCupon = Boolean(textoDelCupon(config, person.Rol));
                    const diseno = disenoPara({
                        rol: person.Rol, edad: person.Edad_Actual, cupon: conCupon, config,
                        semilla: semillaDe(nombreCompletoDe(person), hoy)
                    }, logger);
                    logger.info(
                        `   • ${etiquetaContacto(person)} → ${ocultarTelefono(telefonoDestino(person))} ` +
                        `(plantilla: mensaje_${String(person.Rol).toLowerCase()}, tarjeta: ${diseno}${conCupon ? ', con cupón' : ''})`
                    );
                }
            } else {
                logger.info(`🧪 SIMULACRO: se conectaría a WhatsApp solo para comprobar la sesión (${motivoVerificar}).`);
            }

        } else {
            if (aEnviar.length === 0) {
                logger.info(`📶 Comprobando la sesión de WhatsApp: ${motivoVerificar}.`);
            }

            // 5. Conectar a WhatsApp (con reintentos y tiempo máximo)
            try {
                sock = await connectToWhatsApp();
            } catch (err) {
                const resultado = ['SESION_CERRADA', 'SIN_SESION'].includes(err.codigo) ? 'sesion_cerrada' : 'error';
                resumen.sesion = resultado === 'sesion_cerrada' ? '❌ cerrada por WhatsApp: hay que volver a vincular' : '❌ no se pudo conectar';
                // Solo se reescribe el estado cuando cambia, para no generar un commit por ejecución.
                if (estado.resultado !== resultado) {
                    estado = { ...estado, resultado, desde: ahora().toISOString() };
                    await guardarEstado(estado);
                }
                err.saludosPendientes = aEnviar.length;
                throw err;
            }

            estado = { resultado: 'ok', ultimaVerificacionOk: ahora().toISOString() };
            await guardarEstado(estado);
            resumen.sesion = '✅ verificada en esta ejecución';

            // Pausa breve para estabilizar la conexión antes de iniciar envíos
            await delay(3000);

            // 6. Procesar cada cumpleañero secuencialmente
            // Retraso aleatorio entre mensajes (claves delay_min_seg / delay_max_seg de la hoja
            // Configuracion; por defecto 3–7 s) para evitar bloqueos por spam en WhatsApp.
            const minSeg = Number(config['delay_min_seg']) > 0 ? Number(config['delay_min_seg']) : 3;
            const maxSeg = Math.max(minSeg, Number(config['delay_max_seg']) > 0 ? Number(config['delay_max_seg']) : 7);

            // Tarjetas con la marca del negocio y, si la hoja lo pide, un cupón de regalo
            // con código único (src/tarjetas, src/cupon.js).
            const marca = marcaDesdeConfig(config);
            const dependencias = {
                enviar: (telefono, tarjeta, texto) => sendBirthdayMessage(sock, telefono, tarjeta, texto),
                marcar: markAsSent,
                desmarcar: unmarkAsSent,
                registrar: writeLog,
                generarTarjeta: (nombre, edad, rol, extra = {}) =>
                    crearTarjeta({ nombre, edad, rol, ...extra, config, fecha: enEcuador() }, logger),
                crearCupon: (person, telefono) => cuponPara({
                    config,
                    rol: person.Rol,
                    nombreCompleto: nombreCompletoDe(person),
                    telefono,
                    hoy: enEcuador(),
                    secreto: process.env.CUPON_SECRETO || process.env.AUTH_ENCRYPTION_KEY,
                    prefijo: marca.corto
                }),
                logger
            };
            const enDuda = [];

            for (const [indice, person] of aEnviar.entries()) {
                const { estado: estadoSaludo, anotado } = await saludar(person, config, dependencias);
                if (estadoSaludo === 'enviado') {
                    resumen.enviados++;
                    if (!anotado) resumen.sinAnotar++;
                } else {
                    resumen.fallidos++;
                    if (estadoSaludo === 'dudoso') {
                        resumen.dudosos++;
                        enDuda.push(etiquetaContacto(person));
                    }
                }

                if (indice < aEnviar.length - 1) {
                    const waitTime = Math.floor((minSeg + Math.random() * (maxSeg - minSeg)) * 1000);
                    logger.info(`⏳ Esperando ${(waitTime / 1000).toFixed(1)}s antes del siguiente...`);
                    await delay(waitTime);
                }
            }

            if (aEnviar.length > 0) {
                // Dar tiempo a que WhatsApp confirme el último mensaje antes de desconectar.
                await delay(5000);
                logger.info(`🏁 Envíos terminados: ${resumen.enviados} correcto(s), ${resumen.fallidos} con error.`);
            }
            // El caso dudoso va primero: es el único que necesita una revisión a mano.
            if (resumen.dudosos > 0) {
                fallar('ENVIO_DUDOSO', `${resumen.dudosos} saludo(s) de hoy quedaron en duda: ${enDuda.join(', ')}`);
            }
            if (resumen.fallidos > resumen.dudosos) {
                fallar('ENVIO_FALLIDO', `${resumen.fallidos - resumen.dudosos} saludo(s) de hoy terminaron con error`);
            }
            if (resumen.sinAnotar > 0) {
                fallar('HOJA', `${resumen.sinAnotar} saludo(s) se enviaron pero no se pudieron anotar en Historial_Envios`);
            }
        }

        // 7. Cumpleaños de ayer que nunca se enviaron: ya no se pueden arreglar solos,
        //    pero tienen que verse. Antes se perdían sin dejar rastro.
        if (perdidosAyer.length > 0) {
            logger.error(
                `❌ Ayer hubo ${perdidosAyer.length} cumpleaños sin saludo: ` +
                perdidosAyer.map((p) => etiquetaContacto(p)).join(', ')
            );
            fallar('CUMPLE_PERDIDO', `Ayer hubo ${perdidosAyer.length} cumpleaños sin saludo`);
        }

    } catch (error) {
        logger.fatal(`💥 Error crítico en la ejecución del bot: ${limpiarParaLog(error.message)}`);
        const codigo = AYUDA[error.codigo] ? error.codigo : (error.codigo === 'SIN_SESION' ? 'SESION_CERRADA' : 'OTRO');
        let detalle = limpiarParaLog(String(error.message).split('\n')[0]);
        if (error.saludosPendientes > 0) {
            detalle += ` Hoy hay ${error.saludosPendientes} saludo(s) de cumpleaños sin enviar.`;
        }
        fallar(codigo, detalle);
    } finally {
        // Desconectar siempre, haya o no error
        if (sock) {
            await disconnectWhatsApp(sock);
        }
        publicarResultado({ resumen, codigoFallo, detalleFallo });
        process.exit(exitCode);
    }
}

// Iniciar bot
startBot();
