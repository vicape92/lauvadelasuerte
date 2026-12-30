# La Uva de la Suerte · 2027

Crea una uva 3D con un mensaje de Año Nuevo y comparte el enlace sin cuentas. Quien lo recibe puede girar la uva, abrirla y guardar una tarjeta vertical.

![La Uva de la Suerte](public/og-image.png)

## Desarrollo local

Usa Node 24 LTS y npm. Desde la carpeta del proyecto ejecuta

```sh
npm install && npm run dev
```

Para generar la versión de producción y probarla localmente:

```sh
npm test
npm run build
npm run preview
```

Para usar solo la interfaz, publica **el contenido de dist/** en la raíz de la web. En Cloudflare Pages, por ejemplo, configura Node 24, el comando de compilación `npm run build` y la salida `dist`. Asocia lauvadelasuerte.es y activa HTTPS. No hace falta configurar redirecciones SPA. Prueba los enlaces desde el dominio definitivo, ya que cada enlace conserva el origen desde el que se crea. Las etiquetas sociales apuntan al dominio de producción.

## Configuración

Copia .env.example a .env.local y cambia VITE_BUYMEACOFFEE_URL por la URL HTTPS de tu perfil. Si falta, está vacía o conserva TU_USUARIO, el apoyo se oculta. Recompila después de cambiarla. El valor se incluye en el cliente y debe ser público.

## Arquitectura hexagonal

El núcleo controla la validación y las transiciones entre creación, recepción y apertura. Los adaptadores se encargan de las operaciones concretas del navegador. La inyección de dependencias se hace en [src/main.ts](src/main.ts) sin contenedor ni framework.

| Módulo | Responsabilidad |
| --- | --- |
| [Dominio](src/domain/wish.ts) | Normalización, límites del mensaje y nombres, validación de material y fondo. Devuelve un valor inmutable. |
| [Aplicación](src/application/capsule.ts) | Casos de uso de creación del enlace, recepción, revelación y exportación. |
| [Puertos](src/application/ports.ts) | La interfaz de entrada `CapsuleActions` recibe las acciones. Los puertos de salida `CapsulePorts` definen el códec, la construcción del enlace, los efectos y la entrega de la tarjeta. |
| [Interfaz](src/ui/browser.ts) | Adaptador de entrada para el DOM, la navegación y los gestos. Mantiene el borrador y refleja el estado de la sesión. |
| [Adaptadores de salida](src/adapters) | Compresión del enlace con fflate y tarjeta PNG de 1080 × 1920 con Canvas y Web Share. |
| [Escena](src/scene), [materiales](src/materials) y [audio](src/audio) | Renderizado con Three.js y efectos con Web Audio. Si WebGL 2 no se inicia se muestra un símbolo estático. |

El dominio no depende de la aplicación. La aplicación solo importa el dominio y sus propios contratos. Para sustituir el códec, implementa el contrato de `codec` e inyecta el nuevo adaptador en `main.ts`. Conserva la lectura de los formatos anteriores para que los enlaces ya enviados sigan funcionando.

### Pruebas

`npm test` compila el núcleo en modo estricto con la biblioteca ES2022, sin los tipos del DOM. [La prueba de arquitectura](tests/architecture.mjs) comprueba la dirección de las importaciones. [Las pruebas de aplicación](tests/application.mjs) usan adaptadores de prueba en memoria y verifican, entre otras reglas, que solo se exporta la tarjeta después de abrir la uva. [Las pruebas del códec](tests/codec.mjs) cubren Unicode, datos dañados, límites y fondos.

## Uso y privacidad

- Mantén pulsado durante 800 ms, toca dos veces o enfoca el botón de apertura y pulsa Intro o Espacio. El arrastre cancela la pulsación.
- El mensaje admite hasta 400 puntos de código Unicode y cada nombre hasta 30 unidades UTF-16.
- `src/adapters/urlCodec.ts` usa JSON [2, material, de, para, mensaje, fondo], UTF-8, DEFLATE y Base64URL. Los materiales van del 0 al 4 en el orden del selector. El fondo 0 es Lavanda, el 1 Brindis y el 2 Campanadas. Los enlaces de la versión 1 siguen abriéndose con Lavanda. El texto se normaliza y se muestra como texto plano.
- No hay cifrado ni autenticación. Cualquiera que tenga el enlace puede leer, modificar o reenviar el contenido. El fragmento no viaja al servidor en la petición HTTP. No incluyas información sensible.

## Validación antes de publicar

Prueba Safari iOS, Chrome Android y WhatsApp en equipos reales. Comprueba el teclado, giro, cancelación, sonido, modo silencioso, copia, vista previa, apertura, descarga y compartición de archivos con y sin Web Share. Mide los tiempos de fotograma durante el giro y la explosión. Para 60 FPS el presupuesto es de unos 16,7 ms por fotograma. Revisa la vista previa social tras publicar la imagen. Los servicios pueden mantener una copia en caché.

## Compartir en redes

Al crear una uva o abrir un mensaje se ofrecen cuatro botones para compartir el enlace completo. WhatsApp, Facebook y X abren sus interfaces para preparar la publicación. Comprueba que se conserva el fragmento #u= al enviar, porque algunas aplicaciones reescriben los enlaces. Instagram copia el enlace y permite abrir Instagram para pegarlo en un mensaje o una historia. Si el portapapeles no está disponible aparece un campo seleccionable. Para enviar la imagen con el mensaje ya visible, usa Compartir / Guardar tarjeta. Los iconos son SVG locales y no se cargan SDK de redes sociales.

## Registro privado de deseos

Despliega desde la raíz del repositorio con la integración Git de Cloudflare Pages para incluir `functions/api/deseos.js`. Crea un bucket R2 privado sin dominio público, vincúlalo a Pages con el nombre `DESEOS` y vuelve a desplegar. Usa otro bucket para pruebas. Vite y la publicación estática por sí solos no ejecutan la función.

Al crear el enlace se envía el texto a POST /api/deseos, incluso si se cancela la compartición. Abrir, copiar y reenviar no generan registros adicionales. El navegador puede compartir aunque falle el registro. Comprueba el estado 204 en la pestaña Red y el objeto en R2. Un 503 indica un problema de almacenamiento.

Cada objeto de deseos/ contiene una línea UTF-8 terminada en LF. Para obtener un único archivo, descarga ese prefijo en una carpeta privada vacía y ejecuta desde ella `find . -name '*.txt' -exec cat {} + > ../deseos.txt`. El orden es arbitrario. Mantén la exportación fuera de la web y del repositorio.

La función no guarda IP, cookies, enlace ni campos de nombres. El propio texto puede identificar a alguien. Revisa los registros técnicos del proveedor, limita la frecuencia de peticiones a la ruta y configura la caducidad de objetos en R2 según el plazo de conservación elegido.
