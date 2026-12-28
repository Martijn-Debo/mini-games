// Bellenpret: zeepbellen knappen met je handen, voor kinderen van 3-4 jaar.
// Geen falen, geen game over: elke tik is feest. Na ~24 bellen volgt een feestje en een nieuwe wereld.
import { W, H, WORLDS, drawWorld, makeWorldState, worldLayers, drawEmoji, starPath, heartPath } from './worlds.js';
import { Sound } from './audio.js';
import { Tracker, BONES } from './tracker.js';
import { PoseCamera } from './pose.js';
import { TvLink, makeRoom } from './link.js';
import qrcode from '../vendor/qrcode.mjs';

// ---------- instellingen ----------
const DEFAULTS = {
  input: 'camera', cameraId: '', sensitivity: 1, size: 1, count: 6, mirror: true,
  volume: 0.8, music: true, preview: false, debug: false, fullscreen: true, room: '',
};
let stored = {};
try { stored = JSON.parse(localStorage.getItem('bellenpret') || '{}'); } catch {}
const settings = Object.assign({}, DEFAULTS, stored);
const TEST = /[?&](test|muis)\b/.test(location.search);
if (TEST) settings.input = 'mouse';
if (!navigator.mediaDevices?.getUserMedia && settings.input === 'camera') settings.input = 'mouse';
const save = () => { if (!TEST) localStorage.setItem('bellenpret', JSON.stringify(settings)); };

const PLAYERS = [
  { color: '#ff8a1f', rgb: '255,138,31', icon: 'star' },
  { color: '#b05cff', rgb: '176,92,255', icon: 'heart' },
];
const HAND_R = 54;
const TARGET = 24;
const ANIMALS = [['🐮', 'cow'], ['🐷', 'pig'], ['🐱', 'cat'], ['🐶', 'dog'], ['🐸', 'frog'], ['🐵', 'monkey'], ['🦁', 'lion'], ['🐔', 'chicken'], ['🐘', 'elephant']];
const TYPES = {
  normal: { r: 1, hits: 1, worth: 1 },
  rainbow: { r: 1.05, hits: 1, worth: 1 },
  giant: { r: 1.75, hits: 3, worth: 2 },
  golden: { r: 0.95, hits: 1, worth: 1 },
  animal: { r: 1.15, hits: 1, worth: 1 },
  twin: { r: 1.25, hits: 1, worth: 0 },
  half: { r: 0.6, hits: 1, worth: 1 },
  mini: { r: 0.42, hits: 1, worth: 0.25 },
  coop: { r: 2.3, hits: 1, worth: 3 },
};
// nieuwe soorten komen er geleidelijk bij; in hun eerste level verschijnen ze gegarandeerd vroeg
const INTRO = [['rainbow'], ['animal'], ['giant', 'twin'], ['golden']];
function typeWeights(level) {
  const w = { normal: 10, rainbow: level === 0 ? 1.2 : 1.4 };
  if (level >= 1) w.animal = level === 1 ? 1.8 : 1.3;
  if (level >= 2) { w.giant = level === 2 ? 1.8 : 1.1; w.twin = level === 2 ? 1.8 : 1.1; }
  if (level >= 3) w.golden = level === 3 ? 1.4 : 0.9;
  return w;
}

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeOutBack = k => { const c = 1.7; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; };
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const $ = id => document.getElementById(id);

// ---------- canvas ----------
const canvas = $('game');
const ctx = canvas.getContext('2d');
let view = { dpr: 1, s: 1, ox: 0, oy: 0, cs: 1, cox: 0, coy: 0 };
function resize() {
  const cw = innerWidth, ch = innerHeight;
  let dpr = Math.min(devicePixelRatio || 1, 2);
  if (cw * dpr > 2560) dpr = 2560 / cw;
  canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
  const s = Math.min(cw / W, ch / H), cs = Math.max(cw / W, ch / H);
  view = { dpr, s, ox: (cw - W * s) / 2, oy: (ch - H * s) / 2, cs, cox: (cw - W * cs) / 2, coy: (ch - H * cs) / 2 };
}
addEventListener('resize', resize);
resize();
const toLogical = (cx, cy) => ({ x: (cx - view.ox) / view.s, y: (cy - view.oy) / view.s });

// ---------- sprites ----------
const SPR = 300, SR = 140;
const sprites = new Map();
function mk(n) { const c = document.createElement('canvas'); c.width = c.height = n; return c; }

function bubbleBody(h, s, l, { iri = 0.42, rainbow = false, gold = false } = {}) {
  const key = `${h},${s},${l},${iri},${rainbow},${gold}`;
  let c = sprites.get(key);
  if (c) return c;
  c = mk(SPR);
  const g = c.getContext('2d'), C = SPR / 2;
  const rg = g.createRadialGradient(C, C, 0, C, C, SR);
  const a = gold ? 2.2 : 1;
  rg.addColorStop(0, `hsla(${h},${s}%,${l}%,${0.05 * a})`);
  rg.addColorStop(0.65, `hsla(${h},${s}%,${l}%,${0.12 * a})`);
  rg.addColorStop(0.9, `hsla(${h},${s}%,${l}%,${0.36 * a})`);
  rg.addColorStop(1, `hsla(${h},${s}%,${Math.min(96, l + 14)}%,0.85)`);
  g.fillStyle = rg;
  g.beginPath(); g.arc(C, C, SR, 0, Math.PI * 2); g.fill();
  // regenboogglans op de rand (dunne zeepfilm)
  const t = mk(SPR), tg = t.getContext('2d');
  if (tg.createConicGradient) {
    const cg = tg.createConicGradient(0.6, C, C);
    const hues = rainbow ? [0, 50, 110, 180, 240, 300, 360] : gold ? [40, 55, 30, 60, 40] : [h - 60, h + 40, h - 20, h + 80, h - 60];
    hues.forEach((hh, i) => cg.addColorStop(i / (hues.length - 1), `hsl(${hh},95%,${rainbow ? 62 : 68}%)`));
    tg.fillStyle = cg;
  } else tg.fillStyle = `hsl(${h},90%,70%)`;
  tg.beginPath(); tg.arc(C, C, SR, 0, Math.PI * 2); tg.fill();
  tg.globalCompositeOperation = 'destination-in';
  const m = tg.createRadialGradient(C, C, SR * 0.5, C, C, SR);
  m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(0.7, 'rgba(0,0,0,0.3)'); m.addColorStop(1, 'rgba(0,0,0,1)');
  tg.fillStyle = m; tg.fillRect(0, 0, SPR, SPR);
  g.globalAlpha = iri; g.drawImage(t, 0, 0); g.globalAlpha = 1;
  g.strokeStyle = gold ? 'rgba(255,240,180,0.9)' : 'rgba(255,255,255,0.6)'; g.lineWidth = 3;
  g.beginPath(); g.arc(C, C, SR - 1.5, 0, Math.PI * 2); g.stroke();
  sprites.set(key, c);
  return c;
}

