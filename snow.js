// Снег на поверхностях: нарастает и стирается курсором (след сохраняется).
// Снег рисуется на скрытом холсте, стирание — в маске, поэтому след не «зарастает» обратно.
(function () {
  'use strict';

  var SELECTOR = '.btn, .card, .dl-card, .auth-card, .tabs, .nav .wrap';
  var GROW_MS = 16000;
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var layers = [];

  function noise(seed) {
    var x = Math.sin(seed * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  }

  // Рисуем сам снег: неровная кромка, сугробы, капли и мягкий низ
  function paintSnow(ctx, W, H, seed) {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.97)';

    // Неровная нижняя кромка: сумма нескольких волн разной частоты
    function edge(x) {
      var t = x / W;
      return H * (0.44
        + 0.20 * Math.sin(t * 9.1 + seed)
        + 0.14 * Math.sin(t * 23.7 + seed * 2.3)
        + 0.09 * Math.sin(t * 57.3 + seed * 4.1)
        + 0.05 * Math.sin(t * 133.7 + seed * 1.7));
    }

    ctx.beginPath();
    ctx.moveTo(0, 0);
    var step = Math.max(1, W / 320);
    for (var x = 0; x <= W; x += step) ctx.lineTo(x, Math.max(2, edge(x)));
    ctx.lineTo(W, 0);
    ctx.closePath();
    ctx.fill();

    // Сугробы-бугры разного размера
    var count = Math.max(4, Math.round(W / (H * 2.6)));
    for (var i = 0; i < count; i++) {
      var cx = (i + 0.5) * (W / count) + (noise(i + seed) - 0.5) * (W / count) * 0.9;
      var r = H * (0.28 + noise(i * 2.7 + seed) * 0.42);
      ctx.beginPath();
      ctx.arc(cx, edge(cx) * 0.55, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Редкие капли, свисающие с кромки
    var drops = Math.max(2, Math.round(W / (H * 9)));
    for (var k = 0; k < drops; k++) {
      var dx = noise(k * 5.3 + seed) * W;
      var dh = H * (0.55 + noise(k * 1.9 + seed) * 0.35);
      ctx.beginPath();
      ctx.ellipse(dx, edge(dx) * 0.6, Math.max(2, H * 0.16), dh, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Мягкий низ, чтобы край не выглядел обрезанным
    var g = ctx.createLinearGradient(0, H * 0.55, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.9)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = g;
    ctx.fillRect(0, H * 0.55, W, H * 0.45);
    ctx.globalCompositeOperation = 'source-over';
  }

  function draw(L) {
    var v = L.view;
    v.setTransform(1, 0, 0, 1, 0, 0);
    v.clearRect(0, 0, L.W, L.H);
    var hh = Math.max(1, Math.round(L.H * L.p));
    v.drawImage(L.snow, 0, 0, L.W, hh, 0, 0, L.W, hh);
    v.globalCompositeOperation = 'destination-in';
    v.drawImage(L.mask, 0, 0, L.W, hh, 0, 0, L.W, hh);
    v.globalCompositeOperation = 'source-over';
  }

  function erase(L, x, y, r) {
    var m = L.mctx;
    m.globalCompositeOperation = 'destination-out';
    m.beginPath();
    m.arc(x, y, r, 0, Math.PI * 2);
    m.fill();
    m.globalCompositeOperation = 'source-over';
  }

  function wipeAt(L, e) {
    var r = L.el.getBoundingClientRect();
    var ly = e.clientY - r.top;
    if (ly < -2 || ly > L.h + 8) { L.last = null; return; }
    var bx = (e.clientX - r.left) * dpr;
    var by = ly * dpr;
    var rad = Math.max(7, L.h * 0.8) * dpr;

    if (L.last) {
      var dx = bx - L.last.x;
      var dy = by - L.last.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var steps = Math.min(28, Math.ceil(dist / (rad * 0.35)));
      for (var i = 1; i <= steps; i++) erase(L, L.last.x + (dx * i) / steps, L.last.y + (dy * i) / steps, rad);
    } else {
      erase(L, bx, by, rad);
    }
    L.last = { x: bx, y: by };
    draw(L);
  }

  function create(el) {
    var w = el.clientWidth;
    if (w < 60) return null;
    var h = el.classList.contains('btn') ? 10 : el.classList.contains('tabs') ? 9 : el.classList.contains('wrap') ? 10 : 13;

    var cv = document.createElement('canvas');
    cv.className = 'snow-layer';
    cv.style.height = h + 'px';
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    el.appendChild(cv);

    var snow = document.createElement('canvas');
    snow.width = cv.width;
    snow.height = cv.height;
    paintSnow(snow.getContext('2d'), cv.width, cv.height, Math.random() * 100);

    var mask = document.createElement('canvas');
    mask.width = cv.width;
    mask.height = cv.height;
    var mctx = mask.getContext('2d');
    mctx.fillStyle = '#fff';
    mctx.fillRect(0, 0, mask.width, mask.height);

    var L = {
      el: el, cv: cv, view: cv.getContext('2d'), snow: snow, mask: mask, mctx: mctx,
      W: cv.width, H: cv.height, h: h, p: reduce ? 1 : 0,
      t0: performance.now() + Math.random() * 2200, done: reduce, last: null,
    };

    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';

    el.addEventListener('pointerdown', function (e) { wipeAt(L, e); });
    el.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return; // на телефоне не мешаем прокрутке
      wipeAt(L, e);
    });
    el.addEventListener('pointerleave', function () { L.last = null; });

    draw(L);
    return L;
  }

  function init() {
    var nodes = document.querySelectorAll(SELECTOR);
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].querySelector(':scope > .snow-layer')) continue;
      if (!nodes[i].offsetWidth) continue;
      var L = create(nodes[i]);
      if (L) layers.push(L);
    }
    ensureTimer();
  }

  // Нарастание ведём таймером, а не rAF: так снег появляется даже в фоновой вкладке
  var timer = null;
  function ensureTimer() {
    if (timer || reduce) return;
    timer = setInterval(tick, 70);
  }

  function tick() {
    var now = performance.now();
    var active = false;
    for (var i = 0; i < layers.length; i++) {
      var L = layers[i];
      if (L.done) continue;
      if (now < L.t0) { active = true; continue; }
      L.p = Math.min(1, (now - L.t0) / GROW_MS);
      draw(L);
      if (L.p >= 1) L.done = true; else active = true;
    }
    if (!active) { clearInterval(timer); timer = null; }
  }

  function rebuild() {
    for (var i = 0; i < layers.length; i++) {
      if (layers[i].cv.parentNode) layers[i].cv.parentNode.removeChild(layers[i].cv);
    }
    layers = [];
    init();
  }

  var rt;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(rebuild, 250);
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
