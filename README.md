# La Uva de la Suerte · 2027

Aplicación web interactiva para crear una uva 3D con un mensaje de Año Nuevo y compartirla mediante un enlace, sin registro ni cuentas. Quien recibe el enlace puede girar la uva, interactuar con su fondo 3D, abrir la sorpresa y descargar una tarjeta vertical lista para compartir en Instagram Stories.

![La Uva de la Suerte](public/og-image.png)

## ¿Qué hace?

- **Creación personalizada**: escribe un deseo para 2027 (hasta 400 caracteres) con nombres opcionales de remitente y destinatario, o utiliza el botón de sugerencias para inspirarte.
- **6 acabados 3D para la uva**: *Clásica*, *Cristal*, *Oro*, *Neón*, *Perla* y *Pasión* (*Roja Pasión*).
- **8 fondos y motivos 3D interactivos**: *Amor*, *Brindis*, *Campanadas*, *Cotillón*, *Diadema de Feliz 2027*, *Fuegos artificiales*, *Noche de nieve* y *Lavanda*. Todos reaccionan al puntero, al giro de la uva y a los toques en pantalla.
- **Apertura interactiva**: quien recibe el enlace puede girar la uva y abrirla manteniendo pulsado, tocando dos veces o mediante teclado.
- **Tarjeta 3D descargable para Stories**: tras revelar el mensaje, genera y descarga una tarjeta vertical 3D (formato 9:16) preparada para subir directamente a una Story de Instagram o guardarla de recuerdo.
- **Enlace cifrado en el dispositivo**: el mensaje viaja cifrado en el propio enlace sin necesidad de crear una cuenta.
- **Accesibilidad y rendimiento adaptativo**: soporte de teclado y lectores de pantalla, respeto a la preferencia de movimiento reducido, control para pausar o reanudar la animación 3D y ajuste automático de calidad gráfica para funcionar con fluidez en smartphones básicos.

## El experimento del 5 de enero de 2027

De forma totalmente opcional y anónima (sin guardar remitente ni destinatario), quienes creen una uva desde España pueden sumar su deseo a un proyecto colectivo de análisis de datos. Los mensajes recopilados se normalizan y clasifican por temáticas mediante un modelo de IA con **Zero Data Retention** (sin retención ni entrenamiento con los datos) para construir una fotografía del pensamiento colectivo y publicar el **5 de enero de 2027** el **Top 10 de los deseos** que más enviamos a nuestros seres queridos, amigos y familiares.

## Desarrollo local

Requisitos: Node.js y npm.

```sh
npm install
npm run dev
```

Otros comandos útiles:

```sh
npm test       # Ejecuta las pruebas
npm run build  # Genera la compilación de producción
npm run preview
```
