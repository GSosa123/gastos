// Conectar con Google: lee los correos de compra del banco de cada usuario y los registra.
// Rutas:  ?a=volver  (Google redirige aquí tras autorizar)   ?a=sync  (lo llama el cron cada 5 min)
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const G_ID = "492031452227-l1mnc0uckpp2nni2gsk9o83ttlffn2uc.apps.googleusercontent.com"; // público (mismo de config.js)
const G_SECRET = (Deno.env.get("GOOGLE_CLIENT_SECRET") || "").trim();
const CRON = Deno.env.get("CRON_SECRET") || "";
const APP = "https://gsosa123.github.io/gastos/";
const VOLVER = SB_URL + "/functions/v1/gmail?a=volver";
const sb = createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });

const BUSQUEDA = "from:(bancochile.cl OR santander.cl OR bci.cl OR bancoestado.cl OR scotiabank.cl OR itau.cl OR " +
  "bancofalabella.cl OR bancoripley.cl OR security.cl OR tenpo.cl OR mercadopago.cl OR machbank.cl OR bice.cl OR cmrfalabella.com " +
  "OR bancoconsorcio.cl OR coopeuch.cl OR lider.cl OR tarjetacencosud.cl) subject:(compra OR cargo OR transacción OR transaccion OR uso)";

async function token(body: Record<string, string>) {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: G_ID, client_secret: G_SECRET, ...body }),
  });
  return r.json();
}

function b64(s: string) { return new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))); }
function texto(p: any): string {
  if (!p) return "";
  if (p.mimeType === "text/plain" && p.body?.data) return b64(p.body.data);
  if (p.parts) { for (const q of p.parts) { const t = texto(q); if (t) return t; } }
  if (p.mimeType === "text/html" && p.body?.data) return b64(p.body.data).replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
  return "";
}

// Misma lógica que el lector de Apps Script (correo.gs)
// La llave de Google se guarda CIFRADA (AES-GCM). La clave sale de un secreto que solo vive en esta función:
// aunque alguien leyera la base de datos, no podría usarla.
const LLAVE = crypto.subtle.digest("SHA-256", new TextEncoder().encode("gastos:" + (Deno.env.get("TOKEN_KEY") || Deno.env.get("GOOGLE_CLIENT_SECRET") || "")))
  .then((h) => crypto.subtle.importKey("raw", h, "AES-GCM", false, ["encrypt", "decrypt"]));
const b64e = (u: Uint8Array) => btoa(String.fromCharCode(...u));
async function cifrar(t: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await LLAVE, new TextEncoder().encode(t)));
  return "v1:" + b64e(iv) + ":" + b64e(c);
}
async function descifrar(t: string) {
  if (!t.startsWith("v1:")) return t; // guardada antes del cifrado
  const [, iv, c] = t.split(":"); const d = (x: string) => Uint8Array.from(atob(x), (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: d(iv) }, await LLAVE, d(c)));
}

// Copia exacta de leerTexto de correo.gs (el auditor verifica que sean iguales).
// deno-lint-ignore no-explicit-any
export function leerTexto(asunto: any, cuerpo: any) {
  var s = String(asunto || ''), t = (s + ' · ' + String(cuerpo || '')).replace(/\s+/g, ' ');
  var NO = /transferencia|traspaso|abono|dep[oó]sito|pago (de |a )?(tu |la |su )?tarjeta|pago tc|pago recibido|recibimos tu pago|estado de cuenta|facturaci[oó]n|cupo|saldo|avance|giro|rescate|inversi[oó]n|reverso|devoluci[oó]n/i;
  var SI = /compra|cargo|transacci[oó]n|uso de (tu|su) tarjeta|pagaste|has realizado un pago en/i;
  var PROMO = /regalo|cashback|promoci[oó]n|descuento|\bdto\b|oferta|sorteo|concurso|bases legales|participa|abre tu|primera compra|gana |cup[oó]n|black|cyber|cuotas sin inter[eé]s|si no visualizas/i;
  if (NO.test(s) || PROMO.test(t) || !SI.test(t)) return null;
  if (NO.test(t) && !/compra/i.test(t)) return null;
  var mm = t.match(/(?:compra|cargo|transacci[oó]n|pagaste|pago en|monto)[^$]{0,90}\$\s?([\d.]+(?:,\d{1,2})?)/i) ||
           t.match(/(?:compra|cargo|transacci[oó]n|monto)[^$]{0,90}(?:US\$|USD)\s?([\d.,]+)/i);
  if (!mm) return null;
  var c = t.match(/\ben\s+(?:el comercio\s+)?([^\s].{1,45}?)\s+(?:el\s+\d|el d[ií]a|con\s|a las|\d{1,2}[\/-]\d{1,2})/i) ||
          t.match(/comercio:?\s+([^\s].{1,45}?)\s+(?:fecha|monto|el\s|\d)/i);
  var tj = t.match(/(?:\*{2,}|terminada en|t[eé]rmino|XXXX|N[°º]\s?\*+)\s?(\d{4})/i);
  if (!c && !tj) return null; // un aviso real del banco siempre trae comercio o tarjeta: sin ninguno es publicidad
  return { monto: mm[1], comercio: c ? c[1].trim() : '', tarjeta: tj ? '•••• ' + tj[1] : '' };
}

