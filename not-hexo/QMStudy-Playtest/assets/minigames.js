/* Quantum Leap: a fictional quantum-themed puzzle, not a physics simulation. */
(function (root) {
  'use strict';
  var SIZE = 4;
  var PSI = -1;
  var DIRECTIONS = ['left', 'right', 'up', 'down'];

  function mergedValue(a, b) {
    if (!a || !b) return 0;
    if (a === PSI && b === PSI) return 2;
    if (a === PSI) return b * 2;
    if (b === PSI || a === b) return a * 2;
    return 0;
  }

  // Pure transform: scan from the destination edge; each input merges at most once.
  function slide(board, direction) {
    if (DIRECTIONS.indexOf(direction) < 0) throw new Error('Invalid direction');
    var result = Array(16).fill(0);
    var points = 0;
    var merged = [];
    for (var line = 0; line < SIZE; line += 1) {
      var indices = [];
      for (var offset = 0; offset < SIZE; offset += 1) {
        var step = direction === 'right' || direction === 'down' ? 3 - offset : offset;
        indices.push(direction === 'left' || direction === 'right' ? line * SIZE + step : step * SIZE + line);
      }
      var values = indices.map(function (i) { return board[i]; }).filter(function (v) { return v !== 0; });
      var target = 0;
      for (var i = 0; i < values.length; i += 1) {
        var value = mergedValue(values[i], values[i + 1]);
        if (value) {
          result[indices[target]] = value;
          points += value;
          merged.push(indices[target]);
          i += 1;
        } else {
          result[indices[target]] = values[i];
        }
        target += 1;
      }
    }
    return { board: result, score: points, merged: merged, changed: result.some(function (v, i) { return v !== board[i]; }) };
  }

  function canMove(board) {
    return DIRECTIONS.some(function (d) { return slide(board, d).changed; });
  }

  function Engine(random) {
    this.random = random || Math.random;
    this.reset();
  }
  Engine.prototype.roll = function () { return this.random() < 0.9 ? 1 : 2; };
  Engine.prototype.spawn = function (value) {
    var free = [];
    this.board.forEach(function (v, i) { if (!v) free.push(i); });
    if (!free.length) return -1;
    var index = free[Math.floor(this.random() * free.length)];
    this.board[index] = value;
    return index;
  };
  Engine.prototype.reset = function () {
    this.board = Array(16).fill(0);
    this.score = 0;
    this.moves = 0;
    this.won = false;
    this.over = false;
    this.observed = false;
    this.preview = false;
    this.spawn(this.roll());
    this.spawn(this.roll());
    // Commit the next tile BEFORE observation; observing never rerolls it.
    this.next = this.roll();
  };
  Engine.prototype.observe = function () {
    if (this.observed || this.over) return false;
    this.observed = true;
    this.preview = true;
    return true;
  };
  Engine.prototype.move = function (direction) {
    if (this.over) return { changed: false };
    var change = slide(this.board, direction);
    if (!change.changed) return change;
    this.board = change.board;
    this.moves += 1;
    this.score += change.score;
    change.milestone = !this.won && this.board.some(function (v) { return v >= 32; });
    if (change.milestone) { this.won = true; this.score += 50; }
    change.spawned = [this.spawn(this.next)];
    this.preview = false;
    if (this.moves % 12 === 0 && this.random() < 0.35) {
      var extra = this.spawn(PSI);
      if (extra >= 0) change.spawned.push(extra);
    }
    this.next = this.roll();
    this.over = !canMove(this.board);
    return change;
  };

  var core = { Engine: Engine, slide: slide, canMove: canMove, PSI: PSI };
  if (typeof module !== 'undefined' && module.exports) module.exports = core;
  if (!root || !root.document) return;
  var doc = root.document;
  var card = null;
  var dialog = null;
  var engine = null;
  var best = 0;
  var returnFocus = null;
  var oldOverflow = '';
  var cleanup = [];
  var ui = {};
  var pointer = null;
  var BEST_KEY = 'qm_game_ql_best';

  function element(tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function button(text, action, label) {
    var node = element('button', 'at-ql-button', text);
    node.type = 'button';
    if (label) node.setAttribute('aria-label', label);
    listen(node, 'click', action);
    return node;
  }
  function listen(node, name, handler, options) {
    node.addEventListener(name, handler, options);
    cleanup.push(function () { node.removeEventListener(name, handler, options); });
  }
  function readBest() {
    try {
      var value = Number(root.localStorage.getItem(BEST_KEY));
      return Number.isSafeInteger(value) && value >= 0 ? value : 0;
    } catch (e) { return 0; }
  }
  function saveBest() {
    best = Math.max(best, readBest(), engine ? engine.score : 0);
    try { root.localStorage.setItem(BEST_KEY, String(best)); } catch (e) {}
  }

  function render(change) {
    if (!dialog) return;
    ui.score.textContent = String(engine.score);
    ui.best.textContent = String(Math.max(best, engine.score));
    ui.moves.textContent = String(engine.moves);
    ui.observe.disabled = engine.observed || engine.over;
    ui.observe.textContent = engine.observed ? '观测已使用' : '观测 ×1';
    ui.next.textContent = engine.preview ? '下一块：' + engine.next : '下一块：?';
    ui.board.replaceChildren();
    engine.board.forEach(function (value, i) {
      var tile = element('div', 'at-ql-tile');
      tile.setAttribute('role', 'gridcell');
      tile.setAttribute('aria-label', '第' + (Math.floor(i / 4) + 1) + '行第' + (i % 4 + 1) + '列：' + (value === PSI ? '叠加态' : value || '空'));
      if (value) {
        tile.dataset.level = value === PSI ? 'psi' : String(Math.min(7, Math.log2(value) + 1));
        tile.appendChild(element('small', '', value === PSI ? 'WILD' : 'Lv.' + (Math.log2(value) + 1)));
        tile.appendChild(element('strong', '', value === PSI ? 'ψ' : value));
        if (String(value).length > 3) tile.classList.add('is-large');
      }
      if (change && change.merged.indexOf(i) >= 0) tile.classList.add('is-merged');
      else if (change && change.spawned.indexOf(i) >= 0) tile.classList.add('is-new');
      ui.board.appendChild(tile);
    });
    ui.status.classList.toggle('is-win', !!(change && change.milestone));
    if (engine.over) {
      saveBest();
      ui.status.textContent = '波函数坍缩 · 本局 ' + engine.score + ' 分，再来一局？';
    } else if (change && change.milestone) {
      ui.status.textContent = '观测成功！首次合成 32，奖励 50 分。继续冲高！';
    } else {
      ui.status.textContent = engine.won ? '已达成 32 · 继续挑战更高分' : '合成 32，获得首次观测奖励 +50';
    }
    ui.restart.textContent = engine.over ? '再来一局' : '重新开始';
  }
  function move(direction) {
    if (!dialog || !engine || engine.over) return;
    var change = engine.move(direction);
    if (change.changed) render(change);
  }
  function onKey(event) {
    if (event.key === 'Tab') {
      var targets = Array.from(dialog.querySelectorAll('button:not(:disabled), [tabindex="0"]'));
      var index = targets.indexOf(doc.activeElement);
      if (index < 0 || (event.shiftKey && index === 0) || (!event.shiftKey && index === targets.length - 1)) {
        event.preventDefault();
        targets[event.shiftKey ? targets.length - 1 : 0].focus();
      }
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    var map = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down' };
    var direction = map[event.key] || map[event.key.toLowerCase()];
    if (direction) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) move(direction);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }
  function close() {
    if (root.PhotonLab) root.PhotonLab.close();
    if (root.QuantumEscape) root.QuantumEscape.close();
    if (!dialog) return;
    saveBest();
    cleanup.forEach(function (off) { off(); });
    cleanup = [];
    var previous = dialog;
    dialog = null;
    previous.close();
    previous.remove();
    doc.body.style.overflow = oldOverflow;
    pointer = null;
    ui = {};
    if (returnFocus && returnFocus.isConnected && !returnFocus.disabled) returnFocus.focus({ preventScroll: true });
    returnFocus = null;
  }
  function open(name) {
    if (name === 'photon-lab' && card && card.isConnected && root.PhotonLab) { close(); root.PhotonLab.open(); return; }
    if (root.PhotonLab) root.PhotonLab.close();
    if (name === 'quantum-escape' && card && card.isConnected && root.QuantumEscape) {
      close(); root.QuantumEscape.open(); return;
    }
    if (name === 'quantum-leap' && root.QuantumEscape) root.QuantumEscape.close();
    if (name !== 'quantum-leap' || !card || !card.isConnected || dialog) return;
    if (!engine) engine = new Engine();
    best = Math.max(best, readBest());
    returnFocus = doc.activeElement;
    oldOverflow = doc.body.style.overflow;
    dialog = element('dialog', 'at-ql-dialog');
    dialog.setAttribute('aria-labelledby', 'at-ql-title');
    dialog.setAttribute('aria-describedby', 'at-ql-help');
    var header = element('header', 'at-ql-header');
    var heading = element('div');
    heading.appendChild(element('small', 'at-ql-kicker', 'QUANTUM LEAP / 等待实验室'));
    var title = element('h2', '', '量子跃迁');
    title.id = 'at-ql-title';
    heading.appendChild(title);
    header.appendChild(heading);
    header.appendChild(button('返回等待', close, '关闭游戏，返回等待界面'));
    dialog.appendChild(header);
    var hud = element('div', 'at-ql-hud');
    [['score', '得分'], ['best', '最高分'], ['moves', '步数']].forEach(function (item) {
      var stat = element('div');
      stat.appendChild(element('small', '', item[1]));
      ui[item[0]] = element('strong', '', '0');
      stat.appendChild(ui[item[0]]);
      hud.appendChild(stat);
    });
    dialog.appendChild(hud);
    ui.status = element('p', 'at-ql-status');
    ui.status.setAttribute('role', 'status');
    dialog.appendChild(ui.status);
    ui.board = element('div', 'at-ql-board');
    ui.board.tabIndex = 0;
    ui.board.setAttribute('role', 'grid');
    ui.board.setAttribute('aria-label', '量子跃迁棋盘，使用方向键或 WASD 移动');
    dialog.appendChild(ui.board);
    var tools = element('div', 'at-ql-tools');
    ui.observe = button('观测 ×1', function () {
      if (engine.observe()) { render(); ui.status.textContent = '观测结果：下一块为 ' + engine.next + '，有效移动后生效。'; ui.board.focus(); }
    });
    ui.next = element('span', 'at-ql-next');
    ui.restart = button('重新开始', function () { saveBest(); engine.reset(); render(); ui.board.focus(); });
    tools.append(ui.observe, ui.next, ui.restart);
    dialog.appendChild(tools);
    var pad = element('div', 'at-ql-pad');
    [['left', '←', '向左移动'], ['up', '↑', '向上移动'], ['down', '↓', '向下移动'], ['right', '→', '向右移动']].forEach(function (item) {
      pad.appendChild(button(item[1], function () { move(item[0]); }, item[2]));
    });
    dialog.appendChild(pad);
    var help = element('p', 'at-ql-help', '方向键 / WASD / 滑动：同数合并，ψ 可匹配任意数字（ψ + ψ = 2）。观测仅揭示下一块数字，不揭示位置。');
    help.id = 'at-ql-help';
    dialog.appendChild(help);
    dialog.appendChild(element('p', 'at-ql-disclaimer', '量子主题休闲游戏，规则并非真实物理模拟。教材生成完毕将自动返回。'));
    listen(dialog, 'keydown', onKey);
    listen(dialog, 'cancel', function (event) { event.preventDefault(); close(); });
    listen(dialog, 'close', close);
    listen(ui.board, 'pointerdown', function (event) {
      if (!event.isPrimary || event.button !== 0) return;
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
      ui.board.setPointerCapture(event.pointerId);
    });
    listen(ui.board, 'pointerup', function (event) {
      if (!pointer || pointer.id !== event.pointerId) return;
      var dx = event.clientX - pointer.x;
      var dy = event.clientY - pointer.y;
      pointer = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    });
    listen(ui.board, 'pointercancel', function () { pointer = null; });
    listen(doc, 'visibilitychange', function () { if (doc.hidden) close(); });
    doc.body.appendChild(dialog);
    dialog.showModal();
    doc.body.style.overflow = 'hidden';
    render();
    ui.board.focus();
  }

  function unmount() {
    close();
    if (root.PhotonLab) root.PhotonLab.reset();
    if (root.QuantumEscape) root.QuantumEscape.reset();
    if (engine) saveBest();
    if (card) card.remove();
    card = null;
    engine = null;
  }
  function mount(container) {
    if (!container || !container.isConnected) return;
    if (card && card.parentNode === container) return;
    unmount();
    card = element('section', 'at-ql-wait');
    card.setAttribute('aria-label', '教材生成等待');
    card.appendChild(element('strong', '', '教材正在生成，来一局策略小游戏？'));
    var progress = element('div', 'at-ql-progress');
    progress.setAttribute('role', 'progressbar');
    progress.setAttribute('aria-label', '教材生成中，暂不提供完成百分比');
    progress.appendChild(element('i'));
    card.appendChild(progress);
    card.appendChild(element('p', '', '生成仍在后台继续，完成后自动返回教材。'));
    if (root.PhotonLab) {
      var lab = element('button', 'at-ql-launch at-pl-launch');
      lab.type = 'button'; lab.dataset.game = 'photon-lab';
      var iconLab = element('span', 'at-ql-launch-icon', '⇢');
      iconLab.setAttribute('aria-hidden', 'true');
      var captionLab = element('span');
      captionLab.appendChild(element('strong', '', '隧穿实验室'));
      captionLab.appendChild(element('small', '', '转镜子 · 分光路 · 穿壁垒'));
      lab.append(iconLab, captionLab);
      lab.addEventListener('click', function () { open('photon-lab'); });
      card.appendChild(lab);
    }
    if (root.QuantumEscape) {
      var escapeButton = element('button', 'at-ql-launch at-qe-launch');
      escapeButton.type = 'button'; escapeButton.dataset.game = 'quantum-escape';
      var escapeIcon = element('span', 'at-ql-launch-icon', '↗');
      escapeIcon.setAttribute('aria-hidden', 'true');
      var escapeCaption = element('span');
      escapeCaption.appendChild(element('strong', '', '量子逃逸'));
      escapeCaption.appendChild(element('small', '', '看危险 · 等时机 · 穿屏障'));
      escapeButton.append(escapeIcon, escapeCaption);
      escapeButton.addEventListener('click', function () { open('quantum-escape'); });
      card.appendChild(escapeButton);
    }
    var launch = element('button', 'at-ql-launch');
    launch.dataset.game = 'quantum-leap';
    launch.type = 'button';
    var icon = element('span', 'at-ql-launch-icon', 'ψ');
    icon.setAttribute('aria-hidden', 'true');
    launch.appendChild(icon);
    var caption = element('span');
    caption.appendChild(element('strong', '', '量子跃迁'));
    caption.appendChild(element('small', '', '策略合并 · 随时可停'));
    launch.appendChild(caption);
    launch.addEventListener('click', function () { open('quantum-leap'); });
    card.appendChild(launch);
    container.appendChild(card);
  }
  root.addEventListener('pagehide', close);
  root.AITextGames = { core: core, mount: mount, unmount: unmount, open: open, close: close };
}(typeof window === 'undefined' ? null : window));