let shineSprite = null;
function shine() {
  if (shineSprite) return shineSprite;
  const c = mk(SPR), g = c.getContext('2d'), C = SPR / 2;
  g.save();
  g.translate(C - SR * 0.4, C - SR * 0.42); g.rotate(-0.7); g.scale(1, 0.55);
  const hg = g.createRadialGradient(0, 0, 0, 0, 0, SR * 0.36);
  hg.addColorStop(0, 'rgba(255,255,255,0.95)'); hg.addColorStop(0.5, 'rgba(255,255,255,0.45)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = hg; g.beginPath(); g.arc(0, 0, SR * 0.36, 0, Math.PI * 2); g.fill();
  g.restore();
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath(); g.arc(C - SR * 0.06, C - SR * 0.68, SR * 0.05, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.42)'; g.lineWidth = SR * 0.05; g.lineCap = 'round';
  g.beginPath(); g.arc(C, C, SR * 0.8, Math.PI * 0.12, Math.PI * 0.42); g.stroke();
  shineSprite = c;
  return c;
}

const handSprites = [];
function handSprite(slot) {
  if (handSprites[slot]) return handSprites[slot];
  const c = mk(256), g = c.getContext('2d'), C = 128, r = 52, P = PLAYERS[slot];
  const glow = g.createRadialGradient(C, C, r * 0.7, C, C, 124);
  glow.addColorStop(0, `rgba(${P.rgb},0.55)`); glow.addColorStop(1, `rgba(${P.rgb},0)`);
  g.fillStyle = glow; g.fillRect(0, 0, 256, 256);
  const body = g.createRadialGradient(C - r * 0.3, C - r * 0.3, 2, C, C, r);
  body.addColorStop(0, '#fff'); body.addColorStop(0.35, P.color); body.addColorStop(1, P.color);
  g.fillStyle = body; g.beginPath(); g.arc(C, C, r, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 6;
  g.beginPath(); g.arc(C, C, r - 3, 0, Math.PI * 2); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.95)';
  if (P.icon === 'star') starPath(g, C, C + 2, r * 0.5, 0.48); else heartPath(g, C, C + 2, r * 0.36);
  g.fill();
  handSprites[slot] = c;
  return c;
}

// ---------- spelstatus ----------
const G = {
  phase: 'title', level: 0, world: WORLDS[0], ws: makeWorldState(WORLDS[0], 1), prevWorld: null, prevWs: null, trans: 1,
  progress: 0, shown: 0, bubbles: [], parts: [], reveals: [], flyers: [], t: 0,
  spawnT: 0.5, spawned: 0, intro: [], introAt: 3, party: 0, partyT: 0, coopT: 25,
  streak: 0, streakT: 0, celebT: 0, barPulse: 0, paused: false, noPlayersT: 0, bigStar: null,
};
const handFx = new Map();
const R0 = () => 88 * settings.size;

function tintOf(world) {
  const t = world.tints[(Math.random() * world.tints.length) | 0];
  return { h: t[0], s: t[1], l: t[2] };
}
const tintColor = (t, a = 1) => `hsla(${t.h},${t.s}%,${Math.max(45, t.l - 8)}%,${a})`;

function makeBubble(type, x, y) {
  const tint = type === 'golden' ? { h: 45, s: 95, l: 60 } : type === 'coop' ? { h: 210, s: 60, l: 85 } : tintOf(G.world);
  const b = {
    type, x, y, vx: rand(-28, 28), vy: rand(-20, 8), r: R0() * TYPES[type].r, tint,
    age: 0, life: type === 'coop' ? 24 : type === 'mini' ? rand(5, 7) : rand(10, 14), grow: 0,
    sq: 0, sqv: 0, sqa: 0, ph: rand(0, 6.28), fs: rand(0.5, 0.9), sway: rand(10, 22), rot: rand(0, 6.28),
    hits: 0, need: TYPES[type].hits, cool: {}, coolAll: 0, touch: [-9, -9], dead: false, leaving: false, popAt: 0,
  };
  if (type === 'animal') b.animal = ANIMALS[(Math.random() * ANIMALS.length) | 0];
  if (type === 'twin') b.sqv = 0;
  return b;
}

// ---------- invoer: camera, telefoon of muis ----------
const tracker = new Tracker(W, H);
let poseCam = null, tvLink = null;
let camState = '', camMsg = '', linkState = '';

tracker.onJoin = (slot, tr) => {
  Sound.join();
  burst(clamp(tr.bx * W, 200, W - 200), H * 0.5, 22, PLAYERS[slot].color, 'star');
};

const mouse = { x: NaN, y: NaN, inside: false, p2: false, touches: new Map(), type: 'mouse' };
const prevPos = new Map();
canvas.addEventListener('pointermove', e => {
  const p = toLogical(e.clientX, e.clientY);
  if (e.pointerType === 'mouse') { mouse.x = p.x; mouse.y = p.y; mouse.inside = true; }
  else if (mouse.touches.has(e.pointerId)) mouse.touches.set(e.pointerId, p);
});
canvas.addEventListener('pointerdown', e => {
  Sound.unlock();
  if (e.pointerType !== 'mouse') mouse.touches.set(e.pointerId, toLogical(e.clientX, e.clientY));
  else { const p = toLogical(e.clientX, e.clientY); mouse.x = p.x; mouse.y = p.y; mouse.inside = true; }
});
for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, e => { mouse.touches.delete(e.pointerId); });
canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') mouse.inside = false; else mouse.touches.delete(e.pointerId); });

function getHands() {
  if (settings.input !== 'mouse') return tracker.hands;
  const out = [];
  const add = (id, slot, x, y) => {
    const p = prevPos.get(id) || { x, y };
    out.push({ id, slot, x, y, px: p.x, py: p.y, a: 1 });
  };
  if (mouse.inside && !isNaN(mouse.x)) {
    add('m1', 0, mouse.x, mouse.y);
    if (mouse.p2) add('m2', 1, W - mouse.x, mouse.y);
  }
  for (const [id, p] of mouse.touches) add('t' + id, 0, p.x, p.y);
  return out;
}
function rememberHands(hands) {
  prevPos.clear();
  for (const h of hands) prevPos.set(h.id, { x: h.x, y: h.y });
}
function playerCount() {
  if (settings.input === 'mouse') return mouse.p2 ? 2 : 1;
  return tracker.players.length;
}
function zones() {
  if (settings.input === 'mouse') return mouse.p2 ? [{ x0: 0, x1: W * 0.67, slot: 0 }, { x0: W * 0.33, x1: W, slot: 1 }] : [{ x0: 0, x1: W, slot: 0 }];
  const ps = tracker.players;
  if (!ps.length) return [{ x0: 0, x1: W, slot: -1 }];
  return ps.map(p => ({ x0: clamp(p.region.x0, 0, W), x1: clamp(p.region.x1, 0, W), slot: p.slot }));
}

// ---------- spawnen ----------
function spawnPos(r) {
  const zs = zones(), hands = getHands();
  let best = null, bestScore = -Infinity;
  for (let i = 0; i < 24; i++) {
    const z = zs[(Math.random() * zs.length) | 0];
    const span = z.x1 - z.x0;
    const x = clamp(z.x0 + span * rand(0.12, 0.88), r + 30, W - r - 30);
    const y = clamp(H * rand(0.26, 0.76), 150 + r, H - r - 30);
    let score = 0, near = Infinity;
    for (const b of G.bubbles) near = Math.min(near, Math.hypot(b.x - x, b.y - y) - b.r - r);
    for (const h of hands) near = Math.min(near, Math.hypot(h.x - x, h.y - y) - r - 120);
    score = Math.min(near, 200) + Math.random() * 30;
    if (score > bestScore) { bestScore = score; best = { x, y }; }
    if (near > 120) break;
  }
  return best;
}

function pickType() {
  if (G.phase === 'title') return Math.random() < 0.15 ? 'rainbow' : 'normal';
  const goldenBusy = G.party > 0 || G.bubbles.some(b => b.type === 'golden');
  const giantBusy = G.bubbles.some(b => b.type === 'giant');
  if (G.intro.length && G.spawned >= G.introAt) {
    const t = G.intro[0];
    if (!(t === 'golden' && goldenBusy) && !(t === 'giant' && giantBusy)) { G.introAt = G.spawned + 4; return G.intro.shift(); }
  }
  const w = typeWeights(G.level);
  if (goldenBusy) delete w.golden;
  if (giantBusy) delete w.giant;
  let sum = 0; for (const k in w) sum += w[k];
  let r = Math.random() * sum;
  for (const k in w) { r -= w[k]; if (r <= 0) return k; }
  return 'normal';
}

