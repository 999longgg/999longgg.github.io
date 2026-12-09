'use strict';

// ===== 分数体系（1.1.4）=====
// 事件分值：光子+50 / 电场+25 / 离子+100 / 杂质原子+200 / 隧穿+100 / 变薄+50；
// 能量值得分在通关时结算 = 剩余能量 × 10
const SCORE_PTS = { photon: 50, field: 25, ion: 100, enemy: 200, tunnel: 100, thin: 50 };
// 结算展示顺序（能量 → 光子 → 离子 → 电场 → 杂质原子 → 隧穿 → 变薄）
const SB_ITEMS = [
  ['energy', '能量值得分'],
  ['photon', '拾取光子得分'],
  ['ion', '拾取离子得分'],
  ['field', '穿过电场得分'],
  ['enemy', '消灭杂质原子得分'],
  ['tunnel', '隧穿势垒得分'],
  ['thin', '势垒变薄得分'],
];

function newScore() {
  return { energy: 0, photon: 0, ion: 0, field: 0, enemy: 0, tunnel: 0, thin: 0 };
}

// 事件计分：累计分值，并在对应元素旁冒出白色像素分值（向上滑入 + 渐隐，1s）
function addScore(key, x, y) {
  G.score[key] += SCORE_PTS[key];
  // 钳制纵向位置，保证飘分全程在画布内
  const cy = Math.max(80, Math.min(CH - 16, y));
  G.effects.push({ type: 'scorepop', x, y: cy, val: SCORE_PTS[key], t0: G.now });
}

// ===== 结果页分数结算：逐项 0.5s 滚动加分 + 白色粒子，总分实时同步 =====
const SB_ITEM_MS = 500, SB_DELAY_MS = 600;
let sb = null;

function stopScoreSettlement() {
  if (!sb) return;
  cancelAnimationFrame(sb.raf);
  sb.fctx.clearRect(0, 0, sb.fx.width, sb.fx.height);
  sb.board.classList.add('hidden');
  sb = null;
}

function startScoreSettlement() {
  stopScoreSettlement();
  const board = $('score-board'), rowsEl = $('sb-rows');
  rowsEl.innerHTML = '';
  const items = SB_ITEMS.map(([key, label]) => {
    const row = document.createElement('div');
    row.className = 'sb-row';
    const name = document.createElement('span');
    name.className = 'sb-name';
    name.textContent = label;
    const val = document.createElement('span');
    val.className = 'sb-val';
    val.textContent = '0';
    row.append(name, val);
    rowsEl.appendChild(row);
    return { target: G.score[key] || 0, row, val, shown: 0 };
  });
  $('sb-total-val').textContent = '0';
  board.classList.remove('hidden');
  const fx = $('sb-fx');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  fx.width = Math.max(1, Math.round(board.clientWidth * dpr));
  fx.height = Math.max(1, Math.round(board.clientHeight * dpr));
  const fctx = fx.getContext('2d');
  fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  fctx.imageSmoothingEnabled = false;
  sb = {
    items, idx: 0, itemT0: 0, start: performance.now() + SB_DELAY_MS,
    parts: [], fx, fctx, board, last: performance.now(), raf: 0,
  };
  const tick = now => {
    if (!sb) return;
    if (sbTick(now)) sb.raf = requestAnimationFrame(tick);
    else { sb.fctx.clearRect(0, 0, sb.fx.width, sb.fx.height); sb = null; }
  };
  sb.raf = requestAnimationFrame(tick);
}

// 返回 true 继续驱帧；false 表示结算完成（数字保留在 DOM）
function sbTick(now) {
  const dt = Math.min(0.05, (now - sb.last) / 1000);
  sb.last = now;
  if (now >= sb.start && sb.idx < sb.items.length) {
    // 零分项目直接跳过（保持显示 0）
    while (sb.idx < sb.items.length && sb.items[sb.idx].target <= 0) sb.idx++;
    if (sb.idx < sb.items.length) {
      const it = sb.items[sb.idx];
      if (!sb.itemT0) {
        sb.itemT0 = now;
        it.row.classList.add('active');
        it.row.scrollIntoView({ block: 'nearest' });
        SFX.score();
      }
      const p = Math.min(1, (now - sb.itemT0) / SB_ITEM_MS);
      const eased = 1 - (1 - p) * (1 - p);
      const v = Math.round(it.target * eased);
      if (v !== it.shown) { it.shown = v; it.val.textContent = v; }
      if (p < 1) sbSpawnParts(it.val, now);
      else {
        it.shown = it.target;
        it.val.textContent = it.target;
        it.row.classList.remove('active');
        sb.idx++;
        sb.itemT0 = 0;
        if (sb.idx >= sb.items.length) {
          SFX.scoreDone();
          $('sb-scroll').scrollTop = 0;   // 结算完成回到列表顶部
        }
      }
    }
  }
  // 总得分与各项已显示分值实时同步
  let total = 0;
  for (const it of sb.items) total += it.shown;
  const te = $('sb-total-val');
  if (te.textContent !== String(total)) te.textContent = total;
  // 白色像素方块粒子：径向飞散，末段渐隐，生命周期不超过本项剩余时间
  sb.fctx.clearRect(0, 0, sb.fx.width, sb.fx.height);
  sb.parts = sb.parts.filter(p => now - p.t0 < p.life);
  for (const p of sb.parts) {
    const age = (now - p.t0) / p.life;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    sb.fctx.globalAlpha = age < 0.5 ? 1 : Math.max(0, 1 - (age - 0.5) / 0.5);
    sb.fctx.fillStyle = '#ffffff';
    sb.fctx.fillRect(Math.round(p.x), Math.round(p.y), p.r, p.r);
  }
  sb.fctx.globalAlpha = 1;
  return !(now >= sb.start && sb.idx >= sb.items.length && sb.parts.length === 0);
}

function sbSpawnParts(valEl, now) {
  const br = sb.board.getBoundingClientRect(), vr = valEl.getBoundingClientRect();
  const cx = vr.left - br.left + vr.width / 2, cy = vr.top - br.top + vr.height / 2;
  const remain = SB_ITEM_MS - (now - sb.itemT0);
  if (remain < 30) return;
  for (let i = 0; i < 3; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 30 + Math.random() * 90;
    sb.parts.push({
      x: cx + (Math.random() * 2 - 1) * vr.width / 2,
      y: cy + (Math.random() * 2 - 1) * 4,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20,
      r: Math.random() < 0.5 ? 2 : 3,
      t0: now, life: Math.min(280 + Math.random() * 200, remain),
    });
  }
}