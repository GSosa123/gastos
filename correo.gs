/* Lector de correos de compra del banco → app Gastos.
   Corre en TU cuenta de Google, cada 5 minutos. Nadie más ve tus correos.
   Paso único: pulsa ▶ Ejecutar con la función "instalar" seleccionada y autoriza. */

var TOKEN  = '__TOKEN__';
var URL    = '__URL__';
var APIKEY = '__APIKEY__';
var BUSQUEDA = '(from:(bancochile.cl OR santander.cl OR bci.cl OR bancoestado.cl OR scotiabank.cl OR itau.cl ' +
  'OR bancofalabella.cl OR bancoripley.cl OR security.cl OR tenpo.cl OR mercadopago.cl OR machbank.cl OR bice.cl OR cmrfalabella.com) ' +
  'subject:(compra OR cargo OR transacción OR transaccion OR uso))';
var ETIQUETA = 'Gastos ✓';

function instalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('revisar').timeBased().everyMinutes(5).create();
  // Solo correos NUEVOS desde hoy: nunca se cargan compras pasadas (podrían ya estar en la app).
  PropertiesService.getScriptProperties().setProperty('desde', String(Date.now()));
}

function revisar(desde) {
  if (typeof desde !== 'string') desde = 'newer_than:3d';
  var lbl = GmailApp.getUserLabelByName(ETIQUETA) || GmailApp.createLabel(ETIQUETA);
  var hilos = GmailApp.search(BUSQUEDA + ' -label:"' + ETIQUETA + '" ' + desde, 0, 100);
  hilos.forEach(function (h) {
    h.getMessages().forEach(function (m) {
      var ini = +PropertiesService.getScriptProperties().getProperty('desde') || Date.now();
      var d = m.getDate().getTime() >= ini ? leer(m) : null;
      if (d) enviar(d);
    });
    h.addLabel(lbl);
  });
}

function leer(m) {
  var d = leerTexto(m.getSubject(), m.getPlainBody());
  if (!d) return null;
  d.token = TOKEN; d.fecha = m.getDate().toISOString(); d.origen = 'correo'; d.ref = 'gm:' + m.getId();
  return d;
}

// Solo compras reales: nunca transferencias, pagos de tarjeta, abonos ni avisos de cupo/saldo.
function leerTexto(asunto, cuerpo) {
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

function enviar(d) {
  UrlFetchApp.fetch(URL + '/rest/v1/rpc/registrar', {
    method: 'post',
    contentType: 'application/json',
    headers: { apikey: APIKEY },
    payload: JSON.stringify(d),
    muteHttpExceptions: true
  });
}
