// Worker del sitio: sirve el panel (carpeta docs/) y protege los datos.
//
// Los archivos de /data/ (las noticias y el estado de las fuentes) solo se
// entregan a quien inició sesión con usuario y contraseña, o a quien presenta
// la clave de lectura (el scraper de GitHub y el Worker de avisos). El resto del
// sitio (la pantalla del panel, íconos) es público y no contiene datos.
//
// La verificación se hace acá, en el servidor: los hashes de las contraseñas no
// se publican en ningún archivo.
//
// Secrets (Cloudflare → este Worker → Settings → Variables and Secrets):
//   PANEL_USUARIOS  hashes válidos separados por coma o salto de línea.
//                   Cada hash: sha256("monitoreo-prensa-zona-oeste|<usuario>|<contraseña>")
//                   (se genera con:  python -m monitoreo.hash_clave <usuario>)
//   SESION_SECRETO  texto largo al azar; firma las sesiones. Cambiarlo cierra todas.
//   CLAVE_LECTURA   clave que habilita leer /data/ sin sesión (header X-Clave-Lectura).

const SALT = "monitoreo-prensa-zona-oeste";
const COOKIE = "mp_sesion";
const DIAS_SESION = 30;
const RENOVAR_SI_QUEDAN_DIAS = 20;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;

    if (p === "/api/login") {
      if (request.method !== "POST") return json({ error: "método no permitido" }, 405);
      return login(request, env);
    }
    if (p === "/api/sesion") return sesion(request, env);
    if (p === "/api/salir") {
      return json({ ok: true }, 200, { "Set-Cookie": cookieBorrar() });
    }

    // Archivos que ya no existen y no deben servirse nunca.
    if (p === "/clave.js") return new Response("No encontrado", { status: 404 });

    if (p.startsWith("/data/")) {
      const lectura = request.headers.get("X-Clave-Lectura");
      const porClave = !!(env.CLAVE_LECTURA && lectura && (await iguales(lectura, env.CLAVE_LECTURA)));
      const usuario = porClave ? null : await usuarioDeSesion(request, env);
      if (!porClave && !usuario) return json({ error: "no autorizado" }, 401);
      const r = await env.ASSETS.fetch(request);
      const h = new Headers(r.headers);
      h.set("Cache-Control", "private, no-store");
      return new Response(r.body, { status: r.status, headers: h });
    }

    return env.ASSETS.fetch(request);
  },
};

// --------------------------------------------------------------------------- //
async function login(request, env) {
  let datos = null;
  try { datos = await request.json(); } catch (e) {}
  const usuario = String((datos && datos.usuario) || "").trim().toLowerCase();
  const clave = String((datos && datos.clave) || "");
  if (!usuario || !clave || !env.SESION_SECRETO) {
    await espera(400);
    return json({ ok: false, error: "Usuario o contraseña incorrectos." }, 401);
  }
  const h = await sha256hex(`${SALT}|${usuario}|${clave}`);
  const validos = String(env.PANEL_USUARIOS || "")
    .split(/[\s,]+/)
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  let ok = false;
  for (const v of validos) if (await iguales(h, v)) ok = true;
  if (!ok) {
    await espera(800); // frena intentos repetidos
    return json({ ok: false, error: "Usuario o contraseña incorrectos." }, 401);
  }
  const cookie = await cookieSesion(usuario, env);
  return json({ ok: true, usuario }, 200, { "Set-Cookie": cookie });
}

async function sesion(request, env) {
  const info = await leerSesion(request, env);
  if (!info) return json({ ok: false }, 401);
  const extra = {};
  const quedan = (info.exp - Date.now()) / 86400000;
  if (quedan < RENOVAR_SI_QUEDAN_DIAS) extra["Set-Cookie"] = await cookieSesion(info.usuario, env);
  return json({ ok: true, usuario: info.usuario }, 200, extra);
}

async function usuarioDeSesion(request, env) {
  const info = await leerSesion(request, env);
  return info ? info.usuario : null;
}

// Token: <usuario en base64url>.<vencimiento ms>.<firma HMAC-SHA256>
async function cookieSesion(usuario, env) {
  const exp = Date.now() + DIAS_SESION * 86400000;
  const cuerpo = `${b64url(new TextEncoder().encode(usuario))}.${exp}`;
  const firma = await hmac(cuerpo, env.SESION_SECRETO);
  return `${COOKIE}=${cuerpo}.${firma}; Path=/; Max-Age=${DIAS_SESION * 86400}; HttpOnly; Secure; SameSite=Lax`;
}

function cookieBorrar() {
  return `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

async function leerSesion(request, env) {
  if (!env.SESION_SECRETO) return null;
  const cookies = request.headers.get("Cookie") || "";
  const m = cookies.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return null;
  const partes = m[1].split(".");
  if (partes.length !== 3) return null;
  const [u, expTxt, firma] = partes;
  const esperada = await hmac(`${u}.${expTxt}`, env.SESION_SECRETO);
  if (!(await iguales(firma, esperada))) return null;
  const exp = Number(expTxt);
  if (!Number.isFinite(exp) || exp < Date.now()) return null;
  let usuario;
  try { usuario = new TextDecoder().decode(fromB64url(u)); } catch (e) { return null; }
  return { usuario, exp };
}

// --------------------------------------------------------------------------- //
async function sha256hex(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmac(texto, secreto) {
  const k = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(texto));
  return b64url(new Uint8Array(sig));
}

// Comparación que no depende de dónde difieren los textos (compara sus hashes).
async function iguales(a, b) {
  const [x, y] = await Promise.all([sha256hex(String(a)), sha256hex(String(b))]);
  let r = 0;
  for (let i = 0; i < x.length; i++) r |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return r === 0;
}

function b64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function espera(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}
