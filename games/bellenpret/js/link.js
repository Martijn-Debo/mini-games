// Koppeling telefoon (camera) -> tv (spel).
//
// De telefoon herkent de bewegingen zelf en stuurt alleen lichaamspunten (geen beelden) via een
// WebRTC DataChannel rechtstreeks naar de tv, meestal binnen het eigen wifi-netwerk.
// Om elkaar te vinden gebruiken beide kanten de gratis openbare PeerJS-server als 'telefooncentrale':
// daar gaan alleen de verbindingsgegevens (SDP/ICE) doorheen, nooit beelden of bewegingen.
// We praten het PeerJS-protocol zelf (een simpele WebSocket), zodat er geen extra bibliotheek nodig is.

const BROKER = 'wss://0.peerjs.com:443/peerjs?key=peerjs';
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }];
const PREFIX = 'bellenpret-v1-';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const rnd = (n = 10) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => (b % 36).toString(36)).join('');

export function makeRoom() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), b => ALPHABET[b % ALPHABET.length]).join('');
}
export const normRoom = s => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
const tvId = room => PREFIX + room.toLowerCase() + '-tv';

// ---------- verbinding met de telefooncentrale, met automatisch herverbinden ----------
class Signal {
  constructor(id, onMessage, onState) {
    this.id = id; this.onMessage = onMessage; this.onState = onState;
    this.ws = null; this.open = false; this.closed = false; this.retry = 0;
    this._connect();
  }
  _connect() {
    if (this.closed) return;
    const ws = new WebSocket(`${BROKER}&id=${encodeURIComponent(this.id)}&token=${rnd()}&version=1.5.5`);
    this.ws = ws;
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.type === 'OPEN') { this.open = true; this.retry = 0; this.onState('open'); }
      else if (m.type === 'ID-TAKEN') { this.onState('taken'); }
      else if (m.type === 'ERROR') { this.onState('error', m.payload?.msg); }
      else this.onMessage(m);
    };
    ws.onclose = () => {
      clearInterval(this.hb);
      this.open = false;
      if (this.closed) return;
      this.onState('closed');
      this.retry = Math.min(this.retry + 1, 6);
      setTimeout(() => this._connect(), 600 * this.retry);
    };
    ws.onerror = () => {};
    clearInterval(this.hb);
    this.hb = setInterval(() => { if (ws.readyState === 1) ws.send('{"type":"HEARTBEAT"}'); }, 5000);
  }
  send(type, dst, payload) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ type, payload, dst }));
  }
  close() { this.closed = true; clearInterval(this.hb); try { this.ws?.close(); } catch {} }
}

// RTCPeerConnection met een wachtrij voor ICE-kandidaten die binnenkomen vóór de beschrijving
function makePc(onCandidate) {
  const pc = new RTCPeerConnection({ iceServers: ICE });
  const queue = [];
  pc.onicecandidate = e => { if (e.candidate) onCandidate(e.candidate.toJSON()); };
  pc.addCandidate = c => (pc.remoteDescription ? pc.addIceCandidate(c).catch(() => {}) : queue.push(c));
  pc.setRemote = async d => {
    await pc.setRemoteDescription(d);
    for (const c of queue.splice(0)) await pc.addIceCandidate(c).catch(() => {});
  };
  return pc;
}