function spawnOne(type = pickType()) {
  const r = R0() * TYPES[type].r;
  const p = type === 'coop' ? { x: W / 2 + rand(-120, 120), y: H * 0.48 } : spawnPos(r);
  const b = makeBubble(type, p.x, p.y);
  G.bubbles.push(b);
  G.spawned++;
  return b;
}

function spawnMini(x, y, vx = rand(-80, 80), vy = rand(-80, 40)) {
  const b = makeBubble('mini', x, y);
  b.vx = vx; b.vy = vy;
  b.tint = { h: rand(0, 360) | 0, s: 90, l: 72 };
  G.bubbles.push(b);
  return b;
}

// ---------- effecten ----------
function addPart(p) { if (G.parts.length < 900) G.parts.push(p); }
function burst(x, y, n, color, kind = 'spark', speed = 380) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), v = rand(speed * 0.3, speed);
    addPart({ k: kind, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: kind === 'star' ? 120 : 60, drag: 2.2, life: rand(0.6, 1.1), max: 1.1, size: kind === 'star' ? rand(12, 22) : rand(6, 11), col: color, rot: rand(0, 6), vr: rand(-4, 4) });
  }
}
const CONFETTI = ['#ff5f7e', '#ffb03a', '#ffe14d', '#5fd36a', '#4fb8ff', '#a66bff', '#ff7ad9'];
function confetti(x, y, n, spread = 1, up = 0) {
  if (reduceMotion.matches) n = Math.ceil(n / 2);
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), v = rand(150, 600) * spread;
    addPart({ k: 'confetti', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, g: 420, drag: 1.4, life: rand(1.6, 2.8), max: 2.8, size: rand(10, 16), col: CONFETTI[i % CONFETTI.length], rot: rand(0, 6), vr: rand(-8, 8), flip: rand(0, 6) });
  }
}
function cannon(side) {
  const x = side ? W + 20 : -20, y = H * 0.9;
  for (let i = 0; i < (reduceMotion.matches ? 50 : 110); i++) {
    addPart({ k: 'confetti', x, y, vx: (side ? -1 : 1) * rand(250, 950), vy: -rand(650, 1250), g: 520, drag: 1.1, life: rand(2.4, 3.6), max: 3.6, size: rand(12, 18), col: CONFETTI[i % CONFETTI.length], rot: rand(0, 6), vr: rand(-9, 9), flip: rand(0, 6) });
  }
}

function impulse(b, h, amt) {
  b.sqa = Math.atan2(b.y - h.y, b.x - h.x);
  b.sqv += amt * 10;
}

// ---------- knappen ----------
function pop(b, h) {
  if (b.dead) return;
  b.dead = true;
  const col = tintColor(b.tint);
  const R = b.r * (b.grow < 1 ? easeOutBack(b.grow) : 1);
  addPart({ k: 'ring', x: b.x, y: b.y, r: R, life: 0.35, max: 0.35, col: 'rgba(255,255,255,0.9)' });
  const drops = b.type === 'giant' || b.type === 'coop' ? 26 : b.type === 'mini' ? 5 : 12;
  for (let i = 0; i < drops; i++) {
    const a = rand(0, Math.PI * 2), v = rand(200, 460) * (b.type === 'mini' ? 0.5 : 1);
    addPart({ k: 'drop', x: b.x + Math.cos(a) * R * 0.85, y: b.y + Math.sin(a) * R * 0.85, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 700, drag: 1.5, life: rand(0.4, 0.7), max: 0.7, size: rand(5, 10) * (b.type === 'mini' ? 0.6 : 1), col });
  }
  if (b.type !== 'mini') burst(b.x, b.y, 4, '#ffffff', 'spark', 260);

  const step = G.streak++;
  G.streakT = 1.8;
  switch (b.type) {
    case 'mini': Sound.mini(); break;
    case 'rainbow': Sound.pop(step); Sound.sparkle(); confetti(b.x, b.y, 70); break;
    case 'golden':
      Sound.golden();
      burst(b.x, b.y, 30, '#ffd84a', 'star', 520);
      if (G.phase === 'celebrate') break;
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; spawnMini(b.x + Math.cos(a) * 30, b.y + Math.sin(a) * 30, Math.cos(a) * 260, Math.sin(a) * 260); }
      G.party = 4.5; G.partyT = 0.4;
      break;
    case 'animal':
      Sound.pop(step); Sound.animal(b.animal[1]);
      G.reveals.push({ e: b.animal[0], x: b.x, y: b.y, t: 0 });
      burst(b.x, b.y, 10, '#fff6a8', 'star', 380);
      break;
    case 'giant': Sound.bigPop(); burst(b.x, b.y, 14, col, 'star', 500); break;
    case 'coop':
      Sound.coop();
      for (let s = 0; s < 2; s++) { burst(b.x, b.y, 18, PLAYERS[s].color, 'heart', 620); burst(b.x, b.y, 14, PLAYERS[s].color, 'star', 560); }
      confetti(b.x, b.y, 120, 1.4, 200);
      break;
    default: Sound.pop(step);
  }
  const worth = TYPES[b.type].worth;
  if (G.phase === 'play' && worth > 0) G.flyers.push({ x0: b.x, y0: b.y, t: 0, worth, col });
  if (h) { const fx = handFx.get(h.id) || {}; fx.bump = 0.4; handFx.set(h.id, fx); }
}

function split(b, h) {
  b.dead = true;
  Sound.split();
  addPart({ k: 'ring', x: b.x, y: b.y, r: b.r, life: 0.3, max: 0.3, col: 'rgba(255,255,255,0.8)' });
  for (let k = 0; k < 3; k++) {
    const a = b.rot - Math.PI / 2 + (k * Math.PI * 2) / 3;
    const c = makeBubble('half', b.x + Math.cos(a) * b.r * 0.45, b.y + Math.sin(a) * b.r * 0.45);
    c.r = b.r * 0.55; c.tint = b.tint; c.age = 0.5; c.grow = 1; c.life = rand(8, 10);
    c.vx = Math.cos(a) * 170 + b.vx; c.vy = Math.sin(a) * 170;
    c.sqv = 3; c.sqa = a; c.coolAll = G.t + 0.35;
    G.bubbles.push(c);
  }
}

function hit(b, h) {
  if ((b.cool[h.id] || 0) > G.t || b.coolAll > G.t) return;
  if (b.type === 'giant') {
    b.hits++;
    b.cool[h.id] = G.t + 0.45;
    if (b.hits >= b.need) { pop(b, h); return; }
    impulse(b, h, 0.3);
    const a = Math.atan2(b.y - h.y, b.x - h.x);
    b.vx += Math.cos(a) * 140; b.vy += Math.sin(a) * 140;
    b.r *= 0.86;
    Sound.boing(b.hits);
    for (let i = 0; i < 8; i++) { const aa = rand(0, 6.28); addPart({ k: 'drop', x: b.x + Math.cos(aa) * b.r, y: b.y + Math.sin(aa) * b.r, vx: Math.cos(aa) * 200, vy: Math.sin(aa) * 200, g: 600, drag: 1.5, life: 0.5, max: 0.5, size: 6, col: tintColor(b.tint) }); }
    const fx = handFx.get(h.id) || {}; fx.bump = 0.3; handFx.set(h.id, fx);
  } else if (b.type === 'twin') {
    split(b, h);
  } else if (b.type === 'coop') {
    b.cool[h.id] = G.t + 0.3;
    const fresh = G.t - b.touch[h.slot] > 0.6;
    b.touch[h.slot] = G.t;
    impulse(b, h, 0.15);
    if (fresh) { Sound.touch(h.slot); burst(h.x, h.y, 8, PLAYERS[h.slot].color, h.slot ? 'heart' : 'star', 260); }
    const both = G.t - b.touch[0] < 2.5 && G.t - b.touch[1] < 2.5;
    if (both || playerCount() < 2) pop(b, h);
  } else pop(b, h);
}

