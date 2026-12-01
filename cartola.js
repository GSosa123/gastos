/* Lector de cartolas PDF. Todo ocurre en el navegador: el archivo nunca sale del teléfono.
   Funciona con cartolas de cuenta corriente/vista y estados de tarjeta que tengan texto
   (fecha + descripción + montos). Probado con los formatos de Banco de Chile. */
(function (root) {
  'use strict';
  var LIB = 'lib/'; // pdf.js 3.11.174 (legacy) y SheetJS 0.18.5, servidos desde la misma app

  var RE_FECHA = /^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?$/;
  var RE_FECHA_INI = /^(\d{1,2}[\/\-.]\d{1,2}(?:[\/\-.]\d{2,4})?)\s+(.*)$/;
  var RE_MONTO = /^-?\$?\s?-?\d{1,3}(?:[.,\s]\d{3})*(?:,\d{1,2})?-?$|^-?\$?\s?\d+(?:,\d{1,2})?$/;
  var RE_FECHA_LARGA = /(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/g;

  function quitarTildes(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function low(s) { return quitarTildes(s).toLowerCase(); }
  function monto(s) {
    var neg = /-/.test(s);
    var v = +String(s).replace(/[^\d,]/g, '').replace(/,\d{1,2}$/, '').replace(/,/g, '');
    return neg ? -v : v;
  }

  /* Agrupa los trozos de texto de cada página en líneas (misma altura). */
  function lineas(paginas) {
    var out = [];
    paginas.forEach(function (items, pg) {
      var trozos = [];
      items.forEach(function (it) {
        var s = String(it.str || ''); if (!s.trim()) return;
        // pdf.js a veces junta columnas en un trozo: se separan por 2+ espacios
        var partes = s.split(/\s{2,}/), x = it.x, cw = it.w / Math.max(1, s.length);
        var pos = 0;
        partes.forEach(function (p) {
          var i = s.indexOf(p, pos); pos = i + p.length;
          if (p.trim()) trozos.push({ s: p.trim(), x: x + i * cw, x1: x + (i + p.length) * cw, y: it.y });
        });
      });
      trozos.sort(function (a, b) { return b.y - a.y || a.x - b.x; });
      var cur = null;
      trozos.forEach(function (t) {
        if (cur && Math.abs(cur.y - t.y) <= 3) cur.t.push(t);
        else { cur = { y: t.y, pg: pg, t: [t] }; out.push(cur); }
      });
      out.forEach(function (l) { l.t.sort(function (a, b) { return a.x - b.x; }); });
    });
    return out;
  }

  /* Columnas: busca la fila de títulos (fecha … descripción … cargos … abonos … saldo). */
  function columnas(ls) {
    for (var pase = 0; pase < 2; pase++) {
      for (var i = 0; i < ls.length; i++) {
        var txt = low(ls[i].t.map(function (t) { return t.s; }).join(' '));
        if (!/fecha/.test(txt)) continue;
        if (pase === 0 && !/descrip|detalle|glosa|concepto|comercio|transacc|movimiento|operaci/.test(txt)) continue;
        var cerca = ls.filter(function (l) { return l.pg === ls[i].pg && Math.abs(l.y - ls[i].y) <= 16; });
        var col = { hdr: [] };
        cerca.forEach(function (l) {
          l.t.forEach(function (t) {
            var s = low(t.s), c = t.x;
            if (l === ls[i]) col.hdr.push(c);
            if (/cargo|cheque|debito|debe|giro/.test(s) && col.cargo == null) col.cargo = c;
            else if (/abono|deposito|haber/.test(s) && col.abono == null) col.abono = c;
            else if (/saldo/.test(s) && col.saldo == null) col.saldo = c;
            else if (/^cuotas?/.test(s) && col.cuota == null) col.cuota = c;
            else if (/descrip|detalle|glosa|concepto|comercio|transacc/.test(s) && col.desc == null && l === ls[i]) col.desc = c;
            else if (/monto|importe|valor|total/.test(s) && col.monto == null) col.monto = c;
          });
        });
        if (col.cargo != null || col.abono != null || col.monto != null) {
          col.hdr.sort(function (a, b) { return a - b; });
          if (col.desc != null) {
            var prev = col.hdr.filter(function (x) { return x < col.desc - 1; }).pop();
            var next = col.hdr.filter(function (x) { return x > col.desc + 1; })[0];
            col.dIni = prev != null ? (prev + col.desc) / 2 : -1e9;
            col.dFin = next != null ? next - 14 : 1e9;
          }
          return col;
        }
      }
    }
    return {};
  }

  function rango(ls) {
    var fs = [];
    ls.slice(0, 60).forEach(function (l) {
      var s = l.t.map(function (t) { return t.s; }).join(' '), m;
      RE_FECHA_LARGA.lastIndex = 0;
      while ((m = RE_FECHA_LARGA.exec(s))) {
        var y = +m[3]; if (y < 2000 || y > 2100) continue;
        fs.push(new Date(y, +m[2] - 1, +m[1]));
      }
    });
    if (!fs.length) return null;
    fs.sort(function (a, b) { return a - b; });
    // Descarta fechas lejanas (ej. vencimiento de línea de crédito)
    var hoy = new Date(); fs = fs.filter(function (f) { return f <= new Date(hoy.getTime() + 40 * 864e5); });
    return fs.length ? { desde: fs[0], hasta: fs[fs.length - 1] } : null;
  }

  function titular(ls) {
    var nombre = function (x) { return x && /[a-z]{3}/i.test(x) && !/@|\d|:/.test(x) && /\s/.test(x.trim()) ? x.trim() : ''; };
    for (var i = 0; i < Math.min(ls.length, 40); i++) {
      var t = ls[i].t, k = t[0].s.trim();
      var m = k.match(/^(sr\(a\)(\(es\))?|se[nñ]or(\(a\))?|titular|nombre|cliente)\s*\.?\s*:?\s*(.*)$/i);
      if (!m) continue;
      var n = nombre(m[4]) || (t[1] && nombre(t[1].s));
      for (var j = i + 1; !n && j < Math.min(ls.length, i + 4); j++) n = nombre(ls[j].t[0].s);
      if (n) return n;
    }
    return '';
  }

  function fechaDe(txt, R) {
    var m = txt.match(RE_FECHA); if (!m) return null;
    var d = +m[1], mo = +m[2], y = m[3] ? +m[3] : null;
    if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
    if (y != null && y < 100) y += 2000;
    if (y == null) {
      var ref = R ? R.hasta : new Date();
      y = ref.getFullYear();
      var f = new Date(y, mo - 1, d);
      if (f - ref > 20 * 864e5) y--; // diciembre en cartola de enero
    }
    return new Date(y, mo - 1, d, 12, 0, 0);
  }

  /* Convierte las líneas en movimientos {fecha, desc, monto, tipo:'cargo'|'abono'} */
  function parsear(paginas) {
    var ls = lineas(paginas), col = columnas(ls), R = rango(ls), quien = titular(ls), res = [];
    var cab = low(ls.slice(0, 40).map(function (l) { return l.t.map(function (t) { return t.s; }).join(' '); }).join(' '));
    var nt = cab.match(/tarjeta[^*\d]{0,40}[*x•]{3,}\s*(\d{4})/);
    var tarjeta = nt ? '•••• ' + nt[1] : /cuenta vista|cuenta rut|cuentarut/.test(cab) ? 'Cuenta vista' : /cuenta corriente|cta\.? cte/.test(cab) ? 'Cuenta corriente' : /tarjeta de credito|visa|mastercard|cupo/.test(cab) ? 'Tarjeta de crédito' : 'Cuenta corriente';
    var cols = [];
    if (col.cargo != null) cols.push(['cargo', col.cargo]);
    if (col.abono != null) cols.push(['abono', col.abono]);
    if (col.saldo != null) cols.push(['saldo', col.saldo]);
    if (col.monto != null && col.cargo == null) cols.push(['cargo', col.monto]);
    ls.forEach(function (l) {
      var t = l.t.slice(); if (!t.length) return;
      // La fecha va en uno de los primeros trozos (en Excel puede haber una columna antes)
      var k0 = -1, fecha = null, resto = '';
      for (var q = 0; q < Math.min(3, t.length) && k0 < 0; q++) {
        var f0 = t[q].s, m = f0.match(RE_FECHA_INI);
        if (m) { f0 = m[1]; }
        var fq = fechaDe(f0, R);
        if (fq) { k0 = q; fecha = fq; resto = m ? m[2] : ''; }
        else if (q === 0 && col.desc == null) break;
      }
      if (!fecha) return;
      var desc = resto ? [resto] : [], montos = [], cuota = null;
      for (var i = k0 + 1; i < t.length; i++) {
        var s = t[i].s;
        if (col.cuota != null && Math.abs(t[i].x - col.cuota) < 40 && /^\d{1,2}\/\d{1,2}$/.test(s)) { var cq = s.split('/'); if (+cq[1] > 1 && +cq[0] <= +cq[1]) cuota = s; continue; }
        if (RE_MONTO.test(s) && /\d/.test(s)) { montos.push({ v: monto(s), x1: t[i].x1 }); continue; }
        if (montos.length) continue;
        if (col.dIni != null) { if (t[i].x >= col.dIni && t[i].x < col.dFin) desc.push(s); continue; }
        if (i === k0 + 1 && fechaDe(s, R)) continue; // segunda fecha (fecha valor)
        desc.push(s);
      }
      desc = desc.join(' ').replace(/\s+/g, ' ').trim();
      if (!desc || !montos.length) return;
      var cargo = 0, abono = 0;
      if (cols.length) {
        montos.forEach(function (a) {
          // Montos alineados a la derecha: pertenece a la última columna que empieza antes de su borde derecho
          var best = null, bx = -1e9;
          cols.forEach(function (c) { if (c[1] <= a.x1 + 2 && c[1] > bx) { bx = c[1]; best = c[0]; } });
          if (best === 'cargo' && !cargo) cargo = a.v; else if (best === 'abono' && !abono) abono = a.v;
        });
      } else {
        // Sin títulos: el primer monto es el movimiento (el último suele ser el saldo)
        var v = montos[0].v;
        if (v < 0) abono = -v; else if (/abono|deposito|traspaso de|transferencia de|remuneracion|sueldo|devolucion|reverso/.test(low(desc))) abono = v; else cargo = v;
      }
      if (cargo < 0) { abono = -cargo; cargo = 0; }
      if (cargo) res.push({ fecha: fecha, desc: desc, monto: cargo, tipo: 'cargo', cuota: cuota });
      else if (abono) res.push({ fecha: fecha, desc: desc, monto: Math.abs(abono), tipo: 'abono' });
    });
    // Cuotas de compras antiguas: se cuentan en el mes del estado de cuenta
    var ult = res.reduce(function (a, m) { return !m.cuota && m.fecha > a ? m.fecha : a; }, new Date(0));
    res.forEach(function (m) { if (m.cuota && ult > m.fecha) m.fecha = new Date(ult); });
    return { movs: res, titular: quien, rango: R, tarjeta: tarjeta };
  }

  /* ---- Qué cuenta como gasto y cómo se muestra ---- */
  var NO_GASTO = /saldo (inicial|final|anterior)|cargo por pago tc|pago (de )?tarjeta|pago tc\b|pago (de )?(tu )?tarjeta de credito|monto cancelado|pago recibido|abono a tarjeta|ahorro|inversion|fondo(s)? mutuo|deposito a plazo|rescate|amortizacion|corredor(es)? de bolsa|banchile corredores|fintual|racional|acciones|pago (de )?linea|traspaso a linea|total (de )?(cargos|compras|operaciones)/;
  function bonito(s) {
    return s.toLowerCase().replace(/(^|[\s*\-\/(])([a-záéíóúñ])/g, function (_, a, b) { return a + b.toUpperCase(); });
  }
  function limpiar(desc) {
    var d = desc.replace(/^(pago|compra|cargo|pos|compra nacional|compra internacional)\s*(en\s+)?[:\-]?\s*/i, '')
      .replace(/^(dl|merpago|mercadopago|mercado pago|mp|sumup|fudo|tuu|getnet|klap|flow|payu|izettle|zettle)\s*\*\s*/i, '')
      .replace(/^\d{3,5}\s*[|\-]?\s*/, '').replace(/\s+compras$/i, '').replace(/\s*\*+\s*$/, '').replace(/\s+/g, ' ').trim();
    var sin = d.replace(/\s+(santiago|las condes|providencia|vitacura|nunoa|ñuñoa|lo barnechea|pudahuel|maipu|maipú|la florida|la reina|penalolen|peñalolén|macul|recoleta|independencia|quilicura|huechuraba|estacion central|san miguel|vina del mar|viña del mar|valparaiso|concepcion)$/i, '');
    if (sin.length >= 4) d = sin;
    if (/servipag/i.test(d)) d = 'Servipag';
    if (/^(pago\s*)?de cr[eé]ditos?|^cuota cr[eé]dito|^pago cr[eé]dito/i.test(desc.replace(/^pago\s*/i, '')) || /^pago de cr[eé]ditos?/i.test(desc)) return 'Pago de credito';
    return bonito(d || desc);
  }
  function tokens(s) { return low(s).replace(/[^a-z ]/g, ' ').split(/\s+/).filter(function (w) { return w.length > 2; }); }
  function esPropio(nombre, quien) {
    if (!quien) return false;
    var a = tokens(nombre), b = tokens(quien), n = 0;
    a.forEach(function (w) { if (b.indexOf(w) >= 0) n++; });
    return n >= 2;
  }
  /* Devuelve {gastos:[{fecha,comercio,monto}], omitidos:{abonos, tarjeta, propios, otros}} */
  function gastos(P) {
    var out = [], om = { abonos: 0, tarjeta: 0, propios: 0, otros: 0 };
    P.movs.forEach(function (m) {
      var d = low(m.desc);
      if (m.tipo === 'abono') { om.abonos++; return; }
      if (/pago.*tarjeta|pago tc|cargo por pago tc|tarjeta de credito/.test(d)) { om.tarjeta++; return; }
      if (NO_GASTO.test(d)) { om.otros++; return; }
      var tr = m.desc.match(/^(?:traspaso|transferencia|transf\.?)\s*(?:a|para|a terceros)?\s*[:\-]?\s*(.+)$/i);
      if (tr) {
        if (esPropio(tr[1], P.titular)) { om.propios++; return; }
        out.push({ fecha: m.fecha, comercio: 'Transferencia a ' + bonito(tr[1].trim()), monto: m.monto }); return;
      }
      out.push({ fecha: m.fecha, comercio: limpiar(m.desc.replace(/\s*tasa int\.?.*$/i, '')) + (m.cuota ? ' (cuota ' + m.cuota + ')' : ''), monto: m.monto });
    });
    return { gastos: out, omitidos: om };
  }

  /* ---- Lectura del PDF con pdf.js (se carga solo cuando hace falta) ---- */
  var cargando = null;
  function pdfjs() {
    if (root.pdfjsLib) return Promise.resolve(root.pdfjsLib);
    if (cargando) return cargando;
    cargando = new Promise(function (ok, mal) {
      var s = document.createElement('script'); s.src = LIB + 'pdf.min.js';
      s.onload = function () { root.pdfjsLib.GlobalWorkerOptions.workerSrc = LIB + 'pdf.worker.min.js'; ok(root.pdfjsLib); };
      s.onerror = function () { cargando = null; mal(new Error('red')); };
      document.head.appendChild(s);
    });
    return cargando;
  }
  function leer(buf, clave) {
    return pdfjs().then(function (lib) {
      return lib.getDocument({ data: new Uint8Array(buf.slice(0)), password: clave || undefined, isEvalSupported: false }).promise;
    }).then(function (doc) {
      var ps = [];
      for (var i = 1; i <= Math.min(doc.numPages, 60); i++) ps.push(doc.getPage(i).then(function (p) { return p.getTextContent(); }));
      return Promise.all(ps);
    }).then(function (tcs) {
      var paginas = tcs.map(function (tc) { return tc.items.map(function (it) { return { str: it.str, x: it.transform[4], y: it.transform[5], w: it.width }; }); });
      return parsear(paginas);
    }, function (e) {
      if (e && e.name === 'PasswordException') { var er = new Error(e.code === 2 ? 'clave-mala' : 'clave'); throw er; }
      throw e;
    });
  }

  /* ---- Excel / CSV (SheetJS, también se carga solo cuando hace falta) ---- */
  var XLSXJS = LIB + 'xlsx.full.min.js', cargX = null;
  function sheetjs() {
    if (root.XLSX) return Promise.resolve(root.XLSX);
    if (cargX) return cargX;
    cargX = new Promise(function (ok, mal) {
      var s = document.createElement('script'); s.src = XLSXJS;
      s.onload = function () { ok(root.XLSX); }; s.onerror = function () { cargX = null; mal(new Error('red')); };
      document.head.appendChild(s);
    });
    return cargX;
  }
  function dd(n) { return (n < 10 ? '0' : '') + n; }
  /* Cada celda pasa a ser un "trozo" en una grilla, y se usa el mismo lector que en PDF */
  function desdeFilas(hojas) {
    return hojas.map(function (filas) {
      var items = [];
      filas.forEach(function (f, r) {
        (f || []).forEach(function (v, c) {
          if (v == null || v === '') return;
          var s;
          if (v instanceof Date) s = dd(v.getDate()) + '/' + dd(v.getMonth() + 1) + '/' + v.getFullYear();
          else if (typeof v === 'number') s = String(Math.round(v));
          else s = String(v).replace(/\s+/g, ' ').trim();
          items.push({ str: s, x: c * 100, y: 100000 - r * 20, w: 60 });
        });
      });
      return items;
    });
  }
  function leerExcel(buf, X) {
    var wb = X.read(new Uint8Array(buf), { type: 'array', cellDates: true });
    var hojas = wb.SheetNames.map(function (n) { return X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null }); });
    return parsear(desdeFilas(hojas));
  }
  function esPDF(buf) { var b = new Uint8Array(buf.slice(0, 5)); return b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46; }
  /* Lee cualquier archivo: PDF, Excel (.xls/.xlsx) o CSV */
  function leerArchivo(buf, clave) {
    if (esPDF(buf)) return leer(buf, clave);
    return sheetjs().then(function (X) { return leerExcel(buf, X); });
  }

  var api = { parsear: parsear, gastos: gastos, leer: leer, leerArchivo: leerArchivo, leerExcel: leerExcel, limpiar: limpiar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Cartola = api;
})(typeof window !== 'undefined' ? window : globalThis);
