'use strict';

// ===== 画布与贴图绘制工具 =====
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
// 逻辑分辨率 960×540；后备缓冲 2 倍（1920×1080），放大到 1080p 时依然清晰
const CW = 960, CH = 540;
const RS = 2;
canvas.width = CW * RS;
canvas.height = CH * RS;
ctx.setTransform(RS, 0, 0, RS, 0, 0);
ctx.imageSmoothingEnabled = false;   // 像素贴图整数倍放大保持锐利

// ===== 贴图（assets/*.png；加载失败时 tex() 返回 null，各绘制段回退几何图形） =====
const TEX = {};
for (const k of ['electron','photon','ion','enemy','nucleus','barrier','background']) {
  const img = new Image();
  img.src = 'assets/' + k + '.png';
  TEX[k] = img;
}
function tex(k) {
  const img = TEX[k];
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}
// Canvas 文字统一像素字体（12px 为字体原生尺寸，RS=2 下整数倍锐利）
const FONT = 'Pixel, "Microsoft YaHei", sans-serif';
// 以 (cx,cy) 为中心绘制贴图；左上角取整保证 RS=2 下像素对齐
function drawTex(k, cx, cy, w, h) {
  const img = tex(k);
  if (!img) return false;
  ctx.drawImage(img, Math.round(cx - w / 2), Math.round(cy - h / 2), w, h);
  return true;
}
// 旋转绘制：贴图与几何兜底共用同一旋转变换
function drawSpin(k, sx, sy, w, h, ang, fb) {
  ctx.save();
  ctx.translate(Math.round(sx), Math.round(sy));
  ctx.rotate(ang);
  if (!drawTex(k, 0, 0, w, h)) fb();
  ctx.restore();
}
const $ = id => document.getElementById(id);