function segDist(x1, y1, x2, y2, px, py) {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
}

// ---------- levels ----------
function startLevel() {
  G.progress = 0; G.shown = 0; G.flyers = [];
  G.intro = (INTRO[G.level] || []).slice(); G.introAt = 3; G.spawned = 0;
  G.coopT = 25 + rand(0, 10);
}

function celebrate() {
  G.phase = 'celebrate'; G.celebT = 0;
  Sound.fanfare();
  G.bubbles.forEach((b, i) => { b.popAt = 0.2 + i * 0.09; });
  cannon(0); cannon(1);
  burst(W / 2, H / 2, 24, '#ffd84a', 'star', 700);
  G.bigStar = { t: 0 };
  G.flyers = [];
  G.party = 0;
  worldLayers(WORLDS[(G.level + 1) % WORLDS.length]);   // alvast klaarzetten, zodat de overgang niet hapert
}

function nextLevel() {
  G.level++;
  G.prevWorld = G.world; G.prevWs = G.ws;
  G.world = WORLDS[G.level % WORLDS.length];
  G.ws = makeWorldState(G.world, G.level + 1);
  G.trans = 0; G.phase = 'transition'; G.bigStar = null;
  Sound.music(G.world.music);
  startLevel();
}

// ---------- update ----------
const BAR = { x: 560, y: 34, w: 800, h: 46 };

function update(dt) {
  G.t += dt;
  const hands = getHands();

  // spawnen
  if (G.phase === 'play' || G.phase === 'title') {
    G.spawnT -= dt;
    const live = G.bubbles.filter(b => !b.leaving && !b.dead && b.type !== 'mini' && b.type !== 'half' && b.type !== 'coop').length;
    if (G.spawnT <= 0 && live < settings.count) { spawnOne(); G.spawnT = rand(0.6, 1.1); }
    if (G.party > 0) {
      G.party -= dt; G.partyT -= dt;
      if (G.partyT <= 0) { const p = spawnPos(R0() * 0.42); spawnMini(p.x, p.y); G.partyT = 0.22; }
    }
    if (G.phase === 'play' && playerCount() >= 2 && !G.bubbles.some(b => b.type === 'coop')) {
      G.coopT -= dt;
      if (G.coopT <= 0) { spawnOne('coop'); G.coopT = rand(40, 60); }
    }
  }
  if (G.streakT > 0 && (G.streakT -= dt) <= 0) G.streak = 0;

  // bellen bewegen
  const zs = zones();
  for (const b of G.bubbles) {
    b.age += dt;
    b.grow = Math.min(1, b.age / 0.55);
    if (!b.leaving && b.age > b.life) { b.leaving = true; b.vy = Math.min(b.vy, -20); }
    const sway = Math.sin(G.t * b.fs + b.ph) * b.sway;
    b.x += (b.vx + sway) * dt;
    b.y += (b.vy + Math.cos(G.t * b.fs * 0.8 + b.ph) * b.sway * 0.4) * dt;
    b.rot += dt * (b.type === 'rainbow' ? 0.8 : 0.15);
    if (b.leaving) {
      b.vy -= 90 * dt;
    } else {
      const r = b.r, left = r * 0.8 + 10, right = W - r * 0.8 - 10, top = 140 + r * 0.7, bottom = H - r * 0.8 - 20;
      if (b.x < left) b.vx += (left - b.x) * 3 * dt;
      if (b.x > right) b.vx -= (b.x - right) * 3 * dt;
      if (b.y < top) b.vy += (top - b.y) * 3 * dt;
      if (b.y > bottom) b.vy -= (b.y - bottom) * 3 * dt;
      const sp = Math.hypot(b.vx, b.vy);
      const max = b.type === 'mini' ? 120 : 60;
      if (sp > max) { const k = Math.max(0, 1 - dt * 1.6 * (sp - max) / sp); b.vx *= k; b.vy *= k; }
      // samen-bel: drijft na een aanraking een beetje naar de andere speler
      if (b.type === 'coop') {
        const touched = [0, 1].filter(s => G.t - b.touch[s] < 2.5);
        if (touched.length === 1) {
          const other = zs.find(z => z.slot === 1 - touched[0]);
          if (other) b.vx += ((other.x0 + other.x1) / 2 - b.x) * 0.25 * dt;
        }
      }
    }
    // squash-and-stretch veer
    b.sqv += (-150 * b.sq - 7 * b.sqv) * dt;
    b.sq += b.sqv * dt;
  }
  // bellen duwen elkaar zachtjes opzij
  const bs = G.bubbles;
  for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
    const a = bs[i], b = bs[j];
    if (a.leaving || b.leaving) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = (a.r + b.r) * 0.88;
    if (d > 0 && d < min) {
      const k = (min - d) * Math.min(1, dt * 3) / d;
      const wa = b.r / (a.r + b.r), wb = 1 - wa;
      a.x -= dx * k * wa; a.y -= dy * k * wa; b.x += dx * k * wb; b.y += dy * k * wb;
    }
  }

  // raken
  for (const h of hands) {
    if (h.a < 0.3) continue;
    for (const b of G.bubbles) {
      if (b.dead || b.grow < 0.35) continue;
      const reach = b.r * (0.6 + 0.4 * b.grow) + HAND_R * 0.85 + 26;
      if (segDist(h.px ?? h.x, h.py ?? h.y, h.x, h.y, b.x, b.y) < reach) hit(b, h);
    }
    // handspoor
    const sp = Math.hypot(h.x - (h.px ?? h.x), h.y - (h.py ?? h.y)) / Math.max(dt, 0.001);
    if (sp > 500 && Math.random() < 0.5 && !reduceMotion.matches) addPart({ k: 'spark', x: h.x + rand(-20, 20), y: h.y + rand(-20, 20), vx: rand(-30, 30), vy: rand(-30, 30), g: 0, drag: 2, life: 0.5, max: 0.5, size: rand(6, 10), col: PLAYERS[h.slot].color, rot: 0, vr: 0 });
  }
  rememberHands(hands);
  for (const [, fx] of handFx) fx.bump = Math.max(0, (fx.bump || 0) - dt * 1.6);

  // feest: overgebleven bellen knappen één voor één
  if (G.phase === 'celebrate') {
    G.celebT += dt;
    for (const b of G.bubbles) if (b.popAt && G.celebT > b.popAt && !b.dead) pop(b, null);
    if (G.celebT > 1.6 && G.celebT - dt <= 1.6) { confetti(W * 0.3, H * 0.3, 60, 1, 200); confetti(W * 0.7, H * 0.3, 60, 1, 200); }
    if (G.bigStar) G.bigStar.t += dt;
    if (G.celebT > 4.6) nextLevel();
  }
  if (G.phase === 'transition') {
    G.trans += dt / 1.8;
    if (G.trans >= 1) { G.trans = 1; G.phase = 'play'; G.prevWorld = null; G.spawnT = 0.2; }
  }

  G.bubbles = G.bubbles.filter(b => !b.dead && !(b.leaving && b.y < -b.r * 2.2));

  // naar de voortgangsbalk vliegende puntjes
  for (const f of G.flyers) {
    f.t += dt / 0.75;
    if (f.t >= 1 && !f.done) {
      f.done = true;
      G.progress += f.worth;
      G.barPulse = 1;
      const ex = BAR.x + BAR.w * Math.min(1, G.progress / TARGET);
      burst(ex, BAR.y + BAR.h / 2, 5, '#ffffff', 'spark', 160);
    }
  }
  G.flyers = G.flyers.filter(f => !f.done);
  if (G.phase === 'play' && G.progress >= TARGET) celebrate();
  G.shown += (Math.min(G.progress, TARGET) - G.shown) * Math.min(1, dt * 6);
  if (G.phase === 'transition') G.shown = G.progress;
  G.barPulse = Math.max(0, G.barPulse - dt * 3);

  for (const p of G.parts) {
    p.life -= dt;
    p.vy += (p.g || 0) * dt;
    const d = Math.max(0, 1 - (p.drag || 0) * dt);
    p.vx *= d; p.vy *= d;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.vr) p.rot += p.vr * dt;
    if (p.flip !== undefined) p.flip += dt * 9;
  }
  G.parts = G.parts.filter(p => p.life > 0);
  for (const r of G.reveals) { r.t += dt; r.y -= 35 * dt; }
  G.reveals = G.reveals.filter(r => r.t < 1.7);

  // niemand in beeld? Na een paar seconden zwaait er een handje
  const tracking = settings.input !== 'mouse';
  G.noPlayersT = tracking && playerCount() === 0 ? G.noPlayersT + dt : 0;
}

