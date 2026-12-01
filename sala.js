(function () {
  var s = document.createElement('div'); s.id = 'sala'; s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<div class="mundo"><div class="p piso"></div><div class="p techo"></div><div class="p izq"></div><div class="p der"></div><div class="fondo"></div></div><div class="neblina"></div><div class="destello"></div>';
  document.body.insertBefore(s, document.body.firstChild);
  var m = s.firstChild, actual = -1;
  function avanzar(i) {
    if (i === actual) return; var primera = actual < 0; actual = i; if (primera) return;
    m.style.setProperty('--z', '720px'); s.classList.add('viaje');
    clearTimeout(s.__t); s.__t = setTimeout(function () {
      s.classList.remove('viaje'); m.style.transition = 'none'; m.style.setProperty('--z', '0px'); m.offsetWidth; m.style.transition = '';
    }, 1100);
  }
  new MutationObserver(function () {
    var on = document.querySelector('#barra button.on'); if (!on) return;
    avanzar([].indexOf.call(on.parentNode.children, on));
  }).observe(document.getElementById('barra'), { attributes: true, subtree: true, attributeFilter: ['class'] });
})();
