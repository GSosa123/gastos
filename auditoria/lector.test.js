// Auditor del lector de correos: lo que no es compra NUNCA debe contarse como gasto.
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..');
function sacar(txt) {
  const i = txt.indexOf('function leerTexto('); let n = 0, j = txt.indexOf('{', i);
  for (let k = j; k < txt.length; k++) { if (txt[k] === '{') n++; if (txt[k] === '}' && --n === 0) return txt.slice(i, k + 1); }
}
const gs = sacar(fs.readFileSync(path.join(raiz, 'correo.gs'), 'utf8'));
const ts = sacar(fs.readFileSync(path.join(raiz, 'supabase/functions/gmail/index.ts'), 'utf8')).replace(/: any/g, '');
let mal = 0; const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) mal++; };
ok(gs === ts, 'correo.gs y la función de Google leen igual');
const leer = new Function(gs + '; return leerTexto;')();
const casos = [
  ['Compra con tarjeta de crédito', 'Te informamos que se ha realizado una compra por $12.990 en LIDER EXPRESS el 28/11/2026 con tu tarjeta terminada en 1234', '12.990'],
  ['Cargo en tu cuenta', 'Se realizó un cargo por $5.500 en UBER TRIP el día 27/11', '5.500'],
  ['Aviso de transacción', 'Transacción aprobada. Monto: $8.400 Comercio: FARMACIA fecha 26/11', '8.400'],
  ['Pago de tarjeta recibido', 'Hemos recibido el pago de tu tarjeta por $850.000. Cupo disponible $1.200.000', null],
  ['Transferencia realizada', 'Transferiste $300.000 a Juan. Saldo disponible $2.000.000', null],
  ['Aviso de uso', 'Tu cupo disponible es $3.500.000 al 28/11', null],
  ['Comprobante de pago', 'Pago de tu tarjeta de crédito por $1.500.000 realizado con éxito', null],
  ['Abono recibido', 'Recibiste un abono por $2.000.000', null],
  ['🎁 $30mil de regalo en tu primera compra', 'Abre tu CMR y te devolvemos para tu primera compra en Falabella. Participan quienes realicen una unica compra por un monto igual o superior a $30.000 en Falabella', null],
  ['Compra', 'Compra por $30.000', null],
  ['Estado de cuenta', 'Tu estado de cuenta: monto facturado $640.000', null],
];
for (const [a, c, esp] of casos) {
  const d = leer(a, c);
  ok((d ? d.monto : null) === esp, `"${a}" → ${d ? '$' + d.monto : 'ignorado'}`);
}
if (mal) { console.error(mal + ' fallas en el lector'); process.exit(1); }
