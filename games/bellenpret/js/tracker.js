// Van ruwe lichaamspunten naar stabiele handen op het scherm.
//
// - Spelers volgen: elke detectie wordt gekoppeld aan een bestaande speler op basis van positie
//   (met snelheidsvoorspelling) en lichaamsgrootte, zodat kleuren niet wisselen als kinderen elkaar kruisen.
// - Kalibratie zonder gedoe: handposities worden gemeten ten opzichte van het eigen lichaam
//   (schoudermidden, geschaald met schouderbreedte/romplengte). Klein of groot kind, dichtbij of ver weg:
//   een halve armbeweging bereikt de rand van het scherm, en niemand hoeft te lopen.
// - Met twee spelers krijgt ieder de eigen helft (met overlap in het midden), volgens waar ze staan.
// - One Euro-filter tegen trillen zonder merkbare vertraging; bij kort kwijtraken blijft de hand even staan.

// indices in de compacte array (zie KEEP in pose-worker.js)
const NOSE = 0, LSH = 1, RSH = 2, LEL = 3, REL = 4, LWR = 5, RWR = 6, LPI = 7, RPI = 8, LIN = 9, RIN = 10, LHI = 11, RHI = 12;
export const BONES = [[LSH, RSH], [LSH, LEL], [LEL, LWR], [RSH, REL], [REL, RWR], [LSH, LHI], [RSH, RHI], [LHI, RHI], [LWR, LIN], [RWR, RIN], [LWR, LPI], [RWR, RPI]];

