// Auditoría diaria: simula a un amigo nuevo (iPhone y Android) de punta a punta.
// No usa datos reales: crea una cuenta de prueba desechable y la borra al final.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const SITIO = process.env.SITIO || 'https://gsosa123.github.io/gastos/';
const cfg = fs.readFileSync(__dirname + '/../config.js', 'utf8');
const URL_DB = cfg.match(/url:\s*'([^']+)'/)[1], KEY = cfg.match(/apikey:\s*'([^']+)'/)[1];
const fallas = [];
const falla = (t) => { fallas.push(t); console.log('✗ ' + t); };
const bien = (t) => console.log('✓ ' + t);
const api = (ruta, opt = {}, jwt) => fetch(URL_DB + ruta, { ...opt, headers: { apikey: KEY, 'Content-Type': 'application/json', ...(jwt ? { Authorization: 'Bearer ' + jwt } : {}), ...(opt.headers || {}) } });

async function probar(nombre, disp) {
  const mail = `auditoria.${nombre.toLowerCase()}.${Date.now()}@mailinator.com`, pass = 'Aud-' + Math.random().toString(36).slice(2) + 'x9';
  const nav = await chromium.launch();
  const ctx = await nav.newContext({ ...devices[disp], locale: 'es-CL' });
  const pag = await ctx.newPage();
  const errores = [];
  pag.on('pageerror', (e) => errores.push(e.message));
  let errAuth = '';
  pag.on('response', async (r) => { if (/\/auth\/v1\/signup/.test(r.url()) && r.status() >= 400) errAuth = r.status() + ' ' + (await r.text().catch(() => '')).slice(0, 160); });
  let jwt = null;
  try {
    await pag.goto(SITIO, { waitUntil: 'networkidle' });
    await pag.waitForSelector('#login.on', { timeout: 20000 });
    bien(`${nombre}: abre la pantalla de entrada`);
    if (!(await pag.isVisible(nombre === 'iPhone' ? '#instIOS' : '#instAnd'))) falla(`${nombre}: no aparece la ayuda para instalar`);
    await pag.screenshot({ path: `capturas/${nombre}-1-entrada.png` });
    await pag.fill('#lgMail', mail); await pag.fill('#lgPass', pass); await pag.click('#lgEnviar');
    const r = await Promise.race([
      pag.waitForSelector('#app:not([hidden]) #v-inicio', { timeout: 25000 }).then(() => 'app'),
      pag.waitForFunction(() => /correo|Espera|No se pudo|Sin conexión/.test(document.querySelector('#lgErr').textContent + document.querySelector('#lgNota').textContent), null, { timeout: 25000 }).then(() => 'msg'),
    ]).catch(() => 'nada');
    if (r !== 'app') {
      const t = await pag.textContent('#lgErr') + ' ' + await pag.textContent('#lgNota');
      falla(`${nombre}: crear cuenta no entra directo a la app (${t.trim()}${errAuth ? ' · servidor: ' + errAuth : ''})`);
      await pag.screenshot({ path: `capturas/${nombre}-2-error.png` });
      return;
    }
    bien(`${nombre}: crea cuenta y entra en un paso`);
    await pag.waitForTimeout(1500); await pag.screenshot({ path: `capturas/${nombre}-2-inicio.png` });
    await pag.click('#barra button[data-tab="2"]'); await pag.waitForTimeout(800);
    const card = nombre === 'iPhone' ? '#cardAP' : '#cardAnd';
    if (!(await pag.isVisible(card))) falla(`${nombre}: Conectar no muestra la guía correcta`);
    const tok = (await pag.textContent(nombre === 'iPhone' ? '#cpTok' : '#cpBody')) || '';
    const token = (tok.match(/[0-9a-f-]{36}/) || [])[0];
    if (!token) falla(`${nombre}: Conectar no muestra la clave personal`); else bien(`${nombre}: Conectar muestra su clave`);
    await pag.screenshot({ path: `capturas/${nombre}-3-conectar.png`, fullPage: true });
    // Simula una compra como lo haría el Atajo / MacroDroid
    if (token) {
      const ruta = nombre === 'iPhone' ? '/rest/v1/rpc/registrar' : '/rest/v1/rpc/registrar_aviso';
      const cuerpo = nombre === 'iPhone' ? { token, monto: '1.234', comercio: 'AUDITORIA', tarjeta: 'Prueba' } : { token, titulo: 'Banco', texto: 'Compra por $1.234 en AUDITORIA con tu tarjeta' };
      const res = await (await api(ruta, { method: 'POST', body: JSON.stringify(cuerpo) })).json();
      if (res !== 'ok') falla(`${nombre}: una compra automática no se guardó (${JSON.stringify(res)})`); else bien(`${nombre}: compra automática guardada`);
    }
    jwt = await pag.evaluate(() => { for (const k of Object.keys(localStorage)) if (/auth-token/.test(k)) return JSON.parse(localStorage[k]).access_token; });
    if (errores.length) falla(`${nombre}: errores en la página: ${errores.slice(0, 3).join(' | ')}`);
  } catch (e) { falla(`${nombre}: ${e.message.split('\n')[0]}`); await pag.screenshot({ path: `capturas/${nombre}-error.png` }).catch(() => {}); }
  finally {
    if (jwt) { const d = await api('/rest/v1/rpc/borrar_mi_cuenta', { method: 'POST', body: '{}' }, jwt); if (!d.ok) falla(`${nombre}: no se pudo borrar la cuenta de prueba (${d.status})`); else bien(`${nombre}: cuenta de prueba borrada`); }
    await nav.close();
  }
}

(async () => {
  fs.mkdirSync('capturas', { recursive: true });
  const s = await (await api('/auth/v1/settings')).json().catch(() => ({}));
  if (s.disable_signup) falla('El registro de cuentas nuevas está desactivado');
  if (s.mailer_autoconfirm === false) falla('Supabase pide confirmar el correo: los amigos no podrán entrar (el correo gratis de Supabase no les llega)');
  await probar('iPhone', 'iPhone 15');
  await probar('Android', 'Pixel 7');
  fs.writeFileSync('resultado.txt', fallas.length ? 'FALLA\n' + fallas.join('\n') : 'OK');
  console.log(fallas.length ? `\n${fallas.length} problema(s)` : '\nTodo bien');
  process.exit(fallas.length ? 1 : 0);
})();