// ---------- tekenen ----------
function drawBubble(b) {
  const g = b.grow < 1 ? easeOutBack(b.grow) : 1;
  const R = b.r * g;
  if (R <= 1) return;
  const wob = Math.sin(G.t * 2.3 + b.ph) * 0.025;
  const sq = clamp(b.sq, -0.35, 0.35);
  const fade = b.leaving ? clamp(1 - (140 - b.y) / 300, 0.2, 1) : 1;
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.sqa);
  ctx.scale(1 - sq + wob, 1 + sq - wob);
  ctx.rotate(-b.sqa);
  ctx.globalAlpha = fade;
  const k = R / SR, S = SPR * k;
  const t = b.tint;
  if (b.type === 'twin') {
    for (let i = 0; i < 3; i++) {
      const a = b.rot - Math.PI / 2 + (i * Math.PI * 2) / 3;
      const ox = Math.cos(a) * R * 0.42, oy = Math.sin(a) * R * 0.42, rr = R * 0.58 * (1 + Math.sin(G.t * 3 + i * 2) * 0.03);
      ctx.drawImage(bubbleBody(t.h, t.s, t.l), ox - SPR / 2 * rr / SR, oy - SPR / 2 * rr / SR, SPR * rr / SR, SPR * rr / SR);
      ctx.drawImage(shine(), ox - SPR / 2 * rr / SR, oy - SPR / 2 * rr / SR, SPR * rr / SR, SPR * rr / SR);
    }
    ctx.restore();
    return;
  }
  let body;
  if (b.type === 'rainbow') body = bubbleBody(0, 90, 70, { iri: 1, rainbow: true });
  else if (b.type === 'golden') body = bubbleBody(45, 95, 60, { iri: 0.8, gold: true });
  else if (b.type === 'coop') body = bubbleBody(t.h, t.s, t.l, { iri: 0.5 });
  else body = bubbleBody(t.h, t.s, t.l, { iri: 0.42 * (G.world.rimBoost || 1) });
  ctx.save(); ctx.rotate(b.rot); ctx.drawImage(body, -S / 2, -S / 2, S, S); ctx.restore();

  if (b.type === 'animal') {
    drawEmoji(ctx, b.animal[0], 0, Math.sin(G.t * 2 + b.ph) * R * 0.05, R * 1.45, false, Math.sin(G.t * 1.5 + b.ph) * 0.12);
  } else if (b.type === 'giant') {
    // binnenbelletjes: zoveel tikken als er nog nodig zijn
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 5;
    for (let i = 1; i < b.need - b.hits; i++) { ctx.beginPath(); ctx.arc(0, 0, R * (1 - i * 0.24), 0, Math.PI * 2); ctx.stroke(); }
  } else if (b.type === 'golden') {
    ctx.save(); ctx.rotate(G.t * 0.6); ctx.fillStyle = 'rgba(255,250,200,0.9)';
    for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); starPath(ctx, R * 0.55, 0, R * 0.12, 0.4, 4, 0); ctx.fill(); }
    ctx.restore();
  } else if (b.type === 'coop') {
    for (let s = 0; s < 2; s++) {
      const P = PLAYERS[s], recent = G.t - b.touch[s] < 2.5;
      ctx.strokeStyle = `rgba(${P.rgb},${recent ? 0.95 : 0.6})`;
      ctx.lineWidth = recent ? 18 : 11;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (s === 0) ctx.arc(0, 0, R * 0.96, Math.PI * 0.6, Math.PI * 1.4); else ctx.arc(0, 0, R * 0.96, -Math.PI * 0.4, Math.PI * 0.4);
      ctx.stroke();
      const pulse = 1 + Math.sin(G.t * 4 + s * 3) * 0.06 + (recent ? 0.25 : 0);
      ctx.fillStyle = P.color;
      const ix = (s ? 1 : -1) * R * 0.38, sz = R * 0.22 * pulse;
      if (s === 0) starPath(ctx, ix, 0, sz, 0.48); else heartPath(ctx, ix, 0, sz * 0.75);
      ctx.fill();
    }
  }
  ctx.drawImage(shine(), -S / 2, -S / 2, S, S);
  ctx.restore();
}

function drawParts() {
  for (const p of G.parts) {
    const k = 1 - p.life / p.max;
    const a = clamp(p.life / (p.max * 0.4), 0, 1);
    ctx.globalAlpha = a;
    switch (p.k) {
      case 'ring':
        ctx.strokeStyle = p.col; ctx.lineWidth = 7 * (1 - k) + 1;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 + 0.45 * k), 0, Math.PI * 2); ctx.stroke();
        break;
      case 'drop':
        ctx.fillStyle = p.col;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 - k * 0.5), 0, Math.PI * 2); ctx.fill();
        break;
      case 'confetti':
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(Math.cos(p.flip), 1);
        ctx.fillStyle = p.col; ctx.fillRect(-p.size / 2, -p.size * 0.7, p.size, p.size * 1.4);
        ctx.restore();
        break;
      case 'star':
        ctx.fillStyle = p.col;
        starPath(ctx, p.x, p.y, p.size * (1 - k * 0.3), 0.48, 5, p.rot); ctx.fill();
        break;
      case 'heart':
        ctx.fillStyle = p.col;
        heartPath(ctx, p.x, p.y, p.size * 0.8 * (1 - k * 0.3)); ctx.fill();
        break;
      default: // spark
        ctx.fillStyle = p.col;
        starPath(ctx, p.x, p.y, p.size * (1 - k * 0.5), 0.35, 4, p.rot); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawReveals() {
  for (const r of G.reveals) {
    const t = r.t;
    let s = t < 0.35 ? easeOutBack(t / 0.35) * 1.1 : 1.1 - 0.1 * Math.min(1, (t - 0.35) / 0.3);
    s *= 1 + Math.sin(t * 14) * 0.04 * Math.max(0, 1 - t);
    const a = t > 1.3 ? 1 - (t - 1.3) / 0.4 : 1;
    ctx.globalAlpha = clamp(a, 0, 1);
    drawEmoji(ctx, r.e, r.x, r.y, 220 * s, false, Math.sin(t * 9) * 0.18 * Math.max(0, 1 - t / 1.4));
    ctx.globalAlpha = 1;
  }
}

