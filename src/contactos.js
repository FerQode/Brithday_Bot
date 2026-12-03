//src/contactos.js
// Decide, a partir de las filas de la hoja "Contactos", a quién toca saludar.
// No toca la red: recibe filas y fechas, devuelve listas. Así se puede probar.

const VALORES_INACTIVO = new Set(['false', 'falso', 'no', '0', 'n', 'inactivo']);

/**
 * La columna Activo admite TRUE/FALSE (casilla de Sheets). Solo un valor
 * explícito de "no" desactiva al contacto; una celda vacía o una hoja sin
 * esa columna cuentan como activo, para no dejar a nadie sin saludo por un descuido.
 */
export function estaActivo(valor) {
    if (valor === undefined || valor === null) return true;
    const texto = String(valor).trim().toLowerCase();
    if (texto === '') return true;
    return !VALORES_INACTIVO.has(texto);
}

function aContacto(fila) {
    return {
        ID_Interno:            fila.get('ID_Interno'),
        Nombre:                fila.get('Nombre'),
        Apellido:              fila.get('Apellido'),
        Celular_Estudiante:    fila.get('Celular_Estudiante'),
        Celular_Representante: fila.get('Celular_Representante'),
        Fecha_Nacimiento:      fila.get('Fecha_Nacimiento'),
        Rol:                   fila.get('Rol') || 'Default',
        Edad_Actual:           Number(fila.get('Edad_Actual')) || 0,
        Categoria_Edad:        fila.get('Categoria_Edad') || 'Desconocido',
        // rowRef: la fila original de Google Sheets, para poder escribir en ella.
        rowRef:                fila
    };
}

/**
 * @param {Array<{get: (columna: string) => any}>} filas  Filas de la hoja Contactos.
 * @param {object} fechas  Resultados de enEcuador() para hoy, ayer y mañana.
 * @returns {{
 *   pendientes: object[],     // cumplen hoy, activos, aún sin saludo
 *   yaEnviadosHoy: object[],  // cumplen hoy y ya tienen la marca de hoy
 *   perdidosAyer: object[],   // cumplieron ayer y nunca se les envió
 *   inactivosHoy: number,     // cumplen hoy pero están con Activo = FALSE
 *   cumplenManana: number,    // activos que cumplen mañana
 *   total: number
 * }}
 */
export function clasificarContactos(filas, { hoy, ayer, manana }) {
    const pendientes = [];
    const yaEnviadosHoy = [];
    const perdidosAyer = [];
    let inactivosHoy = 0;
    let cumplenManana = 0;

    for (const fila of filas) {
        const dia = Number(fila.get('Dia_Cumple'));
        const mes = Number(fila.get('Mes_Cumple'));
        const esHoy = dia === hoy.dia && mes === hoy.mes;
        const esAyer = dia === ayer.dia && mes === ayer.mes;
        const esManana = dia === manana.dia && mes === manana.mes;

        if (!estaActivo(fila.get('Activo'))) {
            if (esHoy) inactivosHoy++;
            continue;
        }

        // Fecha_Ultimo_Envio puede ser "YYYY-MM-DD" o "YYYY-MM-DD HH:mm:ss":
        // solo importan los 10 primeros caracteres.
        const ultimoEnvio = String(fila.get('Fecha_Ultimo_Envio') || '').trim().substring(0, 10);

        if (esManana) cumplenManana++;
        if (esAyer && ultimoEnvio !== ayer.fecha) perdidosAyer.push(aContacto(fila));

        if (!esHoy) continue;
        if (ultimoEnvio === hoy.fecha) {
            yaEnviadosHoy.push(aContacto(fila));
        } else {
            pendientes.push(aContacto(fila));
        }
    }

    return { pendientes, yaEnviadosHoy, perdidosAyer, inactivosHoy, cumplenManana, total: filas.length };
}
