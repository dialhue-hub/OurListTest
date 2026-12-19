# Our List

Cuaderno compartido para dos personas: **Planes** (lugares, mapa, estados, etiquetas, fecha tentativa, "Sorpréndeme") y **Música** (búsqueda por nombre/artista o enlace, portada automática, recuerdo, reacciones), más un **post-it** editable para la otra persona.

PWA estática, sin dependencias ni paso de compilación: se instala desde el navegador en iOS y Android.

## Probar en local
```
cd Cuaderno
python -m http.server 8765
```
Abrir http://localhost:8765 (el service worker solo funciona en localhost o HTTPS).

## Estructura
- `js/store.js` estado + localStorage, exportar JSON/CSV, fusión de datos (`mergeRemote`, punto de enganche para Drive)
- `js/templates.js` plantillas de lista (`places`, `songs`, `generic`). Nueva lista = plantilla `generic` desde Ajustes
- `js/music.js` iTunes Search (búsqueda + portada), oEmbed de Spotify/YouTube, enlaces de reproducción
- `js/places.js` búsqueda de lugares con Nominatim (OpenStreetMap)
- `js/app.js` interfaz
- `sw.js` modo sin conexión

## Hecho (v0.1)
Perfiles de dos personas con color · post-it · planes con mapa/estado/etiquetas/fecha/sorpréndeme · música con portada, recuerdo y reacciones · offline · exportar JSON/CSV · importar respaldo.

## Pendiente
1. Sincronización con Google Drive (necesita ID de cliente OAuth; un archivo por elemento para evitar conflictos)
2. Publicar (GitHub Pages / Cloudflare Pages)
3. Enlaces exactos de Spotify/YouTube al agregar por nombre (hoy abre una búsqueda 🔎). Opción: YouTube Data API con el mismo proyecto de Google Cloud
4. Modo match, preguntas semanales, línea de tiempo, resumen mensual

## Notas técnicas
- Odesli/song.link ya no ofrece API pública (401 `PUBLIC_API_ACCESS_DEPRECATED`); no se usa.
- "Reproducir pendientes en YouTube" usa `youtube.com/watch_videos?video_ids=…` y solo aparece si hay enlaces de YouTube exactos.

## Flujo de trabajo: pruebas → real
- `origin` = https://github.com/dialhue-hub/OurList (la que usan ellos dos) → https://dialhue-hub.github.io/OurList/
- `test` = https://github.com/dialhue-hub/OurListTest (solo pruebas) → https://dialhue-hub.github.io/OurListTest/
- Se trabaja en la rama `dev` y se sube a `test` (`git push test dev:main`). Cuando se aprueba: `git checkout main && git merge dev && git push origin main`.
- La versión de pruebas se detecta por la ruta (contiene "test") o por localhost: usa otras claves de datos, otro caché, ícono azul, nombre "Our List (pruebas)" y franja de aviso. Todas las páginas de `*.github.io` comparten el almacenamiento del navegador, por eso la separación va en el código.

## v0.2
- **Identidad:** cada persona se registra sola en su teléfono y recibe un ID único que no cambia (sin selector de usuario). Un cuaderno admite dos personas; una tercera no puede registrarse. Si se cambia de teléfono, se recupera la identidad desde la pantalla "ya tiene dos personas".
- **Post-it:** cada quien ve solo la nota de la otra persona; la suya se edita desde el botón de Inicio.
- **Lugares:** con clave de Google Maps, búsqueda con Places API (New) y fotos. Sin clave, OpenStreetMap (Nominatim + Photon), enlaces largos de Google Maps o coordenadas, o solo el nombre.
- **Clave de Google Maps:** va en `js/config.js` (`GOOGLE_API_KEY`). Es pública por diseño; se protege en Google Cloud con restricción por dominio (`https://dialhue-hub.github.io/*`) y limitada a Places API (New). Para pruebas locales también se lee de `localStorage['ourlist.gkey']`.
- Las fotos no se guardan: se guarda el `place.id` y los nombres de foto se cachean 24 h (política de Google).

## v0.3
- **Solo dos personas:** un teléfono sin identidad en un cuaderno que ya tiene dos perfiles no puede entrar (pantalla "ya está completo", sin formularios ni navegación). Se quitó la opción de "reclamar" una identidad. La recuperación en teléfono nuevo llegará con la sincronización: la identidad se ligará a la cuenta de Google de cada persona y el cuaderno de Drive solo se comparte con esas dos cuentas.
- **Enlaces de Maps:** `js/linkparse.js` lee (sin red) enlaces largos de Google Maps, Apple Maps (`?ll=`, `?q=`, `?address=`, `/place?coordinate=&name=`), Waze, OpenStreetMap, `geo:` y coordenadas; también acepta el texto que comparten las apps ("Nombre\nDirección\nenlace"). Los enlaces CORTOS (`maps.app.goo.gl`, `goo.gl/maps`, `maps.apple.com/p/…`) no traen el lugar y el navegador no puede abrirlos (CORS), así que los resuelve `worker/resolver.js`, un Cloudflare Worker gratuito (solo acepta peticiones de Our List y solo abre enlaces de Google, Apple y Waze). Su URL va en `js/config.js` → `RESOLVER_URL`.
- Con clave de Google, el lugar leído del enlace se empareja con el lugar real de Google (por nombre y cercanía a las coordenadas) para traer sus fotos.
- Despliegue del worker: `cd worker && npx wrangler login && npx wrangler deploy`.

