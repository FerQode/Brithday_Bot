//src/privacidad.js
// El repositorio es público y los logs de GitHub Actions también.
// Nada de nombres completos ni teléfonos en los logs: solo lo justo para
// reconocer el contacto si tienes la hoja delante.

/** 593991234567 → ***567 */
export function ocultarTelefono(telefono) {
    const digitos = String(telefono ?? '').replace(/\D/g, '');
    return digitos.length > 3 ? `***${digitos.slice(-3)}` : '***';
}

/** ("María José", "Ejemplo") → "M. E." */
export function iniciales(nombre, apellido) {
    const inicial = (texto) => {
        const limpio = String(texto ?? '').trim();
        return limpio ? `${limpio[0].toUpperCase()}.` : '';
    };
    return [inicial(nombre), inicial(apellido)].filter(Boolean).join(' ') || '?';
}

// Valores de configuración que tampoco deben acabar en un log o en un aviso público.
// (GitHub los oculta en los logs porque son secretos, pero no en el texto de un issue.)
const VARIABLES_RESERVADAS = ['GOOGLE_SHEET_ID', 'GOOGLE_SERVICE_ACCOUNT_EMAIL'];

/**
 * Limpia un mensaje de error antes de escribirlo en un log o en un aviso: las
 * librerías a veces incluyen en el texto el número de destino o la dirección
 * de la hoja de cálculo.
 * "fallo con 593991234567@s.whatsapp.net" → "fallo con ***567@s.whatsapp.net"
 */
export function limpiarParaLog(texto) {
    let limpio = String(texto ?? '');
    for (const nombre of VARIABLES_RESERVADAS) {
        const valor = process.env[nombre];
        if (valor && valor.length >= 6) limpio = limpio.split(valor).join('***');
    }
    return limpio.replace(/\d{8,}/g, (numero) => `***${numero.slice(-3)}`);
}

/** Etiqueta para logs: "contacto #12 (M. E.)" */
export function etiquetaContacto(persona) {
    const id = String(persona?.ID_Interno ?? '').trim() || 's/n';
    return `contacto #${id} (${iniciales(persona?.Nombre, persona?.Apellido)})`;
}
