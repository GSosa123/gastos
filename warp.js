/* Agujero de gusano: túnel que gira, estrías de luz a velocidad de la luz y destello al cruzar. window.warp(ms) */
(function () {
  var cv = document.createElement('canvas'); cv.id = 'warp'; cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cv);
  var cx = cv.getContext('2d'), W, H, D, X0, Y0, corriendo = false;
  function medir() { D = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; cv.width = W * D; cv.height = H * D; X0 = W / 2; Y0 = H * .38; }
  var N = innerWidth < 500 ? 220 : 340, E = [];
  function nueva(e, lejos) { e.a = Math.random() * Math.PI * 2; e.r = 30 + Math.random() * 520; e.z = lejos ? 200 + Math.random() * 1800 : Math.random() * 2000; e.pz = e.z; e.c = Math.random(); return e; }
  for (var i = 0; i < N; i++) E.push(nueva({}, false));
  function vel(t) { // acelera, viaja a la luz, frena suave
    if (t < .42) { var k = t / .42; return k * k * (3 - 2 * k); }
    if (t < .74) return 1;
    var k2 = (t - .74) / .26; return 1 - k2 * k2 * (3 - 2 * k2) * .92;
  }
  window.warp = function (ms) {
    if (corriendo) return; corriendo = true; medir(); ms = ms || 1150;
    E.forEach(function (e) { nueva(e, false); });
    cv.classList.add('on'); var t0 = performance.now(), giro = 0, last = t0;
    (function cuadro(now) {
      var t = Math.min(1, (now - t0) / ms), dt = Math.min(50, now - last) / 16.7; last = now;
      var v = vel(t), alfa = t < .1 ? t / .1 : t > .86 ? (1 - t) / .14 : 1;
      cx.setTransform(D, 0, 0, D, 0, 0);
      cx.globalCompositeOperation = 'source-over';
      cx.fillStyle = 'rgba(3,5,10,' + (.35 + .3 * (1 - v)) + ')'; cx.fillRect(0, 0, W, H); // deja estela
      cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = alfa;
      giro += (.004 + v * .05) * dt;
      // anillos del túnel girando (hexágonos que se estiran)
      for (var k = 0; k < 16; k++) {
        var z = ((k * 140 - (now - t0) * (0.25 + v * 2.6)) % 2240 + 2240) % 2240 + 40, R = 260 * 520 / z;
        if (R > Math.max(W, H) * 1.6) continue;
        var a0 = giro + k * .22, la = Math.min(1, z / 300) * Math.max(0, 1 - z / 2280);
        cx.beginPath();
        for (var s = 0; s <= 6; s++) { var an = a0 + s * Math.PI / 3, px = X0 + Math.cos(an) * R * 1.05, py = Y0 + Math.sin(an) * R * .92; s ? cx.lineTo(px, py) : cx.moveTo(px, py); }
        cx.strokeStyle = 'rgba(77,143,229,' + (.55 * la) + ')'; cx.lineWidth = 1 + 3 * la * v; cx.stroke();
      }
      // estrías de luz (con aberración cromática a toda velocidad)
      var paso = (8 + v * 120) * dt;
      for (var j = 0; j < E.length; j++) {
        var e = E[j]; e.pz = e.z; e.z -= paso;
        if (e.z < 8) { nueva(e, true); continue; }
        var an2 = e.a + giro * .6, k1 = 520 / e.z, k0 = 520 / (e.pz + paso * .8 * v + 2);
        var x1 = X0 + Math.cos(an2) * e.r * k1, y1 = Y0 + Math.sin(an2) * e.r * k1, x0 = X0 + Math.cos(an2) * e.r * k0, y0 = Y0 + Math.sin(an2) * e.r * k0;
        var b = Math.min(1, 1.6 - e.z / 1400), w = .6 + 2.2 * v * (1 - e.z / 2000);
        cx.lineWidth = w;
        if (v > .6) {
          var off = 2.2 * v;
          cx.strokeStyle = 'rgba(255,60,90,' + (.22 * b) + ')'; cx.beginPath(); cx.moveTo(x0 - off, y0); cx.lineTo(x1 - off, y1); cx.stroke();
          cx.strokeStyle = 'rgba(60,200,255,' + (.28 * b) + ')'; cx.beginPath(); cx.moveTo(x0 + off, y0); cx.lineTo(x1 + off, y1); cx.stroke();
        }
        cx.strokeStyle = e.c > .8 ? 'rgba(233,240,255,' + b + ')' : 'rgba(141,184,240,' + (.85 * b) + ')';
        cx.beginPath(); cx.moveTo(x0, y0); cx.lineTo(x1, y1); cx.stroke();
      }
      // núcleo brillante y destello al cruzar la puerta
      var g = cx.createRadialGradient(X0, Y0, 0, X0, Y0, 60 + 220 * v);
      g.addColorStop(0, 'rgba(220,235,255,' + (.55 * v) + ')'); g.addColorStop(.35, 'rgba(77,143,229,' + (.35 * v) + ')'); g.addColorStop(1, 'rgba(77,143,229,0)');
      cx.fillStyle = g; cx.fillRect(0, 0, W, H);
      var f = Math.max(0, 1 - Math.abs(t - .8) / .07);
      if (f > 0) { cx.globalAlpha = 1; cx.fillStyle = 'rgba(210,230,255,' + (.85 * f * f) + ')'; cx.fillRect(0, 0, W, H); }
      cx.globalAlpha = 1;
      if (t < 1) requestAnimationFrame(cuadro);
      else { cv.classList.remove('on'); cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, cv.width, cv.height); corriendo = false; }
    })(t0);
  };
})();
