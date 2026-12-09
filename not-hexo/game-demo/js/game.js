'use strict';

// ===== 状态 =====
const S = { MENU:0, CONFIRM:1, KNOWLEDGE:2, PLAY:3, RESULT:4 };
let state = S.MENU;
let tutorialMode = false;
let hardMode = false;

// ===== 游戏变量 =====
let G = null;
let hintMsg = { text:'', t0:0 };
// 提示计时用墙钟：不受 timeScale 慢速拉伸，跨局也不会因 G.now 归零复活
function flashHint(t) { hintMsg = { text:t, t0: performance.now() }; }

// 隧穿判定：E ≥ 0.9V 直接隧穿（κ=√(2m(V-E))/ħ 很小，垒内衰减极慢）；
// 否则需 J 变薄（W 减半 → 指数项 -2κW 变 -κW，概率 T 升为 √T）
function tunnelOk(energy, b, thinned) { return thinned || energy >= 0.9 * b.v; }

// 滚动速度：基础 180px/s，驶过电场后 5 秒内 270px/s
const SCROLL = 180, BOOST_SCROLL = 270, BOOST_MS = 5000;

// ===== 结束动画参数 =====
const FIN_DECEL_DIST = 200;    // 原子核距画布中心该距离时画布开始线性减速
const FIN_TRIGGER = 64;        // 电子到达 nucleus.x - 64 触发完成动画
const FIN_ORBIT_R = 128;       // 环绕轨道半径
const FIN_SPIRAL_MS = 1000;    // 螺旋入轨时长
const FIN_ORBIT_MS = 3000;     // 入轨后环绕时长，到时弹结算
const FIN_OMEGA = 3.0;         // 轨道角速度 rad/s

// 相机世界坐标：正常滚动跟随电子（电子固定在屏幕 x=160）；结束动画期间由状态机接管
function camX() {
  if (!G) return 0;
  return G.finale ? G.finale.camX : G.ex - 160;
}
function finLocked() {
  return G && G.finale && (G.finale.phase === 'spiral' || G.finale.phase === 'orbit');
}

function startGame(tutorial, hard) {
  tutorialMode = tutorial;
  hardMode = !!hard;
  fitStage();
  const L = makeLevel(tutorial, hardMode);
  G = {
    level: L,
    ex: 0,            // 电子世界坐标 x
    ey: CH / 2,       // 电子 y
    energy: 100,
    ions: 0,
    fieldCharges: L.barriers.length,   // 外加电场次数 = 势垒数量
    projectiles: [],
    effects: [],
    carried: [],      // 已拾取跟随中的离子（世界坐标，平滑吸附到电子身后槽位）
    charging: [],     // 消耗中：加速冲向电子的离子
    shake: null,      // 屏幕晃动 {t0,dur,amp}
    time: 0,          // 游戏时钟（毫秒），教学 tip 显示期间以 5% 流速推进
    now: 0,
    boostUntil: 0,    // 电场给予的滚动加速截止时间
    timeScale: 1,     // 时间流速（教学 tip 显示期间 0.05，渐隐开始恢复 1）
    introIndex: 0,
    loseReason: '',
    finale: null,     // 结束动画状态机（decel → approach → spiral → orbit）
    score: newScore(),   // 分数体系：各事件累计分（能量分通关时结算）
  };
  hideIntro();
  hintMsg = { text:'', t0:0 };
  L.photons.forEach(p => p.taken = false);
  L.fields.forEach(f => f.used = false);
  L.ions.forEach(i => i.taken = false);
  L.enemies.forEach((e, i) => { e.alive = true; e.phase = i * 1.7; e.r = 16; });
  L.barriers.forEach(b => { b.passed = false; b.thinnedUntil = 0; b.flashT = 0; });
  state = S.PLAY;
  hideAllScreens();
  showTouchControls(isTouchDevice());
  if (isTouchDevice()) flashHint('滑动屏幕上下移动电子');
}

function lose(reason) {
  G.loseReason = reason;
  state = S.RESULT;
  showTouchControls(false);
  SFX.lose();
  showResult('lose');
}

