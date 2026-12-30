# La Uva de la Suerte · 2027

Crea una uva 3D con un mensaje de Año Nuevo y comparte el enlace sin cuentas. Quien lo recibe puede girar la uva, abrirla y guardar una tarjeta vertical.

![La Uva de la Suerte](public/og-image.png)

## Arcane y Caddy existente

El proyecto Compose contiene un único servicio. Node sirve la web y la API. Docker publica el puerto únicamente en `127.0.0.1:8787` del VPS para Caddy en modo host.

1. Comprueba que `docker inspect --format "{{.HostConfig.NetworkMode}}" caddy` devuelve `host`. Sustituye el nombre del contenedor si procede. Con una red bridge, 127.0.0.1 apunta al propio contenedor de Caddy.
2. En Arcane crea un proyecto desde Git con `https://github.com/vicape92/lauvadelasuerte.git`, la rama que contiene estos cambios y `compose.yaml` en la raíz. El contexto de construcción debe incluir el repositorio completo. Si usas un proyecto local, clona primero el repositorio en el directorio del proyecto.
3. Configura las variables del proyecto y ejecuta la construcción y el despliegue. Para nuevas versiones, vuelve a construir la imagen. Cambiar solo estas variables requiere recrear el contenedor.

| Variable | Valor predeterminado | Uso |
| --- | --- | --- |
| SUPABASE_URL | obligatorio | URL HTTPS del proyecto de Supabase |
| SUPABASE_SECRET_KEY | obligatorio | Clave de servidor sb_secret_ de Project Settings → API Keys |
| WISH_KEY | obligatorio | Clave de cifrado independiente, 64 caracteres hexadecimales |
| SITE_ORIGIN | https://lauvadelasuerte.victorcastro.es | Origen HTTPS canónico sin barra final para validar POST y DELETE |
| RANKING_ENABLED | false | Activa con true el formulario y la escritura tras verificar privacidad, copias y protección contra abuso |
| REVOLUT_URL / VITE_REVOLUT_URL | vacío | Enlace público opcional de Revolut.me para donaciones (`https://revolut.me/<usuario>`) |
| GRAPE_COUNTER_BASE / VITE_GRAPE_COUNTER_BASE | 0 | Número base que se suma al contador real de uvas creadas guardado en Supabase |

En Docker, RANKING_ENABLED, REVOLUT_URL y GRAPE_COUNTER_BASE (o sus equivalentes `VITE_*`) controlan la web y la API en tiempo de ejecución. VITE_RANKING_ENABLED solo se usa con Vite fuera de Docker. El cierre de la convocatoria mantiene la purga y la retirada.

### Primera publicación de pruebas

En Hostinger, configura el registro A de `lauvadelasuerte` en la zona `victorcastro.es` con la IPv4 del VPS. Publica AAAA solo si el VPS sirve también por IPv6. En Arcane usa un proyecto independiente llamado `lauva-pruebas` para usar un proyecto Supabase de pruebas separado.

```dotenv
SITE_ORIGIN=https://lauvadelasuerte.victorcastro.es
RANKING_ENABLED=false
VITE_REVOLUT_URL=
GRAPE_COUNTER_BASE=0
```

Para esta primera publicación basta con este bloque en el Caddyfile existente:

```caddyfile
lauvadelasuerte.victorcastro.es {
    header X-Robots-Tag "noindex, nofollow"
    encode zstd gzip
    @api path /api/deseos /api/challenge /api/uvas
    request_body @api {
        max_size 2KB
    }
    reverse_proxy 127.0.0.1:8787 {
        header_up X-Forwarded-For {remote_host}
    }
}
```

Comprueba `curl -I https://lauvadelasuerte.victorcastro.es/healthz` (204). La cabecera solicita que los buscadores omitan la web, pero cualquiera puede visitarla. Los enlaces creados aquí conservan el subdominio de pruebas. Para pasar a producción detén primero el proyecto de pruebas y crea el definitivo con su propia base de datos. Ambos proyectos usan el mismo puerto local.

### Dominio de producción

En Arcane configura explícitamente `SITE_ORIGIN=https://lauvadelasuerte.es` y recrea el contenedor. Sin esa variable, Compose usa el subdominio de pruebas.

Añade al Caddyfile existente, o integra las directivas si ya hay un bloque para el dominio:

```caddyfile
lauvadelasuerte.es {
    encode zstd gzip
    @api path /api/deseos /api/challenge /api/uvas
    request_body @api {
        max_size 2KB
    }
    reverse_proxy 127.0.0.1:8787 {
        header_up X-Forwarded-For {remote_host}
    }
}
```

