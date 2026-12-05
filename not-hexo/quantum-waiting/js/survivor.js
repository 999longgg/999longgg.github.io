/* =====================================================================
   survivor.js —— 波包幸存者 · 无尽模式（肉鸽向）
   移动躲开噪声粒子，五套自动攻击（概率云 / 坍缩射线 / 纠缠链 / 轨道电子 /
   势阱场），吃经验球升级三选一，越活越久越难。没有胜利条件，只有活得更久。
   ===================================================================== */
(function () {
  'use strict';

  var QM = window.QM = window.QM || {};
  QM.games = QM.games || {};

  var W = 384, H = 384;

  var cv = null, ctx = null, shell = null;

  var s = {
    running: false,
    raf: null,
    last: 0,
    state: 'idle',          // idle | running | upgrade | paused | over
    elapsed: 0,
    kills: 0,
    level: 1,
    xp: 0,
    xpNeed: 12,
    rerolls: 1,
    pendingLevels: 0,
    shake: 0,
    banner: null,
    player: null,
    stats: null,
    enemies: [],
    bullets: [],
    bolts: [],
    orbs: [],
    shards: [],
    rings: [],
    bits: [],
    links: [],
    spawnAcc: 0,
    nextElite: 50,
    nextBoss: 150,
    keys: {},
    touch: null,
    upEl: null
  };

  function el(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function dist2(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  /* ---------- 升级池：占位越高越稀有 ---------- */
  var POOL = [
    { id: 'unlockPush', title: '相位击退', desc: '解锁主动技能 Q：推开身边的噪声（无伤害，冷却 10s）', max: 1,
      can: function () { return !s.stats.push.unlocked; },
      apply: function () { s.stats.push.unlocked = true; } },
    { id: 'unlockBurst', title: '坍缩爆裂', desc: '解锁主动技能 E：150 范围爆发，1.5 倍普攻伤害（冷却 18s）', max: 1,
      can: function () { return !s.stats.burst.unlocked; },
      apply: function () { s.stats.burst.unlocked = true; } },
    { id: 'auraDmg', title: '能级提升', desc: '概率云伤害 +1', max: 5,
      can: function () { return s.stats.aura.dmg < 5; },
      apply: function () { s.stats.aura.dmg += 1; } },
    { id: 'auraR', title: '波包展宽', desc: '概率云半径 +14', max: 5,
      can: function () { return s.stats.aura.radius < 104; },
      apply: function () { s.stats.aura.radius += 14; } },
    { id: 'auraRate', title: '高频采样', desc: '概率云频率 +25%', max: 5,
      can: function () { return s.stats.aura.every > 0.24; },
      apply: function () { s.stats.aura.every = Math.max(0.24, s.stats.aura.every * 0.8); } },
    { id: 'bolt', title: '坍缩射线', desc: '自动锁定最近的噪声，射出坍缩束', max: 4,
      can: function () { return s.stats.bolt.lvl < 4; },
      apply: function () { s.stats.bolt.lvl += 1; s.stats.bolt.dmg += 2; s.stats.bolt.every = Math.max(0.6, s.stats.bolt.every - 0.16); } },
    { id: 'chain', title: '量子纠缠', desc: '纠缠相邻噪声，伤害在它们之间跳转', max: 4,
      can: function () { return s.stats.chain.lvl < 4; },
      apply: function () { s.stats.chain.lvl += 1; s.stats.chain.jumps += 1; s.stats.chain.dmg += 1; } },
    { id: 'orb', title: '轨道电子', desc: '增加一个环绕的电子，撞到就灼伤', max: 3,
      can: function () { return s.stats.orb.count < 3; },
      apply: function () { s.stats.orb.count += 1; s.stats.orb.dmg += (s.stats.orb.dmg < 2 ? 1 : 0); } },
    { id: 'field', title: '势阱展开', desc: '身边形成减速势阱，噪声越靠越慢', max: 3,
      can: function () { return s.stats.field.lvl < 3; },
      apply: function () { s.stats.field.lvl += 1; s.stats.field.radius += 16; s.stats.field.slow = Math.min(0.62, s.stats.field.slow + 0.08); } },
    { id: 'speed', title: '相速度', desc: '移动速度 +14', max: 5,
      can: function () { return s.stats.speed < 196; },
      apply: function () { s.stats.speed += 14; } },
    { id: 'power', title: '能级共振', desc: '所有伤害 +18%', max: 6,
      can: function () { return s.stats.power < 2.1; },
      apply: function () { s.stats.power = +(s.stats.power * 1.18).toFixed(3); } },
    { id: 'maxHp', title: '势阱加固', desc: '生命上限 +1，并回满', max: 4,
      can: function () { return s.stats.maxHp < 9; },
      apply: function () { s.stats.maxHp += 1; s.player.hp = s.stats.maxHp; } },
    { id: 'pickup', title: '磁通量', desc: '经验球吸取范围 +28', max: 4,
      can: function () { return s.stats.pickup < 150; },
      apply: function () { s.stats.pickup += 28; } },
    { id: 'cdMul', title: '相位律动', desc: '所有主动技能冷却 −12%', max: 5,
      can: function () { return s.stats.cdMul > 0.52; },
      apply: function () { s.stats.cdMul = +(s.stats.cdMul * 0.88).toFixed(3); } },
    { id: 'dashCd', title: '隧穿闪避', desc: '闪避冷却 −0.5s', max: 4,
      can: function () { return s.stats.dashCd > 1.2; },
      apply: function () { s.stats.dashCd = Math.max(1.2, s.stats.dashCd - 0.5); } },
    { id: 'inv', title: '量子芝诺', desc: '受击无敌时间 +0.35s', max: 4,
      can: function () { return s.stats.invDur < 2.4; },
      apply: function () { s.stats.invDur += 0.35; } }
  ];

  /* ---------- 初始化 ---------- */
  function reset() {
    s.elapsed = 0;
    s.kills = 0;
    s.level = 1;
    s.xp = 0;
    s.xpNeed = 12;
    s.rerolls = 1;
    s.pendingLevels = 0;
    s.shake = 0;
    s.banner = null;
    s.enemies = [];
    s.bullets = [];
    s.bolts = [];
    s.orbs = [];
    s.shards = [];
    s.rings = [];
    s.bits = [];
    s.links = [];
    s.spawnAcc = 0;
    s.nextElite = 50;
    s.nextBoss = 150;
    s.bosses = 0;
    s.keys = {};
    s.touch = null;
    s.state = 'idle';
    s.player = { x: W / 2, y: H / 2, r: 9, hp: 5, inv: 0, hurtFlash: 0, dashT: 0, dashCd: 0, pushCd: 0, burstCd: 0, dashVX: 0, dashVY: 0, face: 1 };
    s.stats = {
      maxHp: 5,
      speed: 120,
      pickup: 56,
      invDur: 1.1,
      dashCd: 4.5,
      power: 1,
      aura: { lvl: 1, dmg: 1, radius: 46, every: 0.62, acc: 0 },
      bolt: { lvl: 0, dmg: 2, every: 1.6, acc: 0, speed: 360 },
      chain: { lvl: 0, dmg: 1, every: 2.4, acc: 0, jumps: 2 },
      orb: { count: 0, dmg: 1, radius: 38, angle: 0 },
      field: { lvl: 0, radius: 62, slow: 0.3 },
      cdMul: 1,
      push: { unlocked: false, cd: 10, radius: 132, knock: 62, stun: 0.55 },
      burst: { unlocked: false, cd: 18, radius: 152 }
    };
    syncHud();
  }

  function syncHud() {
    var t = Math.floor(s.elapsed);
    var mm = Math.floor(t / 60), ss = t % 60;
    el('hudTime').textContent = mm + ':' + (ss < 10 ? '0' + ss : ss);
    el('hudHp').textContent = Math.max(0, s.player.hp) + ' / ' + s.stats.maxHp;
    el('hudHpWrap').classList.toggle('warn', s.player.hp <= 1);
    el('hudLevel').textContent = String(s.level);
    el('hudKills').textContent = String(s.kills);
  }

  /* ---------- 敌人 ---------- */
  var TYPES = {
    electron: { r: 7, hp: 2, speed: 38, color: '#ff6ec7', score: 1 },
    phonon: { r: 4.5, hp: 2, speed: 86, color: '#ffd166', score: 1 },
    hadron: { r: 11, hp: 7, speed: 26, color: '#a98bff', score: 3 },
    splitter: { r: 9, hp: 4, speed: 44, color: '#5de4ff', score: 2 },
    observer: { r: 7, hp: 3, speed: 52, color: '#ff5d6c', score: 2 }
  };

  function spawnPos() {
    var side = Math.floor(Math.random() * 4), m = 14, x, y;
    if (side === 0) { x = Math.random() * W; y = -m; }
    else if (side === 1) { x = W + m; y = Math.random() * H; }
    else if (side === 2) { x = Math.random() * W; y = H + m; }
    else { x = -m; y = Math.random() * H; }
    return { x: x, y: y };
  }

  // 时间成长：血量线性膨胀，速度缓慢提升，越到后面越肉
  function timeScale() {
    return 1 + s.elapsed / 70;
  }

  function makeEnemy(type, x, y, scale) {
    var t = TYPES[type];
    var hp = Math.max(1, Math.round(t.hp * (scale || 1) * timeScale()));
    return {
      type: type, x: x, y: y, r: t.r, hp: hp, maxHp: hp,
      // 速度只小幅提升（上限 1.9 倍），避免后期被"飞毛腿"追死
      speed: t.speed * Math.min(1.9, 1 + s.elapsed * 0.0022) * rnd(0.92, 1.1),
      color: t.color, flash: 0, wob: Math.random() * 6.28, score: t.score,
      shootAcc: rnd(0.6, 2.2)
    };
  }

  function spawnWave() {
    if (s.enemies.length > 70) return;
    var scale = 1 + Math.floor(s.elapsed / 50) * 0.55;
    var roll = Math.random();
    var type = 'electron';
    if (s.elapsed > 24 && roll < 0.16) type = 'observer';
    else if (s.elapsed > 16 && roll < 0.34) type = 'splitter';
    else if (s.elapsed > 40 && roll < 0.46) type = 'hadron';
    else if (s.elapsed > 12 && roll < 0.62) type = 'phonon';
    var p = spawnPos();
    s.enemies.push(makeEnemy(type, p.x, p.y, scale));
  }

  function spawnElite() {
    var p = spawnPos();
    var e = makeEnemy('hadron', p.x, p.y, 4.5);
    e.elite = true;
    e.r = 16;
    e.color = '#ffb347';
    s.enemies.push(e);
    banner('精英来袭 · 相位守卫');
    QM.SFX.wave();
  }

  function spawnBoss() {
    var p = spawnPos();
    var hp = Math.round((30 + s.elapsed * 0.35) * Math.max(1, s.bosses || 1));
    s.enemies.push({
      type: 'boss', x: p.x, y: p.y, r: 24, hp: hp, maxHp: hp, speed: 22,
      color: '#ff5d6c', flash: 0, wob: Math.random() * 6.28, score: 12,
      shootAcc: 2.0, boss: true
    });
    s.bosses = (s.bosses || 0) + 1;
    banner('退相干核心降临');
    QM.SFX.wave();
  }

  function spawnInterval() {
    return clamp(0.9 - s.elapsed * 0.0068, 0.16, 0.9);
  }

  function spawnBurst() {
    var n = 1;
    if (s.elapsed > 200) n = 4;
    else if (s.elapsed > 120) n = 3;
    else if (s.elapsed > 45) n = Math.random() < 0.6 ? 2 : 1;
    for (var i = 0; i < n; i++) spawnWave();
  }

  /* ---------- 伤害与击杀 ---------- */
  function hurtEnemy(e, dmg, color) {
    e.hp -= dmg * s.stats.power;
    e.flash = 0.12;
    burst(e.x, e.y, color || '#ffffff', 3, 40);
    if (e.hp > 0) return false;
    killEnemy(e);
    return true;
  }

  function killEnemy(e) {
    var idx = s.enemies.indexOf(e);
    if (idx < 0) return;
    s.enemies.splice(idx, 1);
    s.kills += 1;
    QM.SFX.kill();
    burst(e.x, e.y, e.color, e.boss ? 24 : (e.elite ? 16 : 7), 90);
    s.rings.push({ x: e.x, y: e.y, r: e.r, max: e.r * 3, life: 1, color: e.color });
    dropXp(e);
    if (e.type === 'splitter' && !e.small) {
      for (var i = 0; i < 2; i++) {
        var c = makeEnemy('electron', e.x + rnd(-10, 10), e.y + rnd(-10, 10), 1);
        c.r = 5; c.small = true; c.color = '#5de4ff'; c.speed *= 1.25;
        s.enemies.push(c);
      }
    }
    if (e.boss) {
      s.shards.push({ x: e.x, y: e.y, r: 8, t: 0 });
      banner('核心崩解 · 掉落能量');
    } else if (e.elite || Math.random() < 0.075) {
      s.shards.push({ x: e.x, y: e.y, r: 7, t: 0 });
    }
    syncHud();
  }

  function burst(x, y, color, n, sp) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * 6.283, v = rnd(sp * 0.3, sp);
      s.bits.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.25, 0.55), color: color });
    }
  }

  function dropXp(e) {
    var v = e.boss ? 12 : (e.elite ? 6 : (e.score || 1));
    var n = Math.min(5, v);
    for (var i = 0; i < n; i++) {
      s.orbs.push({
        x: e.x + rnd(-6, 6), y: e.y + rnd(-6, 6),
        vx: rnd(-40, 40), vy: rnd(-40, 40),
        v: Math.ceil(v / n), t: 0
      });
    }
  }

  function hurtPlayer() {
    if (s.player.inv > 0 || s.state !== 'running') return;
    s.player.hp -= 1;
    s.player.inv = s.stats.invDur;
    s.player.hurtFlash = 0.35;
    s.shake = 0.2;
    QM.SFX.hurt();
    s.enemies.forEach(function (e) {
      var d = Math.sqrt(dist2(e.x, e.y, s.player.x, s.player.y));
      if (d < 66 && d > 0.01) {
        e.x += (e.x - s.player.x) / d * 26;
        e.y += (e.y - s.player.y) / d * 26;
      }
    });
    syncHud();
    if (s.player.hp <= 0) {
      s.player.hp = 0;
      gameOver();
    }
  }

  function gameOver() {
    s.state = 'over';
    s.running = false;
    if (s.raf) cancelAnimationFrame(s.raf);
    s.raf = null;
    hideUpgrade();
    QM.SFX.dead();
    var t = Math.floor(s.elapsed);
    var mm = Math.floor(t / 60), ss = t % 60;
    QM.Shell.over({
      title: '退相干 · 波包弥散',
      score: s.kills,
      note: '存活 ' + mm + ' 分 ' + (ss < 10 ? '0' + ss : ss) + ' 秒，击杀 ' + s.kills +
        ' 个噪声粒子，波包升到 ' + s.level + ' 级。再来一次？',
      btn: '重新凝聚'
    });
  }

  function banner(text) {
    s.banner = { text: text, life: 2.2 };
  }

  /* ---------- 经验 / 升级 ---------- */
  function gainXp(v) {
    s.xp += v;
    while (s.xp >= s.xpNeed) {
      s.xp -= s.xpNeed;
      s.level += 1;
      // 等级越高越慢：1→2 要 19，5 级后一级要 94，10 级后要 300+
      s.xpNeed = Math.round(10 + 8.5 * (s.level - 1) + 1.9 * Math.pow(s.level - 1, 1.95));
      s.pendingLevels += 1;
    }
    if (s.pendingLevels > 0 && s.state === 'running') showUpgrade();
    syncHud();
  }

  function availablePool() {
    return POOL.filter(function (u) { return u.can(); });
  }

  function rollPicks() {
    var pool = availablePool().slice();
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }
    var picks = pool.slice(0, 3);
    // 主动技能的解锁卡有 50% 概率挤进三选一，避免“一直抽不到”
    var unlockables = pool.filter(function (u) { return u.id === 'unlockPush' || u.id === 'unlockBurst'; });
    if (unlockables.length && Math.random() < 0.5) {
      var hasUnlock = picks.some(function (u) { return u.id === 'unlockPush' || u.id === 'unlockBurst'; });
      if (!hasUnlock) picks[2] = pick(unlockables);
    }
    while (picks.length < 3) {
      picks.push({
        id: 'heal', title: '重新凝聚', desc: '回复 1 点生命',
        apply: function () { s.player.hp = Math.min(s.stats.maxHp, s.player.hp + 1); }
      });
    }
    return picks;
  }

  function showUpgrade() {
    s.state = 'upgrade';
    renderCards(rollPicks());
    s.upEl.classList.add('show');
    QM.SFX.wave();
  }

  function renderCards(picks) {
    var cards = s.upEl.querySelector('.cards');
    cards.innerHTML = picks.map(function (u, idx) {
      return '<button type="button" class="up-card" data-idx="' + idx + '">' +
        '<span class="k">' + (idx + 1) + '</span>' +
        '<span class="t">' + u.title + '</span>' +
        '<span class="d">' + (u.desc || '') + '</span>' +
        '</button>';
    }).join('');
    s.upEl._picks = picks;
    var rr = s.upEl.querySelector('.up-reroll');
    if (rr) {
      rr.textContent = '重掷（剩余 ' + s.rerolls + '）';
      rr.disabled = s.rerolls <= 0;
    }
    var lv = s.upEl.querySelector('.up-level');
    if (lv) lv.textContent = '波包等级 ' + s.level;
  }

  function hideUpgrade() {
    if (s.upEl) s.upEl.classList.remove('show');
  }

  function chooseUpgrade(idx) {
    if (s.state !== 'upgrade') return;
    var picks = s.upEl._picks || [];
    var u = picks[idx];
    if (!u) return;
    if (u.apply) u.apply();
    if (u.id !== 'heal') s.pendingLevels = Math.max(0, s.pendingLevels - 1);
    hideUpgrade();
    QM.SFX.upgrade();
    syncHud();
    if (s.pendingLevels > 0) {
      renderCards(rollPicks());
      s.state = 'upgrade';
      setTimeout(function () { if (s.upEl) s.upEl.classList.add('show'); }, 30);
      return;
    }
    s.state = 'running';
    s.last = 0;
    if (!s.raf) s.raf = requestAnimationFrame(loop);
  }

  function reroll() {
    if (s.state !== 'upgrade' || s.rerolls <= 0) return;
    s.rerolls -= 1;
    renderCards(rollPicks());
    QM.SFX.ui();
  }

  /* ---------- 攻击 ---------- */
  function nearestEnemy(x, y, maxD) {
    var best = null, bd = maxD ? maxD * maxD : Infinity;
    for (var i = 0; i < s.enemies.length; i++) {
      var d = dist2(x, y, s.enemies[i].x, s.enemies[i].y);
      if (d < bd) { bd = d; best = s.enemies[i]; }
    }
    return best;
  }

  function auraAttack() {
    var a = s.stats.aura, p = s.player, hitAny = false;
    for (var i = s.enemies.length - 1; i >= 0; i--) {
      var e = s.enemies[i];
      if (dist2(e.x, e.y, p.x, p.y) <= (a.radius + e.r) * (a.radius + e.r)) {
        hurtEnemy(e, a.dmg, '#5de4ff');
        hitAny = true;
      }
    }
    if (hitAny) QM.SFX.hit();
    s.rings.push({ x: p.x, y: p.y, r: 8, max: a.radius, life: 1, color: '#5de4ff' });
  }

  function boltAttack() {
    var t = nearestEnemy(s.player.x, s.player.y, 220);
    if (!t) return;
    s.bolts.push({ x: s.player.x, y: s.player.y, tx: t.x, ty: t.y, t: 0, speed: s.stats.bolt.speed, dmg: s.stats.bolt.dmg, target: t });
    QM.SFX.tick();
  }

  function chainAttack() {
    var start = nearestEnemy(s.player.x, s.player.y, 180);
    if (!start) return;
    var from = start, hitSet = [from], jumps = s.stats.chain.jumps + 1;
    for (var j = 0; j < jumps; j++) {
      var next = null, nd = 96 * 96;
      for (var i = 0; i < s.enemies.length; i++) {
        var e = s.enemies[i];
        if (hitSet.indexOf(e) >= 0) continue;
        var d = dist2(from.x, from.y, e.x, e.y);
        if (d < nd) { nd = d; next = e; }
      }
      if (!next) break;
      s.links.push({ a: from, b: next, life: 0.22 });
      hurtEnemy(next, s.stats.chain.dmg, '#ff6ec7');
      hitSet.push(next);
      from = next;
    }
    hurtEnemy(start, s.stats.chain.dmg, '#ff6ec7');
    QM.SFX.entangle();
  }

  function orbitalAttack(dt) {
    var o = s.stats.orb;
    if (o.count <= 0) return;
    o.angle += dt * 2.4;
    for (var k = 0; k < o.count; k++) {
      var ang = o.angle + k * Math.PI * 2 / o.count;
      var x = s.player.x + Math.cos(ang) * o.radius;
      var y = s.player.y + Math.sin(ang) * o.radius;
      for (var i = s.enemies.length - 1; i >= 0; i--) {
        var e = s.enemies[i];
        if (dist2(x, y, e.x, e.y) <= (e.r + 6) * (e.r + 6)) {
          if (!e._orbHit || s.elapsed - e._orbHit > 0.45) {
            e._orbHit = s.elapsed;
            hurtEnemy(e, o.dmg, '#b8ff6a');
          }
        }
      }
    }
  }

  function enemyBullet(e) {
    var ang = Math.atan2(s.player.y - e.y, s.player.x - e.x);
    s.bullets.push({ x: e.x, y: e.y, vx: Math.cos(ang) * 96, vy: Math.sin(ang) * 96, r: 3.4, life: 4 });
  }

  function bossBurst(e) {
    var n = 12;
    for (var i = 0; i < n; i++) {
      var a = i * Math.PI * 2 / n + Math.random() * 0.2;
      s.bullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 74, vy: Math.sin(a) * 74, r: 3.6, life: 5, boss: true });
    }
  }

  /* ---------- 更新 ---------- */
  function update(dt) {
    var p = s.player, st = s.stats;

    if (p.inv > 0) p.inv -= dt;
    if (p.dashCd > 0) p.dashCd -= dt;
    if (p.pushCd > 0) p.pushCd -= dt;
    if (p.burstCd > 0) p.burstCd -= dt;
    if (p.hurtFlash > 0) p.hurtFlash -= dt;
    if (s.shake > 0) s.shake -= dt;
    if (s.banner) { s.banner.life -= dt; if (s.banner.life <= 0) s.banner = null; }

    // 移动
    if (p.dashT > 0) {
      p.dashT -= dt;
      p.x += p.dashVX * dt;
      p.y += p.dashVY * dt;
    } else {
      var mx = 0, my = 0;
      if (s.keys.left) mx -= 1;
      if (s.keys.right) mx += 1;
      if (s.keys.up) my -= 1;
      if (s.keys.down) my += 1;
      if (s.touch && s.touch.active) {
        var tx = s.touch.x - p.x, ty = s.touch.y - p.y;
        var tl = Math.sqrt(tx * tx + ty * ty);
        if (tl > 6) { mx = tx / tl; my = ty / tl; }
      }
      if (mx || my) {
        var l = Math.sqrt(mx * mx + my * my) || 1;
        p.x += (mx / l) * st.speed * dt;
        p.y += (my / l) * st.speed * dt;
        if (mx !== 0) p.face = mx > 0 ? 1 : -1;
      }
    }
    p.x = clamp(p.x, 8, W - 8);
    p.y = clamp(p.y, 8, H - 8);

    // 生成
    s.spawnAcc += dt;
    if (s.spawnAcc >= spawnInterval()) {
      s.spawnAcc = 0;
      spawnBurst();
    }
    if (s.elapsed >= s.nextElite) { s.nextElite += 60; spawnElite(); }
    if (s.elapsed >= s.nextBoss) { s.nextBoss += 150; spawnBoss(); }

    // 敌人
    for (var i = s.enemies.length - 1; i >= 0; i--) {
      var e = s.enemies[i];
      var dx = p.x - e.x, dy = p.y - e.y;
      var d = Math.sqrt(dx * dx + dy * dy) || 1;
      var slow = 1;
      if (st.field.lvl > 0 && d < st.field.radius) slow = 1 - st.field.slow;
      if (e.stun > 0) { e.stun -= dt; slow *= 0.18; }
      e.wob += dt * 4;
      if (e.type === 'phonon') {
        var px = -dy / d, py = dx / d;
        e.x += (dx / d * e.speed + px * Math.sin(e.wob) * 46) * dt * slow;
        e.y += (dy / d * e.speed + py * Math.sin(e.wob) * 46) * dt * slow;
      } else if (e.type === 'observer') {
        if (d > 150) { e.x += dx / d * e.speed * dt * slow; e.y += dy / d * e.speed * dt * slow; }
        else if (d < 96) { e.x -= dx / d * e.speed * 0.7 * dt * slow; e.y -= dy / d * e.speed * 0.7 * dt * slow; }
        e.shootAcc -= dt;
        if (e.shootAcc <= 0) { e.shootAcc = 2.6; enemyBullet(e); }
      } else if (e.boss) {
        if (d > 56) { e.x += dx / d * e.speed * dt; e.y += dy / d * e.speed * dt; }
        e.shootAcc -= dt;
        if (e.shootAcc <= 0) { e.shootAcc = 2.1; bossBurst(e); }
      } else {
        e.x += dx / d * e.speed * dt * slow;
        e.y += dy / d * e.speed * dt * slow;
      }
      if (e.flash > 0) e.flash -= dt;

      if (dist2(e.x, e.y, p.x, p.y) <= (e.r + p.r) * (e.r + p.r)) {
        if (p.dashT > 0) { /* 闪避穿过 */ }
        else hurtPlayer();
      }
    }

    // 敌人子弹
    for (var b = s.bullets.length - 1; b >= 0; b--) {
      var bl = s.bullets[b];
      bl.x += bl.vx * dt; bl.y += bl.vy * dt; bl.life -= dt;
      if (bl.life <= 0 || bl.x < -20 || bl.x > W + 20 || bl.y < -20 || bl.y > H + 20) {
        s.bullets.splice(b, 1); continue;
      }
      if (dist2(bl.x, bl.y, p.x, p.y) <= (p.r + bl.r) * (p.r + bl.r)) {
        s.bullets.splice(b, 1);
        hurtPlayer();
      }
    }

    // 玩家射线
    for (var q = s.bolts.length - 1; q >= 0; q--) {
      var bo = s.bolts[q];
      var tg = bo.target;
      if (!tg || s.enemies.indexOf(tg) < 0) {
        var nt = nearestEnemy(bo.x, bo.y, 260);
        if (nt) { bo.target = nt; bo.tx = nt.x; bo.ty = nt.y; }
        else { s.bolts.splice(q, 1); continue; }
      }
      bo.tx = bo.target.x; bo.ty = bo.target.y;
      var bdx = bo.tx - bo.x, bdy = bo.ty - bo.y;
      var bd = Math.sqrt(bdx * bdx + bdy * bdy) || 1;
      bo.x += bdx / bd * bo.speed * dt;
      bo.y += bdy / bd * bo.speed * dt;
      if (bd < 10) {
        hurtEnemy(bo.target, bo.dmg, '#5de4ff');
        burst(bo.x, bo.y, '#5de4ff', 5, 60);
        s.bolts.splice(q, 1);
      }
    }

    // 攻击节奏
    var a = st.aura;
    a.acc += dt;
    if (a.acc >= a.every) { a.acc = 0; auraAttack(); }
    if (st.bolt.lvl > 0) {
      st.bolt.acc += dt;
      if (st.bolt.acc >= st.bolt.every) { st.bolt.acc = 0; boltAttack(); }
    }
    if (st.chain.lvl > 0) {
      st.chain.acc += dt;
      if (st.chain.acc >= st.chain.every) { st.chain.acc = 0; chainAttack(); }
    }
    orbitalAttack(dt);

    // 经验球
    for (var o = s.orbs.length - 1; o >= 0; o--) {
      var ob = s.orbs[o];
      ob.t += dt;
      var od = Math.sqrt(dist2(ob.x, ob.y, p.x, p.y)) || 1;
      if (od < st.pickup) {
        ob.x += (p.x - ob.x) / od * 260 * dt;
        ob.y += (p.y - ob.y) / od * 260 * dt;
      } else {
        ob.x += ob.vx * dt; ob.y += ob.vy * dt;
        ob.vx *= 0.94; ob.vy *= 0.94;
      }
      if (od < 12) {
        s.orbs.splice(o, 1);
        QM.SFX.eat();
        gainXp(ob.v);
      }
    }

    // 能量碎片
    for (var sh = s.shards.length - 1; sh >= 0; sh--) {
      var sd = s.shards[sh];
      sd.t += dt;
      if (dist2(sd.x, sd.y, p.x, p.y) < 16 * 16) {
        s.shards.splice(sh, 1);
        p.hp = Math.min(st.maxHp, p.hp + 1);
        QM.SFX.upgrade();
        burst(sd.x, sd.y, '#b8ff6a', 10, 70);
        syncHud();
      }
    }

    // 视觉粒子
    for (var k = s.bits.length - 1; k >= 0; k--) {
      var bit = s.bits[k];
      bit.life -= dt;
      bit.x += bit.vx * dt; bit.y += bit.vy * dt;
      bit.vx *= 0.9; bit.vy *= 0.9;
      if (bit.life <= 0) s.bits.splice(k, 1);
    }
    for (var r = s.rings.length - 1; r >= 0; r--) {
      var rg = s.rings[r];
      rg.life -= dt * 2.6;
      rg.r += (rg.max - rg.r) * dt * 6;
      if (rg.life <= 0) s.rings.splice(r, 1);
    }
    for (var l = s.links.length - 1; l >= 0; l--) {
      s.links[l].life -= dt;
      if (s.links[l].life <= 0) s.links.splice(l, 1);
    }

    s.elapsed += dt;
    if (Math.floor(s.elapsed * 4) % 4 === 0) syncHud();
  }

  /* ---------- 绘制 ---------- */
  function draw(now) {
    ctx.clearRect(0, 0, W, H);

    // 风暴暗角
    var vg = ctx.createRadialGradient(W / 2, H / 2, W * 0.28, W / 2, H / 2, W * 0.78);
    vg.addColorStop(0, 'rgba(6,11,21,0)');
    vg.addColorStop(1, 'rgba(6,11,21,.72)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    // 背景网格
    ctx.fillStyle = 'rgba(93,228,255,.06)';
    for (var gx = 16; gx < W; gx += 32) {
      for (var gy = 16; gy < H; gy += 32) ctx.fillRect(gx, gy, 1, 1);
    }

    var p = s.player, st = s.stats;
    var shakeX = s.shake > 0 ? rnd(-2, 2) : 0, shakeY = s.shake > 0 ? rnd(-2, 2) : 0;
    ctx.save();
    ctx.translate(shakeX, shakeY);

    // 势阱场
    if (st.field.lvl > 0) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, st.field.radius, 0, 6.283);
      ctx.fillStyle = 'rgba(169,139,255,.05)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(169,139,255,.22)';
      ctx.setLineDash([4, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 概率云
    var auraPulse = 0.5 + 0.5 * Math.sin(now / 260);
    ctx.beginPath();
    ctx.arc(p.x, p.y, st.aura.radius, 0, 6.283);
    ctx.fillStyle = 'rgba(93,228,255,.06)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(93,228,255,' + (0.26 + auraPulse * 0.16).toFixed(3) + ')';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.lineWidth = 1;

    // 波环
    s.rings.forEach(function (r) {
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, 6.283);
      ctx.strokeStyle = hexA(r.color, r.life * 0.5);
      ctx.stroke();
    });

    // 经验球
    s.orbs.forEach(function (o) {
      var pu = 0.7 + 0.3 * Math.sin(now / 160 + o.t * 6);
      ctx.fillStyle = 'rgba(93,228,255,' + (0.16 * pu).toFixed(2) + ')';
      ctx.fillRect(o.x - 5, o.y - 5, 10, 10);
      ctx.fillStyle = 'rgba(93,228,255,' + (0.6 + pu * 0.4).toFixed(2) + ')';
      ctx.fillRect(o.x - 2.5, o.y - 2.5, 5, 5);
    });

    // 能量碎片
    s.shards.forEach(function (sd) {
      var pu = 0.6 + 0.4 * Math.sin(now / 140);
      ctx.fillStyle = 'rgba(184,255,106,' + pu.toFixed(2) + ')';
      ctx.fillRect(sd.x - 4, sd.y - 4, 8, 8);
      ctx.fillStyle = 'rgba(184,255,106,.25)';
      ctx.fillRect(sd.x - 7, sd.y - 7, 14, 14);
    });

    // 纠缠链
    s.links.forEach(function (lk) {
      ctx.beginPath();
      ctx.moveTo(lk.a.x, lk.a.y);
      var mx = (lk.a.x + lk.b.x) / 2 + rnd(-6, 6);
      var my = (lk.a.y + lk.b.y) / 2 + rnd(-6, 6);
      ctx.quadraticCurveTo(mx, my, lk.b.x, lk.b.y);
      ctx.strokeStyle = hexA('#ff6ec7', Math.max(0, lk.life / 0.22));
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.lineWidth = 1;
    });

    // 敌人
    s.enemies.forEach(function (e) { drawEnemy(e, now); });

    // 敌人子弹
    s.bullets.forEach(function (b) {
      ctx.fillStyle = b.boss ? '#ff5d6c' : '#ff9ad5';
      ctx.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
      ctx.fillStyle = hexA(b.boss ? '#ff5d6c' : '#ff9ad5', 0.25);
      ctx.fillRect(b.x - b.r * 2.2, b.y - b.r * 2.2, b.r * 4.4, b.r * 4.4);
    });

    // 坍缩射线
    s.bolts.forEach(function (bo) {
      ctx.strokeStyle = 'rgba(93,228,255,.85)';
      ctx.beginPath();
      ctx.moveTo(bo.x, bo.y);
      ctx.lineTo(bo.x + (bo.tx - bo.x) / 8, bo.y + (bo.ty - bo.y) / 8);
      ctx.stroke();
      ctx.fillStyle = '#d8fbff';
      ctx.fillRect(bo.x - 2, bo.y - 2, 4, 4);
    });

    // 轨道电子
    if (st.orb.count > 0) {
      for (var k = 0; k < st.orb.count; k++) {
        var ang = st.orb.angle + k * Math.PI * 2 / st.orb.count;
        var ox = p.x + Math.cos(ang) * st.orb.radius;
        var oy = p.y + Math.sin(ang) * st.orb.radius;
        ctx.fillStyle = 'rgba(184,255,106,.28)';
        ctx.fillRect(ox - 5, oy - 5, 10, 10);
        ctx.fillStyle = '#b8ff6a';
        ctx.fillRect(ox - 2.5, oy - 2.5, 5, 5);
      }
    }

    // 玩家
    drawPlayer(p, now);

    // 粒子
    s.bits.forEach(function (bit) {
      ctx.fillStyle = hexA(bit.color, Math.max(0, bit.life * 2.2));
      ctx.fillRect(bit.x - 1.5, bit.y - 1.5, 3, 3);
    });

    ctx.restore();

    // 顶部经验条
    var xpPct = Math.max(0, Math.min(1, s.xp / s.xpNeed));
    ctx.fillStyle = 'rgba(4,8,15,.65)';
    ctx.fillRect(0, 0, W, 4);
    ctx.fillStyle = 'rgba(93,228,255,.85)';
    ctx.fillRect(0, 0, W * xpPct, 4);
    ctx.fillStyle = 'rgba(216,251,255,.25)';
    ctx.fillRect(W * xpPct - 1, 0, 2, 4);

    // 横幅
    if (s.banner) {
      var al = Math.min(1, s.banner.life);
      ctx.font = '13px "PingFang SC", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(4,8,15,.72)';
      var tw = ctx.measureText(s.banner.text).width;
      ctx.fillRect(W / 2 - tw / 2 - 10, 22, tw + 20, 22);
      ctx.fillStyle = hexA('#ffd166', al);
      ctx.fillText(s.banner.text, W / 2, 37);
      ctx.textAlign = 'start';
    }

    // 技能栏（三个主动技能 + 冷却）
    drawSkills(p, st);
  }

  var CHIPS = [
    { key: 'SP', color: '#5de4ff', cd: function (p) { return p.dashCd; }, max: function (st) { return st.dashCd; } },
    { key: 'Q', color: '#b8ff6a', locked: function (st) { return !st.push.unlocked; }, cd: function (p) { return p.pushCd; }, max: function (st) { return st.push.cd * st.cdMul; } },
    { key: 'E', color: '#ff6ec7', locked: function (st) { return !st.burst.unlocked; }, cd: function (p) { return p.burstCd; }, max: function (st) { return st.burst.cd * st.cdMul; } }
  ];
  var CHIP = { size: 26, gap: 7, x: 10, y: 0 };

  function chipRect(i) {
    return { x: CHIP.x + i * (CHIP.size + CHIP.gap), y: CHIP.y, w: CHIP.size, h: CHIP.size };
  }

  function drawSkills(p, st) {
    CHIP.y = H - CHIP.size - 10;
    for (var i = 0; i < CHIPS.length; i++) {
      var c = CHIPS[i], r = chipRect(i);
      var locked = c.locked ? c.locked(st) : false;
      var cd = Math.max(0, c.cd(p)), max = Math.max(0.001, c.max(st));
      var ready = !locked && cd <= 0;
      ctx.fillStyle = ready ? 'rgba(10,26,38,.92)' : 'rgba(6,12,20,.92)';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeStyle = ready ? c.color : 'rgba(120,145,170,.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
      ctx.fillStyle = ready ? c.color : 'rgba(140,165,195,.55)';
      ctx.font = '11px "SF Mono", Menlo, monospace';
      ctx.textAlign = 'center';
      if (locked) {
        // 小锁：锁体 + 锁梁
        ctx.fillStyle = 'rgba(150,172,198,.6)';
        ctx.fillRect(r.x + 8, r.y + 13, 10, 7);
        ctx.strokeStyle = 'rgba(150,172,198,.6)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(r.x + 13, r.y + 13, 3.4, Math.PI, 0);
        ctx.stroke();
      } else {
        ctx.fillText(c.key, r.x + r.w / 2, r.y + r.h / 2 + 2);
        if (cd > 0) {
          var frac = 1 - cd / max;
          ctx.fillStyle = 'rgba(6,12,20,.62)';
          ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, (r.h - 2) * (1 - frac));
          ctx.fillStyle = 'rgba(220,240,255,.92)';
          ctx.font = '8px "SF Mono", Menlo, monospace';
          ctx.fillText(cd >= 10 ? cd.toFixed(0) : cd.toFixed(1), r.x + r.w / 2, r.y + r.h - 4);
        }
      }
      ctx.textAlign = 'start';
    }
  }

  function drawEnemy(e, now) {
    var flash = e.flash > 0;
    var col = flash ? '#ffffff' : e.color;
    ctx.save();
    if (e.boss) {
      ctx.translate(e.x, e.y);
      ctx.rotate(now / 700);
      ctx.strokeStyle = hexA(col, 0.6);
      ctx.beginPath();
      for (var i = 0; i < 6; i++) {
        var a = i * Math.PI / 3;
        ctx.lineTo(Math.cos(a) * e.r, Math.sin(a) * e.r);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,93,108,.18)';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.fillRect(-5, -5, 10, 10);
      ctx.restore();
      hpBar(e);
      return;
    }
    if (e.type === 'phonon') {
      ctx.translate(e.x, e.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = col;
      ctx.fillRect(-e.r, -e.r, e.r * 2, e.r * 2);
      ctx.restore();
      return;
    }
    if (e.type === 'observer') {
      ctx.translate(e.x, e.y);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, -e.r - 1);
      ctx.lineTo(e.r + 1, e.r);
      ctx.lineTo(-e.r - 1, e.r);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#1b0d12';
      ctx.fillRect(-2, -1, 4, 3);
      ctx.restore();
      return;
    }
    if (e.type === 'hadron' || e.elite) {
      ctx.translate(e.x, e.y);
      ctx.fillStyle = col;
      ctx.beginPath();
      for (var k = 0; k < 6; k++) {
        var ang = k * Math.PI / 3 - Math.PI / 2;
        ctx.lineTo(Math.cos(ang) * e.r, Math.sin(ang) * e.r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(4,8,15,.45)';
      ctx.fillRect(-3, -3, 3, 3);
      ctx.fillRect(1, -3, 3, 3);
      ctx.restore();
      hpBar(e);
      return;
    }
    // electron / splitter / 小碎裂
    ctx.fillStyle = col;
    ctx.fillRect(e.x - e.r + 1, e.y - e.r + 1, (e.r - 1) * 2, (e.r - 1) * 2);
    ctx.fillStyle = 'rgba(4,8,15,.55)';
    ctx.fillRect(e.x - 3, e.y - 2, 2, 2);
    ctx.fillRect(e.x + 1, e.y - 2, 2, 2);
    ctx.restore();
  }

  function hpBar(e) {
    if (e.maxHp <= 2) return;
    var w = e.r * 2, x = e.x - e.r, y = e.y - e.r - 6;
    ctx.fillStyle = 'rgba(4,8,15,.7)';
    ctx.fillRect(x, y, w, 3);
    ctx.fillStyle = e.elite ? '#ffb347' : '#ff5d6c';
    ctx.fillRect(x, y, w * Math.max(0, e.hp / e.maxHp), 3);
  }

  function drawPlayer(p, now) {
    var blink = p.inv > 0 && Math.floor(now / 80) % 2 === 0;

    // 外圈光晕 + 旋转虚线环，保证人堆里也认得出
    var glow = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, 26);
    glow.addColorStop(0, 'rgba(93,228,255,.42)');
    glow.addColorStop(1, 'rgba(93,228,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 26, 0, 6.283);
    ctx.fill();

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(now / 900);
    ctx.strokeStyle = 'rgba(216,251,255,.5)';
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, 6.283);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 主体
    ctx.fillStyle = blink ? 'rgba(216,251,255,.5)' : '#5de4ff';
    ctx.fillRect(p.x - 7, p.y - 7, 14, 14);
    ctx.fillStyle = '#eafeff';
    ctx.fillRect(p.x - 4, p.y - 4, 8, 8);
    ctx.fillStyle = '#071a24';
    ctx.fillRect(p.x - 2.5, p.y - 3, 2, 2.5);
    ctx.fillRect(p.x + 1, p.y - 3, 2, 2.5);
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.fillRect(p.x - 7, p.y - 7, 2, 2);
    ctx.fillRect(p.x + 5, p.y - 7, 2, 2);

    // 闪避残影
    if (p.dashT > 0) {
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#5de4ff';
      ctx.fillRect(p.x - p.dashVX * 0.03 - 5, p.y - p.dashVY * 0.03 - 5, 10, 10);
      ctx.globalAlpha = 1;
    }
  }

  function hexA(hex, a) {
    if (!hex || hex.charAt(0) !== '#') return 'rgba(255,255,255,' + a + ')';
    var r = parseInt(hex.substr(1, 2), 16), g = parseInt(hex.substr(3, 2), 16), b = parseInt(hex.substr(5, 2), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')';
  }

  /* ---------- 主循环 ---------- */
  function loop(t) {
    s.raf = null;
    if (s.state !== 'running') return;
    if (!s.last) s.last = t;
    var dt = Math.min(0.05, (t - s.last) / 1000);
    s.last = t;
    update(dt);
    draw(t);
    if (s.state === 'running') s.raf = requestAnimationFrame(loop);
  }

  /* ---------- 键位 ---------- */
  function bindKeys() {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
  }
  function unbindKeys() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
  }
  function onKeyDown(e) {
    if (s.state !== 'running' && s.state !== 'upgrade' && s.state !== 'paused') return;
    var k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') s.keys.left = true;
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') s.keys.right = true;
    else if (k === 'ArrowUp' || k === 'w' || k === 'W') s.keys.up = true;
    else if (k === 'ArrowDown' || k === 's' || k === 'S') s.keys.down = true;
    else if (k === ' ' || k === 'Shift') { dash(); e.preventDefault(); }
    else if (k === 'q' || k === 'Q') { doPush(); e.preventDefault(); }
    else if (k === 'e' || k === 'E') { doBurst(); e.preventDefault(); }
    else if (k === 'r' || k === 'R') { if (s.state === 'upgrade') reroll(); }
  }
  function onKeyUp(e) {
    var k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') s.keys.left = false;
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') s.keys.right = false;
    else if (k === 'ArrowUp' || k === 'w' || k === 'W') s.keys.up = false;
    else if (k === 'ArrowDown' || k === 's' || k === 'S') s.keys.down = false;
  }

  function dash() {
    var p = s.player;
    if (s.state !== 'running' || p.dashCd > 0 || p.dashT > 0) return;
    var mx = 0, my = 0;
    if (s.keys.left) mx -= 1;
    if (s.keys.right) mx += 1;
    if (s.keys.up) my -= 1;
    if (s.keys.down) my += 1;
    if (!mx && !my) mx = p.face;
    var l = Math.sqrt(mx * mx + my * my) || 1;
    p.dashVX = mx / l * 470;
    p.dashVY = my / l * 470;
    p.dashT = 0.17;
    p.dashCd = s.stats.dashCd;
    p.inv = Math.max(p.inv, 0.24);
    QM.SFX.tunnel();
  }

  /* ---------- 主动技能 ---------- */
  function skillReady(cd) { return s.state === 'running' && cd <= 0; }

  function doPush() {
    var p = s.player, st = s.stats, sk = st.push;
    if (!sk.unlocked) { QM.toast('还没解锁「相位击退」：升级时选中它才能用'); return; }
    if (!skillReady(p.pushCd)) return;
    p.pushCd = sk.cd * st.cdMul;
    s.rings.push({ x: p.x, y: p.y, r: 10, max: sk.radius, life: 1, color: '#b8ff6a' });
    burst(p.x, p.y, '#b8ff6a', 18, 150);
    s.shake = 0.16;
    QM.SFX.tunnel();
    s.enemies.forEach(function (e) {
      var dx = e.x - p.x, dy = e.y - p.y;
      var d = Math.sqrt(dx * dx + dy * dy) || 1;
      if (d > sk.radius + e.r) return;
      var falloff = 1 - d / (sk.radius + e.r);
      var k = sk.knock * (0.45 + falloff * 0.55);
      e.x += dx / d * k;
      e.y += dy / d * k;
      e.stun = Math.max(e.stun || 0, sk.stun);
    });
  }

  function doBurst() {
    var p = s.player, st = s.stats, sk = st.burst;
    if (!sk.unlocked) { QM.toast('还没解锁「坍缩爆裂」：升级时选中它才能用'); return; }
    if (!skillReady(p.burstCd)) return;
    p.burstCd = sk.cd * st.cdMul;
    s.rings.push({ x: p.x, y: p.y, r: 12, max: sk.radius, life: 1, color: '#ff6ec7' });
    s.rings.push({ x: p.x, y: p.y, r: 6, max: sk.radius * 0.7, life: 1, color: '#ffffff' });
    burst(p.x, p.y, '#ff6ec7', 30, 220);
    burst(p.x, p.y, '#d8fbff', 12, 120);
    s.shake = 0.34;
    QM.SFX.wave();
    var dmg = st.aura.dmg * 1.5;   // 只相当于 1.5 次普攻，随概率云升级成长
    s.enemies.slice().forEach(function (e) {
      var d = Math.sqrt(dist2(e.x, e.y, p.x, p.y));
      if (d > sk.radius + e.r) return;
      hurtEnemy(e, dmg, '#ff6ec7');
    });
  }

  /* ---------- 对外接口 ---------- */
  QM.games.survivor = {
    id: 'survivor',
    title: '波包幸存者',
    sub: '无尽模式 · 越活越难，五套攻击自己长出来',
    size: { w: W, h: H },
    hud: [
      { id: 'hudTime', label: '存活', value: '0:00' },
      { id: 'hudHp', label: '生命', value: '3 / 3', wrap: 'hudHpWrap' },
      { id: 'hudLevel', label: '波包等级', value: '1' },
      { id: 'hudKills', label: '击杀', value: '0' }
    ],
    legend:
      '<span><i class="pkt"></i>你的波包</span>' +
      '<span><i class="aura"></i>概率云 / 势阱</span>' +
      '<span><i class="enemy"></i>噪声粒子</span>' +
      '<span><i class="hp" style="background:#b8ff6a"></i>能量碎片（回血）</span>' +
      '<span><i class="pkt"></i>左下三格 = 空格 / Q / E（Q、E 需升级解锁）</span>',
    keys: '<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 移动 · <kbd>空格</kbd> 闪避 · <kbd>Q</kbd> 相位击退 · <kbd>E</kbd> 坍缩爆裂 · <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> 选升级 · <kbd>R</kbd> 重掷 · <kbd>Esc</kbd> 退出</span>',
    intro: {
      title: '退相干风暴来了',
      text: '没有终点，也没有倒计时：只有你、越刷越多的噪声，和一路变强的攻击。' +
        '吃经验球升级，五套攻击会自动生长；打到后面还有精英守卫和退相干核心来砸场子。',
      btn: '开始演化',
      hint: '空格闪避开局就有；Q 击退、E 爆裂要先在升级里抽到解锁。也可点左下三格。'
    },

    open: function (sh) {
      shell = sh;
      cv = document.getElementById('stage');
      ctx = cv.getContext('2d');
      reset();
      bindKeys();

      s.upEl = document.createElement('div');
      s.upEl.className = 'upgrade';
      s.upEl.innerHTML = '<h3>波包演化 · 三选一</h3>' +
        '<p class="up-sub"><span class="up-level">波包等级 1</span> · 按 1 / 2 / 3 或点击卡片</p>' +
        '<div class="cards"></div>' +
        '<button type="button" class="up-reroll">重掷（剩余 1）</button>';
      shell.extra.appendChild(s.upEl);
      s.upEl.addEventListener('click', function (e) {
        var card = e.target.closest ? e.target.closest('.up-card') : null;
        if (card) { chooseUpgrade(Number(card.getAttribute('data-idx'))); return; }
        if (e.target.closest && e.target.closest('.up-reroll')) reroll();
      });
      draw(performance.now());
    },

    start: function () {
      reset();
      s.state = 'running';
      s.running = true;
      s.last = 0;
      if (s.raf) cancelAnimationFrame(s.raf);
      s.raf = requestAnimationFrame(loop);
      syncHud();
    },

    stop: function () {
      s.running = false;
      s.state = 'idle';
      if (s.raf) cancelAnimationFrame(s.raf);
      s.raf = null;
      unbindKeys();
    },

    hidden: function () {
      if (s.state === 'running') s.state = 'paused';
    },

    key: function (k) {
      if (s.state === 'upgrade') {
        if (k === '1' || k === '2' || k === '3') { chooseUpgrade(Number(k) - 1); return true; }
        if (k === 'r' || k === 'R') { reroll(); return true; }
        return false;
      }
      if (s.state === 'paused') {
        s.state = 'running';
        s.last = 0;
        if (!s.raf) s.raf = requestAnimationFrame(loop);
      }
      return false;
    },

    pointer: function (type, x, y) {
      if (type === 'down') {
        for (var i = 0; i < CHIPS.length; i++) {
          var r = chipRect(i);
          if (x >= r.x - 3 && x <= r.x + r.w + 3 && y >= r.y - 3 && y <= r.y + r.h + 3) {
            if (i === 0) dash(); else if (i === 1) doPush(); else doBurst();
            return;
          }
        }
        s.touch = { x: x, y: y, active: true }; return;
      }
      if (type === 'move' && s.touch) { s.touch.x = x; s.touch.y = y; return; }
      if (type === 'up') s.touch = null;
    },

    state: s,
    stats: function () { return s.stats; }
  };
})();
