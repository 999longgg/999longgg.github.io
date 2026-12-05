/* =====================================================================
   snake.js —— 量子贪吃蛇
   波函数（蛇）吃量子泡沫长大；纠缠对成对奖励；隧穿道具可穿墙/穿势垒/穿自己。
   ===================================================================== */
(function () {
  'use strict';

  var QM = window.QM = window.QM || {};
  QM.games = QM.games || {};

  var GRID = 24;
  var CELL = 16;

  var cv = null, ctx = null, shell = null;

  var g = {
    running: false,
    paused: false,
    dead: false,
    snake: [],
    dir: { x: 1, y: 0 },
    nextDir: { x: 1, y: 0 },
    foams: [],
    entangle: null,
    tunnel: null,
    tunnelUntil: 0,
    barriers: [],
    score: 0,
    stepMs: 150,
    acc: 0,
    last: 0,
    raf: null,
    best: 0
  };

  function el(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rnd(n) { return Math.floor(Math.random() * n); }

  try { g.best = Number(localStorage.getItem('qm_snake_best') || 0) || 0; } catch (e) { g.best = 0; }

  /* ---------- 生成 ---------- */
  function cellFree(x, y) {
    if (x < 0 || y < 0 || x >= GRID || y >= GRID) return false;
    for (var i = 0; i < g.snake.length; i++) { if (g.snake[i].x === x && g.snake[i].y === y) return false; }
    for (var b = 0; b < g.barriers.length; b++) { if (g.barriers[b].x === x && g.barriers[b].y === y) return false; }
    if (g.entangle) {
      if ((g.entangle.a.x === x && g.entangle.a.y === y) || (g.entangle.b.x === x && g.entangle.b.y === y)) return false;
    }
    if (g.tunnel && g.tunnel.x === x && g.tunnel.y === y) return false;
    for (var f = 0; f < g.foams.length; f++) { if (g.foams[f].x === x && g.foams[f].y === y) return false; }
    return true;
  }

  function freeCell() {
    for (var tries = 0; tries < 400; tries++) {
      var x = rnd(GRID), y = rnd(GRID);
      if (cellFree(x, y)) return { x: x, y: y };
    }
    return null;
  }

  function spawnFoam() {
    var c = freeCell();
    if (c) g.foams.push({ x: c.x, y: c.y, born: performance.now() });
  }

  function spawnEntangle() {
    var a = freeCell(), b = freeCell();
    if (!a || !b) return;
    g.entangle = { a: a, b: b, until: performance.now() + 11000 };
  }

  function spawnTunnel() {
    var c = freeCell();
    if (!c) return;
    g.tunnel = { x: c.x, y: c.y, until: performance.now() + 9000 };
  }

  function maybeSpawnBarrier() {
    var want = clamp(Math.floor(g.score / 130), 0, 5);
    if (g.barriers.length >= want) return;
    var c = freeCell();
    if (!c) return;
    // 别在蛇头眼皮底下生成：正前方 1 格、或距离小于 4 格都跳过，避免"凭空堵死"
    var head = g.snake[0];
    var hx = head.x + g.dir.x, hy = head.y + g.dir.y;
    if (c.x === hx && c.y === hy) return;
    if (Math.abs(c.x - head.x) + Math.abs(c.y - head.y) < 4) return;
    g.barriers.push(c);
  }

  function isTunneling() { return performance.now() < g.tunnelUntil; }
  function levelOf() { return 1 + Math.floor(g.score / 100); }

  function reset() {
    g.snake = [{ x: 11, y: 12 }, { x: 10, y: 12 }, { x: 9, y: 12 }];
    g.dir = { x: 1, y: 0 };
    g.nextDir = { x: 1, y: 0 };
    g.foams = [];
    g.entangle = null;
    g.tunnel = null;
    g.tunnelUntil = 0;
    g.barriers = [];
    g.score = 0;
    g.stepMs = 150;
    g.acc = 0;
    g.dead = false;
    g.paused = false;
    spawnFoam();
    spawnFoam();
    el('hudScore').textContent = '0';
    el('hudBest').textContent = String(g.best);
    el('hudTunnel').textContent = '—';
    el('hudTunnelWrap').classList.remove('on');
    el('hudLevel').textContent = '1';
    QM.Shell.board.classList.remove('tunnel-mode');
  }

  function setDir(x, y) {
    if (!g.running || g.paused) return;
    if (x === -g.dir.x && y === -g.dir.y) return;
    if (x === g.dir.x && y === g.dir.y) return;
    g.nextDir = { x: x, y: y };
  }

  /* ---------- 一步 ---------- */
  function step() {
    if (g.nextDir.x !== g.dir.x || g.nextDir.y !== g.dir.y) g.dir = g.nextDir;
    var head = g.snake[0];
    var nx = head.x + g.dir.x;
    var ny = head.y + g.dir.y;
    var tunneling = isTunneling();

    if (tunneling) {
      nx = (nx + GRID) % GRID;
      ny = (ny + GRID) % GRID;
    } else if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) {
      return die('撞上了边界，波函数坍缩');
    }

    var hitBarrier = g.barriers.some(function (b) { return b.x === nx && b.y === ny; });
    if (hitBarrier && !tunneling) return die('一头撞进势垒，隧穿本可救你');

    var willGrow = false;
    var foamIdx = -1;
    for (var i = 0; i < g.foams.length; i++) {
      if (g.foams[i].x === nx && g.foams[i].y === ny) { foamIdx = i; break; }
    }
    var ateEnt = false, ateTunnel = false;
    if (g.entangle && ((g.entangle.a.x === nx && g.entangle.a.y === ny) ||
                       (g.entangle.b.x === nx && g.entangle.b.y === ny))) {
      ateEnt = true;
    }
    if (g.tunnel && g.tunnel.x === nx && g.tunnel.y === ny) ateTunnel = true;

    if (foamIdx >= 0 || ateEnt || ateTunnel) willGrow = true;

    var body = g.snake;
    if (!willGrow) {
      var hitSelf = false;
      for (var s = 0; s < body.length - 1; s++) {
        if (body[s].x === nx && body[s].y === ny) { hitSelf = true; break; }
      }
      if (hitSelf && !tunneling) return die('咬到了自己的尾巴，退相干了');
    }

    body.unshift({ x: nx, y: ny });
    if (!willGrow) body.pop();

    if (foamIdx >= 0) {
      g.foams.splice(foamIdx, 1);
      g.score += 10;
      QM.SFX.eat();
      spawnFoam();
      if (g.foams.length < 2) spawnFoam();
      if (Math.random() < 0.12 && !g.entangle) spawnEntangle();
      if (Math.random() < 0.10 && !g.tunnel) spawnTunnel();
    }
    if (ateEnt) {
      g.entangle = null;
      g.score += 30;
      QM.SFX.entangle();
    }
    if (ateTunnel) {
      g.tunnel = null;
      g.score += 15;
      g.tunnelUntil = performance.now() + 6000;
      QM.SFX.tunnel();
      QM.Shell.board.classList.add('tunnel-mode');
    }
    if (g.entangle && performance.now() > g.entangle.until) g.entangle = null;
    if (g.tunnel && performance.now() > g.tunnel.until) g.tunnel = null;

    maybeSpawnBarrier();
    g.stepMs = clamp(150 - Math.floor(g.score / 100) * 10, 72, 150);

    el('hudScore').textContent = String(g.score);
    el('hudLevel').textContent = String(levelOf());
  }

  function die(reason) {
    g.running = false;
    g.dead = true;
    if (g.raf) cancelAnimationFrame(g.raf);
    g.raf = null;
    QM.SFX.dead();
    QM.Shell.board.classList.remove('tunnel-mode');
    var isBest = g.score > g.best;
    if (isBest) {
      g.best = g.score;
      try { localStorage.setItem('qm_snake_best', String(g.best)); } catch (e) {}
      el('hudBest').textContent = String(g.best);
    }
    QM.Shell.over({
      title: '退相干 · 波函数坍缩',
      score: g.score,
      note: isBest && g.score > 0 ? '新纪录！' + reason : reason,
      btn: '再来一局'
    });
    drawFrame(performance.now());
  }

  /* ---------- 绘制 ---------- */
  function drawFrame(now) {
    if (!ctx) return;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#060b15';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = 'rgba(93,228,255,.06)';
    for (var gx = 1; gx < GRID; gx++) {
      for (var gy = 1; gy < GRID; gy++) {
        if ((gx + gy) % 2 === 0) ctx.fillRect(gx * CELL, gy * CELL, 2, 2);
      }
    }

    var tunneling = isTunneling();

    // 势垒
    g.barriers.forEach(function (b) {
      var x = b.x * CELL, y = b.y * CELL;
      ctx.fillStyle = '#1b2740';
      ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
      ctx.fillStyle = '#4a5c75';
      ctx.fillRect(x + 1, y + 1, CELL - 2, 3);
      ctx.fillStyle = '#2b3a52';
      ctx.fillRect(x + 3, y + 6, CELL - 6, 2);
      ctx.fillRect(x + 5, y + 10, CELL - 10, 2);
    });

    // 纠缠对
    if (g.entangle) {
      var a = g.entangle.a, b = g.entangle.b;
      var ax = a.x * CELL + CELL / 2, ay = a.y * CELL + CELL / 2;
      var bx = b.x * CELL + CELL / 2, by = b.y * CELL + CELL / 2;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,110,199,.5)';
      ctx.setLineDash([3, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.restore();
      var pulse = 0.6 + Math.sin(now / 180) * 0.4;
      [a, b].forEach(function (p) {
        var x = p.x * CELL, y = p.y * CELL;
        ctx.fillStyle = 'rgba(255,110,199,' + (0.18 * pulse) + ')';
        ctx.fillRect(x - 3, y - 3, CELL + 6, CELL + 6);
        ctx.fillStyle = '#ff6ec7';
        ctx.fillRect(x + 4, y + 4, CELL - 8, CELL - 8);
        ctx.fillStyle = '#ffd1ee';
        ctx.fillRect(x + 6, y + 6, 3, 3);
      });
    }

    // 隧穿道具
    if (g.tunnel) {
      var t = g.tunnel;
      var tx = t.x * CELL, ty = t.y * CELL;
      var tp = 0.5 + Math.sin(now / 140) * 0.5;
      ctx.fillStyle = 'rgba(184,255,106,' + (0.16 * tp) + ')';
      ctx.fillRect(tx - 2, ty - 2, CELL + 4, CELL + 4);
      ctx.fillStyle = '#b8ff6a';
      ctx.fillRect(tx + 3, ty + 5, CELL - 6, 2);
      ctx.fillRect(tx + 3, ty + 9, CELL - 6, 2);
      ctx.fillRect(tx + 7, ty + 3, 2, CELL - 6);
    }

    // 量子泡沫
    g.foams.forEach(function (f) {
      var x = f.x * CELL, y = f.y * CELL;
      var ph = 0.5 + Math.sin((now - f.born) / 220) * 0.5;
      ctx.fillStyle = 'rgba(93,228,255,' + (0.12 + ph * 0.12) + ')';
      ctx.fillRect(x - 2, y - 2, CELL + 4, CELL + 4);
      ctx.fillStyle = '#5de4ff';
      ctx.fillRect(x + 4, y + 4, CELL - 8, CELL - 8);
      ctx.fillStyle = '#e6fdff';
      ctx.fillRect(x + 6, y + 6, 3, 3);
    });

    // 波函数（蛇）
    var len = g.snake.length;
    for (var i = len - 1; i >= 0; i--) {
      var seg = g.snake[i];
      var ratio = i / Math.max(1, len - 1);
      var x = seg.x * CELL, y = seg.y * CELL;
      var alpha = tunneling ? (0.42 + 0.3 * Math.sin(now / 90 + i)) : (1 - ratio * 0.55);
      ctx.globalAlpha = clamp(alpha, 0.24, 1);
      if (i === 0) {
        ctx.fillStyle = '#d8fbff';
        ctx.fillRect(x, y, CELL, CELL);
        ctx.fillStyle = '#06121a';
        if (g.dir.x !== 0) {
          var ex = g.dir.x > 0 ? x + CELL - 6 : x + 2;
          ctx.fillRect(ex, y + 3, 3, 3);
          ctx.fillRect(ex, y + CELL - 6, 3, 3);
        } else {
          var ey = g.dir.y > 0 ? y + CELL - 6 : y + 2;
          ctx.fillRect(x + 3, ey, 3, 3);
          ctx.fillRect(x + CELL - 6, ey, 3, 3);
        }
      } else {
        var base = ratio < 0.34 ? '#5de4ff' : (ratio < 0.7 ? '#33c9e8' : '#1d6f88');
        ctx.fillStyle = base;
        ctx.fillRect(x, y, CELL, CELL);
        ctx.fillStyle = 'rgba(233,253,255,.22)';
        ctx.fillRect(x + 1, y + 1, CELL - 2, 2);
        ctx.fillStyle = 'rgba(4,12,22,.28)';
        ctx.fillRect(x + 1, y + CELL - 3, CELL - 2, 2);
      }
      ctx.globalAlpha = 1;
    }

    // 隧穿倒计时
    if (tunneling) {
      var left = (g.tunnelUntil - now) / 6000;
      ctx.strokeStyle = 'rgba(184,255,106,.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, cv.width - 2, cv.height - 2);
      ctx.fillStyle = 'rgba(184,255,106,.9)';
      ctx.fillRect(2, cv.height - 6, (cv.width - 4) * clamp(left, 0, 1), 4);
    }
  }

  function hudTick() {
    var left = g.tunnelUntil - performance.now();
    if (left > 0) {
      el('hudTunnel').textContent = (left / 1000).toFixed(1) + 's';
      el('hudTunnelWrap').classList.add('on');
    } else {
      el('hudTunnel').textContent = '—';
      el('hudTunnelWrap').classList.remove('on');
      QM.Shell.board.classList.remove('tunnel-mode');
    }
  }

  function loop(ts) {
    if (!g.running) return;
    if (!g.last) g.last = ts;
    var dt = ts - g.last;
    g.last = ts;
    if (!g.paused) {
      g.acc += dt;
      var guard = 0;
      while (g.acc >= g.stepMs && guard++ < 4) {
        g.acc -= g.stepMs;
        step();
        if (g.dead) return;
      }
    }
    drawFrame(ts);
    hudTick();
    g.raf = requestAnimationFrame(loop);
  }

  function pause(force) {
    if (!g.running) return;
    g.paused = typeof force === 'boolean' ? force : !g.paused;
    QM.Shell.hint(g.paused ? '⏸ 已暂停（按 P 继续）' : '');
    if (!g.paused) g.last = 0;
  }

  /* ---------- 注册 ---------- */
  QM.games.snake = {
    id: 'snake',
    title: '量子贪吃蛇',
    sub: '等待时的小游戏 · 不影响生成',
    size: { w: 384, h: 384 },
    hud: [
      { id: 'hudScore', label: '分数', value: '0' },
      { id: 'hudBest', label: '最高', value: '0' },
      { id: 'hudTunnel', label: '隧穿', value: '—', wrap: 'hudTunnelWrap' },
      { id: 'hudLevel', label: '能级', value: '1' }
    ],
    legend: '<span><i class="foam"></i>量子泡沫 +10</span>' +
      '<span><i class="ent"></i>纠缠对 +30（吃一个就成对消失）</span>' +
      '<span><i class="tun"></i>隧穿 6 秒（穿墙穿势垒穿自己）</span>' +
      '<span><i class="bar_i"></i>势垒（撞上即坍缩）</span>',
    keys: '<span><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> / <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 移动 · <kbd>P</kbd> 暂停 · <kbd>Esc</kbd> 退出</span>',
    intro: {
      title: '波函数待观测',
      text: '方向键 / WASD 移动，吃掉量子泡沫。撞墙、撞到自己或撞上势垒都会坍缩。',
      btn: '开始观测',
      hint: '手机可在画面上滑动控制'
    },

    open: function (sh) {
      shell = sh;
      cv = document.getElementById('stage');
      ctx = cv.getContext('2d');
      reset();
      drawFrame(performance.now());
    },

    start: function () {
      reset();
      g.running = true;
      g.last = 0;
      g.raf = requestAnimationFrame(loop);
    },

    stop: function () {
      g.running = false;
      g.paused = false;
      if (g.raf) cancelAnimationFrame(g.raf);
      g.raf = null;
      QM.Shell.board.classList.remove('tunnel-mode');
    },

    hidden: function () { if (g.running && !g.paused) pause(true); },

    key: function (k, e) {
      var dirs = {
        arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0],
        w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0]
      };
      if (dirs[k]) {
        if (!g.running && !g.dead) QM.Shell.start();
        setDir(dirs[k][0], dirs[k][1]);
        return true;
      }
      if (k === 'p') { pause(); return true; }
      if (k === ' ' || k === 'enter') {
        if (!g.running) QM.Shell.start();
        return true;
      }
      return false;
    },

    /* 触屏滑动 / 鼠标拖拽转向 */
    pointer: function (type, x, y) {
      if (type === 'down') {
        g.touch = { x: x, y: y };
      } else if (type === 'up' && g.touch) {
        var dx = x - g.touch.x, dy = y - g.touch.y;
        g.touch = null;
        if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
        if (Math.abs(dx) > Math.abs(dy)) setDir(dx > 0 ? 1 : -1, 0);
        else setDir(0, dy > 0 ? 1 : -1);
      }
    },

    /* 联调/测试用 */
    state: g,
    startGame: function () { QM.Shell.start(); }
  };
})();
