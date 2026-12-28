// De vijf werelden. Elke wereld heeft:
// - een stilstaande achtergrond die één keer (op halve resolutie, dus lekker zacht) wordt getekend,
// - rustig bewegende details (vlinders, vissen, sterren...), bewust kalm en zonder flitsen,
// - eigen belkleuren, kleuren voor de voortgangsbalk en een eigen muziekje.

export const W = 1920, H = 1080;

// ---------- hulpjes ----------
export function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Twemoji Mozilla",sans-serif';
const emojiCache = new Map();
export function emojiSprite(ch) {
  let c = emojiCache.get(ch);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = 200;
    const g = c.getContext('2d');
    g.font = `160px ${EMOJI_FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(ch, 100, 108);
    emojiCache.set(ch, c);
  }
  return c;
}
export function drawEmoji(ctx, ch, x, y, size, flip = false, rot = 0) {
  const s = emojiSprite(ch);
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(s, -size / 2, -size / 2, size, size);
  ctx.restore();
}

export function starPath(ctx, x, y, r, inner = 0.48, points = 5, rot = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = rot + (i * Math.PI) / points;
    const rr = i % 2 ? r * inner : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
}

export function heartPath(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.9);
  ctx.bezierCurveTo(x - s * 1.5, y - s * 0.1, x - s * 0.7, y - s * 1.2, x, y - s * 0.45);
  ctx.bezierCurveTo(x + s * 0.7, y - s * 1.2, x + s * 1.5, y - s * 0.1, x, y + s * 0.9);
  ctx.closePath();
}

function cloud(ctx, x, y, s, color = '#fff', alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (const [dx, dy, r] of [[-0.9, 0.12, 0.5], [-0.38, -0.22, 0.66], [0.3, -0.3, 0.62], [0.88, 0.06, 0.5], [0.05, 0.2, 0.6]]) {
    ctx.moveTo(x + dx * s + r * s, y + dy * s);
    ctx.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.restore();
}

function lin(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  return g;
}

function hill(ctx, baseY, amp, waves, phase, color, r) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 20) {
    let y = baseY;
    waves.forEach(([f, a], i) => { y += Math.sin(x * f + phase * (i + 1)) * a * amp; });
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
}
const hillY = (x, baseY, amp, waves, phase) => {
  let y = baseY;
  waves.forEach(([f, a], i) => { y += Math.sin(x * f + phase * (i + 1)) * a * amp; });
  return y;
};

function flower(ctx, x, y, s, petal, center = '#ffd23f') {
  ctx.strokeStyle = '#4f9f45'; ctx.lineWidth = s * 0.35; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + s * 2.4); ctx.stroke();
  ctx.fillStyle = petal;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * s * 0.8, y + Math.sin(a) * s * 0.8, s * 0.72, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = center;
  ctx.beginPath(); ctx.arc(x, y, s * 0.6, 0, Math.PI * 2); ctx.fill();
}

function leaf(ctx, x, y, len, wid, ang, color, vein) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(ang);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.45, -wid, len, 0);
  ctx.quadraticCurveTo(len * 0.45, wid, 0, 0);
  ctx.fill();
  if (vein) {
    ctx.strokeStyle = vein; ctx.lineWidth = Math.max(2, wid * 0.08);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len * 0.92, 0); ctx.stroke();
  }
  ctx.restore();
}

// ---------- werelden ----------
const meadow = {
  id: 'weide',
  tints: [[330, 85, 72], [48, 95, 62], [275, 70, 74], [200, 85, 66], [150, 60, 60]],
  bar: ['#ff8fb1', '#ffd23f'],
  music: { root: 67, scale: [0, 2, 4, 7, 9], bpm: 92 },
  bake(ctx) {
    ctx.fillStyle = lin(ctx, 0, 0, 0, H, [[0, '#8fd3ff'], [0.55, '#d6f1ff'], [1, '#f2fbff']]);
    ctx.fillRect(0, 0, W, H);
    const r = rng(11);
    for (let i = 0; i < 3; i++) cloud(ctx, 200 + i * 650 + r() * 200, 120 + r() * 140, 70 + r() * 40, '#fff', 0.55);
    hill(ctx, 690, 1, [[0.003, 40], [0.0071, 18]], 1, '#c4ebaa', r);
    hill(ctx, 800, 1, [[0.0026, 46], [0.006, 14]], 2.2, '#a5de86', r);
    for (let i = 0; i < 40; i++) {
      const x = r() * W, y = hillY(x, 800, 1, [[0.0026, 46], [0.006, 14]], 2.2) + 20 + r() * 60;
      flower(ctx, x, y, 7 + r() * 3, ['#ff9ec0', '#fff27a', '#ffffff', '#d2b6ff'][(r() * 4) | 0]);
    }
    hill(ctx, 920, 1, [[0.0022, 40], [0.0055, 16]], 3.4, '#8bd06b', r);
    for (let i = 0; i < 46; i++) {
      const x = r() * W, y = hillY(x, 920, 1, [[0.0022, 40], [0.0055, 16]], 3.4) + 25 + r() * 120;
      flower(ctx, x, y, 12 + r() * 6, ['#ff8fb1', '#fff06a', '#ffffff', '#c9a7ff', '#ffab76'][(r() * 5) | 0]);
    }
  },
  init(r) {
    return {
      clouds: Array.from({ length: 4 }, (_, i) => ({ x: r() * W, y: 90 + r() * 260, s: 60 + r() * 50, v: 6 + r() * 10 })),
      flies: Array.from({ length: 4 }, (_, i) => ({
        cx: 250 + i * 470, cy: 300 + r() * 300, ax: 220 + r() * 150, ay: 90 + r() * 80,
        f1: 0.07 + r() * 0.05, f2: 0.13 + r() * 0.06, ph: r() * 6, col: ['#ff7eb6', '#ffb347', '#8fa8ff', '#ffe45c'][i],
      })),
    };
  },
  draw(ctx, st, t, dt) {
    // zon met langzaam draaiende stralen
    ctx.save();
    ctx.translate(1680, 160);
    ctx.rotate(t * 0.05);
    ctx.fillStyle = 'rgba(255,240,150,0.22)';
    for (let i = 0; i < 12; i++) {
      ctx.rotate(Math.PI / 6);
      ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(210, -26); ctx.lineTo(210, 26); ctx.lineTo(0, 20); ctx.fill();
    }
    ctx.restore();
    const sg = ctx.createRadialGradient(1680, 160, 20, 1680, 160, 140);
    sg.addColorStop(0, '#fff8c4'); sg.addColorStop(0.55, '#ffe970'); sg.addColorStop(0.62, 'rgba(255,233,112,0.5)'); sg.addColorStop(1, 'rgba(255,233,112,0)');
    ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(1680, 160, 140, 0, Math.PI * 2); ctx.fill();
    for (const c of st.clouds) {
      c.x += c.v * dt; if (c.x - c.s * 2 > W) c.x = -c.s * 2;
      cloud(ctx, c.x, c.y, c.s, '#fff', 0.85);
    }
    for (const f of st.flies) {
      const x = f.cx + Math.sin(t * f.f1 * 6.28 + f.ph) * f.ax;
      const y = f.cy + Math.sin(t * f.f2 * 6.28 + f.ph * 2) * f.ay;
      const dir = Math.cos(t * f.f1 * 6.28 + f.ph) >= 0 ? 1 : -1;
      const flap = 0.25 + 0.75 * Math.abs(Math.sin(t * 9 + f.ph));
      ctx.save();
      ctx.translate(x, y); ctx.scale(dir, 1);
      ctx.fillStyle = f.col;
      for (const sgn of [-1, 1]) {
        ctx.save(); ctx.scale(flap, 1);
        ctx.beginPath(); ctx.ellipse(sgn * 16, -10, 18, 14, sgn * 0.4, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(sgn * 12, 10, 11, 9, -sgn * 0.4, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#5a3e2b';
      ctx.beginPath(); ctx.ellipse(0, 0, 4, 15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  },
};

const sea = {
  id: 'zee',
  tints: [[185, 90, 70], [165, 75, 66], [10, 90, 72], [280, 75, 76], [50, 95, 70]],
  bar: ['#4fe3d1', '#ffd36b'],
  music: { root: 62, scale: [0, 2, 5, 7, 9], bpm: 80 },
  bake(ctx) {
    ctx.fillStyle = lin(ctx, 0, 0, 0, H, [[0, '#6fd6f2'], [0.45, '#2fa6db'], [1, '#1a6fae']]);
    ctx.fillRect(0, 0, W, H);
    const r = rng(22);
    // rotsen en koraal
    ctx.fillStyle = '#5a7fa8';
    for (let i = 0; i < 6; i++) { const x = r() * W; ctx.beginPath(); ctx.ellipse(x, 990, 70 + r() * 80, 50 + r() * 50, 0, 0, Math.PI * 2); ctx.fill(); }
    const corals = ['#ff8fa3', '#ffb36b', '#c48bff', '#ff7aa8'];
    for (let i = 0; i < 9; i++) {
      const x = 80 + r() * (W - 160), y = 980, col = corals[(r() * corals.length) | 0];
      ctx.strokeStyle = col; ctx.lineCap = 'round';
      const branch = (x, y, len, ang, w, d) => {
        const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
        ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke();
        if (d > 0) { branch(x2, y2, len * 0.72, ang - 0.45, w * 0.75, d - 1); branch(x2, y2, len * 0.72, ang + 0.45, w * 0.75, d - 1); }
      };
      branch(x, y, 60 + r() * 30, -Math.PI / 2 + (r() - 0.5) * 0.4, 22, 3);
    }
    // zand
    ctx.fillStyle = '#f3dca0';
    ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 20) ctx.lineTo(x, 1000 + Math.sin(x * 0.004) * 22 + Math.sin(x * 0.011) * 10);
    ctx.lineTo(W, H); ctx.fill();
    ctx.fillStyle = '#ff9e5e';
    for (let i = 0; i < 4; i++) { starPath(ctx, 150 + r() * (W - 300), 1040 + r() * 25, 22, 0.45, 5, r()); ctx.fill(); }
  },
  init(r) {
    const fishes = ['🐠', '🐟', '🐡', '🐠', '🐟', '🐢'];
    return {
      fish: fishes.map((e, i) => ({ e, x: r() * W, y: 300 + r() * 600, v: (30 + r() * 40) * (r() < 0.5 ? -1 : 1), s: e === '🐢' ? 110 : 64 + r() * 30, ph: r() * 6 })),
      weed: Array.from({ length: 10 }, () => ({ x: r() * W, h: 140 + r() * 160, ph: r() * 6, c: r() < 0.5 ? '#38b27a' : '#2f9e6b' })),
      dots: Array.from({ length: 26 }, () => ({ x: r() * W, y: r() * H, r: 2 + r() * 5, v: 20 + r() * 30 })),
    };
  },
  draw(ctx, st, t, dt) {
    // lichtbundels
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const x = 250 + i * 380 + Math.sin(t * 0.25 + i) * 60;
      ctx.fillStyle = `rgba(255,255,255,${0.05 + 0.02 * Math.sin(t * 0.4 + i * 2)})`;
      ctx.beginPath(); ctx.moveTo(x - 50, -10); ctx.lineTo(x + 50, -10); ctx.lineTo(x + 230, H); ctx.lineTo(x - 30, H); ctx.fill();
    }
    ctx.restore();
    // zeewier
    ctx.lineCap = 'round';
    for (const w of st.weed) {
      ctx.strokeStyle = w.c; ctx.lineWidth = 16;
      ctx.beginPath(); ctx.moveTo(w.x, 1010);
      const sway = Math.sin(t * 0.8 + w.ph) * 30;
      ctx.bezierCurveTo(w.x + sway, 1010 - w.h * 0.35, w.x - sway, 1010 - w.h * 0.7, w.x + sway * 1.3, 1010 - w.h);
      ctx.stroke();
    }
    for (const f of st.fish) {
      f.x += f.v * dt;
      if (f.v > 0 && f.x > W + 100) { f.x = -100; f.y = 280 + Math.random() * 620; }
      if (f.v < 0 && f.x < -100) { f.x = W + 100; f.y = 280 + Math.random() * 620; }
      drawEmoji(ctx, f.e, f.x, f.y + Math.sin(t * 1.5 + f.ph) * 10, f.s, f.v > 0, Math.sin(t * 3 + f.ph) * 0.06);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 2;
    for (const d of st.dots) {
      d.y -= d.v * dt; if (d.y < -10) { d.y = H + 10; d.x = Math.random() * W; }
      ctx.beginPath(); ctx.arc(d.x + Math.sin(t + d.y * 0.01) * 6, d.y, d.r, 0, Math.PI * 2); ctx.stroke();
    }
  },
};

const space = {
  id: 'ruimte',
  tints: [[280, 90, 76], [190, 95, 70], [320, 90, 76], [220, 90, 76], [50, 95, 72]],
  bar: ['#a88bff', '#5ee7ff'],
  rimBoost: 1.3,
  music: { root: 64, scale: [0, 2, 4, 7, 11], bpm: 72 },
  bake(ctx) {
    const g = ctx.createRadialGradient(W / 2, H / 2, 100, W / 2, H / 2, 1200);
    g.addColorStop(0, '#2d1d72'); g.addColorStop(1, '#090522');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const r = rng(33);
    for (const [x, y, rad, c] of [[400, 700, 500, 'rgba(150,80,255,0.2)'], [1500, 300, 520, 'rgba(40,200,255,0.13)'], [1100, 900, 420, 'rgba(255,90,180,0.12)']]) {
      const n = ctx.createRadialGradient(x, y, 0, x, y, rad);
      n.addColorStop(0, c); n.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = n; ctx.fillRect(0, 0, W, H);
    }
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 220; i++) { ctx.globalAlpha = 0.2 + r() * 0.4; ctx.beginPath(); ctx.arc(r() * W, r() * H, 0.8 + r() * 1.6, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    // maan
    ctx.fillStyle = '#e6e9ff'; ctx.beginPath(); ctx.arc(240, 230, 80, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c9cdf0';
    for (const [dx, dy, rr] of [[-25, -18, 16], [22, 12, 22], [-10, 35, 10], [30, -30, 9]]) { ctx.beginPath(); ctx.arc(240 + dx, 230 + dy, rr, 0, Math.PI * 2); ctx.fill(); }
  },
  init(r) {
    return {
      stars: Array.from({ length: 90 }, () => ({ x: r() * W, y: r() * H, s: 2 + r() * 3, f: 0.3 + r() * 0.5, ph: r() * 6 })),
      rocketT: 4, shootT: 7, shoot: null,
    };
  },
  draw(ctx, st, t, dt) {
    for (const s of st.stars) {
      ctx.globalAlpha = 0.45 + 0.4 * Math.sin(t * s.f * 2 + s.ph);
      ctx.fillStyle = '#fffbe6';
      starPath(ctx, s.x, s.y, s.s * 1.6, 0.4, 4, 0); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // planeet met ring, zweeft rustig
    const px = 1640, py = 800 + Math.sin(t * 0.3) * 14;
    ctx.save();
    ctx.translate(px, py); ctx.rotate(-0.3);
    ctx.strokeStyle = 'rgba(255,224,160,0.8)'; ctx.lineWidth = 14;
    ctx.beginPath(); ctx.ellipse(0, 0, 190, 46, 0, Math.PI, Math.PI * 2); ctx.stroke();
    const pg = ctx.createLinearGradient(0, -110, 0, 110);
    pg.addColorStop(0, '#ffc27a'); pg.addColorStop(1, '#ff6f91');
    ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(0, 0, 110, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(-110, -30, 220, 16); ctx.fillRect(-110, 20, 220, 10);
    ctx.beginPath(); ctx.ellipse(0, 0, 190, 46, 0, 0, Math.PI); ctx.stroke();
    ctx.restore();
    // kleine blauwe planeet draait een rondje
    const a = t * 0.08;
    ctx.fillStyle = '#6fc3ff';
    ctx.beginPath(); ctx.arc(960 + Math.cos(a) * 820, 520 + Math.sin(a) * 380, 26, 0, Math.PI * 2); ctx.fill();
    // raketje
    st.rocketT -= dt;
    if (st.rocketT < 0) { st.rocket = { x: -120, y: 700 + Math.random() * 200, e: Math.random() < 0.5 ? '🚀' : '🛸' }; st.rocketT = 28; }
    if (st.rocket) {
      st.rocket.x += 85 * dt; st.rocket.y -= 25 * dt;
      drawEmoji(ctx, st.rocket.e, st.rocket.x, st.rocket.y, 90, false, st.rocket.e === '🚀' ? 0.5 : 0);
      if (st.rocket.x > W + 150) st.rocket = null;
    }
    // trage vallende ster
    st.shootT -= dt;
    if (st.shootT < 0) { st.shoot = { x: 300 + Math.random() * 1200, y: 80 + Math.random() * 200, t: 0 }; st.shootT = 10; }
    if (st.shoot) {
      const s = st.shoot; s.t += dt;
      const k = s.t / 1.6;
      if (k >= 1) st.shoot = null;
      else {
        const x = s.x + k * 380, y = s.y + k * 160;
        const g = ctx.createLinearGradient(x - 160, y - 68, x, y);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, `rgba(255,255,230,${0.6 * Math.sin(k * Math.PI)})`);
        ctx.strokeStyle = g; ctx.lineWidth = 4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x - 160, y - 68); ctx.lineTo(x, y); ctx.stroke();
      }
    }
  },
};

const rainbow = {
  id: 'regenboog',
  tints: [[0, 90, 76], [30, 95, 70], [55, 95, 66], [140, 70, 68], [205, 90, 72], [275, 80, 78]],
  bar: ['#ff8fb1', '#8fb8ff'],
  music: { root: 65, scale: [0, 2, 4, 7, 9], bpm: 96 },
  bake(ctx) {
    ctx.fillStyle = lin(ctx, 0, 0, 0, H, [[0, '#ffd6ec'], [0.5, '#eedcff'], [1, '#d4ecff']]);
    ctx.fillRect(0, 0, W, H);
    const bands = ['#ff9a9a', '#ffc27a', '#fff07a', '#a8ec8f', '#8fd0ff', '#a99bff', '#e2a3ff'];
    ctx.globalAlpha = 0.5;
    bands.forEach((c, i) => {
      ctx.strokeStyle = c; ctx.lineWidth = 48;
      ctx.beginPath(); ctx.arc(W / 2, 1250, 960 - i * 46, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    });
    ctx.globalAlpha = 1;
    const r = rng(44);
    for (let i = 0; i < 9; i++) cloud(ctx, i * 240 + r() * 60, 1040 + r() * 30, 110 + r() * 40, '#ffffff', 0.95);
  },
  init(r) {
    return {
      clouds: Array.from({ length: 6 }, (_, i) => ({ x: r() * W, y: 120 + r() * 520, s: 50 + r() * 60, v: (8 + r() * 12) * (i % 2 ? -1 : 1) })),
      sparks: Array.from({ length: 34 }, () => ({ x: r() * W, y: r() * H * 0.85, s: 6 + r() * 8, f: 0.3 + r() * 0.4, ph: r() * 6, c: ['#ffffff', '#fff3a6', '#ffc6e8', '#c8e6ff'][(r() * 4) | 0] })),
      uniT: 6, uni: null,
    };
  },
  draw(ctx, st, t, dt) {
    for (const s of st.sparks) {
      ctx.globalAlpha = 0.35 + 0.45 * Math.sin(t * s.f * 2 + s.ph);
      ctx.fillStyle = s.c;
      starPath(ctx, s.x, s.y, s.s, 0.35, 4, t * 0.2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const c of st.clouds) {
      c.x += c.v * dt;
      if (c.v > 0 && c.x - c.s * 2 > W) c.x = -c.s * 2;
      if (c.v < 0 && c.x + c.s * 2 < 0) c.x = W + c.s * 2;
      cloud(ctx, c.x, c.y, c.s, '#fff', 0.92);
    }
    st.uniT -= dt;
    if (st.uniT < 0) { st.uni = { x: W + 160, y: 260 + Math.random() * 300 }; st.uniT = 30; }
    if (st.uni) {
      st.uni.x -= 60 * dt;
      const y = st.uni.y + Math.sin(t * 1.2) * 12;
      drawEmoji(ctx, '🦄', st.uni.x, y - 60, 110);
      cloud(ctx, st.uni.x, y, 70, '#fff', 1);
      if (st.uni.x < -200) st.uni = null;
    }
  },
};

const jungle = {
  id: 'jungle',
  tints: [[90, 80, 62], [45, 95, 62], [25, 95, 66], [185, 80, 64], [320, 85, 74]],
  bar: ['#9be15d', '#ffd23f'],
  music: { root: 60, scale: [0, 2, 4, 7, 9], bpm: 100 },
  bake(ctx) {
    ctx.fillStyle = lin(ctx, 0, 0, 0, H, [[0, '#dcf7b4'], [0.55, '#a5dd86'], [1, '#5fb565']]);
    ctx.fillRect(0, 0, W, H);
    const r = rng(55);
    // verre bomen
    for (let layer = 0; layer < 2; layer++) {
      const col = layer ? '#6dbb63' : '#8ccf78';
      for (let i = 0; i < 9; i++) {
        const x = i * 230 + r() * 120, top = 520 + layer * 120 + r() * 80;
        ctx.fillStyle = layer ? '#7a5a3a' : '#9a7a58';
        ctx.fillRect(x - 12, top, 24, H - top);
        ctx.fillStyle = col;
        for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.arc(x + (r() - 0.5) * 160, top + (r() - 0.5) * 70, 70 + r() * 40, 0, Math.PI * 2); ctx.fill(); }
      }
    }
    ctx.fillStyle = '#4ea85a';
    ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 20) ctx.lineTo(x, 980 + Math.sin(x * 0.006) * 20);
    ctx.lineTo(W, H); ctx.fill();
  },
  bakeFront(ctx) {
    // grote bladeren in de hoeken (worden vóór de gluurdieren getekend)
    const L = (x, y, l, w, a) => leaf(ctx, x, y, l, w, a, '#2f8a45', '#56b765');
    L(-40, 1100, 420, 120, -0.9); L(-60, 1000, 380, 100, -0.35); L(80, 1120, 340, 90, -1.35);
    L(W + 40, 1100, 420, 120, Math.PI + 0.9); L(W + 60, 1000, 380, 100, Math.PI + 0.35); L(W - 80, 1120, 340, 90, Math.PI + 1.35);
    L(700, 1130, 300, 80, -1.2); L(1250, 1130, 300, 80, -1.9);
  },
  init(r) {
    return {
      vines: Array.from({ length: 5 }, (_, i) => ({ x: 120 + i * 420 + r() * 120, len: 220 + r() * 220, ph: r() * 6 })),
      peekT: 3, peek: null, parrotT: 9, parrot: null,
    };
  },
  draw(ctx, st, t, dt) {
    ctx.lineCap = 'round';
    st.vines.forEach((v, i) => {
      const sway = Math.sin(t * 0.7 + v.ph) * 18;
      ctx.strokeStyle = '#3a8f3e'; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(v.x, -10);
      ctx.quadraticCurveTo(v.x + sway, v.len * 0.5, v.x + sway * 1.6, v.len);
      ctx.stroke();
      for (let k = 1; k < 5; k++) {
        const f = k / 5, x = v.x + sway * f * 1.4, y = v.len * f;
        leaf(ctx, x, y, 46, 16, (k % 2 ? 0.5 : Math.PI - 0.5) + sway * 0.01, '#4caf50');
      }
    });
    // aapje aan een liaan
    const a = Math.sin(t * 1.1) * 0.35, len = 300;
    const mx = 1500 + Math.sin(a) * len, my = Math.cos(a) * len;
    ctx.strokeStyle = '#3a8f3e'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(1500, -10); ctx.lineTo(mx, my); ctx.stroke();
    drawEmoji(ctx, '🐒', mx, my + 40, 110, false, -a);
    // papegaai vliegt soms voorbij
    st.parrotT -= dt;
    if (st.parrotT < 0) { st.parrot = { x: -100, y: 200 + Math.random() * 250 }; st.parrotT = 18; }
    if (st.parrot) {
      st.parrot.x += 140 * dt;
      drawEmoji(ctx, '🦜', st.parrot.x, st.parrot.y + Math.sin(t * 5) * 14, 90, true);
      if (st.parrot.x > W + 120) st.parrot = null;
    }
    // dieren gluren van onderen
    st.peekT -= dt;
    if (st.peekT < 0 && !st.peek) {
      st.peek = { e: ['🦒', '🐘', '🐯', '🦓', '🦛', '🐊'][(Math.random() * 6) | 0], x: 300 + Math.random() * (W - 600), t: 0 };
      st.peekT = 7;
    }
    if (st.peek) {
      const p = st.peek; p.t += dt;
      const k = p.t < 1 ? p.t : p.t < 4 ? 1 : 5 - p.t;
      if (p.t > 5) st.peek = null;
      else drawEmoji(ctx, p.e, p.x, H + 60 - 170 * easeInOut(Math.max(0, k)), 190, false, Math.sin(t * 2) * 0.05);
    }
  },
};

const easeInOut = k => k * k * (3 - 2 * k);

export const WORLDS = [meadow, sea, space, rainbow, jungle];

// ---------- lagen bakken en tekenen ----------
const baked = new Map();
function bake(fn) {
  const c = document.createElement('canvas');
  c.width = W / 2; c.height = H / 2;
  const g = c.getContext('2d');
  g.scale(0.5, 0.5);
  fn(g);
  return c;
}
export function worldLayers(world) {
  let l = baked.get(world);
  if (!l) {
    l = { back: bake(g => world.bake(g)), front: world.bakeFront ? bake(g => world.bakeFront(g)) : null };
    baked.set(world, l);
  }
  return l;
}

let vignette = null;
function getVignette() {
  if (!vignette) {
    vignette = bake(g => {
      const v = g.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.62);
      v.addColorStop(0, 'rgba(20,10,40,0)'); v.addColorStop(1, 'rgba(20,10,40,0.22)');
      g.fillStyle = v; g.fillRect(0, 0, W, H);
    });
  }
  return vignette;
}

export function makeWorldState(world, seed = 1) {
  return world.init(rng(seed));
}

// tekent een complete wereld in het 1920x1080-assenstelsel
export function drawWorld(ctx, world, st, t, dt) {
  const l = worldLayers(world);
  ctx.drawImage(l.back, 0, 0, W, H);
  world.draw(ctx, st, t, dt);
  if (l.front) ctx.drawImage(l.front, 0, 0, W, H);
  ctx.drawImage(getVignette(), 0, 0, W, H);
}
