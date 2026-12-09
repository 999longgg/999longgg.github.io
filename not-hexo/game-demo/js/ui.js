'use strict';

// ===== 界面切换 =====
const screens = {
  menu: $('menu-screen'),
  confirm: $('confirm-screen'),
  knowledge: $('knowledge-screen'),
  result: $('result-screen'),
};
const touchControls = $('touch-controls');
function showScreen(name) {
  for (const k in screens) screens[k].classList.toggle('hidden', k !== name);
  if (name !== 'result') stopScoreSettlement();
  hideIntro();
}
function hideAllScreens() {
  for (const k in screens) screens[k].classList.add('hidden');
  stopScoreSettlement();
}
function showTouchControls(show) {
  touchControls.classList.toggle('hidden', !show);
}

// ===== 教程机制 tip：跟随新事物运动，显示 5 秒后渐隐 500ms =====
// 显示期间时间流速降为 5%，渐隐开始时恢复原速
const tipEl = $('tutorial-tip');
const TIP_SHOW_MS = 5000, TIP_FADE_MS = 500, TIP_SLOW = 0.05;
let tip = null;

function tipAnchor(tg) {
  const L = G.level;
  switch (tg.kind) {
    case 'electron': return { x: G.ex, y: G.ey };
    case 'photon':   return L.photons[tg.i];
    case 'field':    { const f = L.fields[tg.i]; return { x: f.x + f.w / 2, y: f.y }; }
    case 'ion':      return L.ions[tg.i];
    case 'barrier':  { const b = L.barriers[tg.i]; return { x: b.x + b.w0 / 2, y: 170 }; }
    case 'enemy':    return L.enemies[tg.i];
    case 'nucleus':  return L.nucleus;
  }
}

function openIntro(ev, t) {
  if (tip) finishTip();
  G.introIndex++;
  G.timeScale = TIP_SLOW;
  $('tt-title').textContent = ev.t;
  $('tt-text').innerHTML = ev.d;
  tipEl.classList.remove('hidden', 'fading', 'below');
  tip = { target: ev.target, t0: t, fading: false, w: tipEl.offsetWidth, h: tipEl.offsetHeight };
  positionTip();
}

function finishTip() {
  tip = null;
  tipEl.classList.add('hidden');
  tipEl.classList.remove('fading');
  if (G) G.timeScale = 1;
}
function hideIntro() { finishTip(); }

// 每帧由 render 调用：跟随锚点实体，计时渐隐与关闭（用真实时间，不受 5% 流速影响）
function updateTip(t) {
  if (!tip) return;
  const age = t - tip.t0;
  if (!tip.fading && age >= TIP_SHOW_MS) {
    tip.fading = true;
    tipEl.classList.add('fading');
    G.timeScale = 1;
  }
  if (age >= TIP_SHOW_MS + TIP_FADE_MS) { finishTip(); return; }
  positionTip();
}

function positionTip() {
  const a = tipAnchor(tip.target);
  const sx = a.x - camX(), sy = a.y;
  const w = tip.w, h = tip.h;
  const left = Math.max(8, Math.min(CW - w - 8, sx - w / 2));
  let top = sy - h - 34;
  const below = top < 8;
  if (below) top = Math.min(CH - h - 8, sy + 34);
  tipEl.classList.toggle('below', below);
  tipEl.style.left = Math.round(left) + 'px';
  tipEl.style.top = Math.round(top) + 'px';
  tipEl.style.setProperty('--ax', Math.round(Math.max(12, Math.min(w - 12, sx - left))) + 'px');
}

// ===== 结果页 =====
function showResult(kind) {
  hideIntro();
  stopScoreSettlement();
  $('score-board').classList.add('hidden');
  screens.result.classList.toggle('with-score', kind === 'win');
  const title = $('result-title'), sub = $('result-sub');
  const modeTag = tutorialMode ? '教程' : (hardMode ? '困难模式' : '简单模式');
  if (kind === 'win') {
    title.textContent = '通关成功！';
    title.className = 'result-title win';
    sub.textContent = modeTag + ' · 电子与原子核结合，完成了一次完整的强激光场冒险。';
    SFX.win();
  } else if (kind === 'lose') {
    title.textContent = '挑战失败';
    title.className = 'result-title lose';
    sub.textContent = modeTag + ' · ' + ((G && G.loseReason) || '');
  } else {
    title.textContent = '返回AI教材';
    title.className = 'result-title';
    sub.textContent = '（演示版）进度已存档，请回到AI教材页面继续等待生成。';
  }
  state = S.RESULT;
  showTouchControls(false);
  showScreen('result');
  if (kind === 'win') startScoreSettlement();
}

function backToMenu() {
  hideIntro();
  stopScoreSettlement();
  state = S.MENU;
  showTouchControls(false);
  showScreen('menu');
}