// ===== 技能 =====
function useField() {
  if (!G || state !== S.PLAY || finLocked()) return;
  if (G.fieldCharges <= 0) { flashHint('外加电场次数已用完'); return; }
  let best = null;
  for (const b of G.level.barriers) {
    if (b.passed) continue;
    const d = b.x - G.ex;
    if (d >= -20 && d <= 1000 && (!best || d < best.d)) best = { b, d };
  }
  if (!best) { flashHint('前方 1000px 内没有势垒'); return; }
  // 该垒已变薄或箭头在途时不重复消耗次数（保住每垒一次变薄机会）
  if (G.now < best.b.thinnedUntil ||
      G.effects.some(e => e.type === 'fieldpierce' && e.b === best.b && !e.thinned)) {
    flashHint('该势垒已在变薄中');
    return;
  }
  G.fieldCharges--;
  // 变薄不立即生效：箭头尖端生长到势垒中心时才触发（见 update 的 fieldpierce 判定）
  G.effects.push({
    type: 'fieldpierce', x: best.b.x,
    x0: best.b.x - 20, x1: best.b.x + best.b.w0 * 0.5 + 20,
    triggerX: best.b.x + best.b.w0 / 2, b: best.b, thinned: false,
    ys: [119, 194, 270, 346, 421], t0: G.now,
  });
  SFX.field();
}

function fireIon() {
  if (!G || state !== S.PLAY || finLocked()) return;
  if (G.ions <= 0) { flashHint('没有离子，先拾取绿色离子'); return; }
  if (G.energy <= 10) { flashHint('能量不足（发射光子需 >10）'); return; }
  G.ions--;
  G.energy -= 10;
  const io = G.carried.pop();
  G.charging.push({ x: io.x, y: io.y, sp: 160 });
}

// ===== 携带离子跟随 =====
// 槽位：电子身后每列最多 3 个（列内垂直居中），新离子加入时旧离子平滑让位
function updateCarried(dt) {
  const k = 1 - Math.exp(-18 * dt);
  let idx = 0, left = G.carried.length, col = 0;
  while (left > 0) {
    const cnt = Math.min(3, left);
    for (let j = 0; j < cnt; j++) {
      const io = G.carried[idx++];
      const tx = G.ex - 26 - col * 28;
      const ty = G.ey + (j - (cnt - 1) / 2) * 28;
      io.x += (tx - io.x) * k;
      io.y += (ty - io.y) * k;
    }
    left -= cnt; col++;
  }
}

// ===== 粒子爆发（白色离子冲撞 / 红色敌人碎屑，0.5s 生命周期，末段 40% 渐隐） =====
function makeBurst(type, x, y) {
  const parts = [];
  const n = type === 'ionburst' ? 14 : 16;
  for (let i = 0; i < n; i++) {
    if (type === 'ionburst') {
      const a = Math.random() * Math.PI * 2;
      parts.push({ a, sp: 60 + Math.random() * 110, r: 1.5 + Math.random() * 1.8 });
    } else {
      parts.push({
        vx: (Math.random() * 2 - 1) * 70,
        vy: -30 + Math.random() * 70,
        r: 1.5 + Math.random() * 2,
        c: ['#ff6b6b', '#ff9d9d', '#ffb3b3'][i % 3],
      });
    }
  }
  return { type, x, y, t0: G.now, parts };
}

// 贯穿箭头尖端世界 x：420ms 内 u² 加速生长
function pierceTip(e, now) {
  const u = Math.min(1, (now - e.t0) / 420);
  return e.x0 + (e.x1 - e.x0) * u * u;
}

function shakeOffset() {
  if (!G || !G.shake) return null;
  const age = (G.now - G.shake.t0) / G.shake.dur;
  if (age >= 1) { G.shake = null; return null; }
  const a = G.shake.amp * (1 - age);
  return { x: (Math.random() * 2 - 1) * a, y: (Math.random() * 2 - 1) * a };
}

