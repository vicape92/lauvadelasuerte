# La Uva de la Suerte · 2027

Aplicación estática en español. Usa Node 24 LTS y npm. Desde la carpeta del proyecto:

```sh
npm install && npm run dev
```

Para generar la versión de producción y probarla localmente:

```sh
npm test
npm run build
npm run preview
```

Publica **el contenido de dist/** en la raíz de la web. En Cloudflare Pages, por ejemplo, configura Node 24, el comando de compilación `npm run build` y la salida `dist`. Asocia lauvadelasuerte.es y activa HTTPS. También puedes descomprimir el ZIP estático directamente en la raíz del alojamiento. No hace falta configurar redirecciones SPA. Prueba los enlaces desde el dominio definitivo, ya que cada enlace conserva el origen desde el que se crea. Las etiquetas sociales apuntan al dominio de producción.

## Configuración

Copia .env.example a .env.local y cambia VITE_BUYMEACOFFEE_URL por la URL HTTPS de tu perfil. Si falta, está vacía o conserva TU_USUARIO, el apoyo se oculta. Recompila después de cambiarla. El valor se incluye en el cliente y debe ser público.

## Funcionamiento

- src/main.ts conecta el formulario, el fragmento de URL, los diálogos y las acciones para compartir.
- src/scene y src/materials contienen la malla, el shader, la iluminación de estudio, la textura de texto y las partículas. WebGL 2 permite la experiencia completa. Si falla su inicialización se muestra un símbolo estático.
- src/ui contiene los estilos y gestos. Mantén pulsado durante 800 ms, toca dos veces o enfoca el botón de apertura y pulsa Intro o Espacio. El arrastre cancela la pulsación.
- src/audio sintetiza el sonido al interactuar. src/utils/cardGenerator.ts genera el PNG de 1080 × 1920.
- src/utils/urlCodec.ts usa JSON [2, material, de, para, mensaje, fondo], UTF-8, DEFLATE y Base64URL. Los materiales van del 0 al 4 en el orden del selector. El fondo 0 es Lavanda, el 1 Brindis y el 2 Campanadas. Los enlaces de la versión 1 siguen abriéndose con Lavanda. Los límites de longitud siguen maxlength de HTML, en unidades UTF-16. El texto se normaliza y se muestra como texto plano.
- No hay cifrado ni autenticación. Cualquiera que tenga el enlace puede leer, modificar o reenviar el contenido. El fragmento no viaja al servidor en la petición HTTP. No incluyas información sensible.

## Validación antes de publicar

Prueba Safari iOS, Chrome Android y WhatsApp en equipos reales. Comprueba el teclado, giro, cancelación, sonido, modo silencioso, copia, vista previa, apertura, descarga y compartición de archivos con y sin Web Share. Mide los tiempos de fotograma durante el giro y la explosión. Para 60 FPS el presupuesto es de unos 16,7 ms por fotograma. Revisa la vista previa social tras publicar la imagen. Los servicios pueden mantener una copia en caché.

## Compartir en redes

Al crear una uva o abrir un mensaje se ofrecen cuatro botones para compartir el enlace completo. WhatsApp, Facebook y X abren sus interfaces para preparar la publicación. Comprueba que se conserva el fragmento #u= al enviar, porque algunas aplicaciones reescriben los enlaces. Instagram copia el enlace y permite abrir Instagram para pegarlo en un mensaje o una historia. Si el portapapeles no está disponible aparece un campo seleccionable. Para enviar la imagen con el mensaje ya visible, usa Compartir / Guardar tarjeta. Los iconos son SVG locales y no se cargan SDK de redes sociales.
