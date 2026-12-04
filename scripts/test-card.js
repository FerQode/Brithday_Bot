//scripts/test-card.js
// Genera tarjetas de prueba para ver el diseño antes de que el bot las envíe.
//
//   npm run test:card                 Los 3 diseños y la clásica, con y sin cupón, con datos de
//                                     ejemplo y la marca y los textos de tu hoja Configuracion.
//                                     Si alguien cumple años hoy, también su tarjeta real.
//   npm run test:card -- --sin-hoja   Igual, sin leer Google Sheets (marca y textos por defecto).
//
// Las imágenes se guardan en output_tests/<fecha_hora>/ y nunca se sobrescriben.
// No envía nada ni escribe en la hoja.
import 'dotenv/config';
import fs from 'fs/promises';
import path from 'path';
import pino from 'pino';
import { getConfig } from '../src/configReader.js';
import { readContacts } from '../src/sheetReader.js';
import { crearTarjeta, disenoPara, marcaDesdeConfig, semillaDe, NOMBRES_DISENO } from '../src/tarjetas/index.js';
import { cuponPara, textoDelCupon } from '../src/cupon.js';
import { nombreCompletoDe, primerNombreDe, telefonoDestino } from '../src/saludo.js';
import { enEcuador } from '../src/horaEcuador.js';
import { etiquetaContacto } from '../src/privacidad.js';

const logger = pino({ level: 'info' });
const SIN_HOJA = process.argv.includes('--sin-hoja');
const REGALO_DE_EJEMPLO = 'Una clase de conversación gratis';
// La misma clave que usa el bot; sin ella (prueba local), una de ejemplo.
const SECRETO = process.env.CUPON_SECRETO || process.env.AUTH_ENCRYPTION_KEY || 'clave-de-ejemplo';

const hoy = enEcuador();
const carpeta = path.resolve('output_tests', `${hoy.fecha}_${hoy.fechaHora.slice(11).replace(/:/g, '-')}`);

async function guardar(nombreArchivo, datos) {
    const inicio = Date.now();
    const imagen = await crearTarjeta(datos, logger);
    await fs.writeFile(path.join(carpeta, nombreArchivo), imagen);
    logger.info(`   ✅ ${nombreArchivo} (${Math.round(imagen.length / 1024)} KB, ${Date.now() - inicio} ms)`);
}

async function probarTarjetas() {
    console.log('\n🎂  Birthday Bot — tarjetas de prueba\n');
    await fs.mkdir(carpeta, { recursive: true });

    // 1. Configuración (marca, frases, cupón) y cumpleañeros de hoy.
    let config = {};
    let cumpleHoy = [];
    if (!SIN_HOJA) {
        try {
            config = await getConfig();
            const contactos = await readContacts();
            cumpleHoy = [...contactos.pendientes, ...contactos.yaEnviadosHoy];
            logger.info(`📊 Hoja leída: ${cumpleHoy.length} cumpleañero(s) hoy.`);
        } catch (err) {
            logger.warn(`⚠️  No se pudo leer Google Sheets (${err.message}). Se usan la marca y los textos por defecto.`);
        }
    }
    const marca = marcaDesdeConfig(config);
    logger.info(`🎨 Marca: ${marca.nombre || '(sin nombre)'} · siglas ${marca.corto} · colores ${marca.primario} ${marca.secundario} ${marca.acento}`);

    // 2. Muestras con datos de ejemplo: cada diseño, con y sin cupón.
    const ejemplo = { Nombre: 'María', Apellido: 'Ejemplo', Edad_Actual: 25, Rol: 'Estudiante' };
    const textoRegalo = textoDelCupon(config, ejemplo.Rol) || REGALO_DE_EJEMPLO;
    if (!textoDelCupon(config, ejemplo.Rol)) {
        logger.info(`🎁 Tu hoja no tiene cupon_texto: las muestras con cupón usan "${REGALO_DE_EJEMPLO}" como ejemplo.`);
    }
    const cuponEjemplo = cuponPara({
        config: { ...config, cupon_texto: textoRegalo },
        rol: ejemplo.Rol,
        nombreCompleto: nombreCompletoDe(ejemplo),
        telefono: '593990000000',
        hoy,
        secreto: SECRETO,
        prefijo: marca.corto
    });
    logger.info(`🖼️  Muestras en output_tests/${path.basename(carpeta)}/`);
    for (const diseno of NOMBRES_DISENO) {
        const datos = {
            nombre: nombreCompletoDe(ejemplo), nombreCorto: primerNombreDe(ejemplo),
            edad: ejemplo.Edad_Actual, rol: ejemplo.Rol, config, fecha: hoy, diseno
        };
        await guardar(`muestra-${diseno}.jpg`, datos);
        if (diseno !== 'clasica') await guardar(`muestra-${diseno}-con-cupon.jpg`, { ...datos, cupon: cuponEjemplo });
    }

    // 3. La tarjeta real de quien cumple hoy, tal como la enviaría el bot.
    for (const persona of cumpleHoy) {
        const nombreCompleto = nombreCompletoDe(persona);
        const cupon = cuponPara({
            config, rol: persona.Rol, nombreCompleto, telefono: telefonoDestino(persona),
            hoy, secreto: SECRETO, prefijo: marca.corto
        });
        const diseno = disenoPara({
            rol: persona.Rol, edad: persona.Edad_Actual, cupon, config, semilla: semillaDe(nombreCompleto, hoy)
        }, logger);
        logger.info(`🎉 ${etiquetaContacto(persona)}: diseño ${diseno}${cupon ? ', con cupón' : ''}`);
        await guardar(`hoy-contacto-${persona.ID_Interno ?? 'sin-id'}.jpg`, {
            nombre: nombreCompleto, nombreCorto: primerNombreDe(persona), edad: persona.Edad_Actual,
            rol: persona.Rol, cupon, config, fecha: hoy
        });
    }

    console.log(`\n📂 Abre la carpeta para ver las tarjetas: output_tests\\${path.basename(carpeta)}\\\n`);
}

probarTarjetas().catch((err) => {
    logger.error(`❌ ${err.message}`);
    process.exit(1);
});
