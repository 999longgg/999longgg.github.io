'use strict';

// ===== 主循环 =====
let lastT = performance.now();
function loop(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000);
  lastT = t;
  if (state === S.PLAY && G) update(dt, t);
  Music.sync(state);
  Music.pump();
  render(t);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);