function drawBar() {
  const { x, y, w, h } = BAR;
  const pulse = G.barPulse;
  ctx.save();
  ctx.shadowColor = 'rgba(40,20,80,0.18)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 4;
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  roundRect(x - 8, y - 8, w + 16, h + 16, (h + 16) / 2); ctx.fill();
  ctx.restore();
  const f = clamp(G.shown / TARGET, 0, 1);
  if (f > 0.005) {
    const fw = Math.max(h, w * f);
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, G.world.bar[0]); g.addColorStop(1, G.world.bar[1]);
    ctx.fillStyle = g;
    roundRect(x, y - pulse * 3, fw, h + pulse * 6, h / 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    roundRect(x + 10, y + 6, Math.max(0, fw - 20), h * 0.28, h * 0.14); ctx.fill();
  }
  // ster aan het eind: hoe voller, hoe feestelijker
  const sx = x + w + 40, sy = y + h / 2;
  const full = G.phase === 'celebrate';
  const ss = 34 * (1 + pulse * 0.15 + (full ? Math.sin(G.t * 8) * 0.1 : 0));
  ctx.fillStyle = f > 0.98 || full ? '#ffd84a' : 'rgba(255,255,255,0.85)';
  ctx.strokeStyle = 'rgba(200,140,20,0.8)'; ctx.lineWidth = 4;
  starPath(ctx, sx, sy, ss, 0.5); ctx.fill(); ctx.stroke();
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawFlyers() {
  for (const f of G.flyers) {
    const t = Math.min(1, f.t), e = t * t * (3 - 2 * t);
    const tx = BAR.x + BAR.w * Math.min(1, (G.progress + f.worth) / TARGET), ty = BAR.y + BAR.h / 2;
    const cx = (f.x0 + tx) / 2, cy = Math.min(f.y0, ty) - 160;
    const x = (1 - e) ** 2 * f.x0 + 2 * (1 - e) * e * cx + e * e * tx;
    const y = (1 - e) ** 2 * f.y0 + 2 * (1 - e) * e * cy + e * e * ty;
    ctx.fillStyle = '#fff';
    ctx.globalAlpha = 0.9;
    starPath(ctx, x, y, 14 + f.worth * 3, 0.45, 5, t * 6); ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawHands(hands) {
  for (const h of hands) {
    const fx = handFx.get(h.id);
    const bump = fx ? fx.bump : 0;
    const s = (HAND_R / 52) * (1 + Math.sin(bump * Math.PI) * 0.35) * (0.7 + 0.3 * Math.min(1, h.a * 1.5));
    const spr = handSprite(h.slot);
    ctx.globalAlpha = clamp(h.a, 0, 1);
    ctx.drawImage(spr, h.x - 128 * s, h.y - 128 * s, 256 * s, 256 * s);
  }
  ctx.globalAlpha = 1;
}

function drawBigStar() {
  const t = G.bigStar.t;
  if (t > 4.4) return;
  const appear = t < 0.6 ? easeOutBack(t / 0.6) : 1;
  const leave = t > 3.8 ? 1 - (t - 3.8) / 0.6 : 1;
  const s = Math.max(2, 190 * appear * (1 + Math.sin(t * 5) * 0.04));
  const cx = W / 2, cy = H / 2 + Math.sin(t * 2.5) * 12;
  ctx.save();
  ctx.globalAlpha = clamp(leave, 0, 1);
  // stralenkrans
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.4);
  ctx.fillStyle = 'rgba(255,240,170,0.35)';
  for (let i = 0; i < 14; i++) { ctx.rotate(Math.PI / 7); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(s * 2.4, -s * 0.22); ctx.lineTo(s * 2.4, s * 0.22); ctx.fill(); }
  ctx.restore();
  // ster met gezichtje
  ctx.translate(cx, cy);
  ctx.scale(1 + Math.sin(t * 6) * 0.03, 1 - Math.sin(t * 6) * 0.03);
  const g = ctx.createRadialGradient(-s * 0.2, -s * 0.3, s * 0.1, 0, 0, s);
  g.addColorStop(0, '#fff6a8'); g.addColorStop(0.6, '#ffd23f'); g.addColorStop(1, '#ffae1f');
  ctx.fillStyle = g; ctx.strokeStyle = '#e8901a'; ctx.lineWidth = 10; ctx.lineJoin = 'round';
  starPath(ctx, 0, 0, s, 0.52); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#5a3a1a';
  const blink = (t % 2.2) > 2.05 ? 0.15 : 1;
  for (const ex of [-0.22, 0.22]) { ctx.beginPath(); ctx.ellipse(ex * s, -0.08 * s, 0.07 * s, 0.1 * s * blink, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = '#5a3a1a'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, 0.06 * s, 0.2 * s, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ctx.fillStyle = 'rgba(255,120,120,0.45)';
  for (const ex of [-0.36, 0.36]) { ctx.beginPath(); ctx.ellipse(ex * s, 0.12 * s, 0.08 * s, 0.05 * s, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

function drawDebug(hands) {
  ctx.save();
  ctx.font = '22px ui-monospace, monospace';
  const f = tracker.lastFrame;
  if (f && settings.input !== 'mouse') {
    for (const tr of tracker.tracks) {
      const d = tr.det; if (!d) continue;
      const col = tr.slot >= 0 ? PLAYERS[tr.slot].color : '#ffffff';
      const map = p => ({ x: (p.x / d.aspect) * W, y: p.y * H });
      ctx.strokeStyle = col; ctx.globalAlpha = tr.state === 'active' ? 0.7 : 0.3; ctx.lineWidth = 4;
      for (const [a, b] of BONES) {
        const pa = d.pts[a], pb = d.pts[b];
        if (pa.v < 0.3 || pb.v < 0.3) continue;
        const A = map(pa), B = map(pb);
        ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
      }
      const c = map(d.c);
      ctx.beginPath(); ctx.arc(c.x, c.y, (tr.S / d.aspect) * W * 0.5, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = col; ctx.globalAlpha = 1;
      ctx.fillText(`#${tr.id} ${tr.state} S=${tr.S.toFixed(3)}`, c.x + 10, c.y - 20);
      if (tr.region) {
        ctx.globalAlpha = 0.35; ctx.setLineDash([12, 10]);
        ctx.strokeRect(tr.region.x0, 6, tr.region.x1 - tr.region.x0, H - 12);
        ctx.setLineDash([]);
      }
      for (const side of ['L', 'R']) {
        const r = d.hands[side]; if (!r) continue;
        const p = map(r.p);
        ctx.globalAlpha = 0.8; ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(p.x, p.y, 8, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
  const lines = [
    `fps ${fpsNow.toFixed(0)}  invoer ${settings.input}  spelers ${playerCount()}  handen ${hands.length}`,
    poseCam && settings.input === 'camera' ? `camera ${poseCam.fps.toFixed(0)} fps, herkenning ${poseCam.ms.toFixed(0)} ms (${poseCam.delegate || '…'})` : '',
    tvLink && settings.input === 'phone' ? `telefoon: ${linkState}, ${tvLink.phoneInfo.fps ? tvLink.phoneInfo.fps.toFixed(0) + ' fps, ' + (tvLink.phoneInfo.ms || 0).toFixed(0) + ' ms' : ''} laatste data ${tvLink.lastFrameAt ? ((performance.now() - tvLink.lastFrameAt) | 0) + ' ms geleden' : '-'}` : '',
    `level ${G.level + 1} (${G.world.id})  voortgang ${G.progress.toFixed(1)}/${TARGET}  bellen ${G.bubbles.length}  deeltjes ${G.parts.length}`,
  ].filter(Boolean);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(10, 110, 1100, lines.length * 30 + 12);
  ctx.fillStyle = '#fff';
  lines.forEach((l, i) => ctx.fillText(l, 20, 140 + i * 30));
  ctx.restore();
}

let fpsNow = 60, fpsN = 0, fpsT = 0;
function draw(dt) {
  const { dpr } = view;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  // achtergrond vult het hele scherm
  ctx.setTransform(dpr * view.cs, 0, 0, dpr * view.cs, dpr * view.cox, dpr * view.coy);
  const wdt = reduceMotion.matches ? dt * 0.4 : dt;
  if (G.prevWorld) {
    drawWorld(ctx, G.prevWorld, G.prevWs, G.t, wdt);
    ctx.globalAlpha = clamp(G.trans, 0, 1);
    drawWorld(ctx, G.world, G.ws, G.t, wdt);
    ctx.globalAlpha = 1;
  } else drawWorld(ctx, G.world, G.ws, G.t, wdt);

  // spel in 1920x1080, passend in beeld
  ctx.setTransform(dpr * view.s, 0, 0, dpr * view.s, dpr * view.ox, dpr * view.oy);
  const coop = G.bubbles.filter(b => b.type === 'coop');
  for (const b of coop) drawBubble(b);
  for (const b of G.bubbles) if (b.type !== 'coop') drawBubble(b);
  drawReveals();
  drawParts();
  if (G.phase !== 'title') { drawFlyers(); drawBar(); }
  if (G.bigStar) drawBigStar();
  const hands = getHands();
  drawHands(hands);
  if (G.noPlayersT > 3 && G.phase !== 'celebrate') {
    ctx.globalAlpha = 0.55 + 0.3 * Math.sin(G.t * 2.5);
    drawEmoji(ctx, '👋', W / 2, H - 170, 160, false, Math.sin(G.t * 5) * 0.3);
    ctx.globalAlpha = 1;
  }
  if (settings.debug) drawDebug(hands);

  fpsN++; fpsT += dt;
  if (fpsT > 0.5) { fpsNow = fpsN / fpsT; fpsN = 0; fpsT = 0; }
}

// ---------- camerabeeld (voor ouders) ----------
const previewBox = $('preview'), previewCanvas = $('previewCanvas'), pctx = previewCanvas.getContext('2d');
function drawPreview() {
  if (!settings.preview) return;
  const f = tracker.lastFrame;
  pctx.clearRect(0, 0, 320, 180);
  if (!f) return;
  // zelfde 'contain'-schaal als de video
  const ar = f.w / f.h, bw = Math.min(320, 180 * ar), bh = bw / ar, bx = (320 - bw) / 2, by = (180 - bh) / 2;
  pctx.lineWidth = 3;
  for (const arr of f.people) {
    pctx.strokeStyle = 'rgba(120,255,160,0.9)';
    for (const [a, b] of BONES) {
      if (arr[a * 3 + 2] < 0.3 || arr[b * 3 + 2] < 0.3) continue;
      pctx.beginPath();
      pctx.moveTo(bx + arr[a * 3] * bw, by + arr[a * 3 + 1] * bh);
      pctx.lineTo(bx + arr[b * 3] * bw, by + arr[b * 3 + 1] * bh);
      pctx.stroke();
    }
    pctx.fillStyle = '#ffde59';
    for (const i of [5, 6]) { pctx.beginPath(); pctx.arc(bx + arr[i * 3] * bw, by + arr[i * 3 + 1] * bh, 5, 0, Math.PI * 2); pctx.fill(); }
  }
}

// ---------- lus ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  tracker.mirror = settings.mirror;
  tracker.sensitivity = settings.sensitivity;
  // een fout mag het spel nooit laten bevriezen: volgende frame gewoon doorgaan
  requestAnimationFrame(frame);
  try {
    tracker.update(dt, now);
    if (!G.paused) update(dt);
    draw(G.paused ? 0 : dt);
    drawPreview();
  } catch (e) {
    if (!frame.warned) { console.error(e); frame.warned = true; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
  }
}

// ---------- invoer starten/stoppen ----------
async function applyInput() {
  document.body.classList.toggle('mouse', settings.input === 'mouse');
  if (settings.input !== 'camera' && poseCam) poseCam.stop();
  if (settings.input !== 'phone' && tvLink) { tvLink.close(); tvLink = null; linkState = ''; }
  tracker.reset();
  if (settings.input === 'camera') await startCamera();
  if (settings.input === 'phone') startPhoneLink();
  refreshUI();
}

async function startCamera() {
  if (!poseCam) {
    poseCam = new PoseCamera({
      onPose: f => { if (settings.input === 'camera') tracker.ingest(f); },
      onStatus: (s, msg) => { camState = s; camMsg = msg || ''; refreshUI(); },
    });
    const v = poseCam.video;
    v.id = 'previewVideo';
    previewBox.prepend(v);
  }
  try {
    await poseCam.start(settings.cameraId ? { deviceId: settings.cameraId } : { facingMode: 'user' });
    camState = poseCam.ready ? 'klaar' : 'laden';
    fillCameras();
  } catch (e) {
    if (settings.cameraId && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError')) {
      settings.cameraId = ''; save();
      return startCamera();
    }
    camState = 'fout';
    camMsg = e.name === 'NotAllowedError' ? 'Geen toestemming voor de camera. Sta de camera toe in de browser (slotje in de adresbalk).'
      : e.name === 'NotFoundError' ? 'Geen camera gevonden. Gebruik een telefoon als camera of de muis.'
      : e.name === 'NotReadableError' ? 'De camera is in gebruik door een ander programma.'
      : (e.message || String(e));
  }
  refreshUI();
}

async function fillCameras() {
  const sel = $('camSelect');
  const cams = await PoseCamera.cameras();
  const current = settings.cameraId || poseCam?.deviceId || '';
  sel.innerHTML = '';
  cams.forEach((c, i) => {
    const o = document.createElement('option');
    o.value = c.deviceId; o.textContent = c.label || `Camera ${i + 1}`;
    if (c.deviceId === current) o.selected = true;
    sel.append(o);
  });
  if (!cams.length) { const o = document.createElement('option'); o.textContent = 'Geen camera gevonden'; sel.append(o); }
}

function startPhoneLink() {
  if (!settings.room) { settings.room = makeRoom(); save(); }
  if (tvLink && tvLink.room === settings.room) return;
  if (tvLink) tvLink.close();
  tvLink = new TvLink(settings.room, {
    onFrame: f => { if (settings.input === 'phone') tracker.ingest(f); },
    onState: s => { linkState = s; refreshUI(); },
  });
  renderQR();
}

function renderQR() {
  const url = new URL('camera.html', location.href);
  url.search = ''; url.hash = settings.room;
  const qr = qrcode(0, 'M');
  qr.addData(url.href);
  qr.make();
  const n = qr.getModuleCount(), c = $('qr'), g = c.getContext('2d');
  const cell = Math.floor(240 / (n + 6)), off = Math.floor((240 - cell * n) / 2);
  g.fillStyle = '#fff'; g.fillRect(0, 0, 240, 240);
  g.fillStyle = '#2a2140';
  for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (qr.isDark(r, col)) g.fillRect(off + col * cell, off + r * cell, cell, cell);
  $('roomCode').textContent = settings.room;
  $('qrUrl').textContent = url.href;
  const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
  $('httpsWarn').textContent = location.protocol !== 'https:' || local
    ? 'Let op: open het spel op de tv via het https-adres (bijv. GitHub Pages), niet via localhost of http. Anders kan de telefoon deze pagina niet openen of geen camera gebruiken.'
    : '';
}

// ---------- UI ----------
const LINK_TEXT = {
  zoeken: '⏳ Verbinden met de koppelserver…', wachten: '📱 Wachten op de telefoon…',
  verbonden: '✅ Telefoon verbonden', bezet: '⏳ Deze code is nog bezet, even geduld…', fout: '⚠️ Er ging iets mis met koppelen',
};
const CAM_TEXT = { camera: '📷 Camera openen…', laden: '⏳ Bewegingsherkenning laden…', klaar: '✅ Camera werkt', fout: '⚠️ ' };

function refreshUI() {
  for (const seg of ['inputSeg', 'sizeSeg', 'countSeg']) {
    const key = { inputSeg: 'input', sizeSeg: 'size', countSeg: 'count' }[seg];
    for (const b of $(seg).querySelectorAll('button')) b.classList.toggle('on', String(settings[key]) === b.dataset.v);
  }
  $('camBox').classList.toggle('on', settings.input === 'camera');
  $('phoneBox').classList.toggle('on', settings.input === 'phone');
  $('mouseBox').classList.toggle('on', settings.input === 'mouse');
  $('sens').value = settings.sensitivity;
  $('vol').value = settings.volume;
  $('mirror').checked = settings.mirror;
  $('preview').checked = settings.preview;
  $('debug').checked = settings.debug;
  $('music').checked = settings.music;
  $('autoFs').checked = settings.fullscreen;
  $('camStatus').textContent = camState ? (CAM_TEXT[camState] || '') + (camState === 'fout' ? camMsg : '') : '';
  $('linkStatus').textContent = LINK_TEXT[linkState] || '';
  previewBox.classList.toggle('on', settings.preview && settings.input !== 'mouse');
  previewBox.classList.toggle('mirror', settings.mirror);
  const v = poseCam?.video;
  if (v) v.style.display = settings.input === 'camera' ? '' : 'none';

  // statuslabel rechtsonder (alleen voor ouders; tijdens spelen alleen bij een probleem)
  const chip = $('chip');
  let text = '', problem = false;
  if (settings.input === 'camera') {
    if (camState === 'fout') { text = '📷 ⚠️ ' + camMsg; problem = true; }
    else if (camState !== 'klaar') text = CAM_TEXT[camState] || '';
    else text = '📷 ✅';
  } else if (settings.input === 'phone') {
    text = linkState === 'verbonden' ? '📱 ✅' : (LINK_TEXT[linkState] || '📱');
    problem = linkState !== 'verbonden';
  } else text = '🖱️ testmodus';
  chip.textContent = text;
  chip.classList.toggle('problem', problem);
}

function bindSeg(id, key, parse = v => v) {
  $(id).addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const v = parse(b.dataset.v);
    if (settings[key] === v) return;
    settings[key] = v; save();
    if (key === 'input') applyInput(); else refreshUI();
  });
}
bindSeg('inputSeg', 'input');
bindSeg('sizeSeg', 'size', Number);
bindSeg('countSeg', 'count', Number);
$('sens').addEventListener('input', e => { settings.sensitivity = Number(e.target.value); save(); });
$('vol').addEventListener('input', e => { settings.volume = Number(e.target.value); Sound.unlock(); Sound.setVolume(settings.volume); Sound.pop(3); save(); });
$('music').addEventListener('change', e => { settings.music = e.target.checked; Sound.setMusic(settings.music); save(); });
$('mirror').addEventListener('change', e => { settings.mirror = e.target.checked; save(); refreshUI(); });
$('preview').addEventListener('change', e => { settings.preview = e.target.checked; save(); refreshUI(); });
$('debug').addEventListener('change', e => { settings.debug = e.target.checked; save(); });
$('autoFs').addEventListener('change', e => { settings.fullscreen = e.target.checked; save(); });
$('camSelect').addEventListener('change', e => { settings.cameraId = e.target.value; save(); startCamera(); });
$('newRoom').addEventListener('click', () => { settings.room = makeRoom(); save(); startPhoneLink(); });
$('fsBtn').addEventListener('click', toggleFullscreen);

function openSettings(open) {
  $('settings').classList.toggle('hidden', !open);
  G.paused = open && G.phase !== 'title';
  if (open) { refreshUI(); if (settings.input === 'camera') fillCameras(); if (settings.input === 'phone') renderQR(); $('closeSettings').focus(); }
  else if (G.phase === 'title') $('start').focus();
}
$('gear').addEventListener('click', () => openSettings($('settings').classList.contains('hidden')));
$('closeSettings').addEventListener('click', () => openSettings(false));

function toggleFullscreen() {
  const d = document;
  if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  else {
    const el = d.documentElement;
    (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el)?.catch?.(() => {});
  }
}

let wakeLock = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch {}
}

function start() {
  if (G.phase !== 'title') return;
  Sound.unlock();
  Sound.setVolume(settings.volume);
  Sound.setMusic(settings.music);
  Sound.music(G.world.music);
  if (settings.fullscreen && !document.fullscreenElement) toggleFullscreen();
  keepAwake();
  $('title').classList.add('hidden');
  document.body.classList.add('playing');
  G.phase = 'play';
  startLevel();
  if (settings.input === 'camera' && camState === 'fout') startCamera();
}
$('start').addEventListener('click', start);

// ouder-knop: 1 seconde ingedrukt houden
const home = $('home'); let homeTimer = 0;
const goHome = () => location.replace('../../index.html');
home.addEventListener('pointerdown', () => { home.classList.add('hold'); homeTimer = setTimeout(goHome, 900); });
['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => home.addEventListener(ev, () => { home.classList.remove('hold'); clearTimeout(homeTimer); }));
$('homeBtn2').addEventListener('click', goHome);

addEventListener('keydown', e => {
  if (e.target.closest?.('input, select') && e.key !== 'Escape') return;
  const k = e.key.toLowerCase();
  const open = !$('settings').classList.contains('hidden');
  if (k === 'escape') openSettings(!open);
  else if (k === 's') openSettings(!open);
  else if (k === 'f') toggleFullscreen();
  else if (k === 'd') { settings.debug = !settings.debug; save(); refreshUI(); }
  else if (k === '2' && settings.input === 'mouse') { mouse.p2 = !mouse.p2; if (mouse.p2) { Sound.join(); burst(W * 0.75, H / 2, 20, PLAYERS[1].color, 'star'); } }
  else if ((k === 'enter' || k === ' ') && G.phase === 'title' && !open) { e.preventDefault(); start(); }
});

// muis stil = cursor en knoppen weg tijdens het spelen
let idleTimer = 0;
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { if ($('settings').classList.contains('hidden')) document.body.classList.add('idle'); }, 2500);
}
addEventListener('pointermove', e => { if (e.pointerType === 'mouse') wake(); });
wake();

// ---------- app-modus ----------
// Terug-knop/-veeggebaar (Android) doet niets: er staat steeds een extra geschiedenis-stap klaar
// die 'terug' opvangt. Chrome negeert stappen die zonder tik zijn gezet, dus zetten we hem bij een tik.
if (matchMedia('(pointer: coarse)').matches) {
  let armed = false;
  addEventListener('pointerdown', () => { if (!armed) { history.pushState({ guard: 1 }, ''); armed = true; } }, true);
  addEventListener('popstate', () => history.pushState({ guard: 1 }, ''));
}
// Offline spelen en installeren als app
if ('serviceWorker' in navigator) navigator.serviceWorker.register('../../sw.js').catch(() => {});
document.addEventListener('visibilitychange', () => {
  Sound.suspend(document.hidden);
  if (!document.hidden && G.phase !== 'title') keepAwake();
});

// ---------- start ----------
window.bellenpret = { G, settings, tracker, spawnOne, get link() { return tvLink; }, get cam() { return poseCam; } };   // handig bij testen in de console
refreshUI();
applyInput();
$('start').focus();
requestAnimationFrame(frame);
