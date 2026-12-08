// 代码雨背景（Matrix / Terminal 风格）
(function () {
  const canvas = document.getElementById('codeRain');
  // CSS 已通过 display:none 隐藏此画布（style.css: #codeRain）。
  // 隐藏状态下绘制完全不可见，若仍跑 rAF 只会白白占用 CPU，故直接不启动。
  if (!canvas || !canvas.offsetParent || canvas.offsetWidth === 0) return;
  const ctx = canvas.getContext('2d');
  let w, h, drops = [];

  const chars = '01アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン';
  const fontSize = 14;
  const columns = () => Math.floor(w / fontSize);

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
    const cols = columns();
    drops = [];
    for (let i = 0; i < cols; i++) {
      drops[i] = Math.random() * -100; // 随机起始高度，制造错落感
    }
  }
  window.addEventListener('resize', resize);
  resize();

  function step() {
    // 半透明黑色覆盖，产生拖尾效果
    ctx.fillStyle = 'rgba(5, 8, 15, 0.08)';
    ctx.fillRect(0, 0, w, h);

    ctx.font = fontSize + 'px JetBrains Mono, Fira Code, monospace';
    const cols = columns();
    for (let i = 0; i < cols; i++) {
      const char = chars[Math.floor(Math.random() * chars.length)];
      const x = i * fontSize;
      const y = drops[i] * fontSize;

      // 头部高亮
      ctx.fillStyle = i % 7 === 0 ? '#fff' : '#00ff88';
      ctx.globalAlpha = i % 7 === 0 ? 1 : 0.55;
      ctx.fillText(char, x, y);

      if (y > h && Math.random() > 0.975) {
        drops[i] = 0;
      }
      drops[i]++;
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(step);
  }
  step();
})();
