// Conectar con Google: lee los correos de compra del banco de cada usuario y los registra.
// Rutas:  ?a=volver  (Google redirige aquí tras autorizar)   ?a=sync  (lo llama el cron cada 5 min)
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const G_ID = Deno.env.get("GOOGLE_CLIENT_ID")!;
const G_SECRET = Deno.env.get("GOOGLE_CLIENT_SECRET")!;
const CRON = Deno.env.get("CRON_SECRET") || "";
const APP = "https://gsosa123.github.io/gastos/";
const VOLVER = SB_URL + "/functions/v1/gmail?a=volver";
const sb = createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });

const BUSQUEDA = "from:(bancochile.cl OR santander.cl OR bci.cl OR bancoestado.cl OR scotiabank.cl OR itau.cl OR " +
  "bancofalabella.cl OR bancoripley.cl OR security.cl OR tenpo.cl OR mercadopago.cl OR machbank.cl OR bice.cl OR cmrfalabella.com " +
  "OR bancoconsorcio.cl OR coopeuch.cl OR lider.cl OR tarjetacencosud.cl) subject:(compra OR cargo OR transacción OR transaccion OR uso OR pago)";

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
export function leer(asunto: string, cuerpo: string) {
  const t = cuerpo.replace(/\s+/g, " ");
  if (/transferencia|abono|dep[oó]sito recibido/i.test(asunto) && !/compra/i.test(t)) return null;
  const mm = t.match(/(?:compra|cargo|transacci[oó]n|pago|monto)[^$]{0,90}\$\s?([\d.]+(?:,\d{1,2})?)/i) ||
    t.match(/\$\s?([\d.]+(?:,\d{1,2})?)/) || t.match(/(?:US\$|USD)\s?([\d.,]+)/i);
  if (!mm) return null;
  const c = t.match(/\ben\s+(?:el comercio\s+)?([^\s].{1,45}?)\s+(?:el\s+\d|el d[ií]a|con\s|a las|\d{1,2}[\/-]\d{1,2})/i) ||
    t.match(/comercio:?\s+([^\s].{1,45}?)\s+(?:fecha|monto|el\s|\d)/i);
  const tj = t.match(/(?:\*{2,}|terminada en|t[eé]rmino|XXXX|N[°º]\s?\*+)\s?(\d{4})/i);
  return { monto: mm[1], comercio: c ? c[1].trim() : "", tarjeta: tj ? "•••• " + tj[1] : "" };
}

async function sincronizar(con: any) {
  const tk = await token({ grant_type: "refresh_token", refresh_token: con.refresh_token });
  if (!tk.access_token) { await sb.from("gmail_conexiones").update({ estado: "reconectar" }).eq("user_id", con.user_id); return 0; }
  const H = { Authorization: "Bearer " + tk.access_token };
  const desde = con.ultimo ? "newer_than:3d" : "after:" + new Date().toISOString().slice(0, 8).replace(/-/g, "/") + "01";
  const l = await (await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=100&q=" + encodeURIComponent(BUSQUEDA + " " + desde), { headers: H })).json();
  const { data: p } = await sb.from("perfiles").select("token").eq("user_id", con.user_id).single();
  let n = 0;
  for (const m of l.messages || []) {
    const ref = "gm:" + m.id;
    const { count } = await sb.from("movimientos").select("id", { count: "exact", head: true }).eq("user_id", con.user_id).eq("ref", ref);
    if (count) continue;
    const msg = await (await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/" + m.id + "?format=full", { headers: H })).json();
    const asunto = (msg.payload?.headers || []).find((h: any) => h.name.toLowerCase() === "subject")?.value || "";
    const d = leer(asunto, texto(msg.payload));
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
    const code = u.searchParams.get("code"), estado = u.searchParams.get("state") || "";
    if (!code) return Response.redirect(APP + "#2", 302);
    const { data: p } = await sb.from("perfiles").select("user_id").eq("token", estado).single();
    if (!p) return Response.redirect(APP + "#2", 302);
    const tk = await token({ grant_type: "authorization_code", code, redirect_uri: VOLVER });
    if (!tk.refresh_token) return Response.redirect(APP + "#2", 302);
    const yo = await (await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers: { Authorization: "Bearer " + tk.access_token } })).json();
    await sb.from("gmail_conexiones").upsert({ user_id: p.user_id, refresh_token: tk.refresh_token, email: yo.emailAddress || "", estado: "ok", ultimo: null });
    sincronizar({ user_id: p.user_id, refresh_token: tk.refresh_token, ultimo: null }).catch(() => {});
    return Response.redirect(APP + "#2", 302);
  }
  if (a === "sync") {
    if (CRON && req.headers.get("x-cron") !== CRON) return new Response("no", { status: 401 });
    const { data: cs } = await sb.from("gmail_conexiones").select("*").neq("estado", "reconectar");
    let total = 0;
    for (const c of cs || []) { try { total += await sincronizar(c); } catch (_) { /* sigue con el próximo */ } }
    return new Response(JSON.stringify({ usuarios: (cs || []).length, nuevas: total }), { headers: { "Content-Type": "application/json" } });
  }
  return new Response("ok");
});
