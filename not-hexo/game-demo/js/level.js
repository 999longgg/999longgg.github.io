'use strict';

// ===== 关卡数据 =====
function makeLevel(tutorial, hard) {
  if (tutorial) {
    return {
      len: 4200,
      nucleus: { x: 3800, y: CH / 2 },
      photons: [ {x:400,y:200}, {x:550,y:400}, {x:1000,y:150}, {x:2200,y:250},
                 {x:2800,y:400}, {x:3400,y:300} ],
      fields:  [ {x:800,y:CH/2,w:240}, {x:2900,y:CH/2,w:240} ],
      ions:    [ {x:1200,y:320}, {x:2400,y:180}, {x:3100,y:250} ],
      enemies: [ {x:1800,by:300}, {x:3000,by:200} ],
      osc: { amp: 45, period: 700 },
      barriers:[ {x:1500,w0:90,v:140}, {x:2600,w0:110,v:120} ],
      hints: [
        {x:60,   t:'W / S 控制电子上下移动'},
        {x:700,  t:'驶过电场：+20 能量并加速滚动 5 秒'},
        {x:1150, t:'拾取离子（绿色球棍模型）'},
        {x:1430, t:'按 J 释放外加电场，使前方势垒变薄'},
        {x:1750, t:'按 K 与离子结合，发射光子消灭敌人'},
        {x:2540, t:'E ≥ 0.9V 即可隧穿；不够时按 J 变薄'},
      ],
      // 首次遇到新机制时弹出跟随实体的 tip（x 为触发位置；target 为 tip 跟随的锚点实体）
      // d 为 tip 文案，<b> 标记关键词（按键 / 触碰效果等）
      intros: [
        {x:0, target:{kind:'electron'}, t:'电子 · 操作与能量',
         d:'按 <b>W / S</b>（手机<b>滑动屏幕</b>）上下移动。\n<b>能量</b>随时间消耗，耗尽即失败；\n拾取光子、驶过电场可补充能量。'},
        {x:240, target:{kind:'photon', i:0}, t:'光子 · 能量补给',
         d:'<b>触碰</b>黄色光子即可吸收，<b>能量 +15</b>。'},
        {x:500, target:{kind:'field', i:0}, t:'电场 · 加速获能',
         d:'<b>对准驶过</b>绿色电场条带：\n<b>能量 +20</b>，并<b>加速滚动 5 秒</b>。'},
        {x:900, target:{kind:'ion', i:0}, t:'离子 · 复合弹药',
         d:'<b>触碰</b>拾取离子（数量不限）。\n按 <b>K</b> 复合发射光子消灭敌人，\n<b>消耗 10 能量</b>。'},
        {x:1200, target:{kind:'barrier', i:0}, t:'势垒 · 量子隧穿',
         d:'<b>E ≥ 0.9V</b> 可直接隧穿；能量不够\n按 <b>J</b> 使势垒<b>变薄一半</b>\n（持续 <b>8 秒</b>，次数 = 势垒数）。'},
        {x:1560, target:{kind:'enemy', i:0}, t:'杂质原子 · 敌人',
         d:'<b>触碰即被捕获</b>！上下移动避开，\n或按 <b>K</b> 发射光子将其<b>电离</b>。'},
        {x:3350, target:{kind:'nucleus'}, t:'原子核 · 终点',
         d:'<b>触碰原子核</b>结合，即可<b>通关</b>！'},
      ],
    };
  }
  return makeRandomLevel(hard);
}

// ===== 随机地图（正常关卡）=====
function rand(a, b) { return a + Math.random() * (b - a); }
function randInt(a, b) { return Math.floor(rand(a, b + 1)); }
function pickX(min, max, avoid, dist) {
  let best = null, bestScore = -1;
  for (let i = 0; i < 60; i++) {
    const x = rand(min, max);
    let d = Infinity;
    for (const a of avoid) d = Math.min(d, Math.abs(x - a));
    if (d >= dist) return Math.round(x);
    if (d > bestScore) { bestScore = d; best = x; }
  }
  return Math.round(best);
}
function makeRandomLevel(hard) {
  const len = hard ? 20000 : 11000;
  const nucleus = { x: len - 400, y: CH / 2 };
  // 势垒：简单 4~5 道 / 困难 8~10 道；垒高 V 随机（首道较矮），E ≥ 0.9V 可直接隧穿
  const n = hard ? randInt(8, 10) : randInt(4, 5);
  const seg = (len - 3000) / n;
  const barriers = [];
  for (let i = 0; i < n; i++) {
    barriers.push({
      x: Math.round(1700 + seg * i + rand(seg * 0.15, seg * 0.55)),
      w0: [90, 110, 130, 150][randInt(0, 3)],
      v: Math.round(i === 0 ? rand(110, 150) : rand(140, 320)),
    });
  }
  const bxs = barriers.map(b => b.x);
  const fieldRanges = hard
    ? [[600, 1300], [2600, 3400], [4700, 5500], [6800, 7600], [8900, 9700],
       [11000, 11800], [13100, 13900], [15200, 16000], [17300, 18100]]
    : [[600, 1300], [2600, 3400], [4700, 5500], [6800, 7600], [8900, 9700]];
  const fields = [];
  fieldRanges.forEach(r =>
    fields.push({ x: pickX(r[0], r[1], bxs, 260), y: Math.round(rand(90, 450)), w: 240 }));
  // 光子密度两档相同（随长度等比增加）；离子密度困难档适当提高
  const photons = [];
  const photonCount = hard ? 40 : 22;
  for (let i = 0; i < photonCount; i++)
    photons.push({ x: pickX(300, len - 700, bxs, 140), y: Math.round(rand(80, 460)) });
  const ions = [];
  const ionRanges = hard
    ? Array.from({ length: 18 }, (_, i) => [1400 + i * 950, 2000 + i * 950])
    : [[1400, 2000], [2600, 3200], [3800, 4400], [5000, 5600], [6200, 6800], [7400, 8000], [8800, 9400]];
  ionRanges.forEach(r =>
    ions.push({ x: pickX(r[0], r[1], bxs, 160), y: Math.round(rand(120, 420)) }));
  const enemies = [];
  // 分段布点保证敌人间距；与势垒保持 ≥200px，放不下就该段跳过
  // 困难档敌人密度约为简单档 2 倍
  const eCount = hard ? 60 : 13;
  const eseg = (len - 3000) / eCount;
  for (let i = 0; i < eCount; i++) {
    const lo = 2200 + eseg * i + (hard ? 60 : 70), hi = 2200 + eseg * (i + 1) - (hard ? 60 : 70);
    let x = null, eby = 0;
    for (let k = 0; k < 40; k++) {
      const c = rand(lo, hi);
      if (!bxs.every(b => Math.abs(c - b) >= 200)) continue;
      const by = Math.round(rand(110, 430));
      // 横向相邻的敌人纵向不能太极端：保证加速状态下也来得及在两者之间转移
      const compat = enemies.every(p =>
        Math.abs(p.x - c) >= 350 || Math.abs(p.by - by) <= 100 + 1.1 * Math.abs(p.x - c));
      if (compat) { x = Math.round(c); eby = by; break; }
    }
    if (x !== null) enemies.push({ x: x, by: eby });
  }
  return { len, nucleus, photons, fields, ions, enemies, barriers, hints: [], intros: [],
    osc: hard ? { amp: 25, period: 1100 } : { amp: 45, period: 700 } };
}