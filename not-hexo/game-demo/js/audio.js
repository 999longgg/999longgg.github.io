'use strict';

// ===== 音频（WebAudio 合成，零外部资源；音乐/音效独立开关 + 各自音量） =====
let AC = null, master = null, sfxBus = null, musicBus = null;
let musicOn = true, sfxOn = true, musicVol = 0.6, sfxVol = 1;
function clamp01(v, d) { v = +v; return isFinite(v) ? Math.max(0, Math.min(1, v)) : d; }
try {
  const sv = JSON.parse(localStorage.getItem('ed-audio') || 'null');
  if (sv) {
    musicOn = sv.mo !== false; sfxOn = sv.so !== false;
    musicVol = clamp01(sv.mv, 0.6); sfxVol = clamp01(sv.sv, 1);
  }
} catch (e) { /* 隐私模式等不可写时忽略 */ }
function saveAudio() {
  try { localStorage.setItem('ed-audio', JSON.stringify({ mo: musicOn, so: sfxOn, mv: musicVol, sv: sfxVol })); } catch (e) {}
}
function applyAudio() {
  if (sfxBus) sfxBus.gain.value = sfxOn ? sfxVol : 0;
  if (musicBus) musicBus.gain.value = musicOn ? musicVol : 0;
}
function audio() {
  if (!AC) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    AC = new Ctor();
    master = AC.createGain();
    master.gain.value = 0.22;
    master.connect(AC.destination);
    sfxBus = AC.createGain(); sfxBus.connect(master);
    musicBus = AC.createGain(); musicBus.connect(master);
    applyAudio();
  }
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(f0, f1, dur, type, vol, delay) {
  if (!sfxOn) return;
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime + (delay || 0);
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type || 'square';
  o.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
  g.gain.setValueAtTime(vol || 0.5, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g); g.connect(sfxBus);
  o.start(t0); o.stop(t0 + dur + 0.02);
}
const SFX = {
  click: () => tone(520, 520, 0.06, 'square', 0.3),
  photon: () => tone(880, 1320, 0.09, 'square', 0.4),
  ion: () => { tone(150, 65, 0.22, 'sine', 0.55); tone(300, 120, 0.1, 'triangle', 0.22); },
  fieldpass: () => tone(220, 660, 0.25, 'sawtooth', 0.3),
  fire: () => tone(1200, 300, 0.14, 'square', 0.4),
  ionize: () => { tone(300, 80, 0.2, 'sawtooth', 0.4); tone(1500, 200, 0.12, 'square', 0.2); },
  field: () => tone(380, 760, 0.3, 'sine', 0.4),
  thin: () => { tone(1600, 240, 0.16, 'sawtooth', 0.28); tone(150, 60, 0.2, 'sine', 0.45, 0.05); },
  tunnel: () => { tone(520, 520, 0.08, 'sine', 0.4); tone(780, 780, 0.08, 'sine', 0.4, 0.08); tone(1040, 1560, 0.16, 'sine', 0.4, 0.16); },
  lose: () => tone(300, 60, 0.6, 'sawtooth', 0.35),
  capture: () => { tone(440, 880, 0.4, 'sine', 0.35); tone(660, 1320, 0.5, 'sine', 0.25, 0.1); },
  win: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.12, 'square', 0.3, i * 0.1)); },
  score: () => tone(660, 990, 0.07, 'square', 0.22),
  scoreDone: () => { tone(784, 784, 0.09, 'square', 0.25); tone(1175, 1175, 0.14, 'square', 0.25, 0.09); },
};
// ===== 音乐 / 音效 双开关 + 音量滑条（右上齿轮的设置面板内） =====
const musicBtn = $('music-btn'), sfxBtn = $('sfx-btn');
const musicVolEl = $('music-vol'), sfxVolEl = $('sfx-vol');
const musicPct = $('music-pct'), sfxPct = $('sfx-pct');
function refreshAudioUI() {
  musicBtn.textContent = musicOn ? '音乐：开' : '音乐：关';
  musicBtn.classList.toggle('off', !musicOn);
  sfxBtn.textContent = sfxOn ? '音效：开' : '音效：关';
  sfxBtn.classList.toggle('off', !sfxOn);
  musicVolEl.value = Math.round(musicVol * 100);
  sfxVolEl.value = Math.round(sfxVol * 100);
  musicPct.textContent = Math.round(musicVol * 100) + '%';
  sfxPct.textContent = Math.round(sfxVol * 100) + '%';
  musicVolEl.classList.toggle('muted', !musicOn);
  sfxVolEl.classList.toggle('muted', !sfxOn);
}
musicBtn.addEventListener('click', () => {
  musicOn = !musicOn; applyAudio(); saveAudio(); refreshAudioUI();
});
sfxBtn.addEventListener('click', () => {
  sfxOn = !sfxOn; applyAudio(); saveAudio(); if (sfxOn) SFX.click(); refreshAudioUI();
});
musicVolEl.addEventListener('input', () => {
  musicVol = musicVolEl.value / 100; applyAudio(); saveAudio(); refreshAudioUI();
});
sfxVolEl.addEventListener('input', () => {
  sfxVol = sfxVolEl.value / 100; applyAudio(); saveAudio(); refreshAudioUI();
});
refreshAudioUI();

// ===== 设置二级菜单：齿轮展开/收起（点外部或 ESC 关闭） =====
const settingsBtn = $('settings-btn'), settingsPanel = $('settings-panel');
function setSettings(open) {
  settingsPanel.classList.toggle('hidden', !open);
  settingsBtn.classList.toggle('open', open);
  settingsBtn.setAttribute('aria-expanded', String(open));
}
settingsBtn.addEventListener('click', () => {
  setSettings(settingsPanel.classList.contains('hidden'));
  SFX.click();
});
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('#settings')) setSettings(false);
});
// ESC 优先关面板，不触发游戏内返回主菜单（捕获阶段先于 input.js 的冒泡监听）
window.addEventListener('keydown', e => {
  if (e.code === 'Escape' && !settingsPanel.classList.contains('hidden')) {
    setSettings(false);
    e.stopPropagation();
  }
}, true);

// ===== 全屏开关按钮 =====
const fullBtn = $('full-btn');
function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement; }
function refreshFullBtn() {
  const on = !!fsElement();
  fullBtn.textContent = on ? '全屏：开' : '全屏：关';
  fullBtn.classList.toggle('off', !on);
}
fullBtn.addEventListener('click', () => {
  const de = document.documentElement;
  if (fsElement()) {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) { const p = exit.call(document); if (p && p.catch) p.catch(() => {}); }
  } else {
    const req = de.requestFullscreen || de.webkitRequestFullscreen;
    if (!req) { fullBtn.textContent = '全屏：不支持'; fullBtn.classList.add('off'); return; }
    try {
      const p = req.call(de, { navigationUI: 'hide' });
      if (p && p.catch) p.catch(() => {
        fullBtn.textContent = '全屏：受限';
        fullBtn.classList.add('off');
        setTimeout(refreshFullBtn, 1200);
      });
    } catch (e) { /* 手势被拒绝时保持当前状态 */ }
  }
});
document.addEventListener('fullscreenchange', refreshFullBtn);
document.addEventListener('webkitfullscreenchange', refreshFullBtn);
refreshFullBtn();
// 按钮按压反馈音（触控 tap 与键盘技能键各自挂钩处另有事件音）
document.addEventListener('click', e => {
  if (e.target.closest('.btn')) SFX.click();
});