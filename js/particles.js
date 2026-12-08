// 背景粒子动画
// 性能策略：
// 1. 限帧 30fps（视觉差异极小，GPU/CPU 占用减半）
// 2. 页面隐藏时暂停
// 3. 搜索框聚焦（打字）时冻结 —— 避免背后 canvas 持续变化
//    迫使上层 backdrop-filter blur 每帧重算导致输入卡顿
(function () {
  const canvas = document.getElementById('particles');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let w, h, particles = [];

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  }
  window.addEventListener('resize', resize);
  resize();

  const COLORS = ['rgba(79, 216, 255, 0.7)', 'rgba(176, 123, 255, 0.7)', 'rgba(255, 106, 213, 0.5)'];

  function init() {
    particles = [];
    const count = Math.min(48, Math.floor((w * h) / 24000));
    for (let i = 0; i < count; i++) {
      particles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: Math.random() * 1.6 + 0.4,
        vx: (Math.random() - 0.5) * 0.3,
        vy: (Math.random() - 0.5) * 0.3,
        c: COLORS[Math.floor(Math.random() * COLORS.length)]
      });
    }
  }
  init();
  window.addEventListener('resize', init);

  // 30fps 限帧
  const FRAME_MS = 1000 / 30;
  let last = 0;

  let running = false;
  let rafId = 0;

  function shouldPause() {
    return document.hidden
      || document.body.classList.contains('search-focused')
      || document.body.classList.contains('perf-mode');
  }

  function step(ts) {
    if (!running) return;
    if (ts - last < FRAME_MS) {
      rafId = requestAnimationFrame(step);
      return;
    }
    last = ts;

    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0 || p.x > w) p.vx *= -1;
      if (p.y < 0 || p.y > h) p.vy *= -1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.c;
      ctx.fill();
      // 连线
      for (let j = i + 1; j < particles.length; j++) {
        const q = particles[j];
        const dx = p.x - q.x, dy = p.y - q.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 14400) { // 120^2，避免每对粒子做开方
          ctx.strokeStyle = `rgba(120, 160, 255, ${0.12 * (1 - Math.sqrt(d2) / 120)})`;
          ctx.lineWidth = 0.5;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.stroke();
        }
      }
    }
    rafId = requestAnimationFrame(step);
  }

  function syncAnimation() {
    const pause = shouldPause();
    if (pause) {
      running = false;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      return;
    }
    if (!running) {
      running = true;
      last = 0;
      rafId = requestAnimationFrame(step);
    }
  }

  document.addEventListener('visibilitychange', syncAnimation);
  window.addEventListener('focus', syncAnimation);
  window.addEventListener('blur', syncAnimation);
  // 搜索框通过 class 控制聚焦状态，监听 class 变化后暂停/恢复循环。
  new MutationObserver(syncAnimation).observe(document.body, {
    attributes: true,
    attributeFilter: ['class']
  });
  syncAnimation();
})();