// ===== 结束动画 =====
// decel：原子核距画布中心 ≤200px 时进入。画布速度随时间线性减到 0（历时 T=2d/v0），
//        恰好在原子核到达画布中心时停住；电子世界速度保持 v0 不变，
//        因此相对画布向右的速度从 0 线性加速到 v0，与原滚动速度衔接。
// approach：画布已停，电子以 v0 向右滑行，直到 nucleus.x - 64。
// spiral：从当前位置沿螺旋线（半径 smoothstep 过渡到 128）切入圆轨道；
//         电子高于原子核中心 → 顺时针（屏幕坐标 y 向下，角度递增），低于 → 逆时针。
// orbit：沿半径 128 的圆轨道环绕 3 秒后弹出结算。
function updateFinale(dt) {
  const f = G.finale, N = G.level.nucleus;
  const el = G.now - f.t0;
  if (f.phase === 'decel') {
    const u = Math.min(1, el / f.T);
    f.camX = f.cam0 + f.d0 * (2 * u - u * u);   // ∫v0(1-t/T)dt，u=1 时恰好前进 d0
    G.ex = f.ex0 + 2 * f.d0 * u;                // 世界速度恒为 v0
    if (u >= 1) { f.phase = 'approach'; f.camX = N.x - CW / 2; }
  } else if (f.phase === 'approach') {
    G.ex += f.v0 * dt;
    if (G.ex >= N.x - FIN_TRIGGER) {
      const dx = G.ex - N.x, dy = G.ey - N.y;
      f.phase = 'spiral'; f.t0 = G.now;
      f.a0 = Math.atan2(dy, dx);
      f.r0 = Math.hypot(dx, dy);
      f.dir = G.ey < N.y ? 1 : -1;
      G.effects.push({ type: 'capture', x: N.x, y: N.y, t0: G.now });
      SFX.capture();
    }
  } else if (f.phase === 'spiral') {
    const p = Math.min(1, el / FIN_SPIRAL_MS);
    const ease = p * p * (3 - 2 * p);
    const r = f.r0 + (FIN_ORBIT_R - f.r0) * ease;
    const a = f.a0 + f.dir * FIN_OMEGA * el / 1000;
    G.ex = N.x + Math.cos(a) * r;
    G.ey = N.y + Math.sin(a) * r;
    if (p >= 1) { f.phase = 'orbit'; f.t0 = G.now; f.a1 = a; }
  } else {
    const a = f.a1 + f.dir * FIN_OMEGA * el / 1000;
    G.ex = N.x + Math.cos(a) * FIN_ORBIT_R;
    G.ey = N.y + Math.sin(a) * FIN_ORBIT_R;
    if (el >= FIN_ORBIT_MS) {
      G.score.energy = Math.round(G.energy) * 10;   // 能量值得分 = 剩余能量 × 10
      state = S.RESULT;
      showResult('win');
      return;
    }
  }
  f.trail.push({ x: G.ex, y: G.ey });
  if (f.trail.length > 36) f.trail.shift();
}

