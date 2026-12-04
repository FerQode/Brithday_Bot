//src/sheetWriter.js
import { GoogleSpreadsheet } from 'google-spreadsheet';
import { JWT } from 'google-auth-library';
import { ErrorDefinitivo } from './reintentos.js';
import { enEcuador, fechaLegibleEcuador } from './horaEcuador.js';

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
 * Agrega una fila de registro en la hoja 'Historial_Envios'.
 * @param {Object} logData - Objeto con los datos del envío.
 */
export async function writeLog(logData) {
    const auth = getGoogleAuthClient();
    const doc = new GoogleSpreadsheet(process.env.GOOGLE_SHEET_ID, auth);

    await doc.loadInfo();
    const sheet = doc.sheetsByTitle['Historial_Envios'];

    if (!sheet) {
        throw new ErrorDefinitivo('La hoja "Historial_Envios" no existe.');
    }

    // El código del cupón tiene que quedar anotado para poder comprobarlo
    // cuando lo presenten: si la hoja aún no tiene la columna, se añade.
    if (logData.Cupon) {
        await asegurarColumna(sheet, 'Cupon');
    }

    await sheet.addRow({
        // Fecha/hora legible en hora de Ecuador para la columna Fecha_Envio
        Fecha_Envio:      fechaLegibleEcuador(),
        Nombre_Completo:  logData.Nombre_Completo,
        Telefono_Destino: logData.Telefono_Destino,
        Tipo_Contacto:    logData.Tipo_Contacto,
        Edad_Cumplida:    logData.Edad_Cumplida,
        Rango_Edad:       logData.Rango_Edad,
        Estado:           logData.Estado,
        Mensaje_Error:    logData.Mensaje_Error || '',
        Cupon:            logData.Cupon || ''
    });
}

/**
 * Añade una columna al final de la cabecera si todavía no existe.
 * Las filas que ya hay no se tocan.
 */
export async function asegurarColumna(sheet, nombre) {
    await sheet.loadHeaderRow();
    if (sheet.headerValues.includes(nombre)) return;
    const cabecera = [...sheet.headerValues, nombre];
    if (cabecera.length > sheet.columnCount) {
        await sheet.resize({ rowCount: sheet.rowCount, columnCount: cabecera.length });
    }
    await sheet.setHeaderRow(cabecera);
}

/**
 * Marca un contacto como "ya atendido hoy" escribiendo la fecha y hora de Ecuador
 * (formato YYYY-MM-DD HH:mm:ss) en la columna Fecha_Ultimo_Envio de su fila.
 *
 * Es el mecanismo anti-duplicados: el bot corre varias veces al día y cada
 * ejecución salta a quien ya tenga la fecha de hoy en esa columna
 * (el lector compara solo los 10 primeros caracteres, YYYY-MM-DD).
 *
 * @param {Object} rowRef - Referencia directa a la fila de Google Sheets
 *                          (el objeto `row` devuelto por sheet.getRows()).
 * @returns {Promise<string>} El valor escrito.
 */
export async function markAsSent(rowRef) {
    const marca = enEcuador().fechaHora;
    rowRef.set('Fecha_Ultimo_Envio', marca);
    await rowRef.save();
    return marca;
}

/**
 * Deshace markAsSent: devuelve Fecha_Ultimo_Envio al valor que tenía.
 * Se usa cuando el envío falla después de haber reservado el turno,
 * para que la siguiente ejecución del día lo vuelva a intentar.
 *
 * @param {Object} rowRef
 * @param {string} valorAnterior
 */
export async function unmarkAsSent(rowRef, valorAnterior = '') {
    rowRef.set('Fecha_Ultimo_Envio', valorAnterior);
    await rowRef.save();
}