async function sincronizar(con: any) {
  const tk = await token({ grant_type: "refresh_token", refresh_token: await descifrar(con.refresh_token) });
  if (!tk.access_token) { await sb.from("gmail_conexiones").update({ estado: "reconectar" }).eq("user_id", con.user_id); return 0; }
  const H = { Authorization: "Bearer " + tk.access_token };
  const desde = "newer_than:3d"; // solo correos nuevos desde que conectó (ver "creado" abajo)
  const ini = new Date(con.creado || Date.now()).getTime();
  const l = await (await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=100&q=" + encodeURIComponent(BUSQUEDA + " " + desde), { headers: H })).json();
  const { data: p } = await sb.from("perfiles").select("token").eq("user_id", con.user_id).single();
  let n = 0;
  for (const m of l.messages || []) {
    const ref = "gm:" + m.id;
    const { count } = await sb.from("movimientos").select("id", { count: "exact", head: true }).eq("user_id", con.user_id).eq("ref", ref);
    if (count) continue;
    const msg = await (await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/" + m.id + "?format=full", { headers: H })).json();
    if (+msg.internalDate < ini) continue;
    const asunto = (msg.payload?.headers || []).find((h: any) => h.name.toLowerCase() === "subject")?.value || "";
    const d = leerTexto(asunto, texto(msg.payload));
    if (!d) continue;
    const res = await fetch(SB_URL + "/rest/v1/rpc/registrar", {
      method: "POST", headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ token: p?.token, ...d, fecha: new Date(+msg.internalDate).toISOString(), origen: "correo", ref }),
    });
    if ((await res.json()) === "ok") n++;
  }
  await sb.from("gmail_conexiones").update({ ultimo: new Date().toISOString(), estado: "ok" }).eq("user_id", con.user_id);
  return n;
}

Deno.serve(async (req) => {
  const u = new URL(req.url), a = u.searchParams.get("a");
  if (a === "volver") {
    // Vuelve a la app con el resultado (?g=ok o el motivo), para que la app lo muestre y no quede en silencio.
    const ir = (g: string, extra = "") => { console.log("volver:", g, extra); return Response.redirect(APP + "?g=" + g + "#2", 302); };
    try {
      const code = u.searchParams.get("code"), estado = u.searchParams.get("state") || "";
      if (!code) return ir("cancelado", u.searchParams.get("error") || "");
      const okUuid = /^[0-9a-f-]{36}$/i.test(estado);
      const { data: p, error: e1 } = okUuid
        ? await sb.from("gmail_estados").delete().eq("nonce", estado).gt("creado", new Date(Date.now() - 10 * 60000).toISOString()).select("user_id").maybeSingle()
        : { data: null, error: null };
      if (!p) return ir("sinperfil", e1?.message || "");
      const tk = await token({ grant_type: "authorization_code", code, redirect_uri: VOLVER });
      if (!tk.access_token) return ir(tk.error === "invalid_grant" ? "google" : "g_" + String(tk.error || "x").replace(/\W/g, ""), JSON.stringify(tk));
      if (!tk.refresh_token) return ir("sinllave", tk.scope || "");
      const yo = await (await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers: { Authorization: "Bearer " + tk.access_token } })).json();
      if (!yo.emailAddress) console.log("perfil gmail:", JSON.stringify(yo));
      const { error: e2 } = await sb.from("gmail_conexiones").upsert({ user_id: p.user_id, refresh_token: await cifrar(tk.refresh_token), email: yo.emailAddress || "", estado: "ok", ultimo: null });
      if (e2) return ir("guardar", e2.message);
      sincronizar({ user_id: p.user_id, refresh_token: tk.refresh_token, ultimo: null, creado: new Date().toISOString() }).catch((e) => console.log("sync:", String(e)));
      return ir("ok");
    } catch (e) { return ir("error", String(e)); }
  }
  if (a === "sync") {
    if (!CRON || req.headers.get("x-cron") !== CRON) return new Response("no", { status: 401 });
    const { data: cs } = await sb.from("gmail_conexiones").select("*").neq("estado", "reconectar");
    let total = 0;
    for (const c of cs || []) { try { total += await sincronizar(c); } catch (_) { /* sigue con el próximo */ } }
    return new Response(JSON.stringify({ usuarios: (cs || []).length, nuevas: total }), { headers: { "Content-Type": "application/json" } });
  }
  return new Response("ok");
});
