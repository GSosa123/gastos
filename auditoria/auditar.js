// Auditoría diaria: simula a un amigo nuevo (iPhone y Android) de punta a punta.
// No usa datos reales: crea una cuenta de prueba desechable y la borra al final.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const SITIO = process.env.SITIO || 'https://gsosa123.github.io/gastos/';
const cfg = fs.readFileSync(__dirname + '/../config.js', 'utf8');
const URL_DB = cfg.match(/url:\s*'([^']+)'/)[1], KEY = cfg.match(/apikey:\s*'([^']+)'/)[1];
const GOOGLE = (cfg.match(/google:\s*'([^']*)'/) || [])[1];
const ATAJO = (cfg.match(/atajo:\s*'([^']*)'/) || [])[1];
const fallas = [];
const falla = (t) => { fallas.push(t); console.log('✗ ' + t); };
const bien = (t) => console.log('✓ ' + t);
const api = (ruta, opt = {}, jwt) => fetch(URL_DB + ruta, { ...opt, headers: { apikey: KEY, 'Content-Type': 'application/json', ...(jwt ? { Authorization: 'Bearer ' + jwt } : {}), ...(opt.headers || {}) } });

// La política de seguridad (CSP) de la app prohíbe eval; waitForFunction lo usa, así que se espera con evaluate.
async function espera(pag, fn, timeout) {
  const fin = Date.now() + timeout;
  while (Date.now() < fin) { if (await pag.evaluate(fn).catch(() => false)) return true; await new Promise((r) => setTimeout(r, 150)); }
  throw new Error('tiempo agotado');
}

async function probar(nombre, disp) {
  const mail = `auditoria.${nombre.toLowerCase()}.${Date.now()}@mailinator.com`, pass = 'Aud-' + Math.random().toString(36).slice(2) + 'x9';
  const nav = await chromium.launch();
  const ctx = await nav.newContext({ ...devices[disp], locale: 'es-CL' });
  const pag = await ctx.newPage();
  const errores = [];
  pag.on('pageerror', (e) => errores.push(e.message));
  let errAuth = '';
  pag.on('console', (m) => { if (/Content Security|Refused|violat/i.test(m.text())) console.log('  [consola] ' + m.text().slice(0, 200)); });
  pag.on('requestfailed', (q) => console.log('  [fallo red] ' + q.url().slice(0, 90) + ' ' + (q.failure() || {}).errorText));
  pag.on('response', async (r) => { if (/\/auth\/v1\/signup/.test(r.url()) && r.status() >= 400) errAuth = r.status() + ' ' + (await r.text().catch(() => '')).slice(0, 160); });
  let jwt = null;
  try {
    await pag.goto(SITIO, { waitUntil: 'networkidle' });
    await pag.waitForSelector('#login.on', { timeout: 20000 });
    bien(`${nombre}: abre la pantalla de entrada`);
    if (!(await pag.isVisible(nombre === 'iPhone' ? '#instIOS' : '#instAnd'))) falla(`${nombre}: no aparece la ayuda para instalar`);
    if (!(await pag.isVisible('#lgOlvide'))) falla(`${nombre}: falta ¿Olvidaste tu contraseña?`);
    await pag.screenshot({ path: `capturas/${nombre}-1-entrada.png` });
    await pag.click('#lgOlvide'); await pag.waitForTimeout(300);
    /correo/i.test(await pag.textContent('#lgErr')) ? bien(`${nombre}: ¿Olvidaste tu contraseña? guía al usuario`) : falla(`${nombre}: ¿Olvidaste tu contraseña? no responde sin correo`);
    await pag.fill('#lgMail', mail); await pag.fill('#lgPass', pass); await pag.click('#lgEnviar');
    // Tras crear la cuenta la página se recarga: se reintenta si la navegación interrumpe la espera.
    let r = 'nada';
    for (let i = 0; i < 25 && r === 'nada'; i++) {
      r = await Promise.race([
        pag.waitForSelector('#app:not([hidden]) #v-inicio', { timeout: 2000 }).then(() => 'app'),
        espera(pag, () => /correo|Espera|No se pudo|Sin conexión/.test(document.querySelector('#lgErr').textContent + document.querySelector('#lgNota').textContent), 2000).then(() => 'msg'),
      ]).catch(() => 'nada');
      if (r === 'nada') await pag.waitForTimeout(300);
    }
    if (r !== 'app') {
      console.log('  [url] ' + pag.url() + ' · r=' + r);
      const t = await pag.textContent('#lgErr') + ' ' + await pag.textContent('#lgNota');
      falla(`${nombre}: crear cuenta no entra directo a la app (${t.trim()}${errAuth ? ' · servidor: ' + errAuth : ''})`);
      await pag.screenshot({ path: `capturas/${nombre}-2-error.png` });
      return;
    }
    bien(`${nombre}: crea cuenta y entra en un paso`);
    // Bienvenida
    if (await pag.waitForSelector('#bienv', { timeout: 6000 }).then(() => true, () => false)) {
      await pag.screenshot({ path: `capturas/${nombre}-2-bienvenida.png` });
      await pag.fill('#bPres', '500000'); await pag.fill('#bIng', '1500000'); await pag.click('#bListo');
      await pag.waitForSelector('#v-con.on', { timeout: 8000 }).then(() => bien(`${nombre}: bienvenida guarda y lleva a Conectar`), () => falla(`${nombre}: la bienvenida no lleva a Conectar`));
    } else falla(`${nombre}: no aparece la bienvenida en una cuenta nueva`);
    await pag.waitForTimeout(800);
    const card = GOOGLE ? '#cardG' : nombre === 'iPhone' ? '#cardAP' : '#cardAnd';
    if (!(await pag.isVisible(card))) falla(`${nombre}: Conectar no muestra la guía correcta`);
    if (GOOGLE && !(await pag.isVisible('#btnGoogle'))) falla(`${nombre}: no aparece Conectar con Google`);
    if (nombre === 'iPhone' && ATAJO && !(await pag.isVisible('#btnAtajo'))) falla('iPhone: no aparece el botón Agregar Atajo');
    const tok = (await pag.textContent(nombre === 'iPhone' ? '#cpTok' : '#cpBody')) || '';
    const token = (tok.match(/[0-9a-f-]{36}/) || [])[0];
    if (!token) falla(`${nombre}: Conectar no muestra la clave personal`); else bien(`${nombre}: Conectar muestra su clave`);
    await pag.screenshot({ path: `capturas/${nombre}-3-conectar.png`, fullPage: true });
    if (token) {
      const reg = async (ruta, c) => (await api(ruta, { method: 'POST', body: JSON.stringify({ token, ...c }) })).json();
      // Compra como la manda el Atajo / MacroDroid
      const r1 = nombre === 'iPhone' ? await reg('/rest/v1/rpc/registrar', { monto: '$12.990', comercio: 'LIDER EXPRESS', tarjeta: 'Prueba' })
                                     : await reg('/rest/v1/rpc/registrar_aviso', { titulo: 'Banco', texto: 'Compra por $12.990 en LIDER EXPRESS con tu tarjeta' });
      r1 === 'ok' ? bien(`${nombre}: compra automática guardada`) : falla(`${nombre}: una compra automática no se guardó (${JSON.stringify(r1)})`);
      // La misma compra por correo no se duplica
      const r2 = await reg('/rest/v1/rpc/registrar', { monto: '12990', comercio: 'Lider', origen: 'correo', ref: 'aud-' + Date.now() });
      r2 === 'ya estaba' ? bien(`${nombre}: no duplica compra que llega por correo`) : falla(`${nombre}: compra duplicada por correo (${JSON.stringify(r2)})`);
      await reg('/rest/v1/rpc/registrar', { monto: '400000', comercio: 'ARRIENDO DEPTO', origen: 'correo', ref: 'aud-a-' + Date.now() });
      await reg('/rest/v1/rpc/registrar', { monto: '5.500', comercio: 'UBER TRIP' });
      const malo = await reg('/rest/v1/rpc/registrar', { monto: 'abc', comercio: 'X' });
      if (malo !== 'monto inválido') falla(`${nombre}: acepta montos inválidos (${JSON.stringify(malo)})`);
      // Conectar con Google: el enlace lleva un código de un solo uso (no la clave personal).
      // El servidor debe aceptarlo una vez (Google rechaza el código falso => g=google) y rechazar la clave personal y el reuso.
      const gDest = async (st) => { const r = await fetch(URL_DB + '/functions/v1/gmail?a=volver&code=falso&state=' + st, { redirect: 'manual' }); return ((r.headers.get('location') || '').match(/[?&]g=(\w+)/) || [])[1] || String(r.status); };
      const estado = await pag.evaluate(() => DB.gmailEstado()).catch(() => null);
      if (!estado) falla(`${nombre}: Conectar con Google no pudo crear su código de un solo uso`);
      else {
        const g1 = await gDest(estado);
        g1 === 'google' ? bien(`${nombre}: Conectar con Google encuentra la cuenta en el servidor`) : falla(`${nombre}: Conectar con Google falla en el servidor (g=${g1})`);
        const g2 = await gDest(estado);
        g2 === 'sinperfil' ? bien(`${nombre}: el código de Conectar sirve una sola vez`) : falla(`${nombre}: el código de Conectar se pudo reusar (g=${g2})`);
      }
      const g3 = await gDest(token);
      g3 === 'sinperfil' ? bien(`${nombre}: la clave personal ya no sirve para Conectar con Google`) : falla(`${nombre}: la clave personal sirve para Conectar con Google (g=${g3})`);
      const noC = await reg('/rest/v1/rpc/registrar', { monto: '850000', comercio: 'PAGO DE TU TARJETA', origen: 'correo', ref: 'aud-p-' + Date.now() });
      noC === 'ignorado' ? bien(`${nombre}: un pago de tarjeta por correo no cuenta como gasto`) : falla(`${nombre}: un pago de tarjeta por correo se contó como gasto (${JSON.stringify(noC)})`);
      await pag.reload({ waitUntil: 'networkidle' }); await pag.waitForSelector('#app:not([hidden])', { timeout: 15000 });
      await pag.click('#nave [data-sala=\"0\"]'); await pag.waitForTimeout(1300); await pag.waitForTimeout(1500);
      const txt = await pag.textContent('#v-inicio');
      for (const [k, d] of [['Supermercado', 'categoría automática'], ['Vivienda', 'gasto fijo (arriendo)'], ['Transporte', 'categoría Transporte']]) if (!txt.includes(k)) falla(`${nombre}: no aparece ${d} en Inicio`);
      if (!/Terminarías el mes con|más de lo que ganas/.test(txt)) falla(`${nombre}: no aparece con cuánto terminas el mes (sueldo)`); else bien(`${nombre}: categorías, fijos y sueldo se ven en Inicio`);
      if (!/\$?418\.490|418\.490/.test(txt)) falla(`${nombre}: el total del mes no cuadra (esperado $418.490)`);
      if (/parecen? repetido/.test(txt)) falla(`${nombre}: la app marca como repetidas compras que no lo son`);
      await pag.screenshot({ path: `capturas/${nombre}-4-inicio.png`, fullPage: true });
      await pag.click('#nave [data-sala=\"3\"]'); await pag.waitForTimeout(1300); await pag.waitForTimeout(600);
      if (!/500\.000/.test(await pag.inputValue('#inPres'))) falla(`${nombre}: el presupuesto de la bienvenida no quedó guardado`);
      // Ocultar montos con 👁️
      await pag.click('#nave [data-sala=\"0\"]'); await pag.waitForTimeout(1300); await pag.waitForTimeout(400);
      await pag.click('#v-inicio [data-ojo]');
      (await pag.evaluate(() => document.body.classList.contains('oculto'))) ? bien(`${nombre}: 👁️ oculta los montos`) : falla(`${nombre}: el 👁️ no oculta los montos`);
      await pag.click('#v-inicio [data-ojo]');
      // Agregar un gasto a mano y cambiar la categoría de una compra
      await pag.click('#nave [data-sala=\"1\"]'); await pag.waitForTimeout(1300); await pag.waitForTimeout(500);
      await pag.click('#v-movs [data-nuevo]');
      await pag.waitForSelector('#eMonto', { timeout: 5000 });
      await pag.fill('#eMonto', '3000'); await pag.fill('#eCom', 'KIOSKO AUDITORIA'); await pag.click('#hCats [data-cat="Comida"]'); await pag.click('#eOk');
      await espera(pag, () => /KIOSKO AUDITORIA/.test(document.querySelector('#listaMovs').textContent), 8000)
        .then(() => bien(`${nombre}: agregar gasto a mano funciona`), () => falla(`${nombre}: agregar gasto a mano no funcionó`));
      await pag.waitForTimeout(600);
      await pag.click('#listaMovs [data-mov]:has-text("UBER TRIP")');
      await pag.waitForSelector('#hCats', { timeout: 5000 });
      await pag.click('#hCats [data-cat="Ocio"]'); await pag.click('#eOk'); await pag.waitForTimeout(1500);
      await pag.reload({ waitUntil: 'networkidle' }); await pag.waitForSelector('#app:not([hidden])', { timeout: 15000 });
      await pag.click('#nave [data-sala=\"0\"]'); await pag.waitForTimeout(1300); await pag.waitForTimeout(1500);
      /Ocio/.test(await pag.textContent('#v-inicio')) ? bien(`${nombre}: cambiar categoría queda guardado`) : falla(`${nombre}: cambiar la categoría de una compra no quedó guardado`);
    }
    jwt = await pag.evaluate(() => { for (const k of Object.keys(localStorage)) if (/auth-token/.test(k)) return JSON.parse(localStorage[k]).access_token; });
    if (errores.length) falla(`${nombre}: errores en la página: ${errores.slice(0, 3).join(' | ')}`);
  } catch (e) { falla(`${nombre}: ${e.message.split('\n')[0]}`); await pag.screenshot({ path: `capturas/${nombre}-error.png` }).catch(() => {}); }
  finally {
    if (jwt) {
      try { await pag.click('#nave [data-sala=\"3\"]'); await pag.waitForTimeout(1300); await pag.click('#btnBorrarCta'); await pag.click('#btnBorrarCta'); await pag.waitForSelector('#login.on', { timeout: 10000 }); bien(`${nombre}: Eliminar mi cuenta funciona`); jwt = null; }
      catch (e) { falla(`${nombre}: el botón Eliminar mi cuenta no funcionó`); }
    }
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
