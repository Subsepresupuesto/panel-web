# Panel de noticias

Panel web estático (`docs/`) más un scraper en Python (`scraper/`) que corre en
GitHub Actions y publica el resultado en Cloudflare.

La lista de fuentes y de términos **no está en este repositorio**: se carga en
cada corrida desde un secret. Los datos generados tampoco se guardan acá: se
publican directo en el sitio.

## Estructura

```
.github/workflows/actualizar.yml   corre el scraper y publica en Cloudflare
scraper/monitoreo/                 filtrado, lectores, build.py
docs/                              el panel (lo sirve Cloudflare)
wrangler.jsonc                     configuración de publicación
```

## Secrets del repositorio

Settings → Secrets and variables → Actions → New repository secret:

| Nombre | Contenido |
|---|---|
| `MONITOREO_YAML` | contenido completo del archivo de configuración (fuentes y términos) |
| `SITIO_URL` | URL del sitio publicado, sin barra final |
| `CLOUDFLARE_API_TOKEN` | token de Cloudflare (plantilla "Edit Cloudflare Workers") |
| `CLOUDFLARE_ACCOUNT_ID` | id de la cuenta de Cloudflare |
| `SITIO_CLAVE_LECTURA` | la misma clave que el secret `CLAVE_LECTURA` del Worker del sitio |
| `PUSH_WORKER_URL`, `PUSH_EMIT_KEY` | opcionales: avisos push |

## Acceso al panel

El Worker del sitio (`worker/sitio.js`) valida usuario y contraseña en el
servidor y solo entrega los datos (`/data/`) con una sesión iniciada o con la
clave de lectura. Sus secrets se cargan en Cloudflare (Worker → Settings →
Variables and Secrets): `PANEL_USUARIOS`, `SESION_SECRETO` y `CLAVE_LECTURA`.

## Cambiar fuentes o términos

Editar la copia local del archivo de configuración, copiar todo su contenido y
reemplazar el valor del secret `MONITOREO_YAML`. La próxima corrida ya lo usa.

## Agregar o cambiar un acceso

```bash
cd scraper
python -m monitoreo.hash_clave <usuario>
```

Agregar el hash que imprime al secret `PANEL_USUARIOS` del Worker del sitio
(separado por coma) o reemplazar el del usuario que cambia. No hace falta
subir nada al repo.
