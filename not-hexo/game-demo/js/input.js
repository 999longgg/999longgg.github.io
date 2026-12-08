'use strict';

// ===== 键盘输入 =====
const keys = {};
window.addEventListener('keydown', e => {
  if (['KeyW','KeyS','KeyJ','KeyK','Space','Enter','Escape','ArrowUp','ArrowDown'].includes(e.code)) e.preventDefault();
  if (keys[e.code]) return;
  keys[e.code] = true;
  if (state === S.PLAY) {
    if (e.code === 'KeyJ') useField();
    if (e.code === 'KeyK') fireIon();
    if (e.code === 'Escape') backToMenu();
  }
});
window.addEventListener('keyup', e => { keys[e.code] = false; });

// ===== 界面按钮 =====
$('btn-start').onclick = () => { state = S.CONFIRM; showScreen('confirm'); };
$('btn-knowledge').onclick = () => { state = S.KNOWLEDGE; showScreen('knowledge'); };
$('btn-back').onclick = () => showResult('back');
$('btn-tutorial').onclick = () => startGame(true);
$('btn-easy').onclick = () => startGame(false, false);
$('btn-hard').onclick = () => startGame(false, true);
$('btn-cancel').onclick = () => { state = S.MENU; showScreen('menu'); };
$('btn-knowledge-back').onclick = () => { state = S.MENU; showScreen('menu'); };
$('btn-retry').onclick = () => startGame(tutorialMode, hardMode);
$('btn-result-menu').onclick = () => { state = S.MENU; showTouchControls(false); showScreen('menu'); };

// ===== 触控按键 =====
function bindTap(el, fn) {
  if (!el) return;
  el.addEventListener('touchstart', e => { e.preventDefault(); fn(); }, { passive: false });
  el.addEventListener('mousedown', e => { e.preventDefault(); fn(); });
}
// 手机端：在画布上滑动直接移动电子（1:1 跟随；竖屏旋转后滑动轴自动映射）
let dragId = null, dragLast = null;
const gameCanvas = $('game');
gameCanvas.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' || dragId !== null) return;
  dragId = e.pointerId;
  dragLast = { x: e.clientX, y: e.clientY };
  try { gameCanvas.setPointerCapture(e.pointerId); } catch (err) { /* 合成事件无活动指针时忽略 */ }
});
gameCanvas.addEventListener('pointermove', e => {
  if (e.pointerId !== dragId || !dragLast) return;
  const dx = e.clientX - dragLast.x, dy = e.clientY - dragLast.y;
  dragLast = { x: e.clientX, y: e.clientY };
  if (!G || state !== S.PLAY || finLocked()) return;
  const s = stageFit.s || 1;
  const dLogical = stageFit.portrait ? -dx / s : dy / s;
  G.ey = Math.max(24, Math.min(CH - 24, G.ey + dLogical));
});
function dragEnd(e) { if (e.pointerId === dragId) { dragId = null; dragLast = null; } }
gameCanvas.addEventListener('pointerup', dragEnd);
gameCanvas.addEventListener('pointercancel', dragEnd);
bindTap($('tc-field'), useField);
bindTap($('tc-ion'), fireIon);
bindTap($('tc-menu'), () => { if (state === S.PLAY) backToMenu(); });