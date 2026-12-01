'use strict';

// ===== DOM =====
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const CW = canvas.width, CH = canvas.height;
const $ = id => document.getElementById(id);
const screens = {
  menu: $('menu-screen'),
  confirm: $('confirm-screen'),
  knowledge: $('knowledge-screen'),
  result: $('result-screen'),
};
const touchControls = $('touch-controls');
function showScreen(name) {
  for (const k in screens) screens[k].classList.toggle('hidden', k !== name);
}
function hideAllScreens() {
  for (const k in screens) screens[k].classList.add('hidden');
}
function showTouchControls(show) {
  touchControls.classList.toggle('hidden', !show);
}

// ===== 舞台适配：竖屏手机整体旋转 90° 横屏铺满 =====
const stage = $('game-stage');
const STAGE_W = 960, STAGE_H = 540;
function isTouchDevice() {
  return window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
}
function fitStage() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const rotate = vh > vw && isTouchDevice();   // 竖屏手机 → 旋转 90°
  let s;
  if (rotate) {
    // 旋转后视觉尺寸为 STAGE_H*s × STAGE_W*s，需塞进 vw × vh
    s = Math.min(vw / STAGE_H, vh / STAGE_W);
    stage.style.transform = 'rotate(90deg) scale(' + s + ')';
  } else {
    // 横屏/桌面：等比缩放不旋转
    s = Math.min(1, vw / STAGE_W, vh / STAGE_H);
    stage.style.transform = 'scale(' + s + ')';
  }
  // 绕舞台中心变换，把中心对齐屏幕中心
  stage.style.left = (vw / 2 - STAGE_W / 2) + 'px';
  stage.style.top = (vh / 2 - STAGE_H / 2) + 'px';
}
window.addEventListener('resize', fitStage);
window.addEventListener('orientationchange', fitStage);
fitStage();

// ===== 状态 =====
const S = { MENU:0, CONFIRM:1, KNOWLEDGE:2, PLAY:3, RESULT:4 };
let state = S.MENU;
let tutorialMode = false;

// ===== 关卡数据 =====
function makeLevel(tutorial) {
  if (tutorial) {
    return {
      len: 4200,
      nucleus: { x: 3800, y: CH / 2 },
      photons: [ {x:400,y:200}, {x:550,y:400}, {x:2200,y:250}, {x:3400,y:300} ],
      fields:  [ {x:800,w:180}, {x:2900,w:180} ],
      ions:    [ {x:1200,y:320}, {x:3100,y:250} ],
      enemies: [ {x:1800,by:300}, {x:3000,by:200} ],
      barriers:[ {x:1500,w0:90}, {x:2600,w0:110} ],
      hints: [
        {x:60,   t:'W / S 控制电子上下移动'},
        {x:700,  t:'穿过电场区域可获得能量'},
        {x:1150, t:'拾取离子（绿色方块）'},
        {x:1430, t:'按 J 释放外加电场，使前方势垒变薄'},
        {x:1750, t:'按 K 与离子结合，发射光子消灭敌人'},
        {x:2540, t:'W0 ≤ W1 时电子可隧穿势垒'},
      ],
    };
  }
  return {
    len: 7000,
    nucleus: { x: 6600, y: CH / 2 },
    photons: [ {x:350,y:150},{x:600,y:420},{x:1400,y:250},{x:2900,y:250},
               {x:4050,y:300},{x:4900,y:450},{x:6000,y:300},{x:6200,y:150} ],
    fields:  [ {x:900,w:180},{x:3100,w:180},{x:5450,w:180} ],
    ions:    [ {x:1700,y:320},{x:3500,y:200},{x:4700,y:300} ],
    enemies: [ {x:2400,by:180},{x:2750,by:420},{x:3700,by:350},{x:3950,by:150},
               {x:4500,by:250},{x:4800,by:420},{x:5000,by:180},{x:5900,by:200},{x:6100,by:400} ],
    barriers:[ {x:2100,w0:90},{x:4200,w0:110},{x:5200,w0:130} ],
    hints: [],
  };
}

// ===== 游戏变量 =====
let G = null;
let hintMsg = { text:'', t0:0 };
function flashHint(t) { hintMsg = { text:t, t0: performance.now() }; }

// 隧穿宽度 W1：电子能量越低，可隧穿的势垒越宽
function w1Of(energy) { return 80 + (100 - energy); }

