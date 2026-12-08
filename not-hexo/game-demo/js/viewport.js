'use strict';

// ===== 设备与视口 =====
function isTouchDevice() {
  const ua = navigator.userAgent || '';
  // 注意：不能用 'ontouchstart' in window 判断——桌面 Chrome 也会暴露这个属性
  return (navigator.maxTouchPoints || 0) > 0
    || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
    || /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|MicroMessenger/i.test(ua);
}
function viewport() {
  const de = document.documentElement;
  const w = de.clientWidth || window.innerWidth || 0;
  const h = de.clientHeight || window.innerHeight || 0;
  return { w: w, h: h };
}

// ===== 舞台适配：竖屏整体旋转 90° 横屏铺满 =====
const stage = $('game-stage');
const STAGE_W = 960, STAGE_H = 540;
let stageFit = { s: 1, portrait: false };
function fitStage() {
  if (!stage) return;
  const vp = viewport();
  const vw = vp.w || 1, vh = vp.h || 1;
  const portrait = vh > vw;
  let s, tf;
  if (portrait) {
    // 旋转后视觉尺寸为 STAGE_H*s × STAGE_W*s，需塞进 vw × vh
    s = Math.min(2, vw / STAGE_H, vh / STAGE_W);
    tf = 'rotate(90deg) scale(' + s + ')';
  } else {
    // 桌面/横屏：铺满窗口，最多放大到 2 倍（= 1920×1080），正好对应后备缓冲分辨率
    s = Math.min(2, vw / STAGE_W, vh / STAGE_H);
    tf = 'scale(' + s + ')';
  }
  stageFit = { s, portrait };
  stage.style.transform = tf;
  // 绕舞台中心变换，把中心对齐屏幕中心
  stage.style.left = (vw / 2 - STAGE_W / 2) + 'px';
  stage.style.top = (vh / 2 - STAGE_H / 2) + 'px';
  document.documentElement.style.setProperty('--stage-scale', String(s));
}
window.addEventListener('resize', fitStage);
window.addEventListener('orientationchange', () => setTimeout(fitStage, 120));
if (window.visualViewport) window.visualViewport.addEventListener('resize', fitStage);
fitStage();
setTimeout(fitStage, 60);
setTimeout(fitStage, 350);

// ===== 移动端全屏（进入页面即尝试，失败则由首次手势补触发） =====
function lockLandscape() {
  try {
    const so = screen.orientation;
    if (so && typeof so.lock === 'function') {
      const p = so.lock('landscape');
      if (p && p.catch) p.catch(() => {});
    }
  } catch (e) { /* 桌面端或不支持则忽略 */ }
  fitStage();
  setTimeout(fitStage, 200);
}
function tryEnterFullscreen() {
  if (!isTouchDevice()) return;
  const de = document.documentElement;
  if (document.fullscreenElement || de.webkitFullscreenElement) { lockLandscape(); return; }
  const req = de.requestFullscreen || de.webkitRequestFullscreen
    || de.mozRequestFullScreen || de.msRequestFullscreen;
  if (!req) return;                       // iOS Safari 不支持元素全屏，静默跳过
  try {
    const p = req.call(de, { navigationUI: 'hide' });
    if (p && p.then) p.then(lockLandscape).catch(() => {});
    else setTimeout(lockLandscape, 100);
  } catch (e) { /* 非用户手势触发会被拒绝，等下一次手势 */ }
}
// 浏览器要求全屏必须由用户手势触发：首次触摸/点击时补一次
['touchstart', 'pointerdown', 'click'].forEach(ev =>
  window.addEventListener(ev, tryEnterFullscreen, { once: true, passive: true }));
// 页面加载后先试一次（PWA/已授权等场景可行）
window.addEventListener('load', () => setTimeout(tryEnterFullscreen, 0));
document.addEventListener('fullscreenchange', () => { fitStage(); setTimeout(fitStage, 150); });
document.addEventListener('webkitfullscreenchange', () => { fitStage(); setTimeout(fitStage, 150); });