// ---------- tv-kant: wacht op een telefoon ----------
export class TvLink {
  // onFrame(frame), onState(state, info): state = 'zoeken' | 'wachten' | 'verbonden' | 'bezet' | 'fout'
  constructor(room, { onFrame, onState }) {
    this.room = room; this.onFrame = onFrame; this.onState = onState || (() => {});
    this.pc = null; this.conn = null; this.connected = false; this.lastFrameAt = 0;
    this.phoneInfo = {};
    this.state = 'zoeken';
    this.signal = new Signal(tvId(room), m => this._msg(m), (s, info) => {
      if (s === 'open') this._set(this.connected ? 'verbonden' : 'wachten');
      else if (s === 'taken') { this._set('bezet'); }
      else if (s === 'closed' && !this.connected) this._set('zoeken');
      else if (s === 'error') this._set('fout', info);
    });
  }
  _set(s, info) { this.state = s; this.onState(s, info); }
  async _msg(m) {
    const p = m.payload || {};
    if (m.type === 'OFFER') {
      // nieuwe telefoon (of dezelfde opnieuw): oude verbinding vervangen
      this._closePc();
      const src = m.src, cid = p.connectionId;
      this.conn = cid;
      const pc = makePc(c => this.signal.send('CANDIDATE', src, { candidate: c, type: 'data', connectionId: cid }));
      this.pc = pc;
      pc.ondatachannel = e => {
        const ch = e.channel;
        ch.onopen = () => { this.connected = true; this._set('verbonden'); };
        ch.onclose = () => { if (this.pc === pc) { this.connected = false; this._set('wachten'); } };
        ch.onmessage = ev => {
          let f; try { f = JSON.parse(ev.data); } catch { return; }
          if (f.info) { this.phoneInfo = f.info; return; }
          this.lastFrameAt = performance.now();
          this.onFrame(f);
        };
      };
      pc.onconnectionstatechange = () => {
        if (this.pc === pc && (pc.connectionState === 'failed' || pc.connectionState === 'closed')) {
          this.connected = false; this._set('wachten');
        }
      };
      try {
        await pc.setRemote(p.sdp);
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        this.signal.send('ANSWER', src, { sdp: { type: ans.type, sdp: ans.sdp }, type: 'data', connectionId: cid });
      } catch (err) { this._set('fout', String(err.message || err)); }
    } else if (m.type === 'CANDIDATE') {
      if (this.pc && p.connectionId === this.conn) this.pc.addCandidate(p.candidate);
    }
  }
  _closePc() { try { this.pc?.close(); } catch {} this.pc = null; this.connected = false; }
  close() { this._closePc(); this.signal.close(); }
}

// ---------- telefoon-kant: zoekt de tv en stuurt bewegingen ----------
export class PhoneLink {
  // onState(state): 'zoeken' | 'verbinden' | 'verbonden' | 'geen-tv'
  constructor(room, { onState }) {
    this.room = room; this.onState = onState || (() => {});
    this.id = PREFIX + room.toLowerCase() + '-cam-' + rnd(6);
    this.pc = null; this.dc = null; this.cid = null; this.connected = false;
    this.state = 'zoeken';
    this.signal = new Signal(this.id, m => this._msg(m), s => {
      if (s === 'open' && !this.connected) this._call();
      if (s === 'closed' && !this.connected) this._set('zoeken');
    });
    this.watch = setInterval(() => {
      // geen verbinding? Blijf het rustig proberen (bv. als de tv later aangaat of herlaadt)
      if (!this.connected && this.signal.open && performance.now() - this.callAt > 7000) this._call();
    }, 1000);
    this.callAt = 0;
  }
  _set(s) { if (s !== this.state) { this.state = s; this.onState(s); } }
  async _call() {
    this.callAt = performance.now();
    this._closePc();
    this._set('verbinden');
    const cid = 'dc_' + rnd(10);
    this.cid = cid;
    const dst = tvId(this.room);
    const pc = makePc(c => this.signal.send('CANDIDATE', dst, { candidate: c, type: 'data', connectionId: cid }));
    this.pc = pc;
    const dc = pc.createDataChannel('pose', { ordered: false, maxRetransmits: 0 });
    this.dc = dc;
    dc.onopen = () => { this.connected = true; this._set('verbonden'); };
    dc.onclose = () => { if (this.dc === dc) { this.connected = false; this._set('verbinden'); this.callAt = 0; } };
    pc.onconnectionstatechange = () => {
      if (this.pc === pc && pc.connectionState === 'failed') { this.connected = false; this.callAt = 0; }
    };
    const off = await pc.createOffer();
    await pc.setLocalDescription(off);
    this.signal.send('OFFER', dst, {
      sdp: { type: off.type, sdp: off.sdp }, type: 'data', connectionId: cid, label: cid, reliable: false, serialization: 'json',
    });
  }
  async _msg(m) {
    const p = m.payload || {};
    if (p.connectionId && p.connectionId !== this.cid) return;
    if (m.type === 'ANSWER') { try { await this.pc.setRemote(p.sdp); } catch {} }
    else if (m.type === 'CANDIDATE') this.pc?.addCandidate(p.candidate);
    else if (m.type === 'EXPIRE' || m.type === 'LEAVE') { if (!this.connected) this._set('geen-tv'); }
  }
  send(obj) {
    const dc = this.dc;
    if (!dc || dc.readyState !== 'open' || dc.bufferedAmount > 32000) return false;
    dc.send(JSON.stringify(obj));
    return true;
  }
  _closePc() { try { this.pc?.close(); } catch {} this.pc = null; this.dc = null; this.connected = false; }
  close() { clearInterval(this.watch); this._closePc(); this.signal.close(); }
}
