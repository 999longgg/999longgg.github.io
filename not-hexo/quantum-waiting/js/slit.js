/* =====================================================================
   slit.js —— 双缝干涉（解压向，没有输赢）
   一颗粒子一颗颗打过去，屏幕上慢慢长出干涉条纹；打开「观测者」，
   条纹当场坍缩成两条亮带 —— 最直观的观测效应。
   ===================================================================== */
(function () {
  'use strict';

  var QM = window.QM = window.QM || {};
  QM.games = QM.games || {};

  var W = 400, H = 300;
  var GUN_X = 18, CY = 150;
  var BARRIER_X = 150, BARRIER_W = 10;
  var SCREEN_X = 358, SCREEN_W = 24;
  var L = SCREEN_X - BARRIER_X;
  var SLIT_HALF = 5;

  var cv = null, ctx = null, shell = null;

  var SLITS = [1, 2, 3];
  var GAPS = [22, 34, 48];
  var LAMBDAS = [1.8, 2.6, 3.6];

  var s = {
    running: false,
    raf: null,
    last: 0,
    slitCount: 2,
    gapIdx: 1,
    lambdaIdx: 1,
    observer: false,
    auto: true,
    fireAcc: 0,
    fireEvery: 45,
    fired: 0,
    hits: [],
    bins: [],
    photons: [],
    waves: [],
    trail: [],
    paused: false
  };

  function el(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function slitYs() {
    var d = GAPS[s.gapIdx];
    var n = s.slitCount;
    var out = [];
    for (var i = 0; i < n; i++) out.push(CY + (i - (n - 1) / 2) * d);
    return out;
  }

  function fringeSpacing() {
    return LAMBDAS[s.lambdaIdx] * L / GAPS[s.gapIdx];
  }

  /* ---------- 理论强度分布 ---------- */
  function intensityAt(y) {
    var ys = slitYs();
    var lam = LAMBDAS[s.lambdaIdx];
    var d = GAPS[s.gapIdx];
    var nth = (y - CY) / L;
    if (s.observer) {
      // 被观测：没有干涉项，只剩每条缝投影出来的两条亮带
      var sum = 0;
      for (var i = 0; i < ys.length; i++) {
        var dy = (y - ys[i]) / 3.4;
        sum += Math.exp(-0.5 * dy * dy);
      }
      return sum / ys.length;
    }
    var phi = 2 * Math.PI * d * nth / lam;
    var n = ys.length;
    var amp;
    if (Math.abs(Math.sin(phi / 2)) < 1e-6) amp = 1;
    else amp = Math.sin(n * phi / 2) / (n * Math.sin(phi / 2));
    var I = amp * amp;
    // 单缝包络，让外侧条纹自然变暗
    var u = Math.PI * 7 * nth / lam;
    var env = u === 0 ? 1 : Math.pow(Math.sin(u) / u, 2);
    return clamp(I * env, 0, 1);
  }

  var dist = null, cdf = null, distKey = '';

  function buildDist() {
    var key = s.slitCount + '|' + s.gapIdx + '|' + s.lambdaIdx + '|' + (s.observer ? 1 : 0);
    if (key === distKey) return;
    distKey = key;
    dist = new Float64Array(H);
    cdf = new Float64Array(H);
    var total = 0;
    for (var y = 0; y < H; y++) {
      var v = intensityAt(y);
      v = Math.pow(v, 0.9) + 1e-5;
      dist[y] = v;
      total += v;
      cdf[y] = total;
    }
    for (var i = 0; i < H; i++) cdf[i] /= total;
  }

  function sampleY() {
    buildDist();
    var r = Math.random();
    var lo = 0, hi = H - 1;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (cdf[mid] < r) lo = mid + 1; else hi = mid;
    }
    return lo + Math.random();
  }

  /* ---------- 发射 ---------- */
  function fire(n) {
    if (!s.running) return;
    var ys = slitYs();
    var count = n || 1;
    for (var i = 0; i < count; i++) {
      if (s.photons.length > 80) break;
      var slitY = ys[Math.floor(Math.random() * ys.length)];
      var target = s.observer
        ? slitY + (Math.random() - 0.5) * 7
        : sampleY();
      s.photons.push({
        t: -i * 0.045,
        slitY: slitY,
        y0: CY + (Math.random() - 0.5) * 4,
        target: target,
        born: performance.now()
      });
    }
  }

  function registerHit(y) {
    y = Math.round(clamp(y, 0, H - 1));
    s.fired++;
    s.bins[y] = (s.bins[y] || 0) + 1;
    s.hits.push({ y: y, x: SCREEN_X + 2 + Math.random() * (SCREEN_W - 5) });
    if (s.hits.length > 2600) s.hits.splice(0, 800);

    if (s.waves.length < 24) s.waves.push({ x: BARRIER_X + BARRIER_W, y: y });
    if (s.fired % 3 === 0) {
      var I = intensityAt(y);
      QM.SFX.tick(760 + I * 900);
    }
    el('hudPhotons').textContent = String(s.fired);
  }

  function clearPattern() {
    s.hits = [];
    s.bins = [];
    s.waves = [];
    s.fired = 0;
    el('hudPhotons').textContent = '0';
  }

  function syncControls() {
    var segs = shell.controls.querySelectorAll('.seg');
    segs.forEach(function (seg) {
      var group = seg.getAttribute('data-group');
      var val = group === 'slits' ? SLITS.indexOf(s.slitCount)
        : group === 'gap' ? s.gapIdx
        : group === 'lambda' ? s.lambdaIdx
        : (s.observer ? 1 : 0);
      seg.querySelectorAll('button').forEach(function (b) {
        b.classList.toggle('on', Number(b.getAttribute('data-val')) === val);
      });
    });
    var auto = shell.controls.querySelector('[data-act="auto"]');
    if (auto) auto.textContent = '连发：' + (s.auto ? '开' : '关');
    el('hudState').textContent = s.observer ? '坍缩' : '干涉';
    el('hudStateWrap').classList.toggle('warn', s.observer);
    el('hudSpacing').textContent = Math.round(fringeSpacing()) + 'px';
    el('hudSlits').textContent = String(s.slitCount);
    var board = QM.Shell.board;
    board.classList.toggle('observer-mode', s.observer);
  }

  function label(text, x, y) {
    ctx.font = '9px "SF Mono", Menlo, monospace';
    var w = ctx.measureText(text).width;
    ctx.fillStyle = 'rgba(4,8,15,.82)';
    ctx.fillRect(x - 3, y - 9, w + 6, 12);
    ctx.fillStyle = 'rgba(154,176,206,.85)';
    ctx.fillText(text, x, y);
  }

  /* ---------- 绘制 ---------- */
  function draw(now) {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#060b15';
    ctx.fillRect(0, 0, W, H);

    // 背景点阵
    ctx.fillStyle = 'rgba(93,228,255,.05)';
    for (var gx = 6; gx < W; gx += 16) {
      for (var gy = 6; gy < H; gy += 16) {
        ctx.fillRect(gx, gy, 2, 2);
      }
    }

    // 屏幕上的累积条纹（先画，作为底层光晕）
    // 对相邻行做加权平滑，避免「一颗光子一行」时条纹断成虚线
    var smooth = new Float32Array(H);
    var maxBin = 1;
    for (var y0 = 0; y0 < H; y0++) {
      var acc = 0, wt = 0;
      for (var k = -3; k <= 3; k++) {
        var yy = y0 + k;
        if (yy < 0 || yy >= H) continue;
        var w = 4 - Math.abs(k);
        acc += (s.bins[yy] || 0) * w;
        wt += w;
      }
      smooth[y0] = acc / wt;
      if (smooth[y0] > maxBin) maxBin = smooth[y0];
    }
    ctx.fillStyle = '#04080f';
    ctx.fillRect(SCREEN_X - 2, 0, SCREEN_W + 4, H);
    for (var y = 0; y < H; y++) {
      var c = smooth[y];
      if (c <= 0.001) continue;
      var v = Math.pow(c / maxBin, 0.55);
      var a = 0.06 + v * 0.94;
      ctx.fillStyle = s.observer ? 'rgba(255,110,199,' + a + ')' : 'rgba(93,228,255,' + a + ')';
      ctx.fillRect(SCREEN_X, y, SCREEN_W, 1);
      // 屏幕左侧的辉光，让条纹在小屏上也看得出疏密
      ctx.fillStyle = s.observer ? 'rgba(255,110,199,' + (a * 0.3) + ')' : 'rgba(93,228,255,' + (a * 0.3) + ')';
      ctx.fillRect(SCREEN_X - 16, y, 16, 1);
    }

    // 理论强度曲线（屏幕左侧的参考线）
    ctx.save();
    ctx.strokeStyle = 'rgba(255,209,102,.32)';
    ctx.setLineDash([2, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var yy = 0; yy < H; yy += 2) {
      var px = SCREEN_X - 6 - intensityAt(yy) * 46;
      if (yy === 0) ctx.moveTo(px, yy); else ctx.lineTo(px, yy);
    }
    ctx.stroke();
    ctx.restore();

    // 光轴
    ctx.save();
    ctx.strokeStyle = 'rgba(93,228,255,.12)';
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.moveTo(GUN_X + 8, CY);
    ctx.lineTo(SCREEN_X - 2, CY);
    ctx.stroke();
    ctx.restore();


    // 电子枪
    ctx.fillStyle = '#1b2740';
    ctx.fillRect(GUN_X - 10, CY - 16, 20, 32);
    ctx.fillStyle = '#4a5c75';
    ctx.fillRect(GUN_X - 10, CY - 16, 20, 3);
    ctx.fillStyle = '#5de4ff';
    ctx.fillRect(GUN_X, CY - 4, 8, 8);

    // 双缝挡板
    var ys = slitYs();
    ctx.fillStyle = '#4a5c75';
    var top = 0;
    ys.forEach(function (sy) {
      ctx.fillRect(BARRIER_X, top, BARRIER_W, Math.max(0, sy - SLIT_HALF - top));
      top = sy + SLIT_HALF;
    });
    ctx.fillRect(BARRIER_X, top, BARRIER_W, H - top);
    ctx.fillStyle = 'rgba(93,228,255,.55)';
    ys.forEach(function (sy) { ctx.fillRect(BARRIER_X - 3, sy - 1, 3, 2); });

    // 从缝里扩散出来的波前
    ctx.save();
    s.waves.forEach(function (wv) {
      var age = (now - wv.t) / 520;
      if (age < 0 || age > 1) return;
      ctx.strokeStyle = 'rgba(93,228,255,' + (0.25 * (1 - age)) + ')';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(wv.x, wv.y, 6 + age * 26, -0.6, 0.6);
      ctx.stroke();
    });
    ctx.restore();

    // 飞行中的光子
    s.photons.forEach(function (p) {
      if (p.t < 0) return;
      var x, y;
      if (p.t < 0.55) {
        var k = p.t / 0.55;
        x = GUN_X + (BARRIER_X + BARRIER_W - GUN_X) * k;
        y = p.y0 + (p.slitY - p.y0) * k;
      } else {
        var k2 = clamp((p.t - 0.55) / 0.85, 0, 1);
        x = BARRIER_X + BARRIER_W + (SCREEN_X - BARRIER_X - BARRIER_W) * k2;
        y = p.slitY + (p.target - p.slitY) * k2;
      }
      p.x = x; p.y = y;
      ctx.fillStyle = s.observer ? 'rgba(255,93,108,.35)' : 'rgba(255,110,199,.22)';
      ctx.fillRect(x - 5, y - 1, 5, 2);
      ctx.fillStyle = s.observer ? '#ff5d6c' : '#ff8fd8';
      ctx.fillRect(x - 1, y - 1, 3, 3);
      ctx.fillStyle = '#fff1fa';
      ctx.fillRect(x, y, 1, 1);
    });

    // 单颗粒子的落点（让「一颗颗打上去」看得见）
    s.hits.forEach(function (h) {
      ctx.fillStyle = s.observer ? 'rgba(255,93,108,.55)' : 'rgba(214,250,255,.5)';
      ctx.fillRect(SCREEN_X + 2, Math.round(h.y), SCREEN_W - 6, 1);
    });

    // 屏幕边框
    ctx.strokeStyle = '#26374f';
    ctx.lineWidth = 2;
    ctx.strokeRect(SCREEN_X - 2, 0, SCREEN_W + 4, H);

    // 部件标注（最后画，压在挡板/探测器之上也读得清）
    label('光子枪', GUN_X - 14, CY - 26);
    label('双缝挡板', BARRIER_X + 16, 16);
    label('探测器', SCREEN_X - 60, 16);

    // 观测者提示
    if (s.observer) {
      ctx.fillStyle = 'rgba(255,93,108,.07)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(30,4,10,.9)';
      ctx.fillRect(0, H - 22, W, 22);
      ctx.fillStyle = '#ff8b98';
      ctx.font = '10px "SF Mono", Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('观测者已开启 · 干涉条纹坍缩成两条亮带', W / 2, H - 7);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ff5d6c';
      ctx.fillRect(W / 2 - 116, H - 14, 4, 4);
    }
  }

  function stepPhotons(dt) {
    for (var i = s.photons.length - 1; i >= 0; i--) {
      var p = s.photons[i];
      p.t += dt / 1000;              // 整条路径约 0.9 秒
      if (p.t >= 1.4) {
        registerHit(p.target);
        s.photons.splice(i, 1);
      }
    }
  }

  function loop(ts) {
    if (!s.running) return;
    if (!s.last) s.last = ts;
    var dt = Math.min(ts - s.last, 80);
    s.last = ts;

    if (!s.paused) {
      if (s.auto) {
        s.fireAcc += dt;
        while (s.fireAcc >= s.fireEvery) {
          s.fireAcc -= s.fireEvery;
          fire(1);
        }
      } else if (s.firing) {
        s.fireAcc += dt;
        if (s.fireAcc >= 150) { s.fireAcc = 0; fire(2); }
      }
      stepPhotons(dt);
      s.waves.forEach(function (w) { if (!w.t) w.t = ts; });
      s.waves = s.waves.filter(function (w) { return ts - w.t < 520; });
    }

    draw(ts);
    s.raf = requestAnimationFrame(loop);
  }

  function bindControls(sh) {
    sh.controls.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('button') : null;
      if (!btn) return;
      var act = btn.getAttribute('data-act');
      if (act === 'auto') {
        s.auto = !s.auto;
        QM.SFX.ui();
        syncControls();
        return;
      }
      if (act === 'clear') {
        clearPattern();
        QM.SFX.ui();
        return;
      }
      var seg = btn.parentNode;
      var group = seg.getAttribute('data-group');
      var val = Number(btn.getAttribute('data-val'));
      if (group === 'slits') s.slitCount = SLITS[val];
      else if (group === 'gap') s.gapIdx = val;
      else if (group === 'lambda') s.lambdaIdx = val;
      else if (group === 'observer') {
        s.observer = val === 1;
        QM.toast(s.observer ? '观测者已开启：干涉条纹坍缩成两条亮带' : '观测者已关闭：干涉条纹重新长出来');
      }
      clearPattern();
      distKey = '';
      buildDist();
      syncControls();
      QM.SFX.ui();
    });
  }

  /* ---------- 注册 ---------- */
  QM.games.slit = {
    id: 'slit',
    title: '双缝干涉',
    sub: '解压向 · 没有输赢，看条纹自己长出来',
    size: { w: W, h: H },
    hud: [
      { id: 'hudPhotons', label: '光子', value: '0' },
      { id: 'hudSpacing', label: '条纹间距', value: '17px' },
      { id: 'hudState', label: '状态', value: '干涉', wrap: 'hudStateWrap' },
      { id: 'hudSlits', label: '缝数', value: '2' }
    ],
    controls:
      '<div class="ctl"><b>缝数</b><span class="seg" data-group="slits">' +
        '<button type="button" data-val="0">1</button><button type="button" data-val="1" class="on">2</button><button type="button" data-val="2">3</button></span></div>' +
      '<div class="ctl"><b>缝距</b><span class="seg" data-group="gap">' +
        '<button type="button" data-val="0">窄</button><button type="button" data-val="1" class="on">中</button><button type="button" data-val="2">宽</button></span></div>' +
      '<div class="ctl"><b>波长</b><span class="seg" data-group="lambda">' +
        '<button type="button" data-val="0">短</button><button type="button" data-val="1" class="on">中</button><button type="button" data-val="2">长</button></span></div>' +
      '<div class="ctl"><b>观测者</b><span class="seg" data-group="observer">' +
        '<button type="button" data-val="0" class="on">关</button><button type="button" data-val="1">开</button></span></div>' +
      '<div class="ctl"><button type="button" class="act" data-act="auto">连发：开</button>' +
      '<button type="button" class="act" data-act="clear">清空</button></div>',
    legend:
      '<span><i class="photon"></i>光子（点击画面可连续发射）</span>' +
      '<span><i class="fringe"></i>理论强度曲线</span>' +
      '<span><i class="obs"></i>观测者（条纹坍缩成两条亮带）</span>' +
      '<span><i class="slitbar"></i>带缝挡板</span>',
    keys: '<span><kbd>空格</kbd> 发一束 · <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> 缝数 · <kbd>O</kbd> 观测者 · <kbd>F</kbd> 连发 · <kbd>C</kbd> 清空 · <kbd>Esc</kbd> 退出</span>',
    intro: {
      title: '一颗粒子，两条缝',
      text: '光子一颗颗穿过狭缝，打在右侧屏幕上。别急着点，看条纹自己慢慢长出来。',
      btn: '开始发射',
      hint: '打开「观测者」，看看条纹会怎样'
    },

    open: function (sh) {
      shell = sh;
      cv = document.getElementById('stage');
      ctx = cv.getContext('2d');
      s.running = false;
      s.photons = [];
      s.waves = [];
      clearPattern();
      buildDist();
      syncControls();
      if (!sh.controls._slitBound) { sh.controls._slitBound = true; bindControls(sh); }
    },

    start: function () {
      s.running = true;
      s.paused = false;
      s.last = 0;
      s.fireAcc = 0;
      s.auto = true;
      clearPattern();
      s.photons = [];
      syncControls();
      if (s.raf) cancelAnimationFrame(s.raf);
      s.raf = requestAnimationFrame(loop);
    },

    stop: function () {
      s.running = false;
      if (s.raf) cancelAnimationFrame(s.raf);
      s.raf = null;
    },

    hidden: function () { s.paused = true; },

    key: function (k) {
      if (k === ' ') { fire(3); QM.SFX.ui(); return true; }
      if (k === 'o') {
        s.observer = !s.observer;
        clearPattern();
        distKey = '';
        buildDist();
        syncControls();
        QM.toast(s.observer ? '观测者已开启：条纹坍缩' : '观测者已关闭：条纹重新长出来');
        return true;
      }
      if (k === 'f') { s.auto = !s.auto; syncControls(); return true; }
      if (k === 'c') { clearPattern(); return true; }
      if (k === '1' || k === '2' || k === '3') {
        s.slitCount = Number(k);
        clearPattern();
        distKey = '';
        buildDist();
        syncControls();
        return true;
      }
      return false;
    },

    pointer: function (type) {
      if (type === 'down') { s.firing = true; s.fireAcc = 0; fire(8); }
      if (type === 'up') { s.firing = false; s.fireAcc = 0; }
    },

    state: s
  };
})();