Si www también apunta al VPS, puedes añadir:

```caddyfile
www.lauvadelasuerte.es {
    redir https://lauvadelasuerte.es{uri} permanent
}
```

Valida y recarga Caddy. El estado esperado en Arcane es healthy. Comprueba `curl -I https://lauvadelasuerte.es/healthz` (204) y `curl -I https://lauvadelasuerte.es/privacidad.html` (200). Si Caddy responde 502, comprueba el modo host de Caddy y ejecuta `curl -I http://127.0.0.1:8787/healthz` desde el VPS. Evita registrar cabeceras privadas y cuerpos en el proxy. La directiva `header_up X-Forwarded-For {remote_host}` evita que un cliente falsifique su IP antes de llegar al limitador de tasa de Node.

### Seguridad y protección sin login

La aplicación incorpora defensa en profundidad sin cuentas, sin cookies y sin CAPTCHAs de terceros:

- **Rate limit por IP y global en memoria efímera (`server/security.js`)**: extrae la IP real desde el extremo derecho de `X-Forwarded-For` solo si el salto directo pertenece a `TRUSTED_PROXIES`, agrupa IPv6 por subred `/64` para impedir rotación de sufijos y almacena únicamente un HMAC-SHA256 efímero por arranque (nunca en claro ni en base de datos). Aplica ventanas deslizantes acotadas en memoria por ruta (`POST /api/deseos`: 5/10 min, 15/24 h y tope global 60/min; `DELETE /api/deseos`: 10/10 min; `GET /api/challenge`: 15/10 min; estáticos: 180/min) y supresión de deseos duplicados por IP.
- **Anti-bot criptográfico y de comportamiento**: `GET /api/challenge` emite retos firmados con HMAC-SHA256, de un solo uso, ligados a la IP efímera y con caducidad de 120 s; el navegador resuelve una prueba de trabajo SHA-256 (`POW_DIFFICULTY=16` por defecto, con escalado adaptativo hasta 22 bits ante repeticiones o carga alta) al marcar la casilla, sin bloquear Web Share. Se complementa con campo honeypot invisible (`#website` / `X-Hp`), validación estricta de `Origin` y Fetch Metadata (`Sec-Fetch-Site: same-origin`, `Sec-Fetch-Mode`, `Sec-Fetch-Dest`) y `robots.txt`.
- **Protección frente a SQL Injection y PostgREST**: las consultas se ejecutan mediante PostgREST parametrizado y los mensajes se cifran con AES-256-GCM antes de salir del VPS. Además, `server/storage.js` valida estrictamente huellas hexadecimales de 64 caracteres, fechas ISO-8601 UTC, tamaño de texto y bloquea cualquier `DELETE` sin filtro, y la migración `20261230130000_deseos_hardening.sql` refuerza las restricciones `CHECK` y `FORCE ROW LEVEL SECURITY` en PostgreSQL.
- **Endurecimiento HTTP y navegador**: timeouts estrictos anti-Slowloris en Node (`headersTimeout`, `requestTimeout`, `maxHeaderSize: 8192`, `maxHeadersCount: 40`), validación del encabezado `Host`, CSP estricto sin `'unsafe-inline'` ni scripts de terceros con `require-trusted-types-for 'script'`, HSTS, COOP, CORP, `X-Frame-Options: DENY`, `Permissions-Policy` y límites de memoria/PIDs en `compose.yaml`.

La imagen final usa Google Distroless Node.js 24 nonroot, UID/GID 65532, sin shell y con sistema de archivos de solo lectura. Las imágenes base están fijadas por digest. Actualiza periódicamente esos digest y reconstruye para incorporar parches. La compilación usa npm y ejecuta las pruebas en una etapa independiente.

### Supabase y migración del VPS

En VictorCastro / lauvadelasuerte (Fráncfort) ya está aplicada la migración de `supabase/migrations`. Para otra instalación, aplica el SQL una sola vez y habilita la Data API para public. Usa la URL del proyecto correspondiente. No mezcles pruebas y producción.

Genera WISH_KEY una sola vez en el VPS con `openssl rand -hex 32`. Guarda ambas claves en las variables privadas de Arcane o en un fichero de entorno restringido (0600) fuera de la raíz pública. Nunca uses VITE_ para secretos. Conserva una copia segura de WISH_KEY separada de Supabase. Si se pierde, los deseos serán irrecuperables. Antes de cambiarla, espera a vaciar la tabla o vuelve a cifrar los registros con ambas claves. Las tres variables son necesarias incluso al cerrar la recogida para mantener retirada y purga.