## Servicio de enlaces cortos (desplegado)
- URL: https://ourlist-links.dialhue-228.workers.dev (Cloudflare Worker `ourlist-links`, cuenta del usuario; subdominio de cuenta `dialhue-228`, solo cambiable desde el panel de Cloudflare).
- Probado contra un enlace real `maps.app.goo.gl`: desde servidores de Cloudflare Google intercala `google.com/sorry/index?continue=…`; el worker y `linkparse.js` lo desenvuelven. Los enlaces de Google traen **nombre y dirección pero no coordenadas**; el pin exacto y las fotos requieren la clave de Places. Sin ella, un resultado de OSM solo se acepta si coincide el nombre (nunca se pone un pin en la calle).
- Redesplegar: `cd worker && npx wrangler deploy` (la sesión se abre con `npx wrangler login`).

## v0.4
- **Service worker "red primero":** los archivos de la app siempre se piden a la red (con revalidación) y el caché solo es respaldo sin conexión; antes servía la versión vieja primero y el teléfono podía quedarse con mensajes ya corregidos. Al activarse una versión nueva la app se recarga sola (o avisa si hay una ventana abierta). La versión se ve al final de Ajustes (`APP_VERSION` en `js/config.js`).
- **Leaflet local** (`vendor/leaflet/`): el mapa ya no depende de un CDN.
- **Pines:** uno distinto por estado (Propuesto `?` ámbar · Vamos `→` azul · Hecho `✓` verde), punteado si la ubicación es aproximada, con leyenda.
- **Siempre un pin:** `geocodeLadder` (places.js) busca nombre+dirección → dirección → colonia/ciudad en OSM; si solo acierta la zona, el pin es aproximado. Un nombre sin dirección NO se geocodifica (puede coincidir con otro país). Si no se logra, el lugar aparece en "sin pin" con botón **Colocar pin**, y la herramienta de pin a mano (tocar o arrastrar) está en el formulario y en el detalle.
- Pegar un enlace busca solo (no hace falta pulsar Buscar) y, al guardar, lo escrito en el campo de lugar se resuelve aunque no se haya pulsado nada.

## v0.5 — Ranking en pareja
- `js/rank.js`: cada persona califica de 1 a 5 "qué tantas ganas" (en privado). **Afinidad = promedio − 0.25 × |diferencia|** (4+4 = 4.0 supera a 5+3 = 3.5). La calificación de la otra persona se revela solo cuando uno ya votó. Con una sola persona registrada, su voto basta.
- Vista **Ranking** en Planes (y en listas libres): "Siguiente plan sugerido", ranking por afinidad (desempate: el más antiguo), sección "Faltan votos" con calificación rápida. Los "Hecho" no entran. **Sorpréndeme** elige al azar ponderado por afinidad.
- `item.ratings = { [idPersona]: 1..5 }` (se sincroniza como parte del elemento).
- **Autoactualización:** al volver a la app se compara `APP_VERSION` del servidor con la que corre y se recarga una vez; botón "Actualizar" en Ajustes (borra solo el caché de la app, no los datos). SUBIR `APP_VERSION` en cada release.

## v0.6 — Sincronización propia (Cloudflare Worker + D1)
Reemplaza al plan de Google Drive: el login de Google dentro de una PWA instalada en iPhone es frágil (popups/redirecciones, tokens de 1 h), y un servidor propio da el límite de 2 personas de forma real.
- **Servidor:** `worker/sync/` (index.js + schema.sql + wrangler.toml). Dos despliegues con bases D1 separadas: `ourlist-sync-test` (app de pruebas y localhost) y `ourlist-sync` (app real). URLs en `js/config.js` → `SYNC_URLS`. Desplegar: `cd worker/sync && npx wrangler deploy --env test` / `npx wrangler deploy`. Esquema: `npx wrangler d1 execute <db> [--env test] --remote --file=schema.sql`.
- **Identidad sin cuentas:** cada teléfono genera un token secreto (el servidor guarda solo su hash). **Máximo 2 miembros por cuaderno**, garantizado en el servidor. Entra la segunda persona con un **código de invitación** (un solo uso, 7 días). Cambio/pérdida de teléfono: **código de recuperación** (15 min; lo puede generar la propia persona o su pareja); el teléfono anterior queda desvinculado (401).
- **Reglas en el servidor:** cada quien escribe solo su perfil, su nota y SUS reacciones/calificaciones; el autor (`by`) no se puede falsificar; documentos viejos no pisan lo nuevo; relojes adelantados se recortan; límite de intentos por IP en códigos.
- **Cliente:** `js/sync.js`. Primero sin conexión: los cambios se envían (docs con `updated` > `pushedAt`) y se reciben por cursor; cada 15 s, al volver a la app y al recuperar internet. Fusión por elemento (gana lo más reciente) y reacciones/calificaciones por persona (`store.applyDocs`).
- **Pruebas** (scratchpad, no versionadas): servidor 31/31 (incluye trampas), dos teléfonos aislados de punta a punta 18/18, sin conexión + ediciones simultáneas 11/11.
- Los datos viven en la base D1 de la cuenta Cloudflare del usuario (no están cifrados de extremo a extremo).