function startGame(tutorial) {
  tutorialMode = tutorial;
  const L = makeLevel(tutorial);
  G = {
    level: L,
    ex: 0,            // 电子世界坐标 x
    ey: CH / 2,       // 电子 y
    energy: 100,
    ions: 0,
    fieldCharges: 3,
    projectiles: [],
    effects: [],
    now: performance.now(),
    loseReason: '',
  };
  L.photons.forEach(p => p.taken = false);
  L.fields.forEach(f => f.used = false);
  L.ions.forEach(i => i.taken = false);
  L.enemies.forEach((e, i) => { e.alive = true; e.phase = i * 1.7; e.r = 16; });
  L.barriers.forEach(b => { b.passed = false; b.thinnedUntil = 0; });
  state = S.PLAY;
  hideAllScreens();
  showTouchControls(true);
}

function lose(reason) {
  G.loseReason = reason;
  state = S.RESULT;
  showTouchControls(false);
  showResult('lose');
}

function showResult(kind) {
  const title = $('result-title'), sub = $('result-sub');
  if (kind === 'win') {
    title.textContent = '通关成功！';
    title.className = 'result-title win';
    sub.textContent = '电子与原子核结合，完成了一次完整的强激光场冒险。';
  } else if (kind === 'lose') {
    title.textContent = '挑战失败';
    title.className = 'result-title lose';
    sub.textContent = (G && G.loseReason) || '';
  } else {
    title.textContent = '返回AI教材';
    title.className = 'result-title';
    sub.textContent = '（演示版）进度已存档，请回到AI教材页面继续等待生成。';
  }
  state = S.RESULT;
  showTouchControls(false);
  showScreen('result');
}

// ===== 技能 =====
function useField() {
  if (!G || state !== S.PLAY) return;
  if (G.fieldCharges <= 0) { flashHint('外加电场次数已用完'); return; }
  let best = null;
  for (const b of G.level.barriers) {
    if (b.passed) continue;
    const d = b.x - G.ex;
    if (d >= -20 && d <= 1000 && (!best || d < best.d)) best = { b, d };
  }
  if (!best) { flashHint('前方 1000px 内没有势垒'); return; }
  best.b.thinnedUntil = G.now + 8000;
  G.fieldCharges--;
  G.effects.push({ type:'field', x: best.b.x, y: CH / 2, t0: G.now });
}

function fireIon() {
  if (!G || state !== S.PLAY) return;
  if (G.ions <= 0) { flashHint('没有离子，先拾取绿色离子'); return; }
  if (G.energy <= 10) { flashHint('能量不足（发射光子需 >10）'); return; }
  G.ions--;
  G.energy -= 10;
  G.projectiles.push({ x: G.ex + 20, y: G.ey, vx: 700 });
  G.effects.push({ type:'recombine', x: G.ex, y: G.ey, t0: G.now });
}

// ===== 输入 =====
const keys = {};
window.addEventListener('keydown', e => {
  if (['KeyW','KeyS','KeyJ','KeyK','Space','Enter','Escape','ArrowUp','ArrowDown'].includes(e.code)) e.preventDefault();
  if (keys[e.code]) return;
  keys[e.code] = true;
  if (state === S.PLAY) {
    if (e.code === 'KeyJ') useField();
    if (e.code === 'KeyK') fireIon();
    if (e.code === 'Escape') { state = S.MENU; showTouchControls(false); showScreen('menu'); }
  }
});
window.addEventListener('keyup', e => { keys[e.code] = false; });

$('btn-start').onclick = () => { state = S.CONFIRM; showScreen('confirm'); };
$('btn-knowledge').onclick = () => { state = S.KNOWLEDGE; showScreen('knowledge'); };
$('btn-back').onclick = () => showResult('back');
$('btn-tutorial').onclick = () => startGame(true);
$('btn-direct').onclick = () => startGame(false);
$('btn-cancel').onclick = () => { state = S.MENU; showScreen('menu'); };
$('btn-knowledge-back').onclick = () => { state = S.MENU; showScreen('menu'); };
$('btn-retry').onclick = () => startGame(tutorialMode);
$('btn-result-menu').onclick = () => { state = S.MENU; showTouchControls(false); showScreen('menu'); };

