/* Game probability model: no phase/interference or claim of physical accuracy. */
(function (root) {
  'use strict';
  var N = 6, DELTA = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  var LEVELS = [
    { name: '穿墙，不靠运气', source: 24, targets: { 10: ['A', 0.60] },
      fixed: { 2: 'rock', 8: 'rock', 14: 'rock', 20: 'rock', 32: 'rock', 34: 'bomb' },
      parts: { 26: ['barrier', 0.25], 28: ['mirror', '\\'] },
      hint: '点击壁垒切换薄/厚，再转动镜子，把穿墙后的路径送到 A。注意镜子下方的炸弹。' },
    { name: '两路都要照顾', source: 24, targets: { 17: ['A', 0.35], 9: ['B', 0.45] },
      fixed: { 13: 'bomb', 33: 'bomb', 32: 'rock', 5: 'rock', 23: 'rock', 35: 'rock' },
      parts: { 26: ['splitter', '\\'], 14: ['mirror', '\\'], 27: ['mirror', '\\'], 16: ['barrier', 0.25] },
      hint: '分光片把输入均分。上路要穿过壁垒到 A，右路要转向 B；返回的路径也必须安全。' }
  ];
  // Direction indices: right, down, left, up. Mirrors are reciprocal.
  function reflect(direction, orientation) { return (orientation === '/' ? [3, 2, 1, 0] : [1, 0, 3, 2])[direction]; }
  function create(index) {
    if (!LEVELS[index]) throw new Error('Invalid level');
    return { index: index, parts: JSON.parse(JSON.stringify(LEVELS[index].parts)) };
  }
  // Legacy [name,min] remains supported. Upper goals explicitly require 1% activation.
  function meetsTarget(target, value) {
    if (target[2] === 'max') return value + 1e-10 >= target[3] && value <= target[1] + 1e-10;
    if (target[2] === 'range') return value + 1e-10 >= target[1] && value <= target[3] + 1e-10;
    return value + 1e-10 >= target[1];
  }
  function targetRequirement(target) {
    if (target[2] === 'max') return '≤' + pct(target[1]) + '（点亮需 ≥' + pct(target[3]) + '）';
    if (target[2] === 'range') return pct(target[1]) + '–' + pct(target[3]);
    return '≥' + pct(target[1]);
  }
  function targetStatus(target, value) {
    if (meetsTarget(target, value)) return '达标';
    var lower = target[2] === 'max' ? target[3] : target[1];
    return value + 1e-10 < lower ? '接收不足' : '接收过量';
  }
  function assignMixedTargets(level, received, random) {
    var cells = Object.keys(level.targets).sort(function (a, b) { return received[a] - received[b]; });
    cells.forEach(function (cell) { level.targets[cell] = [level.targets[cell][0], Math.floor(received[cell] * 900) / 1000]; });
    var cell = cells[0], value = received[cell];
    var high = Math.min(1, Math.ceil(value * 1100) / 1000);
    level.targets[cell] = random() < 0.5 ? [level.targets[cell][0], high, 'max', 0.01] : [level.targets[cell][0], Math.floor(value * 900) / 1000, 'range', high];
  }
  function trace(state) {
    var level = levelOf(state);
    var result = { targets: {}, bomb: 0, absorbed: 0, escaped: 0, unresolved: 0, segments: [], bombHits: {}, cycle: false, pass: false };
    var queue = [{ cell: level.source, dir: 0, weight: 1, time: 0, visited: new Set() }];
    var count = 0;
    while (queue.length) {
      var ray = queue.shift();
      if (++count > 4096) { result.unresolved += ray.weight + queue.reduce(function (sum, r) { return sum + r.weight; }, 0); break; }
      var row = Math.floor(ray.cell / N) + DELTA[ray.dir][0], col = ray.cell % N + DELTA[ray.dir][1];
      if (row < 0 || row >= N || col < 0 || col >= N) { result.escaped += ray.weight; continue; }
      var cell = row * N + col, key = cell + ':' + ray.dir;
      result.segments.push([ray.cell, cell, ray.weight, ray.time]);
      if (ray.visited.has(key)) { result.cycle = true; result.unresolved += ray.weight; continue; }
      var visited = new Set(ray.visited); visited.add(key);
      if (cell === level.source || level.fixed[cell] === 'rock') { result.absorbed += ray.weight; continue; }
      if (level.fixed[cell] === 'bomb') { result.bomb += ray.weight; result.bombHits[cell] = (result.bombHits[cell] || 0) + ray.weight; continue; }
      if (level.targets[cell]) { result.targets[cell] = (result.targets[cell] || 0) + ray.weight; continue; }
      var part = state.parts[cell];
      function send(dir, fraction) { if (fraction > 0) queue.push({ cell: cell, dir: dir, weight: ray.weight * fraction, time: ray.time + 1 + (part && part[0] === 'barrier' ? 0.7 : 0), visited: visited }); }
      if (!part) send(ray.dir, 1);
      else if (part[0] === 'mirror') send(reflect(ray.dir, part[1]), 1);
      else if (part[0] === 'splitter') { send(ray.dir, 0.5); send(reflect(ray.dir, part[1]), 0.5); }
      else { send(ray.dir, part[1]); send((ray.dir + 2) % 4, 1 - part[1]); }
    }
    result.thinCount = Object.values(state.parts).filter(function (p) { return p[0] === 'barrier' && p[1] === 0.75; }).length;
    result.budgetExceeded = level.thinBudget != null && result.thinCount > level.thinBudget;
    result.pass = !result.budgetExceeded && result.bomb === 0 && result.unresolved === 0 && Object.keys(level.targets).every(function (cell) { return meetsTarget(level.targets[cell], result.targets[cell] || 0); });
    return result;
  }
  function toggle(state, cell) {
    var part = state.parts[cell];
    if (!part) return false;
    part[1] = part[0] === 'barrier' ? (part[1] === 0.25 ? 0.75 : 0.25) : (part[1] === '/' ? '\\' : '/');
    return true;
  }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function levelOf(state) { return state.level || LEVELS[state.index]; }
  function restart(state) {
    return state.level ? { index: -1, seed: state.seed, level: clone(state.level), parts: clone(state.initial), initial: clone(state.initial), solution: clone(state.solution) } : create(state.index);
  }
  function analyzePuzzle(level, parts) {
    var keys = Object.keys(parts), solutions = [];
    if (keys.length > 11) return { keys: keys, solutions: [], tooLarge: true };
    for (var mask = 0; mask < Math.pow(2, keys.length); mask++) {
      var trial = clone(parts);
      keys.forEach(function (cell, bit) { if (mask & (1 << bit)) toggle({ parts: trial }, cell); });
      if (trace({ level: level, parts: trial }).pass) solutions.push(mask);
    }
    return { keys: keys, solutions: solutions };
  }
  function bitCount(value) { var count = 0; while (value) { value &= value - 1; count++; } return count; }
  function certifyPuzzle(level, solution, random) {
    var keys = Object.keys(solution);
    if (keys.length < 8 || keys.length > 11 || !trace({ level: level, parts: solution }).pass) return null;
    var analysis = analyzePuzzle(level, solution);
    if (!analysis.solutions.length || analysis.solutions.length > 2) return null;
    var choices = [];
    for (var mask = 0; mask < Math.pow(2, keys.length); mask++) {
      var distance = Math.min.apply(null, analysis.solutions.map(function (answer) { return bitCount(mask ^ answer); }));
      if (distance >= 5 && distance <= 6 && bitCount(mask) < keys.length - 1) choices.push(mask);
    }
    if (!choices.length) return null;
    var start = choices[Math.floor(random() * choices.length)], parts = clone(solution);
    keys.forEach(function (cell, i) { if (start & (1 << i)) toggle({ parts: parts }, cell); });
    return { parts: parts, initial: clone(parts), solution: clone(solution), difficulty: { solutions: analysis.solutions.length, minimumChanges: Math.min.apply(null, analysis.solutions.map(function (answer) { return bitCount(start ^ answer); })), pieces: keys.length } };
  }
  function generate(seed) {
    seed = seed == null ? Math.floor(Math.random() * 4294967296) : seed >>> 0;
    var rng = seed;
    function random() { rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0; return rng / 4294967296; }
    function pick(list) { return list[Math.floor(random() * list.length)]; }
    function step(cell, dir) {
      var row = Math.floor(cell / N) + DELTA[dir][0], col = cell % N + DELTA[dir][1];
      return row < 0 || row >= N || col < 0 || col >= N ? -1 : row * N + col;
    }
    function shuffled(list) {
      list = list.slice();
      for (var i = list.length - 1; i > 0; i--) { var j = Math.floor(random() * (i + 1)), temp = list[i]; list[i] = list[j]; list[j] = temp; }
      return list;
    }
    function finish(level, solution) {
      var certified = certifyPuzzle(level, solution, random);
      if (!certified) return null;
      return Object.assign({ index: -1, seed: seed, level: level }, certified);
    }
    for (var attempt = 0; attempt < 240; attempt++) {
      var source = Math.floor(random() * N) * N, path = [source], dirs = [], used = new Set(path);
      var dir = 0, turns = 0, length = 10 + Math.floor(random() * 9), solution = {};
      for (var n = 0; n < length; n++) {
        var cell = path[path.length - 1];
        var options = n === 0 ? [0] : shuffled([dir, dir, (dir + 1) % 4, (dir + 3) % 4]);
        var nextDir = options.find(function (d) { var next = step(cell, d); return next >= 0 && !used.has(next) && (d === dir || turns < 6); });
        if (nextDir == null) break;
        if (nextDir !== dir) { solution[cell] = ['mirror', reflect(dir, '/') === nextDir ? '/' : '\\']; turns++; }
        dir = nextDir; dirs.push(dir); path.push(step(cell, dir)); used.add(path[path.length - 1]);
      }
      if (path.length < 10 || turns < 5) continue;
      var straights = path.slice(1, -1).filter(function (cell) { return !solution[cell]; });
      if (straights.length < 2) continue;
      var branch = null, splitCell = null, splitOrientation = null, branchMirror = null;
      for (var candidate of shuffled(straights)) {
        var incoming = dirs[path.indexOf(candidate) - 1];
        for (var orientation of shuffled(['/', '\\'])) {
          var branchDir = reflect(incoming, orientation), branchPath = [], current = step(candidate, branchDir);
          while (current >= 0 && !used.has(current)) { branchPath.push(current); current = step(current, branchDir); }
          if (branchPath.length < 3) continue;
          for (var bend of shuffled(branchPath.slice(1))) {
            var prefix = branchPath.slice(0, branchPath.indexOf(bend) + 1);
            for (var outDir of shuffled([(branchDir + 1) % 4, (branchDir + 3) % 4])) {
              var tail = [], next = step(bend, outDir);
              while (next >= 0 && !used.has(next) && prefix.indexOf(next) < 0) { tail.push(next); next = step(next, outDir); }
              if (tail.length < 2) continue;
              branch = prefix.concat(tail); splitCell = candidate; splitOrientation = orientation;
              branchMirror = [bend, reflect(branchDir, '/') === outDir ? '/' : String.fromCharCode(92)]; break;
            }
            if (branch) break;
          }
          if (branch) break;
        }
        if (branch) break;
      }
      if (!branch) continue;
      solution[splitCell] = ['splitter', splitOrientation];
      solution[branchMirror[0]] = ['mirror', branchMirror[1]];
      var barrier = pick(straights.filter(function (cell) { return cell !== splitCell; }));
      var mainThin = random() < 0.5;
      solution[barrier] = ['barrier', mainThin ? 0.75 : 0.25];
      solution[branch[0]] = ['barrier', mainThin ? 0.25 : 0.75];
      var level = { name: '双壁垒挑战', thinBudget: 1, source: source, fixed: {}, targets: {}, hint: '双壁垒挑战：两路都有转弯，最多一道薄壁垒。目标可能要求最低、最高或区间接收率，不是越多越好。上限目标仍需点亮至少 1%。' };
      level.targets[path[path.length - 1]] = ['A', 0.04];
      level.targets[branch[branch.length - 1]] = ['B', 0.04];
      var result = trace({ level: level, parts: solution });
      if (!result.pass) continue;
      assignMixedTargets(level, result.targets, random);
      var swapped = clone(solution);
      toggle({ parts: swapped }, barrier); toggle({ parts: swapped }, branch[0]);
      if (trace({ level: level, parts: swapped }).pass) continue;
      var protectedCells = new Set([source].concat(Object.keys(solution).map(Number), Object.keys(level.targets).map(Number)));
      result.segments.forEach(function (segment) { protectedCells.add(segment[0]); protectedCells.add(segment[1]); });
      var free = shuffled(Array.from({ length: 36 }, function (_, i) { return i; }).filter(function (cell) { return !protectedCells.has(cell); }));
      if (free.length < 3) continue;
      free.slice(0, Math.min(free.length, 5)).forEach(function (cell, i) { level.fixed[cell] = i < 2 ? 'bomb' : 'rock'; });
      var state = finish(level, solution);
      if (state) return state;
    }
    var backups = [{"level":{"name":"\u53cc\u58c1\u5792\u6311\u6218","thinBudget":1,"source":6,"fixed":{"0":"rock","12":"bomb","27":"rock","33":"bomb","35":"rock"},"targets":{"5":["B",0.3375],"18":["A",0.3375]},"hint":"\u53cc\u58c1\u5792\u6311\u6218\uff1a\u4e24\u8def\u90fd\u6709\u8f6c\u5f2f\uff0c\u6700\u591a\u4e00\u9053\u8584\u58c1\u5792\u3002\u5148\u89c4\u5212\u4e24\u6761\u8def\u7ebf\uff0c\u518d\u5206\u914d\u900f\u8fc7\u7387\uff1b\u4e0d\u80fd\u53ea\u8ffd\u4e00\u6761\u5149\u8def\u3002"},"solution":{"9":["mirror","\\"],"14":["mirror","/"],"15":["mirror","/"],"20":["splitter","\\"],"21":["barrier",0.75],"23":["mirror","/"],"30":["mirror","\\"],"31":["barrier",0.25],"32":["mirror","/"]}},{"level":{"name":"\u53cc\u58c1\u5792\u6311\u6218","thinBudget":1,"source":6,"fixed":{"1":"rock","10":"rock","11":"bomb","13":"bomb","27":"rock"},"targets":{"18":["B",0.1125],"31":["A",0.3375]},"hint":"\u53cc\u58c1\u5792\u6311\u6218\uff1a\u4e24\u8def\u90fd\u6709\u8f6c\u5f2f\uff0c\u6700\u591a\u4e00\u9053\u8584\u58c1\u5792\u3002\u5148\u89c4\u5212\u4e24\u6761\u8def\u7ebf\uff0c\u518d\u5206\u914d\u900f\u8fc7\u7387\uff1b\u4e0d\u80fd\u53ea\u8ffd\u4e00\u6761\u5149\u8def\u3002"},"solution":{"8":["splitter","\\"],"9":["mirror","\\"],"14":["barrier",0.25],"20":["mirror","/"],"21":["mirror","\\"],"22":["barrier",0.75],"23":["mirror","\\"],"28":["mirror","/"],"29":["mirror","/"],"34":["mirror","/"]}},{"level":{"name":"\u53cc\u58c1\u5792\u6311\u6218","thinBudget":1,"source":6,"fixed":{"4":"bomb","25":"rock","28":"bomb","29":"rock","31":"rock"},"targets":{"5":["B",0.3375],"23":["A",0.1125]},"hint":"\u53cc\u58c1\u5792\u6311\u6218\uff1a\u4e24\u8def\u90fd\u6709\u8f6c\u5f2f\uff0c\u6700\u591a\u4e00\u9053\u8584\u58c1\u5792\u3002\u5148\u89c4\u5212\u4e24\u6761\u8def\u7ebf\uff0c\u518d\u5206\u914d\u900f\u8fc7\u7387\uff1b\u4e0d\u80fd\u53ea\u8ffd\u4e00\u6761\u5149\u8def\u3002"},"solution":{"1":["mirror","/"],"3":["mirror","\\"],"7":["mirror","/"],"8":["mirror","/"],"9":["mirror","/"],"14":["splitter","\\"],"15":["barrier",0.75],"17":["mirror","/"],"20":["mirror","\\"],"22":["barrier",0.25]}}];
    var backup = backups[Math.floor(random() * backups.length)];
    var safe = finish(clone(backup.level), clone(backup.solution));
    if (!safe) throw new Error('Hard fallback verification failed');
    safe.fallback = true; return safe;
  }

  var core = { create: create, trace: trace, toggle: toggle, levels: LEVELS, generate: generate, restart: restart, analyzePuzzle: analyzePuzzle, meetsTarget: meetsTarget, targetRequirement: targetRequirement };
  if (typeof module !== 'undefined' && module.exports) module.exports = core;
  if (!root || !root.document) return;
  var doc = root.document, state = null, modal = null, focus = null, overflow = '', ui = {}, listeners = [];
  function el(tag, cls, text) { var n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function on(node, type, handler) { node.addEventListener(type, handler); listeners.push(function () { node.removeEventListener(type, handler); }); }
  function button(text, action) { var b = el('button', 'at-ql-button', text); b.type = 'button'; on(b, 'click', action); return b; }
  function pct(value) { return (value * 100).toFixed(2).replace(/0+$/, '').replace(/\.$/, '') + '%'; }
  // Original vector stickers; no image downloads or external asset requests.
  function artwork(type, orientation) {
    var paths = {
      source: '<ellipse cx="30" cy="55" rx="23" ry="5" fill="#bae6fd" stroke="none"/><path d="M45 24h12v16H45" fill="#fbbf24"/><rect x="8" y="14" width="39" height="36" rx="13" fill="#38bdf8"/><rect x="14" y="20" width="26" height="19" rx="8" fill="#e0f2fe"/><circle cx="22" cy="29" r="2" fill="#164e63"/><circle cx="33" cy="29" r="2" fill="#164e63"/><path d="M24 34q4 3 7 0M18 50v5m19-5v5" fill="none"/><path d="M52 17l4-5m0 33 4 4" stroke="#f59e0b"/>',
      mirror: '<ellipse cx="32" cy="55" rx="22" ry="4" fill="#bfdbfe" stroke="none"/><g transform="rotate(45 32 32)"><rect x="23" y="7" width="18" height="50" rx="8" fill="#60a5fa"/><rect x="27" y="11" width="10" height="42" rx="5" fill="#e0f2fe"/><path d="M29 18v11m5 7v10" stroke="white"/></g><path d="M12 11v8m-4-4h8" stroke="#fbbf24"/>',
      splitter: '<path d="M32 12 53 33 32 54 11 33Z" fill="#c4b5fd"/><path d="M32 12v42L11 33Z" fill="#ede9fe"/><path d="M19 43 44 20" stroke="#7c3aed" stroke-width="5"/><path d="m24 23 7-7" stroke="white"/>',
      barrier: '<path d="M8 54h48" stroke="#d97706"/><rect x="13" y="10" width="38" height="43" rx="8" fill="#fbbf24"/><path d="M14 24h36M14 38h36M32 11v13m-9 0v14m18-14v14m-9 0v14" stroke="#d97706"/><path d="M5 32h15m24 0h16m-5-5 5 5-5 5" stroke="#0f766e" stroke-width="4"/><path d="M28 28v8m8-8v8" stroke="#fff7ed"/>',
      bomb: '<path d="M35 19q-2-13 10-11" fill="none"/><path d="m46 3 2 5 6-1-4 5 4 4-6-1-3 5-1-6-6-2 6-3Z" fill="#fbbf24" stroke="#ea580c" stroke-width="2"/><rect x="25" y="17" width="17" height="9" rx="3" fill="#64748b"/><circle cx="31" cy="39" r="20" fill="#475569"/><path d="M18 34q0-9 9-10" stroke="#cbd5e1" fill="none"/><circle cx="25" cy="38" r="2" fill="white" stroke="none"/><circle cx="37" cy="38" r="2" fill="white" stroke="none"/><path d="M26 47q5-5 10 0" stroke="#fda4af" fill="none"/>',
      rock: '<ellipse cx="32" cy="55" rx="26" ry="4" fill="#cbd5e1" stroke="none"/><path d="m7 46 6-23 15-12 20 6 10 28-11 10H19Z" fill="#94a3b8"/><path d="m13 23 19 2 16-8m-16 8 5 20 21 0M7 46l30-1 10 10" fill="none" stroke="#64748b"/><path d="m22 34 5 1m12-2 5-1m-14 8 5 1" stroke="#334155"/><path d="m17 22 10-7" stroke="#e2e8f0"/>',
      target: '<path d="M17 56h32M26 46v10m12-10v10" fill="none"/><rect x="9" y="7" width="46" height="43" rx="14" fill="#6ee7b7"/><circle cx="32" cy="28" r="16" fill="#ecfdf5"/><circle cx="32" cy="28" r="10" fill="#a7f3d0"/><circle cx="32" cy="28" r="4" fill="#059669"/><path d="M32 13v7m0 16v7M17 28h7m16 0h7" stroke="#059669"/>'
    };
    var wrap = el('span', 'at-pl-art');
    var flip = (type === 'mirror' || type === 'splitter') && orientation !== '/';
    wrap.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><g stroke="#334155" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"' + (flip ? ' transform="translate(64 0) scale(-1 1)"' : '') + '>' + (paths[type] || '') + '</g></svg>';
    return wrap;
  }
  function componentGuide() {
    var guide = el('aside', 'at-pl-guide'); guide.id = 'at-pl-guide'; guide.tabIndex = -1;
    guide.setAttribute('aria-labelledby', 'at-pl-guide-title');
    var title = el('h3', '', '元件图鉴'); title.id = 'at-pl-guide-title'; guide.appendChild(title);
    guide.appendChild(el('p', 'at-pl-guide-intro', '认一认小伙伴，再搭出安全的光路。蓝色边框表示可以点击调整。'));
    [
      ['source', '粒子源', '固定', '沿箭头发射，总概率 100%。返回光源的部分会被吸收。'],
      ['mirror', '反射镜', '点击旋转', '让路径转弯 90°；切换 ╱ / ╲ 朝向，不改变到达概率。'],
      ['splitter', '分光片', '点击旋转', '一半直行，一半转弯，各占输入的 50%。图标只表示朝向；发射后金色箭头标出实际出射方向。'],
      ['barrier', '隧穿壁垒', '点击换厚度', '薄：75% 直穿、25% 返回；厚：25% 直穿、75% 返回。挑战图只能把一道调薄，需要分配透过率。'],
      ['target', '探测器 A / B', '固定', '接收并终止路径。≥ 要够亮；≤ 不能过亮但仍需点亮至少 1%；区间须同时满足上下限。'],
      ['rock', '石头', '固定', '挡住并吸收到达这里的部分，不爆炸，但可能让目标接收率不足。'],
      ['bomb', '炸弹', '危险 · 固定', '任何非零概率碰到它都失败。不能靠低概率或多次发射蒙混过关。']
    ].forEach(function (item) {
      var row = el('section', 'at-pl-guide-item'); row.dataset.component = item[0];
      row.appendChild(artwork(item[0], '/'));
      var copy = el('div'); var heading = el('h4', '', item[1]);
      heading.appendChild(el('small', '', item[2])); copy.appendChild(heading); copy.appendChild(el('p', '', item[3])); row.appendChild(copy); guide.appendChild(row);
    });
    guide.appendChild(el('p', 'at-pl-guide-note', '概率会相乘：50% 分光 × 75% 透过 = 37.5%。这是不含相位与干涉的游戏模型。'));
    return guide;
  }
  var animationTimer = null, animationToken = 0, running = false, guideOpen = false;
  function stopAnimation() {
    animationToken++;
    if (animationTimer !== null) root.clearTimeout(animationTimer);
    if (frameId !== null) root.cancelAnimationFrame(frameId);
    frameId = null; quiet();
    animationTimer = null; running = false;
  }
  function drawSegment(segment, animate, delay) {
    var line = doc.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', (segment[0] % 6) * 100 + 50); line.setAttribute('y1', Math.floor(segment[0] / 6) * 100 + 50);
    line.setAttribute('x2', (segment[1] % 6) * 100 + 50); line.setAttribute('y2', Math.floor(segment[1] / 6) * 100 + 50);
    line.setAttribute('stroke-width', 3 + segment[2] * 6);
    if (animate) {
      line.setAttribute('pathLength', '1'); line.classList.add('is-drawing');
      line.style.animationDuration = delay + 'ms';
    }
    ui.lines.appendChild(line);
    // A splitter has no intrinsic input direction. Use the traced outgoing ray.
    var part = state.parts[segment[0]];
    if (part && part[0] === 'splitter') {
      var x1 = (segment[0] % 6) * 100 + 50, y1 = Math.floor(segment[0] / 6) * 100 + 50;
      var dx = (segment[1] % 6) - (segment[0] % 6), dy = Math.floor(segment[1] / 6) - Math.floor(segment[0] / 6);
      var x = x1 + dx * 54, y = y1 + dy * 54;
      var arrow = doc.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      arrow.setAttribute('points', [x - dx * 8 - dy * 5, y - dy * 8 + dx * 5, x, y, x - dx * 8 + dy * 5, y - dy * 8 - dx * 5].join(' '));
      arrow.setAttribute('fill', 'none'); arrow.setAttribute('stroke-width', '3');
      arrow.dataset.from = segment[0]; arrow.dataset.to = segment[1];
      arrow.classList.add('at-pl-direction');
      if (animate) { arrow.style.animation = 'at-pl-arrow-appear 1ms steps(1) ' + (delay * 0.55) + 'ms both'; }
      ui.lines.appendChild(arrow);
    }
  }
  var frameId = null, audioContext = null, soundEnabled = false, voices = [];
  var audioEpoch = 0;
  function quiet() {
    audioEpoch++;
    voices.forEach(function (v) { try { v.stop(); v.disconnect(); } catch (e) {} }); voices = [];
  }
  function soundMessage(text) { if (ui.soundNotice) ui.soundNotice.textContent = text; }
  async function prepareSound() {
    if (!soundEnabled) return false;
    try {
      var Audio = root.AudioContext || root.webkitAudioContext;
      if (!Audio) { soundMessage('此浏览器不支持音效；游戏仍可正常进行。'); return false; }
      if (!audioContext || audioContext.state === 'closed') audioContext = new Audio();
      if (audioContext.state !== 'running') await audioContext.resume();
      if (audioContext.state !== 'running') { soundMessage('声音尚未启用，请再点「试听音效」，并检查网站静音设置。'); return false; }
      return true;
    } catch (e) { soundMessage('声音未能启用，请检查网站权限或静音设置；不影响游戏。'); return false; }
  }
  async function chime(win) {
    if (!soundEnabled) return;
    var epoch = audioEpoch;
    if (!await prepareSound() || !soundEnabled || epoch !== audioEpoch || !modal) return;
    try {
      (win ? [523, 659, 784, 1047] : [120, 60]).forEach(function (frequency, i) {
        var osc = audioContext.createOscillator(), gain = audioContext.createGain();
        var start = audioContext.currentTime + 0.015 + i * (win ? 0.13 : 0.07);
        osc.type = win ? 'triangle' : 'sawtooth'; osc.frequency.setValueAtTime(frequency, start);
        gain.gain.setValueAtTime(0, start); gain.gain.linearRampToValueAtTime(win ? 0.12 : 0.08, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.32);
        osc.connect(gain); gain.connect(audioContext.destination); voices.push(osc);
        osc.onended = function () { osc.disconnect(); gain.disconnect(); voices = voices.filter(function (v) { return v !== osc; }); };
        osc.start(start); osc.stop(start + 0.34);
      });
      soundMessage('提示音已播放；若未听见，请检查此标签页、系统音量和输出设备。');
    } catch (e) { soundMessage('音效播放失败；请检查浏览器声音设置。'); }
  }
  function enableSound() {
    soundEnabled = true; ui.sound.textContent = '音效：开'; ui.sound.setAttribute('aria-pressed', 'true');
    quiet(); chime(true);
  }
  function burst(cell) {
    var target = ui.grid.querySelector('[data-cell="' + cell + '"]');
    if (!target || target.classList.contains('is-exploded')) return;
    target.classList.add('is-exploded');
    var effect = el('span', 'at-pl-blast'); effect.setAttribute('aria-hidden', 'true');
    effect.appendChild(el('b', '', '砰!'));
    for (var i = 0; i < 8; i++) {
      var spark = el('i'), angle = i * Math.PI / 4;
      spark.style.setProperty('--dx', Math.cos(angle) * 42 + 'px'); spark.style.setProperty('--dy', Math.sin(angle) * 42 + 'px'); effect.appendChild(spark);
    }
    target.appendChild(effect);
  }
  function completion(result, alreadyExploded) {
    render(result);
    var panel = el('div', 'at-pl-outcome ' + (result.pass ? 'is-success' : 'is-failure'));
    panel.setAttribute('role', 'status');
    panel.appendChild(el('strong', '', result.pass ? '✦ 实验成功！' : result.bomb > 0 ? '炸弹被触发，请调整光路' : '差一点，再试一次'));
    panel.appendChild(el('p', '', result.pass ? '目标全部达标，隧穿方案验证通过。继续挑战下一张图！' : result.budgetExceeded ? '挑战最多允许一道薄壁垒；两道都调薄不能过关。' : '查看目标接收率，留意返回支路与壁垒配置。'));
    ui.feedback.appendChild(panel);
    if (result.pass) chime(true);
    else if (result.bomb > 0) {
      Object.keys(result.bombHits).forEach(function (cell) {
        if (alreadyExploded) ui.grid.querySelector('[data-cell="' + cell + '"]').classList.add('is-exploded');
        else burst(cell);
      });
      if (!alreadyExploded) chime(false);
    }
  }
  function runExperiment() {
    if (running) return;
    prepareSound(); render();
    var result = trace(state);
    if (root.matchMedia('(prefers-reduced-motion: reduce)').matches || !result.segments.length) { completion(result, false); return; }
    running = true; ui.run.disabled = true; ui.skip.hidden = false; ui.next.hidden = true;
    ui.grid.querySelectorAll('button').forEach(function (cell) { cell.disabled = true; });
    var token = animationToken, start = null, exploded = false;
    var endTime = Math.max.apply(null, result.segments.map(function (s) { return s[3] + 1; }));
    var unit = Math.min(230, 9500 / endTime), tracks = [];
    result.segments.forEach(function (seg) {
      var previous = ui.lines.childElementCount; drawSegment(seg, false);
      var line = ui.lines.children[previous]; line.setAttribute('pathLength', '1');
      line.style.strokeDasharray = '1'; line.style.strokeDashoffset = '1'; line.style.opacity = '0';
      var arrow = ui.lines.children[previous + 1]; if (arrow) arrow.style.opacity = '0';
      var dot = doc.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('r', 3 + Math.sqrt(seg[2]) * 4); dot.classList.add('at-pl-particle'); dot.style.opacity = '0'; ui.lines.appendChild(dot);
      tracks.push({ seg: seg, line: line, arrow: arrow, dot: dot, arrived: false });
    });
    function finish() { if (modal && token === animationToken) completion(result, exploded); }
    ui.finishAnimation = finish;
    function tick(now) {
      if (!modal || token !== animationToken) return;
      if (start === null) start = now;
      var time = (now - start) / unit, count = 0;
      tracks.forEach(function (track) {
        var seg = track.seg, progress = Math.max(0, Math.min(1, time - seg[3]));
        if (time < seg[3]) return;
        var x1 = (seg[0] % 6) * 100 + 50, y1 = Math.floor(seg[0] / 6) * 100 + 50;
        var x2 = (seg[1] % 6) * 100 + 50, y2 = Math.floor(seg[1] / 6) * 100 + 50;
        track.line.style.opacity = '1'; track.line.style.strokeDashoffset = String(1 - progress);
        if (track.arrow) track.arrow.style.opacity = progress >= 0.55 ? '1' : '0';
        track.dot.setAttribute('cx', x1 + (x2 - x1) * progress); track.dot.setAttribute('cy', y1 + (y2 - y1) * progress);
        var barrier = state.parts[seg[1]] && state.parts[seg[1]][0] === 'barrier';
        track.dot.style.opacity = progress < 1 ? '1' : barrier && time < seg[3] + 1.7 ? String(1 - (time - seg[3] - 1) / 0.7) : '0';
        if (progress === 1) {
          count++;
          if (!track.arrived) {
            track.arrived = true;
            if (barrier) ui.grid.querySelector('[data-cell="' + seg[1] + '"]').classList.add('is-tunneling');
            if (levelOf(state).fixed[seg[1]] === 'bomb') { burst(seg[1]); if (!exploded) chime(false); exploded = true; }
          }
        }
      });
      ui.status.textContent = '粒子传播中 · ' + count + '/' + tracks.length + ' 段，分支同步前进，壁垒处停留后透过…';
      if (time >= endTime + (exploded ? 700 / unit : 0.25)) finish(); else frameId = root.requestAnimationFrame(tick);
    }
    frameId = root.requestAnimationFrame(tick);
  }
  function syncGuide() {
    ui.guide.hidden = !guideOpen;
    ui.layout.classList.toggle('is-guide-closed', !guideOpen);
    modal.classList.toggle('is-guide-closed', !guideOpen);
    ui.guideToggle.setAttribute('aria-expanded', String(guideOpen));
    ui.guideToggle.textContent = guideOpen ? '收起图鉴' : '展开图鉴';
  }
  function randomRound() {
    stopAnimation();
    var next = generate();
    for (var i = 0; i < 5 && state && state.level && JSON.stringify(next.level) === JSON.stringify(state.level); i++) next = generate();
    state = next; render();
  }
  function render(result) {
    stopAnimation();
    ui.run.disabled = false; ui.skip.hidden = true; ui.finishAnimation = null;
    var level = levelOf(state);
    ui.title.textContent = state.level ? '隧穿实验室 · 随机挑战' : '隧穿实验室 · 教学 ' + (state.index + 1) + '/2';
    var thin = Object.values(state.parts).filter(function (p) { return p[0] === 'barrier' && p[1] === 0.75; }).length;
    ui.budget.hidden = level.thinBudget == null;
    ui.budget.textContent = '薄壁垒配额：' + thin + '/' + (level.thinBudget || 0) + ' · 厚壁垒也能透过 25%，请比较两处目标需求';
    ui.budget.classList.toggle('is-over-budget', thin > level.thinBudget);
    ui.hint.textContent = level.hint + (state.level ? ' 地图编号：' + state.seed : '');
    ui.grid.replaceChildren(); ui.lines.replaceChildren(); ui.targets.replaceChildren(); ui.feedback.replaceChildren();
    for (var i = 0; i < 36; i += 1) {
      var part = state.parts[i], target = level.targets[i], fixed = level.fixed[i];
      var text = '·', label = '空地', type = 'empty';
      if (i === level.source) { text = '源 →'; label = '粒子源，向右发射，返回源的部分被吸收'; type = 'source'; }
      else if (target) { text = target[0]; label = '探测器 ' + target[0] + '，要求 ' + targetRequirement(target); type = 'target'; }
      else if (fixed) { text = fixed === 'bomb' ? '⚠' : '▦'; label = fixed === 'bomb' ? '炸弹，任意非零概率触及即失败' : '石头，吸收所有到达部分'; type = fixed; }
      else if (part) {
        type = part[0];
        if (type === 'barrier') { text = part[1] === 0.75 ? '薄 75%' : '厚 25%'; label = '壁垒：透过 ' + pct(part[1]) + '，原路反射 ' + pct(1 - part[1]) + '；点击切换'; }
        else { text = (type === 'splitter' ? '分' : '') + (part[1] === '/' ? '╱' : '╲'); label = (type === 'splitter' ? '分光片，直行和转弯各 50%' : '镜子，转弯 90 度') + '；点击旋转'; }
      }
      var cell = el('button', 'at-pl-cell'); cell.type = 'button'; cell.dataset.cell = i; cell.dataset.type = type;
      if (type !== 'empty') cell.appendChild(artwork(type, part ? part[1] : '/'));
      if (type === 'target' || type === 'barrier') cell.appendChild(el('span', 'at-pl-badge', text));
      cell.disabled = !part; cell.title = label; cell.setAttribute('aria-label', '第' + (Math.floor(i / 6) + 1) + '行第' + (i % 6 + 1) + '列，' + label);
      ui.grid.appendChild(cell);
    }
    Object.keys(level.targets).forEach(function (cell) {
      var target = level.targets[cell], value = result ? (result.targets[cell] || 0) : null;
      var item = el('div', 'at-pl-target', target[0] + '：' + (value == null ? '待检查' : pct(value)) + ' / 要求 ' + targetRequirement(target) + (value == null ? '' : ' · ' + targetStatus(target, value)));
      if (value != null) item.classList.add(meetsTarget(target, value) ? 'is-met' : 'is-missed');
      ui.targets.appendChild(item);
    });
    if (result) {
      result.segments.forEach(function (seg) { drawSegment(seg, false); });
      ui.status.textContent = result.budgetExceeded ? '薄壁垒超出配额：最多一道，调整后再检查。' : result.bomb > 0 ? '引爆风险 ' + pct(result.bomb) + '：检查红色炸弹方向，低概率也不能过关。' : result.unresolved > 0 ? '出现循环或路径过多，请调整元件后再检查。' : result.pass ? '实验成功！所有目标达标，炸弹风险为 0。' : '目标尚未达标：检查是接收不足还是过量。上限/区间目标可能需要厚壁垒降低透过率。';
      ui.loss.textContent = '吸收 ' + pct(result.absorbed) + ' · 离开棋盘 ' + pct(result.escaped) + ' · 炸弹 ' + pct(result.bomb);
    } else {
      ui.status.textContent = '① 点击彩色元件调整　② 点「发射并检查」查看所有分支'; ui.loss.textContent = '';
    }
    ui.status.classList.toggle('is-win', !!(result && result.pass));
    ui.next.hidden = !(result && result.pass);
    ui.next.textContent = !state.level && state.index === 0 ? '下一关：两路都要照顾 →' : '下一张随机地图 →';
  }
  function close() {
    stopAnimation();
    if (!modal) return;
    listeners.forEach(function (off) { off(); }); listeners = [];
    var old = modal; modal = null; old.close(); old.remove(); ui = {};
    doc.body.style.overflow = overflow;
    if (focus && focus.isConnected && !focus.disabled) focus.focus({ preventScroll: true }); focus = null;
  }
  function open() {
    if (modal) return;
    if (!state) state = generate();
    focus = doc.activeElement; overflow = doc.body.style.overflow;
    modal = el('dialog', 'at-ql-dialog at-pl-dialog'); modal.setAttribute('aria-labelledby', 'at-pl-title');
    var header = el('header', 'at-ql-header'); ui.title = el('h2'); ui.title.id = 'at-pl-title';
    var actions = el('div', 'at-pl-header-actions');
    ui.guideToggle = button('展开图鉴', function () { guideOpen = !guideOpen; syncGuide(); });
    ui.guideToggle.setAttribute('aria-controls', 'at-pl-guide');
    ui.sound = button(soundEnabled ? '音效：开' : '音效：关', function () { if (!soundEnabled) enableSound(); else { soundEnabled = false; quiet(); ui.sound.textContent = '音效：关'; ui.sound.setAttribute('aria-pressed', 'false'); soundMessage('音效已关闭。'); } });
    ui.sound.setAttribute('aria-pressed', String(soundEnabled));
    actions.append(ui.sound, button('试听音效', enableSound), ui.guideToggle, button('返回等待', close));
    header.append(ui.title, actions); modal.appendChild(header);
    var layout = el('div', 'at-pl-layout'), play = el('section', 'at-pl-play');
    ui.layout = layout;
    play.setAttribute('aria-label', '实验操作区'); layout.appendChild(play); modal.appendChild(layout);
    ui.soundNotice = el('p', 'at-ql-help'); ui.soundNotice.setAttribute('role', 'status'); ui.soundNotice.textContent = soundEnabled ? '音效已开启，可点试听确认。' : '音效默认关闭。点击「试听音效」开启并立即听一次。'; play.appendChild(ui.soundNotice);
    ui.hint = el('p', 'at-pl-hint'); play.appendChild(ui.hint);
    ui.budget = el('p', 'at-pl-budget'); play.appendChild(ui.budget);
    ui.targets = el('div', 'at-pl-targets'); play.appendChild(ui.targets);
    var board = el('div', 'at-pl-board'); ui.grid = el('div', 'at-pl-grid'); board.appendChild(ui.grid);
    ui.lines = doc.createElementNS('http://www.w3.org/2000/svg', 'svg'); ui.lines.setAttribute('viewBox', '0 0 600 600'); ui.lines.classList.add('at-pl-beams'); ui.lines.setAttribute('aria-hidden', 'true'); board.appendChild(ui.lines); play.appendChild(board);
    var tools = el('div', 'at-ql-tools');
    ui.run = button('发射并检查', runExperiment);
    ui.skip = button('跳过动画', function () { if (ui.finishAnimation) ui.finishAnimation(); });
    tools.append(ui.run, ui.skip, button('重置本关', function () { state = restart(state); render(); }), button('换张随机图', randomRound), button('教学关卡', function () { state = create(0); render(); })); play.appendChild(tools);
    ui.status = el('p', 'at-ql-status'); ui.status.setAttribute('role', 'status'); play.appendChild(ui.status);
    ui.loss = el('p', 'at-ql-help'); play.appendChild(ui.loss);
    ui.feedback = el('div', 'at-pl-feedback'); play.appendChild(ui.feedback);
    ui.next = button('下一关', function () { if (!state.level && state.index === 0) { state = create(1); render(); } else randomRound(); }); play.appendChild(ui.next);
    var help = el('details', 'at-pl-help'); help.appendChild(el('summary', '', '怎么玩 / 元件说明'));
    help.appendChild(el('p', '', '仅彩色可调格能操作：镜子 / 分光片点击旋转；壁垒点击切换薄 75% 和厚 25%。本版位置固定，不需拖拽。'));
    help.appendChild(el('p', '', '分光片：直行和转弯各分到输入的 50%。壁垒：一部分直穿，其余原路反射。例如先分光再经过薄壁垒，到达率为 50% × 75% = 37.5%。'));
    help.appendChild(el('p', '', '石头和返回光源会吸收粒子。炸弹：任何非零到达概率都失败。调整后旧结果清空；黄色线显示检查后的全部分支，粗线代表较大概率，不代表多复制一个粒子。'));
    help.appendChild(el('p', '', '判定使用整套装置的概率，不靠随机抽签。75% / 25% 和穿墙停留时间是游戏表现，不是物理计算；不模拟相位与干涉。没有倒计时，教材生成完成后自动退出。'));
    help.appendChild(el('p', '', '目标说明：≥ 为最低接收率；≤ 为最高接收率，同时至少接收 1% 才算点亮；区间需落在两端之间。边界包含在内，不能把光全部挡掉过关。'));
    play.appendChild(help);
    ui.guide = componentGuide();
    ui.guide.appendChild(button('收起图鉴', function () { guideOpen = false; syncGuide(); ui.guideToggle.focus(); }));
    layout.appendChild(ui.guide); syncGuide();
    on(ui.grid, 'click', function (event) { var cell = event.target.closest('[data-cell]'); if (!running && cell && toggle(state, Number(cell.dataset.cell))) { var id = cell.dataset.cell; render(); ui.grid.querySelector('[data-cell="' + id + '"]').focus(); } });
    on(modal, 'keydown', function (event) {
      if (event.key !== 'Tab') return;
      var items = Array.from(modal.querySelectorAll('button:not(:disabled), summary')).filter(function (e) { return !e.hidden && e.getClientRects().length; });
      var i = items.indexOf(doc.activeElement);
      if (i < 0 || (event.shiftKey && i === 0) || (!event.shiftKey && i === items.length - 1)) { event.preventDefault(); items[event.shiftKey ? items.length - 1 : 0].focus(); }
    });
    on(modal, 'cancel', function (e) { e.preventDefault(); close(); }); on(modal, 'close', close);
    on(doc, 'visibilitychange', function () { if (doc.hidden) close(); });
    doc.body.appendChild(modal); modal.showModal(); doc.body.style.overflow = 'hidden'; render();
  }
  root.addEventListener('pagehide', close);
  root.PhotonLab = { core: core, open: open, close: close, reset: function () { close(); state = null; } };
}(typeof window === 'undefined' ? null : window));
