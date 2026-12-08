'use strict';

// ===== 8bit chiptune 背景音乐（NES 四通道，WebAudio 程序化合成，零外部资源）=====
// 通道：pulse1 主音(50% 占空比) / pulse2 琶音(25%) / triangle 贝斯 / noise 鼓
//  lookahead 调度器挂在 AudioContext 时钟上，菜单/关卡两首 4 小节循环曲。

const Music = (function () {
  let ac = null;
  let waves = null, noiseBuf = null;
  let track = null, step = 0, nextTime = 0;
  let scheduled = 0;

  // NES 脉冲波占空比傅里叶系数（cos 项）
  function pulseWave(duty) {
    const n = 32, real = new Float32Array(n), imag = new Float32Array(n);
    for (let i = 1; i < n; i++) real[i] = (2 / (i * Math.PI)) * Math.sin(i * Math.PI * duty);
    return ac.createPeriodicWave(real, imag);
  }
  function midi(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function ensure() {
    if (ac) return true;
    const c = audio();           // 复用 audio.js 的上下文与音乐总线 musicBus
    if (!c) return false;
    ac = c;
    waves = { p50: pulseWave(0.5), p25: pulseWave(0.25), p12: pulseWave(0.125) };
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  // ---- 声部 ----
  function pulse(freq, t, dur, wave, vol) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.setPeriodicWave(wave); o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.setValueAtTime(vol, t + Math.max(0.006, dur - 0.04));
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g); g.connect(musicBus);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function tri(freq, t, dur, vol) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.setValueAtTime(vol, t + Math.max(0.01, dur - 0.03));
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g); g.connect(musicBus);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(t, dur, vol, type, freq) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = true;
    f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(musicBus);
    s.start(t); s.stop(t + dur + 0.02);
  }

  // ---- 曲谱（64 步 = 4 小节 × 16 分音符）----
  const CH = [
    { root: 45, arp: [57, 60, 64, 69] },  // Am
    { root: 41, arp: [53, 57, 60, 65] },  // F
    { root: 48, arp: [60, 64, 67, 72] },  // C
    { root: 43, arp: [55, 59, 62, 67] },  // G
  ];
  const LEAD_PLAY = [
    [0,76,2],[2,81,2],[4,84,2],[6,83,2],[8,81,4],[12,76,4],
    [16,77,2],[18,81,2],[20,84,2],[22,81,2],[24,77,4],[28,72,4],
    [32,76,2],[34,79,2],[36,84,2],[38,79,2],[40,76,4],[44,79,4],
    [48,74,2],[50,79,2],[52,83,2],[54,86,2],[56,83,4],[60,79,4],
  ];
  const LEAD_MENU = [
    [0,69,8],[8,72,4],[12,76,4],
    [16,65,8],[24,69,4],[28,72,4],
    [32,64,8],[40,67,4],[44,72,4],
    [48,62,8],[56,67,4],[60,71,4],
  ];
  const SONGS = {
    play: { bpm: 152, lead: LEAD_PLAY, leadWave: 'p50', leadVol: 0.30,
            arpDiv: 1, arpVol: 0.10, arpWave: 'p25', bass: 'drive', drums: true },
    menu: { bpm: 100, lead: LEAD_MENU, leadWave: 'p25', leadVol: 0.24,
            arpDiv: 2, arpVol: 0.08, arpWave: 'p12', bass: 'calm', drums: false },
  };

  function scheduleStep(s, t) {
    if (!musicOn) return;
    const song = SONGS[track], spb = 60 / song.bpm / 4;
    const bar = (s / 16) | 0, inBar = s % 16, ch = CH[bar];
    for (const e of song.lead) if (e[0] === s) pulse(midi(e[1]), t, e[2] * spb, waves[song.leadWave], song.leadVol);
    if (s % song.arpDiv === 0) {
      const idx = (s / song.arpDiv) % 4;
      pulse(midi(ch.arp[idx]), t, song.arpDiv * spb * 0.9, waves[song.arpWave], song.arpVol);
    }
    if (song.bass === 'drive') {
      if (inBar % 2 === 0) {
        const deg = [0, 0, 12, 0, 0, 12, 0, 7][inBar / 2];
        tri(midi(ch.root + deg), t, spb * 1.8, 0.30);
      }
    } else if (inBar === 0 || inBar === 8) {
      tri(midi(ch.root + (inBar === 8 ? 7 : 0)), t, spb * 7, 0.26);
    }
    if (song.drums) {
      if (inBar === 0 || inBar === 8) noise(t, 0.12, 0.5, 'lowpass', 180);
      if (inBar === 4 || inBar === 12) noise(t, 0.14, 0.32, 'bandpass', 1800);
      if (inBar % 2 === 0) noise(t, 0.04, inBar % 4 === 2 ? 0.16 : 0.09, 'highpass', 6500);
    }
    scheduled++;
  }

  function tick() {
    if (!track || !ac || ac.state !== 'running') return;
    // 后台标签 setInterval 被节流会落后；回前台时跳过缺口而非堆叠过期音符
    if (nextTime < ac.currentTime) nextTime = ac.currentTime + 0.05;
    const spb = 60 / SONGS[track].bpm / 4;
    while (nextTime < ac.currentTime + 0.15) {
      scheduleStep(step, nextTime);
      nextTime += spb;
      step = (step + 1) % 64;
    }
  }

  function start(name) {
    if (!ensure()) return;
    track = name; step = 0; nextTime = ac.currentTime + 0.08;
    tick();
  }
  function stop() { track = null; }

  // 每帧由主循环调用：按游戏状态切曲；上下文未解锁(无手势)时静默等待
  function sync(state) {
    const want = state === S.PLAY ? 'play' : state === S.RESULT ? null : 'menu';
    if (want === track) return;
    if (want === null) { stop(); return; }
    const c = audio();
    if (!c || c.state !== 'running') return;
    start(want);
  }

  // 首次手势解锁音频，让菜单音乐尽快响起
  ['pointerdown', 'keydown'].forEach(ev =>
    window.addEventListener(ev, () => { audio(); }, { once: true, passive: true }));

  return { sync, pump: tick, start, stop, get track() { return track; }, get scheduled() { return scheduled; } };
})();