Si existen archivos antiguos, prepara la imagen nueva y detén la versión anterior durante la importación para bloquear altas y retiradas. Identifica el volumen anterior con `docker volume ls`. Sustituye NOMBRE_REAL por su nombre exacto. Con las variables ya configuradas, ejecuta desde el proyecto:

```sh
docker compose build
docker compose stop lauvadelasuerte
docker compose run --rm -v NOMBRE_REAL:/var/lib/lauva:ro lauvadelasuerte server/import.js
docker compose up -d
```

Sin Docker, usa Node 24 con las mismas variables y `WISH_DIR=/var/lib/lauva node server/import.js`. Comprueba los recuentos de importados, caducados y duplicados antes de reabrir. Solo repite una importación parcial durante la parada. Tras reabrir, repetirla podría restaurar aportaciones retiradas. El importador conserva las fechas y huellas y deja intactos los originales. Elimina de forma segura las copias en claro después de verificar la migración. El servicio normal ya no monta el volumen.

Las instrucciones de systemd y Nginx de más abajo solo corresponden a instalaciones sin Docker.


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

Publica únicamente dist/ en la raíz pública con HTTPS. Mantén el código del servidor y los deseos fuera de esa carpeta. Los enlaces conservan el origen desde el que se crean.

## Configuración

Copia `.env.example` a `.env.local` y cambia `VITE_REVOLUT_URL` por la URL HTTPS de tu enlace público de Revolut.me (`https://revolut.me/<usuario>` o con importe predefinido como `https://revolut.me/<usuario>/eur3`). Si falta, está vacía o conserva `TU_USUARIO`, la opción de donación se oculta. En local con Vite recompila después de cambiarla; en Docker basta con actualizar `REVOLUT_URL` (o `VITE_REVOLUT_URL`) y recrear el contenedor. El valor se incluye en el cliente y debe ser público.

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
- `src/adapters/urlCodec.ts` usa JSON [2, material, de, para, mensaje, fondo], UTF-8, DEFLATE, AES-256-GCM y Base64URL. Los materiales van del 0 al 4 en el orden del selector. El fondo 0 es Lavanda, el 1 Brindis, el 2 Campanadas, el 3 Cotillón, el 4 Diadema de Feliz 2027, el 5 Fuegos artificiales y el 6 Noche de nieve. Los enlaces de la versión 1 siguen abriéndose con Lavanda. El texto se normaliza y se muestra como texto plano.
- Los enlaces nuevos usan Web Crypto en HTTPS o localhost. El fragmento `#u=3.` contiene un bloque Base64URL con clave aleatoria de 32 bytes, IV de 12 bytes, datos cifrados y etiqueta de 16 bytes. El prefijo se autentica como dato asociado. Se verifica la etiqueta antes de descomprimir. Si falla el cifrado, se cancela la creación.
- El enlace completo da acceso a la uva. El fragmento no viaja al servidor en la petición HTTP, pero puede quedar en el historial, el portapapeles o las aplicaciones elegidas para compartir. El cifrado no acredita la identidad del remitente. Las versiones 1 y 2 sin cifrar se admiten para lectura. La web vuelve a cifrar al reenviar.

## Validación antes de publicar

Prueba Safari iOS, Chrome Android y WhatsApp en equipos reales. Comprueba el teclado, giro, cancelación, sonido, modo silencioso, copia, vista previa, apertura, descarga y compartición de archivos con y sin Web Share. Mide los tiempos de fotograma durante el giro y la explosión. Para 60 FPS el presupuesto es de unos 16,7 ms por fotograma. Revisa la vista previa social tras publicar la imagen. Los servicios pueden mantener una copia en caché.

## Compartir en redes

Al crear una uva o abrir un mensaje se ofrecen cuatro botones para compartir el enlace completo. WhatsApp, Facebook y X abren sus interfaces para preparar la publicación. Comprueba que se conserva el fragmento #u= al enviar, porque algunas aplicaciones reescriben los enlaces. Instagram copia el enlace y permite abrir Instagram para pegarlo en un mensaje o una historia. Si el portapapeles no está disponible aparece un campo seleccionable. Para enviar la imagen con el mensaje ya visible, usa Compartir / Guardar tarjeta. Los iconos son SVG locales y no se cargan SDK de redes sociales.

