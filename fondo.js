/* Fondo vivo: onda de partículas y gráficos difuminados que "respiran" suave (estilo panel financiero).
   Dibujado en código, a baja resolución y máx. 30 cuadros/s. Se pausa fuera de pantalla y queda quieto con "reducir movimiento". */
(function () {
  var cv = document.getElementById('fondoVivo'); if (!cv || !cv.getContext) return;
  var cx = cv.getContext('2d'), root = document.documentElement;
  var mqQ = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  var PAL = {
    azul:   { o: [77, 143, 229], s: [153, 196, 252], c: [43, 84, 138], k: 1 },
    ambar:  { o: [233, 185, 73], s: [255, 222, 150], c: [140, 104, 40], k: 1 }
  };
  function modo() { try { var m = localStorage.getItem('gastos_fondo') || 'azul'; return m === 'dorado' ? 'azul' : m; } catch (e) { return 'azul'; } }
  var W = 0, H = 0, ES = 1, strip = null, raf = 0, t0 = 0, last = 0, corre = false;
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(3) + ')'; }

  /* Franja de velas + línea de precio, pre-dibujada a baja resolución (se ve difuminada al escalar). */
  function hacerStrip(p) {
    var sw = 900, sh = 160, q = document.createElement('canvas'); q.width = sw; q.height = sh;
    var g = q.getContext('2d'), v = 90, i, seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    var pts = [];
    for (i = 0; i < 90; i++) {
      var o = v, c = v + (rnd() - 0.47) * 14; if (i > 80) c += ((pts[0] ? pts[0].o : 90) - c) * 0.25; /* empalma con el inicio */
      var hi = Math.max(o, c) + rnd() * 8, lo = Math.min(o, c) - rnd() * 8;
      pts.push({ o: o, c: c, hi: hi, lo: lo }); v = Math.max(30, Math.min(140, c));
    }
    var step = sw / pts.length;
    g.lineCap = 'round';
    for (i = 0; i < pts.length; i++) {
      var x = i * step + step / 2, d = pts[i];
      g.strokeStyle = rgba(p.o, 0.55); g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, sh - d.hi); g.lineTo(x, sh - d.lo); g.stroke();
      g.fillStyle = rgba(d.c >= d.o ? p.s : p.c, d.c >= d.o ? 0.55 : 0.75);
      var y1 = sh - Math.max(d.o, d.c), hh = Math.max(2, Math.abs(d.c - d.o));
      g.fillRect(x - step * 0.3, y1, step * 0.6, hh);
    }
    g.strokeStyle = rgba(p.s, 0.7); g.lineWidth = 1.5; g.beginPath();
    for (i = 0; i < pts.length; i++) { var xx = i * step + step / 2, yy = sh - (pts[i].c + 18); if (i) g.lineTo(xx, yy); else g.moveTo(xx, yy); }
    g.stroke();
    return q;
  }

  function medir() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    ES = dpr > 1 ? 0.75 : 1; /* resolución reducida: más suave y liviano */
    W = Math.round(window.innerWidth * ES); H = Math.round(window.innerHeight * ES);
    cv.width = W; cv.height = H;
  }

  /* Dedo = "planeta": la malla se hunde y se curva hacia él (pozo de gravedad) y vuelve suave al soltar */
  var dedo = { x: 0, y: 0, tx: 0, ty: 0, g: 0, on: false, t: 0 };
  function pozo(x, y) {
    if (dedo.g < 0.01) return null;
    var dx = dedo.x - x, dy = dedo.y - y, Rr = Math.min(W, H) * 0.38, d2 = dx * dx + dy * dy;
    var k = dedo.g * Math.exp(-d2 / (Rr * Rr));
    if (k < 0.003) return null;
    return [dx * 0.46 * k, dy * 0.46 * k + Rr * 0.33 * k, k];
  }
  function cuadro(t) {
    dedo.x += (dedo.tx - dedo.x) * 0.25; dedo.y += (dedo.ty - dedo.y) * 0.25;
    var vivo = dedo.on || (performance.now() - dedo.t < 900);
    dedo.g += ((vivo ? 1 : 0) - dedo.g) * (vivo ? 0.12 : 0.05);
    var p = PAL[modo()] || PAL.azul, claro = root.getAttribute('data-tema') === 'claro';
    var A = claro ? 0.55 : 1;                 /* en modo día, más tenue */
    cx.clearRect(0, 0, W, H);
    cx.globalCompositeOperation = claro ? 'source-over' : 'lighter';
    var s = t / 1000;
    /* "Respiración" tipo Siri: amplitud que pulsa suave y nunca se detiene */
    var resp = 0.72 + 0.18 * Math.sin(s * 1.15) + 0.10 * Math.sin(s * 2.7 + 1.3);

    /* 1) Velas lejanas, difuminadas, deslizándose lento */
    if (strip) {
      var sh = H * 0.22, sw = sh * (strip.width / strip.height), off = (s * 6 * ES) % sw, y0 = H * 0.16;
      cx.globalAlpha = 0.22 * A;
      for (var x = -off; x < W; x += sw) cx.drawImage(strip, x, y0, sw, sh);
      cx.globalAlpha = 0.08 * A;
      for (x = -((s * 11 * ES) % (sw * 1.6)); x < W; x += sw * 1.6) cx.drawImage(strip, x, y0 + sh * 0.25, sw * 1.6, sh * 1.3);
      cx.globalAlpha = 1;
    }

    /* 2) Superficie de partículas en perspectiva real (suelo ondulado que se pierde en el horizonte) */
    var horiz = H * 0.40, f = Math.max(W, H * 0.6) * 0.75, cxm = W / 2, camH = 1.35, DX = 0.12;
    var cimas = [], filas = [], malla = true;
    for (var z = 14; z >= 0.9; z -= (z > 4 ? 0.26 : 0.16)) {
      var lejos = (z - 0.9) / 13.1, near = 1 - lejos, brillo = 0.35 + 0.65 * Math.exp(-Math.pow((z - 5.5) / 4.5, 2));
      var xmax = (W / 2) * z / f + DX, i0 = Math.floor(-xmax / DX), i1 = Math.ceil(xmax / DX);
      var sz = Math.max(0.9, 3.2 / z) * ES;
      var fila = malla ? { c0: i0, z: z, x: [], y: [], k: [] } : null; if (fila) filas.push(fila);
      for (var c = i0; c <= i1; c++) {
        var xw = c * DX;
        var yv = Math.sin(xw * 0.5 + s * 0.7 + z * 0.22) * 0.34 + Math.sin(xw * 0.19 - s * 0.45 + z * 0.31) * 0.46 + Math.cos(xw * 0.9 + z * 0.15 + s * 1.2) * 0.07;
        yv *= resp;
        var px = cxm + xw * f / z, py = horiz + (camH - yv) * f / z;
        var w = pozo(px, py); if (w) { px += w[0]; py += w[1]; }
        if (fila) { fila.x.push(px); fila.y.push(py); fila.k.push(w ? w[2] : 0); }
        if (py > H + 4) continue;
        var lum = Math.max(0, Math.min(1, (yv + 0.7) / 1.5 + (w ? w[2] * 0.85 : 0)));
        var a = (0.10 + 0.55 * brillo) * (0.25 + 0.75 * lum) * A;
        cx.fillStyle = rgba(lum > 0.74 ? p.s : p.o, Math.min(0.75, a));
        cx.fillRect(px - sz / 2, py - sz / 2, sz, sz);
        if (lum > 0.85 && ((c * 7 + Math.round(z * 10) * 3) % 23 === 0) && z > 3) cimas.push([px, py, z, c + z]);
      }
    }

    /* 2b) La red: líneas de la malla que aparecen y se curvan alrededor del dedo (tela del espacio) */
    if (filas.length) {
      var cubos = [[], [], [], [], [], []], f2, j, kk;
      function seg(x1, y1, k1, x2, y2, k2) {
        kk = Math.min(k1, k2); if (x1 !== x1 || x2 !== x2) return;
        cubos[Math.min(5, 1 + Math.floor(kk * 5))].push(x1, y1, x2, y2);
      }
      /* Solo filas y columnas separadas al menos ~5 px en pantalla: red limpia, sin manchas a lo lejos */
      var sel = [], lastY = -1e9, gap = 5 * ES;
      for (var fi = filas.length - 1; fi >= 0; fi--) {       /* de cerca a lejos */
        var Fz = filas[fi], by = horiz + camH * f / Fz.z;
        if (lastY - by >= gap || lastY === -1e9) {
          var st = 1, pxs = DX * f / Fz.z; while (pxs * st < gap) st *= 2;
          Fz.st = st; sel.push(Fz); lastY = by;
        }
      }
      for (var si = 0; si < sel.length; si++) {
        var F = sel[si], st0 = F.st, prev = -1;
        for (j = 0; j < F.x.length; j++) {
          if ((j + F.c0) % st0 !== 0) continue;
          if (prev >= 0) seg(F.x[prev], F.y[prev], F.k[prev], F.x[j], F.y[j], F.k[j]);
          prev = j;
        }
        if (si + 1 < sel.length) {
          f2 = sel[si + 1]; var stc = f2.st;
          for (j = 0; j < f2.x.length; j++) {
            var cc = j + f2.c0; if (cc % stc !== 0) continue;
            var jj = cc - F.c0; if (jj >= 0 && jj < F.x.length) seg(F.x[jj], F.y[jj], F.k[jj], f2.x[j], f2.y[j], f2.k[j]);
          }
        }
      }
      for (var cb = 1; cb < 6; cb++) {
        cx.lineWidth = (cb > 2 ? 1.1 : 0.7) * ES;
        var L = cubos[cb]; if (!L.length) continue;
        cx.beginPath();
        for (j = 0; j < L.length; j += 4) { cx.moveTo(L[j], L[j + 1]); cx.lineTo(L[j + 2], L[j + 3]); }
        cx.strokeStyle = rgba(cb > 3 ? p.s : p.o, (cb === 1 ? 0.16 : (0.08 + cb * 0.08) * dedo.g + 0.16) * A);
        cx.stroke();
      }
    }

    /* 3) Líneas de onda brillantes que vibran (la "voz"), sobre el horizonte */
    for (var k = 0; k < 3; k++) {
      cx.beginPath();
      var amp = H * (0.03 + k * 0.012) * resp, fase = s * (0.9 + k * 0.35) + k * 2.1, base = horiz + H * (0.07 + k * 0.035);
      for (var xx = 0; xx <= W; xx += 5 * ES) {
        var nx = xx / W, env = 0.35 + 0.65 * Math.sin(Math.PI * nx);
        var yy = base - (Math.sin(nx * 5 + fase) * 0.6 + Math.sin(nx * 11 - fase * 1.4) * 0.25) * amp * env;
        var wl = pozo(xx, yy), lx = xx; if (wl) { lx += wl[0]; yy += wl[1]; }
        if (xx) cx.lineTo(lx, yy); else cx.moveTo(lx, yy);
      }
      cx.strokeStyle = rgba(k === 0 ? p.s : p.o, (k === 0 ? 0.30 : 0.15) * A);
      cx.lineWidth = (k === 0 ? 1.5 : 1) * ES;
      cx.stroke();
    }

    /* 4) Barras de luz finas que nacen de las cimas de la onda y laten */
    for (var b = 0; b < cimas.length && b < 18; b++) {
      var q = cimas[b], ph = 0.5 + 0.5 * Math.sin(s * 1.3 + q[3]);
      var bh = (H * 0.5 / q[2]) * (0.4 + 0.6 * ph);
      var gr = cx.createLinearGradient(0, q[1] - bh, 0, q[1]);
      gr.addColorStop(0, rgba(p.s, 0)); gr.addColorStop(1, rgba(p.s, 0.35 * A * ph));
      cx.fillStyle = gr; cx.fillRect(q[0], q[1] - bh, 1.2 * ES, bh);
    }
    /* Halo del "planeta": anillo dorado tenue con centro oscuro, como luz curvada */
    if (dedo.g > 0.02) {
      var hr = Math.min(W, H) * 0.11, hg = cx.createRadialGradient(dedo.x, dedo.y, hr * 0.35, dedo.x, dedo.y, hr * 1.6);
      hg.addColorStop(0, rgba(p.s, 0)); hg.addColorStop(0.45, rgba(p.s, 0.07 * dedo.g * A)); hg.addColorStop(1, rgba(p.o, 0));
      cx.fillStyle = hg; cx.beginPath(); cx.arc(dedo.x, dedo.y, hr * 1.6, 0, 6.2832); cx.fill();
    }
    cx.globalCompositeOperation = 'source-over';
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (now - last < 33) return;  /* ~30 cuadros/s */
    last = now; cuadro(now - t0);
  }
  function quieto() { return window.LITE || (mqQ && mqQ.matches); }
  window.addEventListener('gastos-lite', arrancar);
  function arrancar() {
    cancelAnimationFrame(raf); raf = 0; corre = false;
    var m = modo(); cv.style.display = m === 'apagado' ? 'none' : '';
    if (m === 'apagado') return;
    strip = null;
    if (quieto() || document.visibilityState === 'hidden') { cuadro(4000); return; }
    corre = true; raf = requestAnimationFrame(loop);
  }
  window.ponerFondo = function (m) {
    try { localStorage.setItem('gastos_fondo', m); } catch (e) {}
    var bs = document.querySelectorAll('[data-fondo]');
    for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('on', bs[i].getAttribute('data-fondo') === m);
    arrancar();
  };
  window.fondoModo = modo;
  /* Escucha pasiva: nunca bloquea el scroll ni los toques */
  function mover(x, y) { dedo.tx = x * ES; dedo.ty = y * ES; dedo.t = performance.now(); if (dedo.g < 0.02) { dedo.x = dedo.tx; dedo.y = dedo.ty; } }
  var op = { passive: true };
  window.addEventListener('pointerdown', function (e) { dedo.on = true; mover(e.clientX, e.clientY); }, op);
  window.addEventListener('pointermove', function (e) { if (dedo.on || e.pointerType === 'mouse') mover(e.clientX, e.clientY); }, op);
  window.addEventListener('touchmove', function (e) { var q = e.touches && e.touches[0]; if (q) { dedo.on = true; mover(q.clientX, q.clientY); } }, op);
  function soltar() { dedo.on = false; dedo.t = performance.now(); }
  window.addEventListener('pointerup', soltar, op); window.addEventListener('pointercancel', soltar, op);
  window.addEventListener('touchend', soltar, op); window.addEventListener('touchcancel', soltar, op);
  document.addEventListener('click', function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest('[data-fondo]') : null;
    if (b) ponerFondo(b.getAttribute('data-fondo'));
  });
  var rt = 0;
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { medir(); arrancar(); }, 150); });
  document.addEventListener('visibilitychange', arrancar);
  if (mqQ) { if (mqQ.addEventListener) mqQ.addEventListener('change', arrancar); else if (mqQ.addListener) mqQ.addListener(arrancar); }
  if (window.MutationObserver) new MutationObserver(function () { if (!corre) arrancar(); }).observe(root, { attributes: true, attributeFilter: ['data-tema'] });
  t0 = performance.now(); medir(); arrancar();
})();