// ===== 移动端触控按键 =====
function bindHold(el, key) {
  const on = e => { e.preventDefault(); keys[key] = true; el.classList.add('pressed'); };
  const off = e => { e.preventDefault(); keys[key] = false; el.classList.remove('pressed'); };
  el.addEventListener('touchstart', on, { passive: false });
  el.addEventListener('touchend', off, { passive: false });
  el.addEventListener('touchcancel', off, { passive: false });
  el.addEventListener('mousedown', on);
  el.addEventListener('mouseup', off);
  el.addEventListener('mouseleave', off);
}
bindHold($('tc-up'), 'KeyW');
bindHold($('tc-down'), 'KeyS');
$('tc-field').addEventListener('touchstart', e => { e.preventDefault(); useField(); }, { passive: false });
$('tc-field').addEventListener('mousedown', e => { e.preventDefault(); useField(); });
$('tc-ion').addEventListener('touchstart', e => { e.preventDefault(); fireIon(); }, { passive: false });
$('tc-ion').addEventListener('mousedown', e => { e.preventDefault(); fireIon(); });
$('tc-menu').addEventListener('touchstart', e => {
  e.preventDefault();
  if (state === S.PLAY) { state = S.MENU; showTouchControls(false); showScreen('menu'); }
}, { passive: false });
$('tc-menu').addEventListener('mousedown', e => {
  e.preventDefault();
  if (state === S.PLAY) { state = S.MENU; showTouchControls(false); showScreen('menu'); }
});

// ===== 更新 =====
function update(dt, t) {
  G.now = t;
  G.ex += 120 * dt;
  if (keys['KeyW']) G.ey -= 300 * dt;
  if (keys['KeyS']) G.ey += 300 * dt;
  G.ey = Math.max(24, Math.min(CH - 24, G.ey));

  G.energy -= 1.5 * dt;
  if (G.energy <= 0) { G.energy = 0; return lose('能量耗尽，电子被强场俘获'); }

  const L = G.level;
  for (const p of L.photons) {
    if (p.taken) continue;
    if (Math.hypot(p.x - G.ex, p.y - G.ey) < 24) {
      p.taken = true;
      G.energy = Math.min(100, G.energy + 15);
      G.effects.push({ type:'pickup', x:p.x, y:p.y, t0:t });
    }
  }
  for (const f of L.fields) {
    if (f.used) continue;
    if (G.ex >= f.x && G.ex <= f.x + f.w) {
      f.used = true;
      G.energy = Math.min(100, G.energy + 20);
      G.effects.push({ type:'fieldpass', x:f.x + f.w / 2, y:CH/2, t0:t });
    }
  }
  for (const io of L.ions) {
    if (io.taken) continue;
    if (Math.hypot(io.x - G.ex, io.y - G.ey) < 24 && G.ions < 3) {
      io.taken = true;
      G.ions++;
      G.effects.push({ type:'pickup', x:io.x, y:io.y, t0:t });
    }
  }
  for (const e of L.enemies) {
    if (!e.alive) continue;
    e.y = e.by + Math.sin(t / 700 + e.phase) * 45;
    if (Math.hypot(e.x - G.ex, e.y - G.ey) < e.r + 10) {
      return lose('电子被杂质原子捕获');
    }
  }
  for (const pr of G.projectiles) {
    pr.x += pr.vx * dt;
    for (const e of L.enemies) {
      if (!e.alive) continue;
      if (Math.hypot(e.x - pr.x, e.y - pr.y) < e.r + 8) {
        e.alive = false;
        pr.dead = true;
        G.effects.push({ type:'ionize', x:e.x, y:e.y, t0:t });
      }
    }
  }
  G.projectiles = G.projectiles.filter(p => !p.dead && p.x < G.ex + CW + 100);
  for (const b of L.barriers) {
    if (b.passed) continue;
    if (G.ex >= b.x) {
      const effW = (t < b.thinnedUntil) ? b.w0 * 0.5 : b.w0;
      const W1 = w1Of(G.energy);
      if (effW <= W1) {
        b.passed = true;
        G.effects.push({ type:'tunnel', x:b.x, y:G.ey, t0:t });
      } else {
        return lose('势垒过厚（W0 > W1），无法隧穿');
      }
    }
  }
  if (G.ex >= L.nucleus.x) {
    state = S.RESULT;
    showResult('win');
  }
}