class OneEuro {
  constructor(minCutoff, beta, dCutoff = 1) { this.minCutoff = minCutoff; this.beta = beta; this.dCutoff = dCutoff; this.reset(); }
  reset() { this.x = null; this.dx = 0; this.t = 0; }
  static a(cutoff, dt) { const r = 2 * Math.PI * cutoff * dt; return r / (r + 1); }
  filter(x, t) {
    if (this.x === null) { this.x = x; this.t = t; return x; }
    const dt = Math.max(1e-3, t - this.t);
    this.t = t;
    const dx = (x - this.x) / dt;
    this.dx += OneEuro.a(this.dCutoff, dt) * (dx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuro.a(cutoff, dt) * (x - this.x);
    return this.x;
  }
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function newHand() {
  return {
    fu: new OneEuro(1.1, 4), fv: new OneEuro(1.1, 4),
    u: 0.5, v: 0.5, x: NaN, y: NaN, px: NaN, py: NaN, a: 0, seenAt: -1e9, vis: 0, raw: null,
  };
}

export class Tracker {
  constructor(W, H) {
    this.W = W; this.H = H;
    this.mirror = true;
    this.sensitivity = 1;
    this.tracks = [];
    this.nextId = 1;
    this.onJoin = null;
    this.lastFrame = null;
    this.lastFrameAt = 0;
  }

  reset() { this.tracks = []; }

  parse(arr, aspect) {
    const P = i => ({ x: (this.mirror ? 1 - arr[i * 3] : arr[i * 3]) * aspect, y: arr[i * 3 + 1], v: arr[i * 3 + 2] });
    const pts = [];
    for (let i = 0; i < arr.length / 3; i++) pts.push(P(i));
    const ls = pts[LSH], rs = pts[RSH];
    if (Math.min(ls.v, rs.v) < 0.35) return null;   // zonder schouders geen ankerpunt
    const c = mid(ls, rs);
    const sw = dist(ls, rs);
    const lh = pts[LHI], rh = pts[RHI];
    const torso = Math.min(lh.v, rh.v) > 0.4 ? dist(c, mid(lh, rh)) : 0;
    const S = Math.max(sw, torso * 0.72, 0.02);
    const hand = (wr, el, sh, idx, pin) => {
      const W = pts[wr], E = pts[el], Sh = pts[sh], I = pts[idx], Pn = pts[pin];
      if (W.v >= 0.3) {
        let p = { x: W.x, y: W.y };
        if (I.v > 0.3 && Pn.v > 0.3) { const m = mid(I, Pn); p = { x: W.x + (m.x - W.x) * 0.4, y: W.y + (m.y - W.y) * 0.4 }; }
        return { p, vis: W.v };
      }
      if (E.v >= 0.5 && Sh.v >= 0.5) {
        // pols niet zichtbaar (buiten beeld of achter iets): schat hem vanuit de elleboog
        return { p: { x: E.x + (E.x - Sh.x) * 0.9, y: E.y + (E.y - Sh.y) * 0.9 }, vis: 0.4 * E.v };
      }
      return null;
    };
    return {
      c, S, aspect, pts,
      hands: { L: hand(LWR, LEL, LSH, LIN, LPI), R: hand(RWR, REL, RSH, RIN, RPI) },
    };
  }

  // frame: { w, h, people: [[x,y,vis,...], ...] }
  ingest(frame, now = performance.now()) {
    this.lastFrame = frame;
    this.lastFrameAt = now;
    const aspect = (frame.w || 4) / (frame.h || 3);
    const dets = (frame.people || []).map(a => this.parse(a, aspect)).filter(Boolean);
    const tracks = this.tracks;

    // kosten: afstand tot voorspelde positie (in lichaamsmaten) + verschil in grootte
    const cost = (tr, d) => {
      const dt = Math.min(0.3, (now - tr.seen) / 1000);
      const px = tr.c.x + tr.vx * dt, py = tr.c.y + tr.vy * dt;
      return Math.hypot(d.c.x - px, d.c.y - py) / tr.S + 1.2 * Math.abs(Math.log(d.S / tr.S));
    };
    const gate = tr => (tr.state === 'lost' ? 2.6 : tr.state === 'new' ? 1.5 : 2.2);

    // beste toewijzing (hooguit 2 detecties, dus gewoon alles proberen)
    let best = { total: Infinity, pairs: [] };
    const tryAssign = (di, used, pairs, total) => {
      if (di === dets.length) { if (total < best.total) best = { total, pairs: pairs.slice() }; return; }
      // detectie niet koppelen kost een vaste boete
      tryAssign(di + 1, used, pairs, total + 2.6);
      tracks.forEach((tr, ti) => {
        if (used.has(ti)) return;
        const c = cost(tr, dets[di]);
        if (c > gate(tr)) return;
        used.add(ti); pairs.push([ti, di]);
        tryAssign(di + 1, used, pairs, total + c);
        pairs.pop(); used.delete(ti);
      });
    };
    tryAssign(0, new Set(), [], 0);

    const matchedDets = new Set();
    for (const [ti, di] of best.pairs) { this._update(tracks[ti], dets[di], now); matchedDets.add(di); }

    // nieuwe kandidaten
    dets.forEach((d, di) => {
      if (matchedDets.has(di)) return;
      if (tracks.filter(t => t.state !== 'lost').length >= 3) return;
      const tr = { id: this.nextId++, slot: -1, state: 'new', hits: 0, firstSeen: now, seen: now, c: { ...d.c }, vx: 0, vy: 0, S: d.S, bx: 0.5, hands: { L: newHand(), R: newHand() }, region: null, det: null, joinAt: 0 };
      tracks.push(tr);
      this._update(tr, d, now);
    });
  }

  _update(tr, d, now) {
    const dt = Math.max(0.001, (now - tr.seen) / 1000);
    if (tr.hits > 0) {
      const k = Math.min(1, dt * 8);
      tr.vx += ((d.c.x - tr.c.x) / dt - tr.vx) * k * 0.5;
      tr.vy += ((d.c.y - tr.c.y) / dt - tr.vy) * k * 0.5;
      tr.S += (d.S - tr.S) * (1 - Math.exp(-dt / 0.7));
    }
    tr.c = { ...d.c };
    tr.hits++;
    tr.seen = now;
    tr.det = d;
    tr.bx += (d.c.x / d.aspect - tr.bx) * Math.min(1, dt * 3);
    if (tr.state === 'lost') tr.state = 'active';
    if (tr.state === 'new' && tr.hits >= 3) {
      const used = new Set(this.tracks.filter(t => t.slot >= 0).map(t => t.slot));
      let slot = [0, 1].find(s => !used.has(s));
      if (slot === undefined) {
        // alle kleuren bezet door spelers die net weg zijn: neem die van wie het langst weg is
        const lost = this.tracks.filter(t => t.state === 'lost').sort((a, b) => a.seen - b.seen)[0];
        if (!lost) return;
        slot = lost.slot;
        this.tracks.splice(this.tracks.indexOf(lost), 1);
      }
      tr.slot = slot; tr.state = 'active'; tr.joinAt = now;
      if (this.onJoin) this.onJoin(slot, tr);
    }

    // handen relatief aan het lichaam -> genormaliseerde positie (u, v) in het eigen speelvak
    const s = this.sensitivity;
    const R = 1.5 / s;
    const top = -0.45 - 1.25 / s, bot = -0.45 + 1.15 / s;
    const t = now / 1000;
    for (const side of ['L', 'R']) {
      const h = tr.hands[side], src = d.hands[side];
      if (!src) continue;
      const rx = (src.p.x - d.c.x) / tr.S, ry = (src.p.y - d.c.y) / tr.S;
      const u = (rx + R) / (2 * R), v = (ry - top) / (bot - top);
      if (now - h.seenAt > 700) { h.fu.reset(); h.fv.reset(); }
      h.u = h.fu.filter(u, t);
      h.v = h.fv.filter(v, t);
      h.seenAt = now;
      h.vis = src.vis;
      h.raw = src.p;
    }
  }

  // elke animatieframe
  update(dt, now = performance.now()) {
    const W = this.W, H = this.H;
    // opruimen
    for (let i = this.tracks.length - 1; i >= 0; i--) {
      const tr = this.tracks[i];
      const gone = now - tr.seen;
      if (tr.state === 'new' && gone > 600) this.tracks.splice(i, 1);
      else if (tr.state === 'active' && gone > 1500) tr.state = 'lost';
      else if (tr.state === 'lost' && gone > 6000) this.tracks.splice(i, 1);
    }

    // speelvakken: één speler = heel scherm, twee spelers = ieder een kant met overlap in het midden
    const active = this.tracks.filter(t => t.state === 'active').sort((a, b) => a.bx - b.bx);
    active.forEach((tr, i) => {
      let x0, x1;
      if (active.length === 1) {
        const shift = clamp((tr.bx - 0.5) * 0.3, -0.12, 0.12) * W;
        x0 = -0.05 * W + shift; x1 = 1.05 * W + shift;
      } else if (i === 0) { x0 = -0.05 * W; x1 = 0.67 * W; } else { x0 = 0.33 * W; x1 = 1.05 * W; }
      if (!tr.region) tr.region = { x0, x1 };
      const k = 1 - Math.exp(-dt * 2.5);
      tr.region.x0 += (x0 - tr.region.x0) * k;
      tr.region.x1 += (x1 - tr.region.x1) * k;
    });

    const follow = 1 - Math.exp(-dt * 26);
    for (const tr of this.tracks) {
      if (tr.slot < 0 || !tr.region) continue;
      for (const side of ['L', 'R']) {
        const h = tr.hands[side];
        const since = now - h.seenAt;
        const tx = clamp(tr.region.x0 + h.u * (tr.region.x1 - tr.region.x0), 30, W - 30);
        const ty = clamp(-0.05 * H + h.v * 1.1 * H, 30, H - 30);
        h.px = h.x; h.py = h.y;
        if (isNaN(h.x)) { h.x = tx; h.y = ty; h.px = tx; h.py = ty; }
        else { h.x += (tx - h.x) * follow; h.y += (ty - h.y) * follow; }
        // zichtbaarheid: even vasthouden bij kort kwijtraken, daarna rustig vervagen
        let target = since < 450 ? 1 : since < 900 ? 1 - (since - 450) / 450 : 0;
        if (tr.state !== 'active') target = 0;
        if (h.v > 1.1) target *= 0.5;          // hand hangt omlaag (rust): gedimd onderaan
        if (h.vis < 0.45) target *= 0.8;       // geschat vanuit de elleboog
        h.a += (target - h.a) * (1 - Math.exp(-dt * (target > h.a ? 12 : 5)));
      }
    }
  }

  get hands() {
    const out = [];
    for (const tr of this.tracks) {
      if (tr.slot < 0) continue;
      for (const side of ['L', 'R']) {
        const h = tr.hands[side];
        if (h.a > 0.02 && !isNaN(h.x)) out.push({ id: tr.id + side, slot: tr.slot, x: h.x, y: h.y, px: h.px, py: h.py, a: h.a });
      }
    }
    return out;
  }

  get players() {
    return this.tracks.filter(t => t.state === 'active' && t.slot >= 0 && t.region);
  }
}
