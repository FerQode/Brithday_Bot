//src/sheetReader.js
import { GoogleSpreadsheet } from 'google-spreadsheet';
import { JWT } from 'google-auth-library';
import { ErrorDefinitivo } from './reintentos.js';
import { ahora, enEcuador, ayerEnEcuador, mananaEnEcuador } from './horaEcuador.js';
import { clasificarContactos } from './contactos.js';

// Inicializar cliente JWT de Google Auth
const getGoogleAuthClient = () => {
    return new JWT({
        email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
        key: process.env.GOOGLE_PRIVATE_KEY ? process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n') : '',
        scopes: [
            'https://www.googleapis.com/auth/spreadsheets',
        ],
    });
};

/**
 * Lee la hoja 'Contactos' y decide a quién toca saludar hoy (hora de Ecuador).
 *
 * - Salta los contactos con Activo = FALSE.
 * - Salta los que ya tienen Fecha_Ultimo_Envio de hoy (anti-duplicados).
 * - Detecta los que cumplieron ayer y se quedaron sin saludo.
 * - Incluye rowRef en cada contacto para poder escribir en su fila.
 *
 * Columnas esperadas: ID_Interno, Nombre, Apellido, Celular_Estudiante,
 * Celular_Representante, Fecha_Nacimiento, Rol, Dia_Cumple, Mes_Cumple,
 * Edad_Actual, Categoria_Edad, Fecha_Ultimo_Envio, Activo.
 */
export async function readContacts() {
    const auth = getGoogleAuthClient();
    const doc = new GoogleSpreadsheet(process.env.GOOGLE_SHEET_ID, auth);

    await doc.loadInfo();
    const sheet = doc.sheetsByTitle['Contactos'];

    if (!sheet) {
        throw new ErrorDefinitivo('La hoja "Contactos" no existe en el documento.');
    }

    const rows = await sheet.getRows();

    const instante = ahora();
    const resultado = clasificarContactos(rows, {
        hoy: enEcuador(instante),
        ayer: ayerEnEcuador(instante),
        manana: mananaEnEcuador(instante)
    });

    return {
        ...resultado,
        // Nombres anteriores, para los scripts que ya los usan (npm run test:sheet).
        birthDayContacts: resultado.pendientes,
        rawContactsLength: resultado.total,
        skippedAlreadySent: resultado.yaEnviadosHoy.map((c) => `${c.Nombre} ${c.Apellido}`)
    };
}
