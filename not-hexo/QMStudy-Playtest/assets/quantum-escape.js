/* Quantum Escape: deterministic turn-based puzzle, not a physics simulation. */
(function (root) {
  'use strict';
  var DIR = { left: [0, -1], right: [0, 1], up: [-1, 0], down: [1, 0] };
  var LEVELS = [
    { name: '错峰出发', start: 20, exit: 4, energy: 1, walls: [7, 12, 17], hazards: [[15, 16, 18, 19], [5, 6, 8, 9]], hint: '红色 × 是下一步结束时的危险格。先观察，再决定走还是等。' },
    { name: '一墙之隔', start: 20, exit: 4, energy: 1, walls: [2, 7, 12, 17, 22], hazards: [[3, 8, 13, 18, 23], [1, 6, 11, 16, 21], []], hint: '中央屏障无法绕开。贴近墙后开启隧穿，再选择穿墙方向。' },
    { name: '双重屏障', start: 20, exit: 4, energy: 2, walls: [1, 3, 6, 8, 11, 13, 16, 18, 21, 23], hazards: [[2, 12, 22], [4, 14, 24], [0, 10, 20]], hint: '只有两次隧穿。抵达出口也要避开当回合的危险脉冲。' }
  ];
  function Engine(index) { this.reset(index == null ? 0 : index); }
  Engine.prototype.reset = function (index) {
    if (!Number.isInteger(index) || !LEVELS[index]) throw new Error('Invalid level');
    this.index = index;
    this.level = LEVELS[index];
    this.position = this.level.start;
    this.energy = this.level.energy;
    this.turn = 0;
    this.status = 'playing';
    this.lastDanger = [];
  };
  Engine.prototype.danger = function (ahead) {
    return this.level.hazards[(this.turn + (ahead || 0)) % this.level.hazards.length];
  };
  Engine.prototype.destination = function (direction, tunnel) {
    var delta = DIR[direction];
    if (!delta) return -1;
    var row = Math.floor(this.position / 5) + delta[0];
    var col = this.position % 5 + delta[1];
    if (row < 0 || row > 4 || col < 0 || col > 4) return -1;
    var adjacent = row * 5 + col;
    var wall = this.level.walls.indexOf(adjacent) >= 0;
    if (!tunnel) return wall ? -1 : adjacent;
    if (!wall || this.energy < 1) return -1;
    row += delta[0]; col += delta[1];
    if (row < 0 || row > 4 || col < 0 || col > 4) return -1;
    var landing = row * 5 + col;
    return this.level.walls.indexOf(landing) >= 0 ? -1 : landing;
  };
  Engine.prototype.act = function (direction, tunnel) {
    if (this.status !== 'playing') return { valid: false, reason: '本关已结束，请重试或进入下一关。' };
    var target = direction === 'wait' ? this.position : this.destination(direction, tunnel);
    if (target < 0) return { valid: false, reason: tunnel ? '隧穿需要紧邻一格墙，落点为空地，并有剩余能量。' : '这个方向无法移动；无效操作不会消耗回合。' };
    var danger = this.danger().slice();
    this.lastDanger = danger;
    this.position = target;
    if (tunnel && direction !== 'wait') this.energy -= 1;
    this.turn += 1;
    if (danger.indexOf(target) >= 0) this.status = 'lost';
    else if (target === this.level.exit) this.status = 'won';
    return { valid: true, danger: danger, status: this.status };
  };
  var core = { Engine: Engine, levels: LEVELS, directions: DIR };
  if (typeof module !== 'undefined' && module.exports) module.exports = core;
  if (!root || !root.document) return;
  var doc = root.document, game = null, modal = null, ui = {}, armed = false;
  var previousFocus = null, previousOverflow = '', listeners = [];
  function node(tag, cls, text) {
    var el = doc.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }
  function on(el, type, handler) {
    el.addEventListener(type, handler);
    listeners.push(function () { el.removeEventListener(type, handler); });
  }
  function button(text, action) {
    var el = node('button', 'at-ql-button', text);
    el.type = 'button';
    on(el, 'click', action);
    return el;
  }
  function act(direction) {
    var result = game.act(direction, armed);
    if (result.valid) armed = false;
    render();
    if (!result.valid) ui.status.textContent = result.reason;
  }
  function render() {
    var live = game.status === 'playing';
    ui.title.textContent = '量子逃逸 · ' + (game.index + 1) + '/3';
    ui.hud.textContent = game.level.name + '　已走 ' + game.turn + ' 步　隧穿能量 ' + game.energy;
    ui.hint.textContent = game.level.hint;
    ui.tunnel.disabled = !live || game.energy === 0;
    ui.tunnel.setAttribute('aria-pressed', String(armed));
    ui.tunnel.textContent = armed ? '隧穿已就绪 · 选方向' : '隧穿 [T]';
    ui.wait.disabled = !live;
    ui.next.hidden = game.status !== 'won';
    ui.next.textContent = game.index < 2 ? '下一关 →' : '三关完成 · 再挑战';
    ui.pad.querySelectorAll('button').forEach(function (b) { b.disabled = !live; });
    ui.status.textContent = game.status === 'won' ? '逃逸成功！用了 ' + game.turn + ' 步。' : game.status === 'lost' ? '撞上了本回合脉冲。没有惩罚，重试换条路线。' : armed ? '仅跨过一格相邻墙。红色落点仍然危险。' : '红色 × 将在本次行动后触发；不操作就不会推进。';
    ui.status.classList.toggle('is-win', game.status === 'won');
    var danger = game.status === 'lost' ? game.lastDanger : game.danger();
    ui.board.replaceChildren();
    for (var i = 0; i < 25; i += 1) {
      var cell = node('button', 'at-qe-cell');
      cell.type = 'button'; cell.dataset.cell = i;
      var wall = game.level.walls.indexOf(i) >= 0;
      var player = i === game.position, exit = i === game.level.exit;
      var risk = danger.indexOf(i) >= 0 && !wall;
      cell.classList.toggle('is-wall', wall);
      cell.classList.toggle('is-danger', risk);
      cell.classList.toggle('is-player', player);
      cell.classList.toggle('is-exit', exit);
      cell.textContent = player ? '●' : wall ? '▥' : exit ? '◎' : risk ? '×' : '·';
      if (risk && (player || exit)) cell.appendChild(node('small', '', '×'));
      cell.setAttribute('aria-label', '第' + (Math.floor(i / 5) + 1) + '行第' + (i % 5 + 1) + '列' + (player ? '，粒子' : '') + (wall ? '，墙' : '') + (exit ? '，出口' : '') + (risk ? '，下一步危险' : ''));
      var reachable = live && Object.keys(DIR).some(function (d) { return game.destination(d, armed) === i; });
      cell.disabled = !reachable;
      cell.classList.toggle('is-reachable', reachable);
      ui.board.appendChild(cell);
    }
  }
  function close() {
    if (!modal) return;
    listeners.forEach(function (off) { off(); }); listeners = [];
    var old = modal; modal = null;
    old.close(); old.remove(); ui = {};
    doc.body.style.overflow = previousOverflow;
    if (previousFocus && previousFocus.isConnected && !previousFocus.disabled) previousFocus.focus({ preventScroll: true });
    previousFocus = null;
  }
  function toggle() {
    if (game.status !== 'playing' || !game.energy) return;
    armed = !armed; render();
  }
  function open() {
    if (modal) return;
    if (!game) game = new Engine(0);
    previousFocus = doc.activeElement; previousOverflow = doc.body.style.overflow;
    modal = node('dialog', 'at-ql-dialog at-qe-dialog');
    modal.setAttribute('aria-labelledby', 'at-qe-title');
    var header = node('header', 'at-ql-header');
    ui.title = node('h2'); ui.title.id = 'at-qe-title';
    header.append(ui.title, button('返回等待', close)); modal.appendChild(header);
    ui.hud = node('p', 'at-qe-hud'); modal.appendChild(ui.hud);
    ui.hint = node('p', 'at-ql-help'); modal.appendChild(ui.hint);
    ui.status = node('p', 'at-ql-status'); ui.status.setAttribute('role', 'status'); modal.appendChild(ui.status);
    ui.board = node('div', 'at-qe-board'); ui.board.tabIndex = 0;
    ui.board.setAttribute('role', 'group'); ui.board.setAttribute('aria-label', '逃逸棋盘，点击高亮落点或使用方向键');
    modal.appendChild(ui.board);
    modal.appendChild(node('p', 'at-ql-help', '● 粒子　◎ 出口　▥ 墙　× 本次行动后危险'));
    var tools = node('div', 'at-ql-tools');
    ui.tunnel = button('隧穿 [T]', toggle);
    ui.wait = button('等待 [空格]', function () { act('wait'); });
    tools.append(ui.tunnel, ui.wait, button('重试本关', function () { game.reset(game.index); armed = false; render(); }));
    modal.appendChild(tools);
    ui.pad = node('div', 'at-ql-pad');
    [['left', '←'], ['up', '↑'], ['down', '↓'], ['right', '→']].forEach(function (d) {
      var b = button(d[1], function () { act(d[0]); }); b.dataset.direction = d[0]; b.setAttribute('aria-label', d[0]); ui.pad.appendChild(b);
    });
    modal.appendChild(ui.pad);
    ui.next = button('下一关 →', function () { game.reset((game.index + 1) % 3); armed = false; render(); });
    ui.next.classList.add('at-qe-next'); modal.appendChild(ui.next);
    modal.appendChild(node('p', 'at-ql-disclaimer', '没有倒计时。方向键/WASD 移动，T 切换隧穿，空格等待。量子主题虚构规则，不是物理模拟。教材完成后自动返回。'));
    on(ui.board, 'click', function (event) {
      var cell = event.target.closest('[data-cell]');
      if (!cell || cell.disabled) return;
      var direction = Object.keys(DIR).find(function (d) { return game.destination(d, armed) === Number(cell.dataset.cell); });
      if (direction) { act(direction); ui.board.focus(); }
    });
    on(modal, 'keydown', function (event) {
      if (event.key === 'Tab') {
        var list = Array.from(modal.querySelectorAll('button:not(:disabled), [tabindex="0"]')).filter(function (el) { return !el.hidden; });
        var index = list.indexOf(doc.activeElement);
        if (index < 0 || (event.shiftKey && index === 0) || (!event.shiftKey && index === list.length - 1)) { event.preventDefault(); list[event.shiftKey ? list.length - 1 : 0].focus(); }
        return;
      }
      if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
      var keys = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down' };
      var direction = keys[event.key] || keys[event.key.toLowerCase()];
      var space = event.key === ' ' && event.target.tagName !== 'BUTTON';
      if (direction || event.key.toLowerCase() === 't' || space) {
        event.preventDefault(); event.stopPropagation();
        if (event.repeat) return;
        if (direction) act(direction); else if (space) act('wait'); else toggle();
      }
    });
    on(modal, 'cancel', function (event) { event.preventDefault(); close(); });
    on(modal, 'close', close);
    on(doc, 'visibilitychange', function () { if (doc.hidden) close(); });
    doc.body.appendChild(modal); modal.showModal(); doc.body.style.overflow = 'hidden';
    render(); ui.board.focus();
  }
  root.addEventListener('pagehide', close);
  root.QuantumEscape = { core: core, open: open, close: close, reset: function () { close(); game = null; armed = false; } };
}(typeof window === 'undefined' ? null : window));
