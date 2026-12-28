// Bewegingsherkenning in een aparte thread, zodat het spel vloeiend blijft tekenen.
// Ontvangt camerabeelden (ImageBitmap), stuurt alleen de benodigde lichaamspunten terug.
import { FilesetResolver, PoseLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';

// Welke MediaPipe-punten we gebruiken (volgorde = volgorde in de compacte array):
// neus, schouders, ellebogen, polsen, pinken, wijsvingers, heupen
export const KEEP = [0, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 23, 24];

let landmarker = null;
let lastT = 0;

async function create(fileset, delegate, numPoses) {
  return PoseLandmarker.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath: new URL('../vendor/mediapipe/pose_landmarker_lite.task', import.meta.url).href,
      delegate,
    },
    runningMode: 'VIDEO',
    numPoses,
    minPoseDetectionConfidence: 0.45,
    minPosePresenceConfidence: 0.45,
    minTrackingConfidence: 0.45,
  });
}

const r3 = v => Math.round(v * 1000) / 1000;

self.onmessage = async e => {
  const m = e.data;
  if (m.type === 'init') {
    try {
      const base = new URL('../vendor/mediapipe', import.meta.url).href;
      const fileset = await FilesetResolver.forVisionTasks(base, true);
      let delegate = 'GPU';
      try {
        landmarker = await create(fileset, 'GPU', m.numPoses || 2);
      } catch (err) {
        delegate = 'CPU';
        landmarker = await create(fileset, 'CPU', m.numPoses || 2);
      }
      postMessage({ type: 'ready', delegate });
    } catch (err) {
      postMessage({ type: 'error', message: String(err && err.message || err) });
    }
    return;
  }
  if (m.type === 'frame') {
    const bmp = m.bitmap;
    if (!landmarker) { bmp.close(); postMessage({ type: 'pose', t: m.t, w: 1, h: 1, people: [], ms: 0 }); return; }
    const t0 = performance.now();
    const t = Math.max(m.t, lastT + 1);   // MediaPipe wil oplopende tijden
    lastT = t;
    const w = bmp.width, h = bmp.height;
    let people = [];
    try {
      const res = landmarker.detectForVideo(bmp, t);
      people = res.landmarks.map(lm => {
        const a = new Array(KEEP.length * 3);
        KEEP.forEach((k, i) => {
          const p = lm[k];
          a[i * 3] = r3(p.x); a[i * 3 + 1] = r3(p.y); a[i * 3 + 2] = r3(p.visibility ?? 1);
        });
        return a;
      });
    } catch (err) {
      postMessage({ type: 'warn', message: String(err && err.message || err) });
    }
    bmp.close();
    postMessage({ type: 'pose', t: m.t, w, h, people, ms: performance.now() - t0 });
  }
};
