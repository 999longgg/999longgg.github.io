/* =====================================================================
   core.js —— 等待卡片 + 游戏弹层外壳 + 通用工具
   三个小游戏分别注册到 QM.games，由这里统一挂载、切换、键盘路由。
   ===================================================================== */
(function () {
  'use strict';

  var QM = window.QM = window.QM || {};
  QM.games = QM.games || {};

  var $ = QM.$ = function (id) { return document.getElementById(id); };
  QM.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  QM.rnd = function (n) { return Math.floor(Math.random() * n); };
  QM.el = $;

  /* ===================== 音效 ===================== */
  var SFX = QM.SFX = (function () {
    var ctx = null;
    var muted = false;
    function ac() {
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
      }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }
    function beep(freq, dur, type, gain) {
      if (muted) return;
      var c = ac(); if (!c) return;
      var o = c.createOscillator();
      var g = c.createGain();
      o.type = type || 'square';
      o.frequency.value = freq;
      g.gain.value = gain == null ? 0.05 : gain;
      o.connect(g); g.connect(c.destination);
      var t = c.currentTime;
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.start(t); o.stop(t + dur);
    }
    return {
      eat: function () { beep(660, 0.06); },
      entangle: function () { beep(880, 0.07); setTimeout(function () { beep(1180, 0.08); }, 55); },
      tunnel: function () { beep(1046, 0.05); setTimeout(function () { beep(1568, 0.09); }, 50); },
      dead: function () { beep(220, 0.18, 'sawtooth', 0.06); setTimeout(function () { beep(120, 0.28, 'sawtooth', 0.06); }, 120); },
      ui: function () { beep(520, 0.04, 'square', 0.03); },
      tick: function (pitch) { beep(pitch || 1180, 0.028, 'square', 0.018); },
      hit: function () { beep(320, 0.05, 'triangle', 0.045); },
      kill: function () { beep(760, 0.05, 'square', 0.035); setTimeout(function () { beep(1020, 0.05, 'square', 0.03); }, 40); },
      wave: function () { beep(392, 0.12, 'triangle', 0.04); },
      hurt: function () { beep(180, 0.14, 'sawtooth', 0.06); },
      win: function () { [523, 659, 784, 1046].forEach(function (f, i) { setTimeout(function () { beep(f, 0.12, 'square', 0.045); }, i * 110); }); },
      upgrade: function () { [659, 880, 1174].forEach(function (f, i) { setTimeout(function () { beep(f, 0.09, 'square', 0.04); }, i * 70); }); },
      toggle: function () { muted = !muted; return muted; },
      isMuted: function () { return muted; }
    };
  })();

  QM.toast = function (msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  };

  /* ===================== 像素图标（8×8 网格） ===================== */
  function drawIcon(canvas, type) {
    var c = canvas.getContext('2d');
    var n = 8, cell = canvas.width / n;
    c.clearRect(0, 0, canvas.width, canvas.height);
    function P(cx, cy, color, inset) {
      var i = inset == null ? 0 : inset;
      c.fillStyle = color;
      c.fillRect(cx * cell + i, cy * cell + i, cell - i * 2, cell - i * 2);
    }
    if (type === 'snake') {
      P(1, 1, '#4a5c75', 1); P(2, 1, '#4a5c75', 1);
      P(1, 4, '#1d6f88'); P(2, 4, '#2796b3'); P(3, 4, '#33c9e8');
      P(3, 3, '#5de4ff'); P(4, 3, '#8df0ff'); P(5, 3, '#d8fbff');
      c.fillStyle = '#06121a';
      c.fillRect(5 * cell + cell - 3, 3 * cell + 1, 2, 2);
      c.fillRect(5 * cell + cell - 3, 3 * cell + cell - 3, 2, 2);
      P(6, 6, '#5de4ff', 1);
      c.fillStyle = '#e6fdff';
      c.fillRect(6 * cell + 2, 6 * cell + 2, 2, 2);
    } else if (type === 'slit') {
      for (var y = 0; y < n; y++) {
        if (y === 2 || y === 5) continue;
        P(3, y, '#8ba2c4', 0);
      }
      P(1, 3, '#ff6ec7', 1); P(2, 3, 'rgba(255,110,199,.35)', 2);
      P(5, 3, 'rgba(93,228,255,.5)', 1); P(5, 4, 'rgba(93,228,255,.5)', 1);
      P(6, 2, '#ffd166'); P(6, 3, '#ffd166'); P(6, 4, '#ffd166'); P(6, 5, '#ffd166');
      P(7, 3, '#ff6ec7'); P(7, 4, '#ff6ec7');
    } else {
      P(3, 1, '#b8ff6a');
      c.fillStyle = '#06121a';
      c.fillRect(3 * cell + 1, 1 * cell + 1, 2, 2);
      c.fillRect(3 * cell + cell - 3, 1 * cell + 1, 2, 2);
      P(3, 2, '#5de4ff'); P(3, 3, '#33c9e8');
      P(2, 2, '#2796b3', 1); P(4, 2, '#2796b3', 1);
      P(2, 4, '#1d6f88', 1); P(4, 4, '#1d6f88', 1);
      P(0, 0, '#ff6ec7', 2); P(7, 5, '#ff6ec7', 2); P(6, 0, '#ffd166', 2);
    }
  }

  /* ===================== 游戏弹层外壳 ===================== */
  var overlayEl = $('overlay');
  var boardEl = $('board');
  var canvasEl = $('stage');
  var hudEl = $('hud');
  var controlsEl = $('controls');
  var extraEl = $('stageExtra');
  var legendEl = $('legend');
  var keysEl = $('keysText');
  var pauseHintEl = $('pauseHint');

  var current = null;

  var Shell = QM.Shell = {
    board: boardEl,
    canvas: canvasEl,
    extra: extraEl,
    controls: controlsEl,

    open: function (id) {
      var g = QM.games[id];
      if (!g) { QM.toast('游戏还没加载好'); return false; }
      current = g;

      $('panelTitle').textContent = g.title;
      $('panelSub').textContent = g.sub || '等待时的小游戏 · 不影响生成';

      hudEl.innerHTML = (g.hud || []).map(function (h) {
        return '<div' + (h.cls ? ' class="' + h.cls + '"' : '') + (h.wrap ? ' id="' + h.wrap + '"' : '') + '>' +
          h.label + '<b id="' + h.id + '">' + (h.value == null ? '0' : h.value) + '</b></div>';
      }).join('');

      controlsEl.innerHTML = g.controls || '';
      legendEl.innerHTML = g.legend || '';
      keysEl.innerHTML = g.keys || '';
      pauseHintEl.textContent = '';

      var s = g.size || { w: 384, h: 384 };
      canvasEl.width = s.w;
      canvasEl.height = s.h;
      canvasEl.style.aspectRatio = s.w + ' / ' + s.h;
      canvasEl.setAttribute('aria-label', g.title + '游戏画面');

      boardEl.classList.remove('tunnel-mode', 'observer-mode');

      var st = g.intro || {};
      $('startTitle').textContent = st.title || '';
      $('startText').textContent = st.text || '';
      $('startHint').textContent = st.hint || '';
      $('btnStart').textContent = st.btn || '开始';

      $('stageOver').classList.remove('show');
      $('stageStart').classList.add('show');

      overlayEl.classList.add('show');
      document.body.style.overflow = 'hidden';

      if (g.open) g.open(Shell);
      $('btnStart').focus();
      return true;
    },

    start: function () {
      if (!current) return;
      $('stageStart').classList.remove('show');
      $('stageOver').classList.remove('show');
      pauseHintEl.textContent = '';
      if (current.start) current.start(Shell);
      $('btnClose').focus();
    },

    /* 一局结束：显示结算层 */
    over: function (cfg) {
      $('overTitle').textContent = cfg.title || '';
      $('overScore').textContent = cfg.score == null ? '' : String(cfg.score);
      $('overNote').textContent = cfg.note || '';
      $('btnRestart').textContent = cfg.btn || '再来一局';
      $('stageOver').classList.add('show');
      $('stageStart').classList.remove('show');
      $('btnRestart').focus();
    },

    hint: function (txt) { pauseHintEl.textContent = txt || ''; },

    close: function () {
      if (current && current.stop) current.stop();
      current = null;
      overlayEl.classList.remove('show');
      document.body.style.overflow = '';
      boardEl.classList.remove('tunnel-mode', 'observer-mode');
      $('stageStart').classList.remove('show');
      $('stageOver').classList.remove('show');
      extraEl.innerHTML = '';
      extraEl.style.display = '';
    },

    isOpen: function () { return overlayEl.classList.contains('show'); },
    game: function () { return current; }
  };

  function canvasPoint(e) {
    var rect = canvasEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: (e.clientX - rect.left) * (canvasEl.width / rect.width),
      y: (e.clientY - rect.top) * (canvasEl.height / rect.height)
    };
  }

  var pointerDown = false;

  canvasEl.addEventListener('pointerdown', function (e) {
    if (!current || !current.pointer) return;
    pointerDown = true;
    var p = canvasPoint(e); if (!p) return;
    if (canvasEl.setPointerCapture) { try { canvasEl.setPointerCapture(e.pointerId); } catch (err) {} }
    current.pointer('down', p.x, p.y, e);
    e.preventDefault();
  });
  canvasEl.addEventListener('pointermove', function (e) {
    if (!current || !current.pointer || !pointerDown) return;
    var p = canvasPoint(e); if (!p) return;
    current.pointer('move', p.x, p.y, e);
  });
  canvasEl.addEventListener('pointerup', function (e) {
    if (!current || !current.pointer) return;
    pointerDown = false;
    var p = canvasPoint(e); if (!p) return;
    current.pointer('up', p.x, p.y, e);
  });
  canvasEl.addEventListener('pointercancel', function () {
    pointerDown = false;
    if (current && current.pointer) current.pointer('up', 0, 0);
  });
  canvasEl.addEventListener('pointerleave', function () {
    if (pointerDown && current && current.pointer) { pointerDown = false; current.pointer('up', 0, 0); }
  });

  $('btnStart').addEventListener('click', function () { SFX.ui(); Shell.start(); });
  $('btnRestart').addEventListener('click', function () { SFX.ui(); Shell.start(); });
  $('btnClose').addEventListener('click', function () { Shell.close(); });
  overlayEl.addEventListener('click', function (e) { if (e.target === overlayEl) Shell.close(); });

  /* ===================== 等待卡片：模拟生成进度 ===================== */
  var BAR_SEGMENTS = 28;
  var bar = $('bar');
  for (var i = 0; i < BAR_SEGMENTS; i++) { bar.appendChild(document.createElement('i')); }
  var segs = Array.prototype.slice.call(bar.children);

  var STAGES = [
    [0, '解析需求与知识点匹配'],
    [12, '检索知识图谱与前置概念'],
    [26, '规划章节结构与篇幅'],
    [40, '撰写教材正文'],
    [74, '生成示意图与虚拟仿真'],
    [90, '校验结构并导出教材']
  ];

  var wait = {
    timer: null, progress: 0, duration: 34000, startedAt: 0, raf: null, done: false
  };

  function renderProgress(p) {
    var pct = Math.floor(p);
    $('pct').textContent = pct;
    bar.setAttribute('aria-valuenow', String(pct));
    var on = Math.round(p / 100 * BAR_SEGMENTS);
    for (var i = 0; i < segs.length; i++) {
      segs[i].className = i < on ? ('on' + (i >= BAR_SEGMENTS * 0.8 ? ' late' : '')) : '';
    }
    var stage = STAGES[0][1];
    for (var k = 0; k < STAGES.length; k++) { if (pct >= STAGES[k][0]) stage = STAGES[k][1]; }
    $('stageText').textContent = stage;
  }

  function stopWait() {
    if (wait.raf) cancelAnimationFrame(wait.raf);
    wait.raf = null;
    if (wait.timer) clearTimeout(wait.timer);
    wait.timer = null;
  }

  function startWait() {
    stopWait();
    wait.done = false;
    wait.progress = 0;
    wait.startedAt = performance.now();
    $('waitBody').classList.remove('fade-out');
    $('waitBody').style.display = '';
    $('donePanel').classList.remove('show');
    renderProgress(0);

    // 演示里不模拟"生成完成"：进度会一直爬，但永远不结束。
    // 真实接入时由后端的任务状态来决定收起卡片，这里只负责"看起来在动"。
    function tick() {
      var elapsed = performance.now() - wait.startedAt;
      // 指数逼近 88%，两分钟后再慢慢往 97% 爬，永远停在 97% 以内
      var p = 88 * (1 - Math.exp(-elapsed / 26000));
      if (elapsed > 120000) p += Math.min(9, (elapsed - 120000) / 1000 * 0.05);
      p = Math.min(97, p);
      p += Math.sin(elapsed / 900) * 0.45;
      wait.progress = Math.max(wait.progress, QM.clamp(p, 0, 97));
      renderProgress(wait.progress);
      wait.raf = requestAnimationFrame(tick);
    }
    wait.raf = requestAnimationFrame(tick);
  }

  function finishWait() {
    if (wait.done) return;
    wait.done = true;
    stopWait();
    renderProgress(100);
    Shell.close();
    $('pct').textContent = '100';
    var body = $('waitBody');
    body.classList.add('fade-out');
    setTimeout(function () {
      body.style.display = 'none';
      body.classList.remove('fade-out');
      $('donePanel').classList.add('show');
      $('btnAgain').focus();
    }, 420);
  }

  $('btnReplay').addEventListener('click', function () { SFX.ui(); startWait(); });
  $('btnAgain').addEventListener('click', function () { SFX.ui(); startWait(); });

  /* ===================== 入口与键盘 ===================== */
  document.querySelectorAll('.tile').forEach(function (tile) {
    tile.addEventListener('click', function () {
      var kind = tile.getAttribute('data-game');
      if (wait.done) { QM.toast('教材已经生成好了，游戏入口已关闭'); return; }
      Shell.open(kind);
    });
  });

  document.addEventListener('keydown', function (e) {
    var k = (e.key || '').toLowerCase();

    if (k === 'escape') {
      if (Shell.isOpen()) { Shell.close(); e.preventDefault(); }
      return;
    }
    if (!Shell.isOpen()) return;

    var startShown = $('stageStart').classList.contains('show');
    if (startShown) {
      if (k === ' ' || k === 'enter') { Shell.start(); e.preventDefault(); }
      return;
    }

    var g = Shell.game();
    if (g && g.key && g.key(k, e)) { e.preventDefault(); }
  }, { passive: false });

  $('btnMute').addEventListener('click', function () {
    var m = SFX.toggle();
    $('btnMute').textContent = m ? '🔇 已静音' : '🔊 音效';
    if (!m) SFX.ui();
  });

  // 页面隐藏时让当前游戏自行暂停
  document.addEventListener('visibilitychange', function () {
    var g = Shell.game();
    if (document.hidden && g && g.hidden) g.hidden();
  });

  /* ===================== 启动 ===================== */
  window.QM_WAIT_DEMO = {
    start: startWait,
    finish: finishWait,
    state: wait,
    open: function (id) { Shell.open(id); },
    startGame: function () { Shell.start(); },
    over: function (cfg) { Shell.over(cfg); },
    close: function () { Shell.close(); },
    shell: Shell,
    games: QM.games
  };

  startWait();
  document.querySelectorAll('canvas[data-icon]').forEach(function (cv) {
    drawIcon(cv, cv.getAttribute('data-icon'));
  });
})();
