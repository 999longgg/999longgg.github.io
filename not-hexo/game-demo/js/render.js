'use strict';

// ===== 渲染 =====
function render(t) {
  ctx.clearRect(0, 0, CW, CH);
  if (state !== S.PLAY || !G) { drawIdle(t); return; }
  const cam = camX();

  ctx.fillStyle = '#070b1c';
  ctx.fillRect(0, 0, CW, CH);
  // 屏幕晃动只作用于世界层（HUD 不晃）；底色先铺满，晃出的边缝不留白
  const sh = shakeOffset();
  ctx.save();
  if (sh) ctx.translate(sh.x, sh.y);
  const bg = tex('background');
  if (bg) {
    // 星空背景慢速视差滚动；镜像平铺消除水平接缝
    const boff = -Math.round((cam * 0.15) % (CW * 2));
    for (let i = 0; i < 3; i++) {
      const x = boff + i * CW;
      if (x >= CW) break;
      if (i % 2 === 0) {
        ctx.drawImage(bg, x, 0, CW, CH);
      } else {
        ctx.save();
        ctx.translate(x + CW, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(bg, 0, 0, CW, CH);
        ctx.restore();
      }
    }
  }
  ctx.fillStyle = 'rgba(77,163,255,0.15)';
  const spacing = 80;
  const off = -(cam % spacing);
  for (let x = off; x < CW; x += spacing)
    for (let y = 40; y < CH; y += 80)
      ctx.fillRect(x, y, 2, 2);

  // 电场（绿色基底 + 向右流动箭头，驶过才生效；不用贴图）
  for (const f of G.level.fields) {
    const sx = f.x - cam;
    if (sx + f.w < -50 || sx > CW + 50) continue;
    const sy = f.y - 22;
    // 矩形基底，无圆角；仅上下两边描边
    ctx.fillStyle = f.used ? 'rgba(93,255,158,0.07)' : 'rgba(93,255,158,0.18)';
    ctx.fillRect(sx, sy, f.w, 44);
    ctx.strokeStyle = f.used ? 'rgba(93,255,158,0.25)' : 'rgba(93,255,158,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy + 1); ctx.lineTo(sx + f.w, sy + 1);
    ctx.moveTo(sx, sy + 43); ctx.lineTo(sx + f.w, sy + 43);
    ctx.stroke();
    // 匀强电场线画法：三条平行直线 + 线上向右的箭头，箭头沿线路流动
    const flow = f.used ? 0 : (t / 12) % 48;
    for (const ly of [f.y - 12, f.y, f.y + 12]) {
      ctx.strokeStyle = f.used ? 'rgba(93,255,158,0.22)' : 'rgba(93,255,158,0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(sx + 4, ly); ctx.lineTo(sx + f.w - 4, ly); ctx.stroke();
      ctx.strokeStyle = f.used ? 'rgba(93,255,158,0.3)' : 'rgba(190,255,214,0.95)';
      for (let ax = sx + 8 + flow; ax < sx + f.w - 10; ax += 48) {
        ctx.beginPath();
        ctx.moveTo(ax - 6, ly - 5);
        ctx.lineTo(ax, ly);
        ctx.lineTo(ax - 6, ly + 5);
        ctx.stroke();
      }
    }
    ctx.fillStyle = f.used ? 'rgba(93,255,158,0.35)' : 'rgba(93,255,158,0.85)';
    ctx.font = '12px ' + FONT;
    ctx.fillText(f.used ? '电场（已用）' : '电场 +20 / 加速5s', sx + 4, sy - 6);
  }

  // 势垒
  for (const b of G.level.barriers) {
    const thinned = G.now < b.thinnedUntil;
    const w = thinned ? b.w0 * 0.5 : b.w0;
    const sx = b.x - cam;
    if (sx + b.w0 < -50 || sx > CW + 50) continue;
    const wall = tex('barrier');
    if (wall) {
      ctx.globalAlpha = thinned ? 0.75 : 0.5;
      ctx.drawImage(wall, Math.round(sx), 0, Math.round(w), CH);
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = thinned ? 'rgba(180,120,255,0.55)' : 'rgba(120,110,180,0.5)';
      ctx.fillRect(sx, 0, w, CH);
    }
    ctx.strokeStyle = thinned ? '#c79bff' : '#6b64a0';
    ctx.lineWidth = 1;
    ctx.strokeRect(sx, 0, w, CH);
    // 左右边沿线：可隧穿绿 / 不可隧穿红（脉动警示）；已隧穿暗绿
    const ok = tunnelOk(G.energy, b, thinned);
    const lx = Math.round(sx), rx = Math.round(sx + w);
    ctx.save();
    ctx.lineWidth = 2;
    if (b.passed) {
      ctx.strokeStyle = 'rgba(125,255,158,0.3)';
    } else {
      ctx.strokeStyle = ok ? '#7dff9e' : '#ff6b6b';
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = ok ? 8 : 9 + 4 * Math.sin(t / 160);
    }
    ctx.beginPath();
    ctx.moveTo(lx + 1, 0); ctx.lineTo(lx + 1, CH);
    ctx.moveTo(rx - 1, 0); ctx.lineTo(rx - 1, CH);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#cbb8ff';
    ctx.font = '12px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText('势垒 V=' + b.v, sx + w / 2, 24);
    ctx.fillText(thinned ? '外加电场生效中' : 'W0=' + Math.round(w), sx + w / 2, 42);
    ctx.textAlign = 'left';
    // 变薄瞬间的快速闪白
    if (b.flashT && G.now - b.flashT < 240) {
      ctx.globalAlpha = 0.85 * (1 - (G.now - b.flashT) / 240);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(sx, 0, w, CH);
      ctx.globalAlpha = 1;
    }
  }

  // 光子（拾取）
  for (const p of G.level.photons) {
    if (p.taken) continue;
    const sx = p.x - cam;
    if (sx < -30 || sx > CW + 30) continue;
    drawSpin('photon', sx, p.y, 32, 32, t / 500, () => {
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, 7); ctx.fill();
    });
  }

  // 离子
  for (const io of G.level.ions) {
    if (io.taken) continue;
    const sx = io.x - cam;
    if (sx < -30 || sx > CW + 30) continue;
    drawSpin('ion', sx, io.y, 32, 32, -t / 800, () => {
      ctx.fillStyle = '#5dff9e';
      ctx.fillRect(-10, -10, 20, 20);
      ctx.strokeStyle = 'rgba(93,255,158,0.5)';
      ctx.strokeRect(-14, -14, 28, 28);
    });
  }

  // 携带跟随 / 消耗冲撞中的离子（图层在电子之下）
  for (const io of G.carried) {
    drawSpin('ion', io.x - cam, io.y, 26, 26, -t / 800, () => {
      ctx.fillStyle = '#5dff9e';
      ctx.fillRect(-8, -8, 16, 16);
      ctx.strokeStyle = 'rgba(93,255,158,0.5)';
      ctx.strokeRect(-11, -11, 22, 22);
    });
  }
  for (const c of G.charging) {
    drawSpin('ion', c.x - cam, c.y, 26, 26, -t / 300, () => {
      ctx.fillStyle = '#5dff9e';
      ctx.fillRect(-8, -8, 16, 16);
    });
  }

  // 敌人
  for (const e of G.level.enemies) {
    if (!e.alive) continue;
    const sx = e.x - cam;
    if (sx < -40 || sx > CW + 40) continue;
    drawSpin('enemy', sx, e.y, 32, 32, t / 1200, () => {
      ctx.fillStyle = '#ff6b6b';
      ctx.beginPath();
      ctx.moveTo(0, -e.r);
      ctx.lineTo(e.r, e.r);
      ctx.lineTo(-e.r, e.r);
      ctx.closePath();
      ctx.fill();
    });
  }

  // 发射的光子弹：压扁贴图 + 渐隐拖尾
  for (const pr of G.projectiles) {
    const sx = pr.x - cam;
    const tr = pr.trail;
    for (let i = 0; i < tr.length; i++) {
      const a = (i + 1) / tr.length;
      ctx.globalAlpha = a * a * 0.45;
      ctx.fillStyle = a > 0.6 ? '#fff3a0' : '#ffd94d';
      ctx.beginPath();
      ctx.ellipse(tr[i].x - cam, tr[i].y, 3 + a * 6, (3 + a * 6) * 0.4, 0, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(Math.round(sx), Math.round(pr.y));
    ctx.scale(1.5, 0.62);
    if (!drawTex('photon', 0, 0, 16, 16)) {
      ctx.fillStyle = '#fff3a0';
      ctx.beginPath(); ctx.arc(0, 0, 6, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  // 原子核（终点）；捕获后脉动光晕
  const nx = G.level.nucleus.x - cam;
  if (nx < CW + 100) {
    if (finLocked()) {
      const pulse = 0.5 + 0.5 * Math.sin(t / 260);
      const gr = 46 + pulse * 16;
      const glow = ctx.createRadialGradient(nx, G.level.nucleus.y, 6, nx, G.level.nucleus.y, gr);
      glow.addColorStop(0, 'rgba(255,157,92,' + (0.35 + pulse * 0.2) + ')');
      glow.addColorStop(1, 'rgba(255,157,92,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(nx, G.level.nucleus.y, gr, 0, 7); ctx.fill();
    }
    const nuc = tex('nucleus');
    if (nuc) {
      ctx.save();
      ctx.translate(Math.round(nx), Math.round(G.level.nucleus.y));
      ctx.rotate(t / 4000);
      ctx.drawImage(nuc, -32, -32, 64, 64);
      ctx.restore();
    } else {
      ctx.fillStyle = '#ff9d5c';
      ctx.beginPath(); ctx.arc(nx, G.level.nucleus.y, 34, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffd9a0';
      for (let i = 0; i < 5; i++) {
        const a = i * 1.256 + t / 1000;
        ctx.beginPath();
        ctx.arc(nx + Math.cos(a) * 14, G.level.nucleus.y + Math.sin(a) * 14, 6, 0, 7);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#ffd9a0';
    ctx.font = '12px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText('原子核', nx, G.level.nucleus.y - 38);
    ctx.textAlign = 'left';
  }

  // 完成动画：轨道指示环（流动虚线）+ 电子轨迹拖尾
  const fin = G.finale;
  if (fin && (fin.phase === 'spiral' || fin.phase === 'orbit')) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,157,92,0.55)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 8]);
    ctx.lineDashOffset = -(t / 40) % 14;
    ctx.beginPath();
    ctx.arc(nx, G.level.nucleus.y, FIN_ORBIT_R, 0, 7);
    ctx.stroke();
    ctx.restore();
  }
  if (fin && fin.trail.length > 1) {
    const tr = fin.trail;
    for (let i = 0; i < tr.length; i++) {
      const a = (i + 1) / tr.length;
      ctx.globalAlpha = a * a * 0.5;
      ctx.fillStyle = a > 0.7 ? '#8ec9ff' : '#4da3ff';
      ctx.beginPath();
      ctx.arc(tr[i].x - cam, tr[i].y, 1.5 + a * 7, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 电子（加速中拖尾；结束动画期间按实际屏幕坐标绘制并带辉光）
  const esx = G.ex - cam;
  if (G.now < G.boostUntil && !fin) {
    for (let i = 1; i <= 4; i++) {
      ctx.globalAlpha = 0.25 - i * 0.05;
      ctx.fillStyle = '#4da3ff';
      ctx.beginPath(); ctx.arc(esx - i * 16, G.ey, 10 - i * 1.5, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  if (finLocked()) { ctx.shadowColor = '#4da3ff'; ctx.shadowBlur = 16; }
  if (!drawTex('electron', esx, G.ey, 32, 32)) {
    ctx.fillStyle = '#4da3ff';
    ctx.shadowColor = '#4da3ff';
    ctx.shadowBlur = 18;
    ctx.beginPath(); ctx.arc(esx, G.ey, 10, 0, 7); ctx.fill();
  }
  ctx.shadowBlur = 0;

  drawEffects(G.now);

  // 教程提示
  for (const h of G.level.hints) {
    const sx = h.x - cam;
    if (sx < -300 || sx > CW) continue;
    ctx.fillStyle = 'rgba(232,236,255,0.9)';
    ctx.font = '12px ' + FONT;
    ctx.fillText(h.t, sx, 60);
  }

  ctx.restore();   // 结束世界层晃动变换

  drawHUD(t);

  if (hintMsg.text && t - hintMsg.t0 < 1800) {
    ctx.fillStyle = 'rgba(255,217,77,0.95)';
    ctx.font = '24px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText(hintMsg.text, CW / 2, CH - 30);
    ctx.textAlign = 'left';
  }

  updateTip(t);
}

function effectDur(e) {
  if (e.type === 'capture') return 1400;
  if (e.type === 'fieldpierce') return e.durMs || 8420;
  if (e.type === 'enemyburst') return 1200;
  if (e.type === 'ionburst') return 500;
  if (e.type === 'scorepop') return 1000;
  return 900;
}
function drawEffects(t) {
  G.effects = G.effects.filter(e => t - e.t0 < effectDur(e));
  for (const e of G.effects) {
    const dur = effectDur(e);
    const age = (t - e.t0) / dur;
    const sx = e.x - camX();
    if (sx < -200 || sx > CW + 200) continue;
    if (e.type === 'ionburst' || e.type === 'enemyburst') {
      // 前 60% 全亮，末段 40% 渐隐（含在生命周期内）；红色碎屑生命周期更长
      const ageS = (t - e.t0) / 1000;
      ctx.globalAlpha = age < 0.6 ? 1 : Math.max(0, 1 - (age - 0.6) / 0.4);
      for (const p of e.parts) {
        if (e.type === 'ionburst') {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(sx + Math.cos(p.a) * p.sp * ageS, e.y + Math.sin(p.a) * p.sp * ageS, p.r, 0, 7);
          ctx.fill();
        } else {
          ctx.fillStyle = p.c;
          ctx.beginPath();
          ctx.arc(sx + p.vx * ageS, e.y + p.vy * ageS + 160 * ageS * ageS, p.r, 0, 7);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      continue;
    }
    if (e.type === 'fieldpierce') {
      // 外加电场：纯白 5px 箭头自垒左-20 加速生长至垒右+20，变薄后保持 8s
      const ageMs = t - e.t0;
      const sx0 = e.x0 - camX(), st = pierceTip(e, t) - camX();
      ctx.globalAlpha = ageMs < dur - 500 ? 1 : Math.max(0, 1 - (ageMs - (dur - 500)) / 500);
      const flow = (t / 12) % 48;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      for (const ly of e.ys) {
        ctx.beginPath(); ctx.moveTo(sx0, ly); ctx.lineTo(st, ly); ctx.stroke();
        for (let ax = sx0 + 10 + flow; ax < st - 6; ax += 48) {
          ctx.beginPath();
          ctx.moveTo(ax - 9, ly - 8); ctx.lineTo(ax, ly); ctx.lineTo(ax - 9, ly + 8);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(st - 12, ly - 10); ctx.lineTo(st, ly); ctx.lineTo(st - 12, ly + 10);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      continue;
    }
    if (e.type === 'scorepop') {
      // 即时飘分：白色像素分值向上滑入（easeOut 上升 34px），末段渐隐，总时长 1s
      const rise = 1 - Math.pow(1 - age, 3);
      const sy = Math.round(e.y - 16 - 34 * rise);
      ctx.globalAlpha = age < 0.55 ? 1 : Math.max(0, 1 - (age - 0.55) / 0.45);
      ctx.font = '24px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(7,11,28,0.85)';
      ctx.fillText('+' + e.val, Math.round(sx) + 2, sy + 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('+' + e.val, Math.round(sx), sy);
      ctx.textAlign = 'left';
      ctx.globalAlpha = 1;
      continue;
    }
    ctx.globalAlpha = 1 - age;
    if (e.type === 'tunnel') {
      ctx.strokeStyle = '#c79bff';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sx, e.y, 20 + age * 60, 0, 7); ctx.stroke();
    } else if (e.type === 'capture') {
      // 电子入轨瞬间的双层金色扩散环
      ctx.strokeStyle = '#ffd9a0';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sx, e.y, 24 + age * 130, 0, 7); ctx.stroke();
      ctx.strokeStyle = '#ff9d5c';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sx, e.y, 12 + age * 90, 0, 7); ctx.stroke();
    } else {
      ctx.strokeStyle = '#ffd94d';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx, e.y, 12 + age * 30, 0, 7); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

function drawHUD(t) {
  const boosting = G.now < G.boostUntil;
  const ph = boosting ? 114 : 96;
  ctx.fillStyle = 'rgba(20,27,61,0.55)';
  ctx.fillRect(12, 12, 260, ph);
  ctx.strokeStyle = 'rgba(42,53,104,0.7)';
  ctx.strokeRect(12, 12, 260, ph);
  ctx.fillStyle = '#9aa7d9';
  ctx.font = '12px ' + FONT;
  ctx.fillText('能量 E = ' + Math.round(G.energy), 22, 32);
  ctx.fillStyle = 'rgba(28,37,71,0.7)';
  ctx.fillRect(22, 40, 220, 12);
  const efrac = Math.min(1, G.energy / 100);
  ctx.fillStyle = efrac > 0.5 ? '#7dff9e' : efrac > 0.25 ? '#ffd94d' : '#ff6b6b';
  ctx.fillRect(22, 40, 220 * efrac, 12);
  ctx.fillStyle = '#9aa7d9';
  ctx.fillText('离子 ×' + G.ions + '（K 结合发光）', 22, 70);
  ctx.fillText('外加电场 ×' + G.fieldCharges + '（J 释放）', 22, 88);
  if (boosting) {
    ctx.fillStyle = '#5dff9e';
    ctx.fillText('电场加速中 ' + ((G.boostUntil - G.now) / 1000).toFixed(1) + 's', 22, 106);
  }

  // 右上角进度条：距终点（原子核）的距离；入轨后视为 100%
  const px = CW - 248, pw = 160;
  const pct = finLocked() ? 1 : Math.max(0, Math.min(1, G.ex / G.level.nucleus.x));
  ctx.fillStyle = 'rgba(20,27,61,0.85)';
  ctx.fillRect(px, 12, pw, 40);
  ctx.strokeStyle = '#2a3568';
  ctx.strokeRect(px, 12, pw, 40);
  ctx.fillStyle = '#9aa7d9';
  ctx.font = '12px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillText('距终点 ' + Math.round(pct * 100) + '%', px + pw / 2, 27);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1c2547';
  ctx.fillRect(px + 10, 33, pw - 20, 10);
  ctx.fillStyle = '#4da3ff';
  ctx.fillRect(px + 10, 33, (pw - 20) * pct, 10);
  ctx.fillStyle = '#ff9d5c';
  ctx.fillRect(px + pw - 12, 31, 4, 14);

  // 最近势垒信息
  let nb = null, nd = Infinity;
  for (const b of G.level.barriers) {
    if (b.passed) continue;
    const d = b.x - G.ex;
    if (d >= 0 && d < nd) { nd = d; nb = b; }
  }
  if (nb && nd < 900) {
    const thinned = G.now < nb.thinnedUntil;
    const ok = tunnelOk(G.energy, nb, thinned);
    ctx.fillStyle = 'rgba(20,27,61,0.85)';
    ctx.fillRect(CW / 2 - 200, 12, 400, 34);
    ctx.strokeStyle = '#2a3568';
    ctx.strokeRect(CW / 2 - 200, 12, 400, 34);
    ctx.fillStyle = ok ? '#7dff9e' : '#ff6b6b';
    ctx.font = '12px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText('V=' + nb.v + '  0.9V=' + Math.round(0.9 * nb.v) + '  E=' + Math.round(G.energy)
      + ' → ' + (ok ? (thinned ? '可隧穿（变薄中）' : '可隧穿') : '不可隧穿（按J变薄）'), CW / 2, 34);
    ctx.textAlign = 'left';
  }

  if (!isTouchDevice()) {
    ctx.fillStyle = 'rgba(154,167,217,0.8)';
    ctx.font = '12px ' + FONT;
    ctx.textAlign = 'right';
    ctx.fillText('按ESC返回主菜单', CW - 16, CH - 14);
    ctx.textAlign = 'left';
  }
}

function drawIdle(t) {
  ctx.fillStyle = '#070b1c';
  ctx.fillRect(0, 0, CW, CH);
  const bg = tex('background');
  if (bg) ctx.drawImage(bg, 0, 0, CW, CH);
  ctx.fillStyle = 'rgba(77,163,255,0.12)';
  for (let x = 20; x < CW; x += 80)
    for (let y = 20; y < CH; y += 80)
      ctx.fillRect(x, y, 2, 2);
}