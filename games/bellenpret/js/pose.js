// Camera openen en beelden aan de herkennings-worker voeren. Gebruikt door de tv (directe camera)
// en door de telefoon (mobiele camera). Er gaat steeds één beeld tegelijk naar de worker, zodat er
// geen wachtrij ontstaat en de vertraging minimaal blijft.

export class PoseCamera {
  constructor({ onPose, onStatus } = {}) {
    this.onPose = onPose || (() => {});
    this.onStatus = onStatus || (() => {});
    this.video = document.createElement('video');
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.setAttribute('playsinline', '');
    this.stream = null;
    this.worker = null;
    this.ready = false;
    this.busy = false;
    this.running = false;
    this.fps = 0;
    this.ms = 0;
    this.delegate = '';
    this._frames = 0;
    this._fpsT = performance.now();
    this._initPromise = null;
  }

  static async cameras() {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const list = await navigator.mediaDevices.enumerateDevices();
    return list.filter(d => d.kind === 'videoinput');
  }

  _initWorker() {
    if (this._initPromise) return this._initPromise;
    this._initPromise = new Promise((resolve, reject) => {
      this.onStatus('laden');
      const w = new Worker(new URL('./pose-worker.js', import.meta.url), { type: 'module' });
      this.worker = w;
      w.onmessage = e => {
        const m = e.data;
        if (m.type === 'ready') {
          this.ready = true; this.delegate = m.delegate;
          resolve();
          this.onStatus('klaar');
          this._pump();
        } else if (m.type === 'error') {
          this.onStatus('fout', m.message);
          reject(new Error(m.message));
        } else if (m.type === 'pose') {
          this.busy = false;
          this.ms = this.ms * 0.9 + m.ms * 0.1;
          this._frames++;
          const now = performance.now();
          if (now - this._fpsT > 1000) { this.fps = this._frames * 1000 / (now - this._fpsT); this._frames = 0; this._fpsT = now; }
          if (this.running) this.onPose({ w: m.w, h: m.h, people: m.people, ms: m.ms, t: m.t });
          this._pump();
        } else if (m.type === 'warn') {
          console.warn('pose:', m.message);
        }
      };
      w.onerror = e => { this.onStatus('fout', e.message || 'worker'); reject(e); };
      w.postMessage({ type: 'init', numPoses: 2 });
    });
    return this._initPromise;
  }

  // opts: { deviceId } of { facingMode: 'user' | 'environment' }
  async start(opts = {}) {
    this.stop();
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Deze browser geeft geen toegang tot de camera (https nodig).');
    const video = {
      width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 30, max: 30 },
    };
    if (opts.deviceId) video.deviceId = { exact: opts.deviceId };
    else video.facingMode = opts.facingMode || 'user';
    this.onStatus('camera');
    this.stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
    this.video.srcObject = this.stream;
    await this.video.play().catch(() => {});
    this.running = true;
    this.busy = false;
    this._gen = (this._gen || 0) + 1;
    this._initWorker().catch(() => {});
    this._pump();
    return this.stream;
  }

  stop() {
    this.running = false;
    this.busy = false;
    this._gen = (this._gen || 0) + 1;
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  get deviceId() {
    return this.stream?.getVideoTracks()[0]?.getSettings().deviceId || '';
  }

  _pump() {
    if (!this.running || !this.ready || this.busy) return;
    const v = this.video;
    if (v.readyState < 2 || !v.videoWidth) { setTimeout(() => this._pump(), 50); return; }
    this.busy = true;
    const gen = this._gen;
    const go = () => {
      if (gen !== this._gen) return;
      if (!this.running) { this.busy = false; return; }
      createImageBitmap(v).then(bmp => {
        this.worker.postMessage({ type: 'frame', bitmap: bmp, t: performance.now() }, [bmp]);
      }).catch(() => { this.busy = false; setTimeout(() => this._pump(), 100); });
    };
    // wacht op een nieuw camerabeeld als de browser dat kan melden
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(go);
    else requestAnimationFrame(go);
  }
}
