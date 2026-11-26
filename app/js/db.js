/* ==========================================================================
   db.js
   Local persistence layer. Everything here runs entirely on-device
   (IndexedDB + Cache Storage) so the experience matches IT-007's principle:

        ONLINE PARA ACTUALIZAR · OFFLINE PARA EXPERIMENTAR · ONLINE PARA SINCRONIZAR

   There is no real Firebase project behind this build (see README for why),
   so "sync" is implemented honestly as a local queue that would flush to a
   real backend if one existed — the shape of the code is what would change,
   not the architecture.
   ========================================================================== */

const DB_NAME = 'gba-db';
const DB_VERSION = 1;

const STORES = {
  downloads: 'downloads',   // sceneId -> { status, progress, downloadedAt }
  progress: 'progress',     // sceneId -> { hotspotsFound: [], quizAnswers: {}, completedAt }
  events: 'events',         // autoincrement -> telemetry event
  syncQueue: 'syncQueue'    // autoincrement -> pending "sync" record
};

// Download / station states — names match the vocabulary used in IT-007.
const DownloadState = {
  NOT_DOWNLOADED: 'NOT_DOWNLOADED',
  DOWNLOADING: 'DOWNLOADING',
  READY: 'READY',
  FAILED: 'FAILED'
};

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.downloads)) {
        db.createObjectStore(STORES.downloads, { keyPath: 'sceneId' });
      }
      if (!db.objectStoreNames.contains(STORES.progress)) {
        db.createObjectStore(STORES.progress, { keyPath: 'sceneId' });
      }
      if (!db.objectStoreNames.contains(STORES.events)) {
        const s = db.createObjectStore(STORES.events, { keyPath: 'id', autoIncrement: true });
        s.createIndex('byType', 'type');
        s.createIndex('byTime', 'ts');
      }
      if (!db.objectStoreNames.contains(STORES.syncQueue)) {
        db.createObjectStore(STORES.syncQueue, { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let dbPromise = null;
function getDB() {
  if (!dbPromise) dbPromise = openDB();
  return dbPromise;
}

function tx(storeName, mode = 'readonly') {
  return getDB().then(db => db.transaction(storeName, mode).objectStore(storeName));
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const GBA_DB = {
  DownloadState,

  async getDownload(sceneId) {
    const store = await tx(STORES.downloads);
    const res = await reqToPromise(store.get(sceneId));
    return res || { sceneId, status: DownloadState.NOT_DOWNLOADED, progress: 0 };
  },

  async getAllDownloads() {
    const store = await tx(STORES.downloads);
    return reqToPromise(store.getAll());
  },

  async setDownload(sceneId, patch) {
    const store = await tx(STORES.downloads, 'readwrite');
    const current = (await reqToPromise(store.get(sceneId))) || { sceneId, status: DownloadState.NOT_DOWNLOADED, progress: 0 };
    const next = { ...current, ...patch, sceneId };
    await reqToPromise(store.put(next));
    return next;
  },

  async getProgress(sceneId) {
    const store = await tx(STORES.progress);
    const res = await reqToPromise(store.get(sceneId));
    return res || { sceneId, hotspotsFound: [], quizAnswers: {}, completedAt: null, startedAt: null };
  },

  async getAllProgress() {
    const store = await tx(STORES.progress);
    return reqToPromise(store.getAll());
  },

  async setProgress(sceneId, patch) {
    const store = await tx(STORES.progress, 'readwrite');
    const current = (await reqToPromise(store.get(sceneId))) || { sceneId, hotspotsFound: [], quizAnswers: {}, completedAt: null, startedAt: null };
    const next = { ...current, ...patch, sceneId };
    await reqToPromise(store.put(next));
    return next;
  },

  async logEvent(type, payload = {}) {
    const store = await tx(STORES.events, 'readwrite');
    const event = { type, payload, ts: Date.now() };
    await reqToPromise(store.add(event));
    // Mirror into the local sync queue — this is where a real deployment
    // would push to Firebase / Cloud Functions per IT-006 & IT-009.
    const q = await tx(STORES.syncQueue, 'readwrite');
    await reqToPromise(q.add({ event, synced: false, queuedAt: Date.now() }));
    return event;
  },

  async getAllEvents() {
    const store = await tx(STORES.events);
    return reqToPromise(store.getAll());
  },

  async getPendingSyncCount() {
    const store = await tx(STORES.syncQueue);
    const all = await reqToPromise(store.getAll());
    return all.filter(r => !r.synced).length;
  },

  // Simulated sync: in this build there is no real backend, so we simply
  // mark queued records as synced when the browser reports it is online.
  // A real implementation would POST these to Cloud Functions here.
  async trySync() {
    if (!navigator.onLine) return { synced: 0, pending: await this.getPendingSyncCount() };
    const db = await getDB();
    const txn = db.transaction(STORES.syncQueue, 'readwrite');
    const store = txn.objectStore(STORES.syncQueue);
    const all = await reqToPromise(store.getAll());
    let synced = 0;
    for (const rec of all) {
      if (!rec.synced) {
        rec.synced = true;
        store.put(rec);
        synced++;
      }
    }
    return { synced, pending: 0 };
  }
};

window.GBA_DB = GBA_DB;