// ===== 更新 =====
function update(dt, t) {
  dt *= G.timeScale;
  G.time += dt * 1000;
  G.now = G.time;
  if (tutorialMode) {
    const ev = G.level.intros[G.introIndex];
    if (ev && G.ex >= ev.x) openIntro(ev, t);
  }
  const L = G.level;
  const N = L.nucleus;
  // 原子核屏幕 x = N.x - (G.ex - 160)，距中心 = N.x - G.ex - (CW/2 - 160)
  if (!G.finale && N.x - G.ex - (CW / 2 - 160) <= FIN_DECEL_DIST) {
    const v0 = G.now < G.boostUntil ? BOOST_SCROLL : SCROLL;
    const d0 = Math.max(1, N.x - G.ex - (CW / 2 - 160));
    G.finale = {
      phase: 'decel', v0, d0, T: 2 * d0 / v0 * 1000, t0: G.now,
      ex0: G.ex, cam0: G.ex - 160, camX: G.ex - 160, trail: [],
    };
  }
  const locked = finLocked();

  if (!locked) {
    if (keys['KeyW']) G.ey -= 300 * dt;
    if (keys['KeyS']) G.ey += 300 * dt;
    G.ey = Math.max(24, Math.min(CH - 24, G.ey));
  }
  if (G.finale) updateFinale(dt);
  else G.ex += (G.now < G.boostUntil ? BOOST_SCROLL : SCROLL) * dt;
  if (state !== S.PLAY) return;   // updateFinale 已弹结算
  updateCarried(dt);

  // 箭头尖端到达势垒中心才变薄：此刻起算 8s 时效，并触发势垒闪白
  for (const e of G.effects) {
    if (e.type !== 'fieldpierce' || e.thinned) continue;
    if (pierceTip(e, G.now) >= e.triggerX) {
      e.thinned = true;
      e.durMs = (G.now - e.t0) + 8000;
      if (!e.b.passed) {
        e.b.thinnedUntil = G.now + 8000;
        e.b.flashT = G.now;
        G.shake = { t0: G.now, dur: 320, amp: 6 };
        SFX.thin();
        addScore('thin', e.b.x + e.b.w0 / 2, G.ey);
      }
    }
  }

  if (!locked) {
    G.energy -= (hardMode ? 3 : 1.5) * dt;
    if (G.energy <= 0) { G.energy = 0; return lose('能量耗尽，电子被强场俘获'); }

    for (const p of L.photons) {
      if (p.taken) continue;
      if (Math.hypot(p.x - G.ex, p.y - G.ey) < 24) {
        p.taken = true;
        G.energy += 15;
        G.effects.push({ type:'pickup', x:p.x, y:p.y, t0:G.now });
        addScore('photon', p.x, p.y);
        SFX.photon();
      }
    }
    for (const f of L.fields) {
      if (f.used) continue;
      if (G.ex >= f.x && G.ex <= f.x + f.w && Math.abs(G.ey - f.y) < 32) {
        f.used = true;
        G.energy += 20;
        G.boostUntil = G.now + BOOST_MS;
        G.effects.push({ type:'fieldpass', x:f.x + f.w / 2, y:f.y, t0:G.now });
        addScore('field', f.x + f.w / 2, f.y);
        SFX.fieldpass();
      }
    }
    for (const io of L.ions) {
      if (io.taken) continue;
      if (Math.hypot(io.x - G.ex, io.y - G.ey) < 24) {
        io.taken = true;
        G.ions++;
        G.carried.push({ x: io.x, y: io.y });
        G.effects.push({ type:'pickup', x:io.x, y:io.y, t0:G.now });
        addScore('ion', io.x, io.y);
        SFX.ion();
      }
    }
    for (const b of L.barriers) {
      if (b.passed) continue;
      if (G.ex >= b.x) {
        const thinned = G.now < b.thinnedUntil;
        if (tunnelOk(G.energy, b, thinned)) {
          b.passed = true;
          G.effects.push({ type:'tunnel', x:b.x, y:G.ey, t0:G.now });
          addScore('tunnel', b.x + (thinned ? b.w0 * 0.25 : b.w0 * 0.5), G.ey);
          SFX.tunnel();
        } else {
          return lose('能量不足（E < 0.9V）且势垒未变薄，无法隧穿');
        }
      }
    }
  }
  for (const e of L.enemies) {
    if (!e.alive) continue;
    e.y = e.by + Math.sin(G.now / G.level.osc.period + e.phase) * G.level.osc.amp;
    if (!locked && Math.hypot(e.x - G.ex, e.y - G.ey) < e.r + 10) {
      return lose('电子被杂质原子捕获');
    }
  }
  // 消耗中的离子：加速冲向电子中心，命中瞬间震屏 + 白色粒子 + 发射光子
  for (const c of G.charging) {
    const dx = G.ex - c.x, dy = G.ey - c.y;
    const d = Math.hypot(dx, dy);
    c.sp += 4200 * dt;
    const step = c.sp * dt;
    if (d <= Math.max(6, step)) {
      c.dead = true;
      G.shake = { t0: G.now, dur: 240, amp: 7 };
      G.effects.push(makeBurst('ionburst', G.ex, G.ey));
      G.projectiles.push({ x: G.ex + 20, y: G.ey, vx: 900, trail: [] });
      SFX.fire();
    } else {
      c.x += dx / d * step;
      c.y += dy / d * step;
    }
  }
  G.charging = G.charging.filter(c => !c.dead);

  for (const pr of G.projectiles) {
    pr.x += pr.vx * dt;
    pr.trail.push({ x: pr.x, y: pr.y });
    if (pr.trail.length > 8) pr.trail.shift();
    for (const e of L.enemies) {
      if (!e.alive) continue;
      if (Math.hypot(e.x - pr.x, e.y - pr.y) < e.r + 8) {
        e.alive = false;
        pr.dead = true;
        G.shake = { t0: G.now, dur: 260, amp: 8 };
        G.effects.push(makeBurst('enemyburst', e.x, e.y));
        addScore('enemy', e.x, e.y);
        SFX.ionize();
      }
    }
  }
  G.projectiles = G.projectiles.filter(p => !p.dead && p.x < G.ex + CW + 100);
}