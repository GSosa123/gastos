// Auditor del lector de cartolas (datos ficticios): totales exactos y nada que no sea gasto.
const fs = require('fs'), path = require('path');
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js'), X = require('xlsx');
const C = require('../cartola.js');
const M = path.join(__dirname, 'muestras');
let mal = 0; const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) mal++; };
const suma = xs => xs.reduce((s, m) => s + m.monto, 0);
(async () => {
  const d = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(path.join(M, 'cartola-demo.pdf'))), verbosity: 0 }).promise;
  const pags = [];
  for (let i = 1; i <= d.numPages; i++) { const t = await (await d.getPage(i)).getTextContent(); pags.push(t.items.map(it => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width }))); }
  const P = C.parsear(pags), G = C.gastos(P);
  ok(P.movs.length === 21, 'Cartola: lee los 21 movimientos');
  ok(suma(P.movs.filter(m => m.tipo === 'abono')) === 1450000, 'Cartola: abonos separados de cargos');
  ok(G.gastos.length === 18 && suma(G.gastos) === 938018, 'Cartola: 18 gastos por $938.018');
  ok(!G.gastos.some(g => /pago tc|traspaso de|demo usuario/i.test(g.comercio)), 'Cartola: sin pagos de tarjeta, abonos ni traspasos propios');
  ok(G.gastos.some(g => g.comercio === 'Pago de credito') && G.gastos.some(g => g.comercio === 'Servipag'), 'Cartola: nombres limpios');
  ok(P.tarjeta === 'Cuenta corriente', 'Cartola: detecta cuenta corriente');
  const Q = C.leerExcel(fs.readFileSync(path.join(M, 'tarjeta-demo.xls')), X), H = C.gastos(Q);
  ok(Q.tarjeta === '•••• 1190', 'Excel tarjeta: detecta la tarjeta');
  ok(suma(H.gastos) === 151280, 'Excel tarjeta: total igual al monto facturado');
  ok(H.gastos.some(g => /cuota 02\/06/.test(g.comercio)), 'Excel tarjeta: cuotas marcadas');
  console.log(mal ? mal + ' fallas' : 'Todo bien'); process.exit(mal ? 1 : 0);
})();
