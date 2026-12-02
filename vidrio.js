/* Vidrio 3D: tarjetas que flotan al entrar, héroe que se inclina con el dedo, brillo que sigue el toque, montos que cuentan */
(function () {
  var reduce = matchMedia('(prefers-reduced-motion:reduce)').matches || window.LITE;
  function prep(c) {
    if (c.__v) return; c.__v = 1;
    var b = document.createElement('i'); b.className = 'brillo'; c.insertBefore(b, c.firstChild);
    if (!reduce && 'IntersectionObserver' in window) { c.classList.add('v3'); io.observe(c); }
  }
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { threshold: .08 }) : null;
  function todo() { document.querySelectorAll('.card').forEach(prep); }
  todo(); new MutationObserver(todo).observe(document.body, { childList: true, subtree: true });

  // brillo que sigue el dedo en cualquier tarjeta
  document.addEventListener('pointermove', function (e) {
    var c = e.target.closest && e.target.closest('.card'); if (!c) return;
    var r = c.getBoundingClientRect(); c.style.setProperty('--bx', ((e.clientX - r.left) / r.width * 100 - 28) + '%');
  }, { passive: true });

  // inclinación del héroe
  var h = document.getElementById('hero'); if (!h || reduce) return;
  var tx = 0, ty = 0, cx = 0, cy = 0, t0 = performance.now(), toc = 0;
  function mover(x, y) { var r = h.getBoundingClientRect(); tx = ((y - r.top) / r.height - .5) * -7; ty = ((x - r.left) / r.width - .5) * 9; toc = performance.now(); }
  h.addEventListener('pointermove', function (e) { mover(e.clientX, e.clientY); }, { passive: true });
  h.addEventListener('touchmove', function (e) { var t = e.touches[0]; mover(t.clientX, t.clientY); }, { passive: true });
  ['pointerleave', 'touchend'].forEach(function (ev) { h.addEventListener(ev, function () { tx = ty = 0; }); });
  (function loop(t) {
    var idle = t - toc > 1500;
    var ix = idle ? 0 : tx, iy = idle ? 0 : ty;
    cx += (ix - cx) * .1; cy += (iy - cy) * .1; if (Math.abs(cx) < .02 && Math.abs(cy) < .02) cx = cy = 0;
    if (cx || cy || h.__t) { h.style.setProperty('--rx', cx.toFixed(2) + 'deg'); h.style.setProperty('--ry', cy.toFixed(2) + 'deg'); h.__t = cx || cy; }
    requestAnimationFrame(loop);
  })(t0);

  // monto principal: cuenta hacia arriba la primera vez
  var g = document.getElementById('hGasto'), hecho = 0;
  if (g) new MutationObserver(function () {
    if (hecho || g.__a) return; var txt = g.textContent, n = +txt.replace(/[^\d]/g, ''); if (!n) return;
    hecho = 1; g.__a = 1; var neg = txt.indexOf('-') === 0, s = performance.now(), D = 1100;
    var f = new Intl.NumberFormat('es-CL');
    (function paso(t) {
      var k = Math.min(1, (t - s) / D), e = 1 - Math.pow(1 - k, 4);
      g.innerHTML = (neg ? '-' : '') + '<span class="cur">$</span>' + f.format(Math.round(n * e));
      if (k < 1) requestAnimationFrame(paso); else g.__a = 0;
    })(s);
  }).observe(g, { childList: true, characterData: true, subtree: true });
})();
