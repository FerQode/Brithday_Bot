# Roadmap (Mejoras Futuras)

Este proyecto está diseñado para funcionar en un escenario de bajo volumen (5-10 envíos al día). A medida que crezcan los envíos o los negocios que lo usan, se pueden implementar estas mejoras:

## Hecho

- **Tarjetas con la marca del negocio** (diciembre de 2026): tres diseños propios (confeti, editorial, pase de cumpleaños) con logo, nombre y colores configurables desde la hoja.
- **Cupón de regalo con código único** (diciembre de 2026): anotado en `Historial_Envios` para poder comprobarlo.
- **Sin logos de terceros** (diciembre de 2026): el repositorio trae un logo de ejemplo («Tu logo aquí») que se cambia por el del negocio que contrata, colores neutros por defecto y fondos propios para la tarjeta clásica.

## Siguiente

1. **Resumen semanal para el dueño**
   - Una imagen o mensaje cada lunes: cumpleaños de la semana, saludos enviados y cupones canjeados (añadiendo una columna `Canjeado` en `Historial_Envios`).

2. **Mensajes redactados con IA**
   - Un texto distinto para cada persona, con el tono del negocio, en lugar de una plantilla fija por rol. Con límite de largo y revisión de lo que se envía.

3. **Soporte Multi-Institución (Micro-SaaS Multitenant)**
   - En lugar de leer un solo Sheet, leer un "Master Sheet" que contenga URLs de Sheets para distintos colegios o negocios. La marca de cada uno ya se configura desde su propia hoja.
   - Enviar desde múltiples sesiones de WhatsApp (manejando varios `auth.enc`).

4. **Reintentos y Cola Asíncrona (Celery/Redis)**
   - Hoy un envío fallido se reintenta en la siguiente ejecución programada del mismo día (hay cinco). Una cola permitiría reintentar a los pocos minutos y seguir al día siguiente.

5. **Mensajes Multilingües**
   - Soporte para enviar mensajes en Inglés o Español dependiendo de un campo de "Idioma" en el Google Sheet.

6. **Integración con Meta Graph API oficial**
   - Una vez que el negocio pueda permitirse pagar la API Oficial de WhatsApp Business (aprox $0.01 por mensaje de marketing), migrar de Baileys a la API Oficial para eliminar el riesgo de baneo por completo y usar Plantillas Oficiales Aprobadas.