// ===== 渲染 =====
function render(t) {
  ctx.clearRect(0, 0, CW, CH);
  if (state !== S.PLAY || !G) { drawIdle(t); return; }
  const camX = G.ex - 160;

  ctx.fillStyle = '#070b1c';
  ctx.fillRect(0, 0, CW, CH);
  ctx.fillStyle = 'rgba(77,163,255,0.15)';
  const spacing = 80;
  const off = -(camX % spacing);
  for (let x = off; x < CW; x += spacing)
    for (let y = 40; y < CH; y += 80)
      ctx.fillRect(x, y, 2, 2);

  // 电场区域
  for (const f of G.level.fields) {
    const sx = f.x - camX;
    if (sx + f.w < -50 || sx > CW + 50) continue;
    ctx.fillStyle = f.used ? 'rgba(77,255,255,0.05)' : 'rgba(77,255,255,0.12)';
    ctx.fillRect(sx, 0, f.w, CH);
    ctx.strokeStyle = f.used ? 'rgba(77,255,255,0.2)' : 'rgba(77,255,255,0.5)';
    ctx.lineWidth = 2;
    for (let y = 30; y < CH; y += 60) {
      ctx.beginPath();
      ctx.moveTo(sx + 15, y);
      ctx.lineTo(sx + f.w - 15, y);
      ctx.lineTo(sx + f.w - 25, y - 6);
      ctx.moveTo(sx + f.w - 15, y);
      ctx.lineTo(sx + f.w - 25, y + 6);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(77,255,255,0.7)';
    ctx.font = '12px sans-serif';
    ctx.fillText('电场区 +20', sx + 8, 16);
  }

  // 势垒
  for (const b of G.level.barriers) {
    const thinned = t < b.thinnedUntil;
    const w = thinned ? b.w0 * 0.5 : b.w0;
    const sx = b.x - camX;
    if (sx + b.w0 < -50 || sx > CW + 50) continue;
    ctx.fillStyle = thinned ? 'rgba(180,120,255,0.55)' : 'rgba(120,110,180,0.5)';
    ctx.fillRect(sx, 0, w, CH);
    ctx.strokeStyle = thinned ? '#c79bff' : '#6b64a0';
    ctx.lineWidth = 1;
    ctx.strokeRect(sx, 0, w, CH);
    ctx.fillStyle = '#cbb8ff';
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('势垒 W0=' + Math.round(w), sx + w / 2, 24);
    if (thinned) ctx.fillText('外加电场生效中', sx + w / 2, 42);
    ctx.textAlign = 'left';
  }

  // 光子（拾取）
  for (const p of G.level.photons) {
    if (p.taken) continue;
    const sx = p.x - camX;
    if (sx < -30 || sx > CW + 30) continue;
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath(); ctx.arc(sx, p.y, 9, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,77,0.5)';
    ctx.beginPath(); ctx.arc(sx, p.y, 13 + Math.sin(t / 200) * 2, 0, 7); ctx.stroke();
  }

  // 离子
  for (const io of G.level.ions) {
    if (io.taken) continue;
    const sx = io.x - camX;
    if (sx < -30 || sx > CW + 30) continue;
    ctx.fillStyle = '#5dff9e';
    ctx.fillRect(sx - 10, io.y - 10, 20, 20);
    ctx.strokeStyle = 'rgba(93,255,158,0.5)';
    ctx.strokeRect(sx - 14, io.y - 14, 28, 28);
  }

  // 敌人
  for (const e of G.level.enemies) {
    if (!e.alive) continue;
    const sx = e.x - camX;
    if (sx < -40 || sx > CW + 40) continue;
    ctx.fillStyle = '#ff6b6b';
    ctx.beginPath();
    ctx.moveTo(sx, e.y - e.r);
    ctx.lineTo(sx + e.r, e.y + e.r);
    ctx.lineTo(sx - e.r, e.y + e.r);
    ctx.closePath();
    ctx.fill();
  }

  // 发射的光子弹
  for (const pr of G.projectiles) {
    const sx = pr.x - camX;
    ctx.fillStyle = '#fff3a0';
    ctx.beginPath(); ctx.arc(sx, pr.y, 6, 0, 7); ctx.fill();
  }

  // 原子核（终点）
  const nx = G.level.nucleus.x - camX;
  if (nx < CW + 100) {
    ctx.fillStyle = '#ff9d5c';
    ctx.beginPath(); ctx.arc(nx, G.level.nucleus.y, 34, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd9a0';
    for (let i = 0; i < 5; i++) {
      const a = i * 1.256 + t / 1000;
      ctx.beginPath();
      ctx.arc(nx + Math.cos(a) * 14, G.level.nucleus.y + Math.sin(a) * 14, 6, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = '#ffd9a0';
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('原子核', nx, G.level.nucleus.y - 44);
    ctx.textAlign = 'left';
  }

  // 电子
  ctx.fillStyle = '#4da3ff';
  ctx.shadowColor = '#4da3ff';
  ctx.shadowBlur = 18;
  ctx.beginPath(); ctx.arc(160, G.ey, 10, 0, 7); ctx.fill();
  ctx.shadowBlur = 0;

  drawEffects(t);

  // 教程提示
  for (const h of G.level.hints) {
    const sx = h.x - camX;
    if (sx < -300 || sx > CW) continue;
    ctx.fillStyle = 'rgba(232,236,255,0.9)';
    ctx.font = '15px sans-serif';
    ctx.fillText(h.t, sx, 60);
  }

  drawHUD(t);

  if (hintMsg.text && t - hintMsg.t0 < 1800) {
    ctx.fillStyle = 'rgba(255,217,77,0.95)';
    ctx.font = '16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(hintMsg.text, CW / 2, CH - 30);
    ctx.textAlign = 'left';
  }
}

function drawEffects(t) {
  G.effects = G.effects.filter(e => t - e.t0 < 900);
  for (const e of G.effects) {
    const age = (t - e.t0) / 900;
    const sx = e.x - (G.ex - 160);
    if (sx < -100 || sx > CW + 100) continue;
    ctx.globalAlpha = 1 - age;
    if (e.type === 'tunnel') {
      ctx.strokeStyle = '#c79bff';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sx, e.y, 20 + age * 60, 0, 7); ctx.stroke();
    } else if (e.type === 'ionize') {
      ctx.strokeStyle = '#ff6b6b';
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const a = i * 1.047;
        ctx.beginPath();
        ctx.moveTo(sx + Math.cos(a) * 10, e.y + Math.sin(a) * 10);
        ctx.lineTo(sx + Math.cos(a) * (20 + age * 40), e.y + Math.sin(a) * (20 + age * 40));
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = e.type === 'field' ? '#c79bff' : '#ffd94d';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx, e.y, 12 + age * 30, 0, 7); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

function drawHUD(t) {
  ctx.fillStyle = 'rgba(20,27,61,0.85)';
  ctx.fillRect(12, 12, 250, 64);
  ctx.strokeStyle = '#2a3568';
  ctx.strokeRect(12, 12, 250, 64);
  ctx.fillStyle = '#9aa7d9';
  ctx.font = '13px sans-serif';
  ctx.fillText('能量 E = ' + Math.round(G.energy), 22, 30);
  ctx.fillStyle = '#1c2547';
  ctx.fillRect(22, 38, 200, 12);
  const efrac = G.energy / 100;
  ctx.fillStyle = efrac > 0.5 ? '#7dff9e' : efrac > 0.25 ? '#ffd94d' : '#ff6b6b';
  ctx.fillRect(22, 38, 200 * efrac, 12);
  ctx.fillStyle = '#9aa7d9';
  ctx.fillText('离子 ×' + G.ions + '（K 结合发光）  外加电场 ×' + G.fieldCharges + '（J 释放）', 22, 66);

  // 最近势垒信息
  let nb = null, nd = Infinity;
  for (const b of G.level.barriers) {
    if (b.passed) continue;
    const d = b.x - G.ex;
    if (d >= 0 && d < nd) { nd = d; nb = b; }
  }
  if (nb && nd < 900) {
    const thinned = t < nb.thinnedUntil;
    const effW = thinned ? nb.w0 * 0.5 : nb.w0;
    const W1 = w1Of(G.energy);
    const ok = effW <= W1;
    ctx.fillStyle = 'rgba(20,27,61,0.85)';
    ctx.fillRect(CW / 2 - 160, 12, 320, 34);
    ctx.strokeStyle = '#2a3568';
    ctx.strokeRect(CW / 2 - 160, 12, 320, 34);
    ctx.fillStyle = ok ? '#7dff9e' : '#ff6b6b';
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('W0=' + Math.round(effW) + '  W1=' + Math.round(W1) + ' → ' + (ok ? '可隧穿' : '不可隧穿（按J变薄）'), CW / 2, 34);
    ctx.textAlign = 'left';
  }

  if (!isTouchDevice()) {
    ctx.fillStyle = 'rgba(154,167,217,0.8)';
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('按ESC返回主菜单', CW - 16, 28);
    ctx.textAlign = 'left';
  }
}

function drawIdle(t) {
  ctx.fillStyle = '#070b1c';
  ctx.fillRect(0, 0, CW, CH);
  ctx.fillStyle = 'rgba(77,163,255,0.12)';
  for (let x = 20; x < CW; x += 80)
    for (let y = 20; y < CH; y += 80)
      ctx.fillRect(x, y, 2, 2);
}

// ===== 主循环 =====
let lastT = performance.now();
function loop(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000);
  lastT = t;
  if (state === S.PLAY && G) update(dt, t);
  render(t);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
