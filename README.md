# Monitoreo de Prensa Zona Oeste — versión GitHub Pages

Página interna de la Secretaría: muestra las noticias de los medios de la zona
oeste (y de algunos nacionales) que mencionan al **Municipio de Morón** y que
además tocan a los funcionarios o ejes temáticos que se siguen de cerca.

- **No hay servidor ni base de datos.** GitHub Actions corre el scraper cada ~30 min
  y deja el resultado en `docs/data/notas.json`.
- **GitHub Pages** publica la carpeta `docs/` como sitio web.
- El acceso tiene una **clave compartida** (barrera simple para uso interno, no
  seguridad fuerte: el `notas.json` es un archivo público).

## Estructura

```
.github/workflows/actualizar.yml   cron: corre el scraper y publica docs/data/
scraper/                           código Python del scraper
  config/monitoreo.yaml            medios y términos (Nivel A / Nivel B)
  monitoreo/                       filtrado, lectores de medios, build.py
  tests/
docs/                              lo que publica GitHub Pages / Cloudflare Pages
  index.html                       el panel (lee ./data/notas.json)
  clave.js                         hash de la clave de acceso
  sw.js                            service worker (notificaciones push)
  push-config.js                   clave pública VAPID + URL del Worker (se completa al desplegar)
  manifest.webmanifest             para "agregar a la pantalla de inicio"
  data/notas.json                  noticias (lo regenera el workflow)
  data/estado.json                 estado de cada fuente
```

## Notificaciones push (opcional)

El panel ya avisa mientras la pestaña está abierta. Para que el aviso llegue
**aunque la pestaña esté cerrada** (celular y computadora con el navegador
encendido) hace falta desplegar un Worker de Cloudflare: ver `push-worker/README.md`.
Mientras `docs/push-config.js` esté vacío, el panel usa solo el aviso con la
pestaña abierta.

## Publicar (una sola vez)

1. Crear un repositorio en GitHub y subir el contenido de esta carpeta a la raíz.
2. En **Settings → Pages**: *Source* = **Deploy from a branch**, rama `main`,
   carpeta **`/docs`**. Guardar. A los minutos queda la URL
   `https://<usuario>.github.io/<repo>/`.
3. En **Settings → Actions → General**: en *Workflow permissions*, dejar
   **Read and write permissions** (para que el bot pueda publicar el `notas.json`).
4. En la pestaña **Actions**, abrir "Actualizar noticias" y correrlo una vez a
   mano (*Run workflow*) para tener noticias desde el arranque. Después se ejecuta
   solo (ver más abajo).

## Frecuencia de actualización

Cada corrida del workflow no es una sola pasada: es un **ciclo de ~50 minutos**
que scrapea, espera 10 minutos y repite. Al terminar, el `schedule` (cada 15 min)
arranca la siguiente. Entre eso y `concurrency`, siempre hay una corrida activa y
el hueco entre ciclos es chico. Resultado: noticias frescas cada ~10 minutos, sin
tokens ni configuración extra.

Requiere que el repo sea **público** (así los minutos de GitHub Actions son
ilimitados y gratis; con un repo privado el ciclo continuo agotaría la cuota).

## Cambiar la clave de acceso

```bash
cd scraper
python -m monitoreo.hash_clave "la-nueva-clave"
```

Pegar el valor que imprime en `docs/clave.js` y subir el cambio. Todos los
dispositivos vuelven a pedir la clave una vez.

## Cambiar los medios o los términos

Editar `scraper/config/monitoreo.yaml` y subir el cambio. La próxima corrida del
workflow ya usa la lista nueva.

## Probar localmente

```bash
cd scraper
pip install -r requirements.txt
python -m monitoreo.build          # genera ../docs/data/*.json
pytest -q                          # pruebas

cd ../docs
python -m http.server 8000         # abrir http://localhost:8000
```

> Nota: la validación de la clave usa Web Crypto, que solo funciona por
> `https://` o `http://localhost` (no abriendo el `index.html` como archivo).
