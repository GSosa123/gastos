/* Lector de correos de compra del banco → app Gastos.
   Corre en TU cuenta de Google, cada 5 minutos. Nadie más ve tus correos.
   Paso único: pulsa ▶ Ejecutar con la función "instalar" seleccionada y autoriza. */

var TOKEN  = '__TOKEN__';
var URL    = '__URL__';
var APIKEY = '__APIKEY__';
var BUSQUEDA = '(from:(bancochile.cl OR santander.cl OR bci.cl OR bancoestado.cl OR scotiabank.cl OR itau.cl ' +
  'OR bancofalabella.cl OR bancoripley.cl OR security.cl OR tenpo.cl OR mercadopago.cl OR machbank.cl OR bice.cl OR cmrfalabella.com) ' +
  'subject:(compra OR cargo OR transacción OR transaccion OR uso OR pago))';
var ETIQUETA = 'Gastos ✓';

function instalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('revisar').timeBased().everyMinutes(5).create();
  var hoy = new Date();
  revisar('after:' + hoy.getFullYear() + '/' + (hoy.getMonth() + 1) + '/1'); // primera vez: todo el mes
}

function revisar(desde) {
  if (typeof desde !== 'string') desde = 'newer_than:3d';
  var lbl = GmailApp.getUserLabelByName(ETIQUETA) || GmailApp.createLabel(ETIQUETA);
  var hilos = GmailApp.search(BUSQUEDA + ' -label:"' + ETIQUETA + '" ' + desde, 0, 100);
  hilos.forEach(function (h) {
    h.getMessages().forEach(function (m) {
      var d = leer(m);
      if (d) enviar(d);
    });
    h.addLabel(lbl);
  });
}

function leer(m) {
  var t = (m.getPlainBody() || '').replace(/\s+/g, ' ');
  if (/transferencia|abono|dep[oó]sito recibido/i.test(m.getSubject()) && !/compra/i.test(t)) return null;
  var mm = t.match(/(?:compra|cargo|transacci[oó]n|pago|monto)[^$]{0,90}\$\s?([\d.]+(?:,\d{1,2})?)/i) ||
           t.match(/\$\s?([\d.]+(?:,\d{1,2})?)/) ||
           t.match(/(?:US\$|USD)\s?([\d.,]+)/i);
  if (!mm) return null;
  var c = t.match(/\ben\s+(?:el comercio\s+)?([^\s].{1,45}?)\s+(?:el\s+\d|el d[ií]a|con\s|a las|\d{1,2}[\/-]\d{1,2})/i) ||
          t.match(/comercio:?\s+([^\s].{1,45}?)\s+(?:fecha|monto|el\s|\d)/i);
  var tj = t.match(/(?:\*{2,}|terminada en|t[eé]rmino|XXXX|N[°º]\s?\*+)\s?(\d{4})/i);
  return {
    token: TOKEN,
    monto: mm[1],
    comercio: c ? c[1].trim() : '',
    tarjeta: tj ? '•••• ' + tj[1] : '',
    fecha: m.getDate().toISOString(),
    origen: 'correo',
    ref: 'gm:' + m.getId()
  };
}

function enviar(d) {
  UrlFetchApp.fetch(URL + '/rest/v1/rpc/registrar', {
    method: 'post',
    contentType: 'application/json',
    headers: { apikey: APIKEY },
    payload: JSON.stringify(d),
    muteHttpExceptions: true
  });
}