## Ranking voluntario y privacidad

La interfaz y la función de escritura están desactivadas por defecto para el ranking. El enlace funciona localmente. La página /privacidad.html permite ejercer la retirada incluso después del cierre.

### Despliegue en Contabo sin Docker

Usa Node 24, un usuario dedicado sin privilegios y un directorio privado en la UE. Desde la raíz del proyecto ejecuta `node server/index.js` bajo un supervisor con reinicio automático. No hacen falta dependencias de npm para el proceso del servidor. Ejemplo de unidad systemd adaptando rutas y usuario:

```ini
[Unit]
Description=Ranking de La Uva de la Suerte
[Service]
User=lauva
WorkingDirectory=/opt/lauva
EnvironmentFile=/etc/lauva.env
UMask=0077
Environment=SITE_ORIGIN=https://lauvadelasuerte.es
Environment=RANKING_ENABLED=true
ExecStart=/usr/bin/node server/index.js
Restart=always
RestartSec=5
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
[Install]
WantedBy=multi-user.target
```

El servicio escucha en 127.0.0.1:8787. Redirige www al dominio canónico. Ejemplo de proxy Nginx (primera línea en http y bloque location dentro del servidor HTTPS):

```nginx
limit_req_zone $binary_remote_addr zone=ranking:10m rate=10r/m;

location ~ ^/api/(deseos|challenge|uvas)$ {
    access_log off;
    client_max_body_size 1600;
    limit_req zone=ranking burst=5 nodelay;
    proxy_pass_request_headers off;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header Origin $http_origin;
    proxy_set_header Content-Type $content_type;
    proxy_set_header Content-Length $content_length;
    proxy_set_header Sec-Fetch-Site $http_sec_fetch_site;
    proxy_set_header Sec-Fetch-Mode $http_sec_fetch_mode;
    proxy_set_header Sec-Fetch-Dest $http_sec_fetch_dest;
    proxy_set_header X-Consent $http_x_consent;
    proxy_set_header X-Withdrawal-Code $http_x_withdrawal_code;
    proxy_set_header X-Challenge-Request $http_x_challenge_request;
    proxy_set_header X-Pow-Challenge $http_x_pow_challenge;
    proxy_set_header X-Pow-Nonce $http_x_pow_nonce;
    proxy_set_header X-Grape-Created $http_x_grape_created;
    proxy_set_header X-Hp $http_x_hp;
    proxy_pass http://127.0.0.1:8787;
}
```

Antes de activar, comprobar contratos de alojamiento y correo, accesos, copias, conservación de registros técnicos y posibles transferencias. Completar la información pública con los plazos y garantías reales. Revisar la retención de copias de Supabase. No registrar cuerpos, códigos, cabeceras ni IP en la ruta. Verificar los recursos y cookies reales en producción. Revisar la consideración económica de las donaciones. No reutilizar mensajes previos sin base jurídica.

Compila con `VITE_RANKING_ENABLED=true npm run build` para mostrar la casilla. Para cerrar la convocatoria desactiva ambas variables y vuelve a desplegar manteniendo el servicio de retirada y purga. Vite solo sirve el cliente. Comprueba en HTTPS que sin marcar no sale un POST y que al marcar se recibe 204. Verifica también la retirada por DELETE con respuesta 204.

### Conservación y análisis

El VPS cifra el texto con AES-256-GCM y un nonce aleatorio de 12 bytes por fila. La huella SHA-256 del código y la versión de consentimiento se autentican como datos asociados. La fecha, la huella y la versión están visibles en la base. Los enlaces compartidos siguen siendo legibles por quien los reciba. Conserva el formulario y política de cada versión.

El servicio purga al arrancar y cada hora con una hora de margen sobre los 30 días. Monitoriza caídas y antigüedad de las filas. Si se retira el servicio, mantén una tarea de borrado hasta vaciar la tabla. La purga no alcanza copias o exportaciones.

Para análisis privado en el VPS, consume el iterador asíncrono `storage().messages()` de `server/storage.js` en memoria con las mismas variables. Verifica la autenticidad al descifrar. No envíes su salida a logs.

Agrupar antes del vencimiento. No conservar extractos, publicar frases ni enviar texto a terceros para análisis. Excluir datos sensibles y de terceros, evitar grupos que permitan identificar personas y recalcular con las retiradas antes de anonimizar. Indicar fechas, número de aportaciones y que España es una declaración voluntaria. Se cuentan aportaciones, sin verificar personas únicas.
