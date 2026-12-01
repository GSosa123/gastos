/* La nave: cada módulo es una sala. Se avanza hacia adentro (portal al final de cada sala, deslizar, o ›) y la cámara vuela por el pasillo. */
(function () {
  var SALAS = ['Mes', 'Movimientos', 'Conectar', 'Ajustes'];
  var VIAJE = 1260, reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
  var s = document.createElement('div'); s.id = 'sala'; s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<div class="mundo"><div class="p piso"></div><div class="p techo"></div><div class="p izq"></div><div class="p der"></div>' +
    '<div class="fondo"></div></div><div class="mundo m2"><div class="puerta" id="pta2"><b></b></div><div class="puerta" id="pta1"><b></b></div></div>' +
    '<div class="estela"></div><div class="neblina"></div><div class="destello"></div>';
  document.body.insertBefore(s, document.body.firstChild);
  var ms = s.querySelectorAll('.mundo'),
    Z = function (v) { ms.forEach(function (x) { x.style.setProperty('--z', v); }); }, T = function (v) { ms.forEach(function (x) { x.style.transition = v; }); }, R = function () { T('none'); Z('0px'); ms[0].offsetWidth; T(''); }, p1 = s.querySelector('#pta1 b'), p2 = s.querySelector('#pta2 b');
  var barra = document.getElementById('barra'), actual = 0, volando = false, interno = false;
  function sig(i) { return (i + 1) % SALAS.length; }
  function rotular(i) { p1.textContent = SALAS[sig(i)]; p2.textContent = SALAS[sig(sig(i))]; }

  // Navegador discreto: ‹  ● ○ ○ ○ Sala  ›
  var nav = document.createElement('nav'); nav.id = 'nave';
  nav.innerHTML = '<button class="nv-a" aria-label="Sala anterior"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg></button>' +
    '<div class="nv-c"><div class="nv-p">' + SALAS.map(function (n, i) { return '<button data-sala="' + i + '" aria-label="' + n + '"></button>'; }).join('') + '</div><span class="nv-n"></span></div>' +
    '<button class="nv-s" aria-label="Avanzar a la siguiente sala"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></button>';
  document.body.appendChild(nav);
  function marcar(i) {
    nav.querySelectorAll('[data-sala]').forEach(function (b, j) { b.classList.toggle('on', j === i); });
    nav.querySelector('.nv-n').textContent = SALAS[i];
    document.querySelectorAll('.portal').forEach(function (pt) { var n = sig(+pt.dataset.de); pt.querySelector('.pt-n').textContent = SALAS[n]; });
  }

  // Portal al final de cada sala
  document.querySelectorAll('.vista').forEach(function (v, i) {
    if (i >= SALAS.length) return;
    var pt = document.createElement('button'); pt.className = 'portal'; pt.dataset.de = i;
    pt.innerHTML = '<div class="pt-marco"><i></i><i></i><i></i></div><div class="pt-t"><small>' + (i === SALAS.length - 1 ? 'Volver al inicio' : 'Siguiente sala') + '</small><span class="pt-n"></span></div><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m9 18 6-6-6-6"/></svg>';
    pt.addEventListener('click', function () { viajar(sig(i), 1); });
    v.appendChild(pt);
  });

  function cambiar(i) { interno = true; var b = barra && barra.querySelectorAll('button')[i]; if (b) b.click(); interno = false; }
  function viajar(i, dir) {
    if (volando || i === actual) return; dir = dir || (i > actual ? 1 : -1);
    if (reduce) { cambiar(i); return; }
    volando = true; rotular(actual); if (dir > 0) p1.textContent = SALAS[i];
    document.body.classList.add('viajando'); s.classList.add('viaje');
    T(''); Z((dir > 0 ? VIAJE : -VIAJE * .5) + 'px');
    setTimeout(function () { cambiar(i); window.scrollTo(0, 0); document.body.classList.remove('viajando'); }, 950);
    setTimeout(function () {
      R();
      rotular(i); s.classList.remove('viaje'); volando = false;
    }, 1180);
  }
  window.viajarSala = viajar;
  nav.querySelector('.nv-s').onclick = function () { viajar(sig(actual), 1); };
  nav.querySelector('.nv-a').onclick = function () { viajar((actual + SALAS.length - 1) % SALAS.length, -1); };
  nav.querySelectorAll('[data-sala]').forEach(function (b) { b.onclick = function () { viajar(+b.dataset.sala); }; });

  // Si la app cambia de sala por su cuenta (p. ej. "Ver todos"), sincroniza
  if (barra) new MutationObserver(function () {
    var on = barra.querySelector('button.on'); if (!on) return;
    var i = [].indexOf.call(barra.children, on); if (i === actual) return;
    var antes = actual; actual = i; marcar(i);
    if (!interno && !volando && !reduce) { s.classList.add('viaje'); Z(VIAJE * .6 + 'px'); setTimeout(function () { R(); s.classList.remove('viaje'); rotular(i); }, 1100); }
  }).observe(barra, { attributes: true, subtree: true, attributeFilter: ['class'] });

  // Deslizar: hacia la izquierda avanza, hacia la derecha vuelve
  var x0, y0, t0, ok;
  document.addEventListener('touchstart', function (e) {
    var t = e.target; ok = !(t.closest && t.closest('.esfera,.g3d,input,textarea,select,.hoja,.velo,#login,.chips,.cart-meses'));
    if (!ok || e.touches.length > 1) { ok = false; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now();
  }, { passive: true });
  document.addEventListener('touchend', function (e) {
    if (!ok) return; var t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
    if (Math.abs(dx) > 70 && Math.abs(dy) < Math.abs(dx) * .5 && Date.now() - t0 < 700) viajar(dx < 0 ? sig(actual) : (actual + SALAS.length - 1) % SALAS.length, dx < 0 ? 1 : -1);
  }, { passive: true });

  rotular(0); marcar(0);
})();
