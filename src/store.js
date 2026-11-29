// Data layer. One reactive in-memory state fed by either Firestore (when
// firebase-config.js is filled in) or a localStorage adapter (demo mode).
import { firebaseConfig } from './firebase-config.js';
import { seedData } from './seed.js';

export const COLLECTIONS = ['players', 'courses', 'events', 'rounds', 'scores', 'feed'];
const FIREBASE_VERSION = '10.14.1';
const PREFIX = 'fairway:';

export const state = { players: [], courses: [], events: [], rounds: [], scores: [], feed: [], ready: false, mode: 'demo', error: null };
export const clientId = Math.random().toString(36).slice(2, 10);
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const listeners = new Set();
export const onChange = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const emit = (coll) => listeners.forEach((fn) => fn(coll));

// ---------- per-device preferences ----------
const memory = {};
export const prefs = {
  get(key, fallback = null) {
    try { const v = localStorage.getItem(PREFIX + key); return v == null ? (memory[key] ?? fallback) : JSON.parse(v); }
    catch { return memory[key] ?? fallback; }
  },
  set(key, value) {
    memory[key] = value;
    try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* storage unavailable */ }
  },
};

function setPath(obj, path, value) {
  const keys = path.split('.');
  let o = obj;
  for (const k of keys.slice(0, -1)) o = o[k] = { ...(o[k] || {}) };
  o[keys.at(-1)] = value;
}

// ---------- demo adapter (localStorage + cross-tab sync) ----------
function localAdapter() {
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('fairway-sync') : null;
  const load = (coll) => Object.values(prefs.get('db:' + coll, {}));
  const refresh = (coll) => { state[coll] = load(coll); emit(coll); };
  const write = (coll, mutate) => {
    const map = prefs.get('db:' + coll, {});
    mutate(map);
    prefs.set('db:' + coll, map);
    refresh(coll);
    channel?.postMessage(coll);
  };
  if (channel) channel.onmessage = (e) => refresh(e.data);
  return {
    async start() {
      if (!prefs.get('seeded')) { await this.seed(); }
      COLLECTIONS.forEach(refresh);
    },
    async seed() {
      const data = seedData();
      for (const coll of COLLECTIONS) {
        prefs.set('db:' + coll, Object.fromEntries((data[coll] || []).map((d) => [d.id, d])));
      }
      prefs.set('seeded', true);
      COLLECTIONS.forEach((c) => { refresh(c); channel?.postMessage(c); });
    },
    async set(coll, id, data) { write(coll, (m) => { m[id] = { ...data, id }; }); },
    async update(coll, id, patch) {
      write(coll, (m) => {
        if (!m[id]) return;
        const next = { ...m[id] };
        for (const [k, v] of Object.entries(patch)) setPath(next, k, v);
        m[id] = next;
      });
    },
    async remove(coll, id) { write(coll, (m) => { delete m[id]; }); },
  };
}

// ---------- Firestore adapter ----------
async function firestoreAdapter() {
  const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;
  const [{ initializeApp }, fs, auth] = await Promise.all([
    import(`${base}/firebase-app.js`),
    import(`${base}/firebase-firestore.js`),
    import(`${base}/firebase-auth.js`),
  ]);
  const app = initializeApp(firebaseConfig);
  const db = fs.getFirestore(app);
  await auth.signInAnonymously(auth.getAuth(app));
  return {
    async start() {
      await Promise.all(COLLECTIONS.map((coll) => new Promise((resolve) => {
        const ref = coll === 'feed'
          ? fs.query(fs.collection(db, coll), fs.orderBy('ts', 'desc'), fs.limit(40))
          : fs.collection(db, coll);
        fs.onSnapshot(ref, (snap) => {
          state[coll] = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
          emit(coll);
          resolve();
        }, (err) => { state.error = err.message; emit(coll); resolve(); });
      })));
    },
    async seed() {
      const data = seedData();
      for (const coll of COLLECTIONS) {
        for (const d of data[coll] || []) await fs.setDoc(fs.doc(db, coll, d.id), d);
      }
    },
    set: (coll, id, data) => fs.setDoc(fs.doc(db, coll, id), { ...data, id }),
    update: (coll, id, patch) => fs.updateDoc(fs.doc(db, coll, id), patch),
    remove: (coll, id) => fs.deleteDoc(fs.doc(db, coll, id)),
  };
}

let adapter = null;
export async function initStore() {
  if (firebaseConfig.apiKey) {
    try { adapter = await firestoreAdapter(); state.mode = 'cloud'; }
    catch (err) { state.error = `Could not reach Firestore (${err.message}). Running in demo mode.`; }
  }
  if (!adapter) adapter = localAdapter();
  await adapter.start();
  state.ready = true;
  emit('ready');
}

const guard = (p) => p.catch((err) => { state.error = err.message; emit('error'); });
export const db = {
  set: (coll, id, data) => guard(adapter.set(coll, id, data)),
  /** patch keys may be dotted paths, e.g. { 'scores.cardId': [...] } */
  update: (coll, id, patch) => guard(adapter.update(coll, id, patch)),
  remove: (coll, id) => guard(adapter.remove(coll, id)),
  seed: () => guard(adapter.seed()),
};

export const byId = (coll, id) => state[coll].find((d) => d.id === id) || null;
