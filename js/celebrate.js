// Level-complete party: the level's Pokémon hop around the whole screen under
// falling confetti until the player picks what to do next. Shared by Memorice
// and the sopa. Drawn on one canvas placed inside the win overlay, behind its card.

const Celebrate = (() => {
  const COLORS = ["#6c63ff", "#22c55e", "#f59e0b", "#ef4444", "#38bdf8", "#f472b6", "#fde047"];
  const GRAVITY = 1500;                 // px/s²
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const rand = (a, b) => a + Math.random() * (b - a);

  let stopCurrent = null;

  function stop() {
    if (stopCurrent) stopCurrent();
    stopCurrent = null;
  }

  // host: the win overlay. pokemon: the ones that were in the level.
  function start(host, pokemon) {
    stop();
    const canvas = document.createElement("canvas");
    canvas.className = "party-canvas";
    canvas.setAttribute("aria-hidden", "true");
    host.prepend(canvas);
    host.classList.add("party");
    const ctx = canvas.getContext("2d");
    let W = 0, H = 0, raf = 0, last = 0, nextBurst = 1.2, clock = 0;
    const confetti = [];

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;   // the sprites are pixel art
      if (reduceMotion.matches) draw();
    }

    const leap = () => -Math.sqrt(2 * GRAVITY * window.innerHeight * rand(0.2, 0.75));
    const count = Math.max(6, Math.min(16, Math.round(window.innerWidth / 85)));
    const cast = [...pokemon].filter((p) => p.sprite_url).sort(() => Math.random() - 0.5);
    const base = Math.max(76, Math.min(130, window.innerWidth / 9));
    const jumpers = cast.length === 0 ? [] : Array.from({ length: count }, (_, i) => {
      const img = new Image();
      img.addEventListener("load", () => { if (reduceMotion.matches) draw(); });
      img.src = cast[i % cast.length].sprite_url;
      return {
        img, size: base * rand(0.85, 1.25),
        x: ((i + 0.5) / count) * window.innerWidth,
        y: 0,                              // height of the feet over the floor (<= 0)
        vx: rand(40, 150) * (Math.random() < 0.5 ? -1 : 1),
        vy: 0, wait: i * 0.07, squash: 0, angle: 0, spin: 0,
      };
    });

    function burst(x, y, n) {
      for (let i = 0; i < n && confetti.length < 320; i++) {
        const a = rand(0, Math.PI * 2), v = rand(120, 720);
        confetti.push({
          x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 260,
          w: rand(6, 11), h: rand(4, 8), a: rand(0, 6), va: rand(-9, 9),
          color: COLORS[Math.floor(Math.random() * COLORS.length)],
        });
      }
    }

    function step(dt) {
      clock += dt;
      for (const j of jumpers) {
        j.squash = Math.max(0, j.squash - dt * 6);
        if (j.wait > 0) {
          j.wait -= dt;
          if (j.wait <= 0) {
            j.vy = leap();
            // some leaps are full somersaults, timed to land upright
            j.spin = Math.random() < 0.35 ? (Math.sign(j.vx) * Math.PI * 2) / ((2 * -j.vy) / GRAVITY) : 0;
          }
          continue;
        }
        j.vy += GRAVITY * dt;
        j.y += j.vy * dt;
        j.x += j.vx * dt;
        j.angle += j.spin * dt;
        const half = j.size / 2;
        if (j.x < half) { j.x = half; j.vx = Math.abs(j.vx); }
        if (j.x > W - half) { j.x = W - half; j.vx = -Math.abs(j.vx); }
        if (j.y >= 0) { j.y = 0; j.angle = 0; j.squash = 1; j.wait = rand(0.05, 0.35); }
      }
      if (clock >= nextBurst) {
        nextBurst = clock + rand(0.9, 1.8);
        burst(rand(0.1, 0.9) * W, rand(0.12, 0.45) * H, 45);
      }
      for (let i = confetti.length - 1; i >= 0; i--) {
        const c = confetti[i];
        c.vx *= 1 - 1.6 * dt;
        c.vy += (520 - c.vy * 2.2) * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.a += c.va * dt;
        if (c.y > H + 20) confetti.splice(i, 1);
      }
    }

    function draw() {
      ctx.clearRect(0, 0, W, H);
      for (const c of confetti) {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.a);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
        ctx.restore();
      }
      for (const j of jumpers) {
        if (!j.img.complete || !j.img.naturalWidth) continue;
        const s = j.size, sq = j.squash * 0.25;
        ctx.save();
        ctx.translate(j.x, H - 6 + j.y);
        ctx.scale((j.vx > 0 ? -1 : 1) * (1 + sq), 1 - sq);   // sprites face left
        ctx.translate(0, -s / 2);
        ctx.rotate(j.vx > 0 ? -j.angle : j.angle);
        ctx.drawImage(j.img, -s / 2, -s / 2, s, s);
        ctx.restore();
      }
    }

    function frame(t) {
      const dt = last ? Math.min((t - last) / 1000, 0.05) : 0;
      last = t;
      step(dt);
      draw();
      raf = requestAnimationFrame(frame);
    }

    resize();
    window.addEventListener("resize", resize);
    if (!reduceMotion.matches) {
      burst(W * 0.25, H * 0.4, 90);
      burst(W * 0.75, H * 0.4, 90);
      raf = requestAnimationFrame(frame);
    }
    stopCurrent = () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      canvas.remove();
      host.classList.remove("party");
    };
  }

  return { start, stop };
})();
