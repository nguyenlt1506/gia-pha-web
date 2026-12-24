// Photos of people (Photos.kt): a small square JPEG for whoever has one, kept apart from the
// family in IndexedDB (localStorage is small and shared by every book) and held in memory while
// the app runs. Each photo is a record of its own for the sync: kind "photo", uid = the
// person's uid + "-anh", so a person has at most one.

/** Side of the square photo, in pixels, and its JPEG quality: about 30 KB a photo. */
export const PHOTO_SIZE = 320;
export const PHOTO_QUALITY = 0.72;

const DB_NAME = "giapha-anh";
const STORE = "photos";

export function photoUid(memberUid) {
  return memberUid + "-anh";
}

export function photoUrl(jpeg) {
  return "data:image/jpeg;base64," + jpeg;
}

/**
 * The square taken from a picture w × h, in its pixels: the middle of a wide picture, the
 * upper part of a tall one, where the face usually is.
 */
export function squareCrop(w, h) {
  const size = Math.min(w, h);
  return {
    x: Math.round((w - size) / 2),
    y: h > w ? Math.round((h - size) * 0.2) : 0,
    size: size,
  };
}

/**
 * A picture chosen by the user (a File) as a square JPEG in base64, without the "data:"
 * prefix. Big pictures are halved step by step first, which keeps them sharp on every browser.
 */
export function pictureToJpeg(file) {
  return new Promise(function (resolve, reject) {
    const fail = function () { reject(new Error("Không đọc được ảnh này. Hãy chọn ảnh JPEG hoặc PNG.")); };
    let url;
    try {
      url = URL.createObjectURL(file);
    } catch (e) {
      fail();
      return;
    }
    const img = new Image();
    img.onload = function () {
      try {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        if (!w || !h) throw new Error("empty");
        const c = squareCrop(w, h);
        const out = Math.min(PHOTO_SIZE, c.size);
        let src = img;
        let sx = c.x;
        let sy = c.y;
        let ss = c.size;
        while (ss > out * 2) {
          const half = Math.round(ss / 2);
          const step = document.createElement("canvas");
          step.width = half;
          step.height = half;
          step.getContext("2d").drawImage(src, sx, sy, ss, ss, 0, 0, half, half);
          src = step;
          sx = 0;
          sy = 0;
          ss = half;
        }
        const canvas = document.createElement("canvas");
        canvas.width = out;
        canvas.height = out;
        const g = canvas.getContext("2d");
        // A transparent picture gets a white background, as JPEG has none.
        g.fillStyle = "#ffffff";
        g.fillRect(0, 0, out, out);
        g.drawImage(src, sx, sy, ss, ss, 0, 0, out, out);
        const data = canvas.toDataURL("image/jpeg", PHOTO_QUALITY);
        const comma = data.indexOf(",");
        if (data.indexOf("data:image/jpeg") !== 0 || comma < 0) throw new Error("no jpeg");
        resolve(data.slice(comma + 1));
      } catch (e) {
        fail();
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      fail();
    };
    img.src = url;
  });
}

function defaultIdb() {
  try {
    return typeof indexedDB !== "undefined" ? indexedDB : null;
  } catch (e) {
    return null; // some browsers refuse it in private browsing
  }
}

function openDb(idb) {
  return new Promise(function (resolve, reject) {
    let req;
    try {
      req = idb.open(DB_NAME, 1);
    } catch (e) {
      reject(e);
      return;
    }
    req.onupgradeneeded = function () {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "key" });
    };
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { reject(req.error); };
    req.onblocked = function () { reject(new Error("blocked")); };
  });
}

function bookRange(book) {
  return IDBKeyRange.bound(book + "|", book + "|\uffff");
}

/**
 * The photos of one book. open() (started at once, see `ready`) reads them into memory; then
 * everything works at once and IndexedDB is written in the background, in order. Without
 * IndexedDB (old private browsing, tests) the photos only live in memory.
 */
export class PhotoStore {
  constructor(book, idb) {
    this.book = book;
    this.idb = idb === undefined ? defaultIdb() : idb;
    this.items = new Map(); // photo uid -> {uid, memberUid, jpeg, updatedAt}
    this.byMember = new Map(); // person uid -> photo uid
    this.listeners = [];
    this.db = null;
    this.saving = Promise.resolve();
    /** Set when writing to the browser failed (storage full): the photos stay until the page closes. */
    this.lastError = null;
    this.ready = this.load();
  }

  load() {
    if (!this.idb) return Promise.resolve();
    return openDb(this.idb).then((db) => {
      this.db = db;
      return new Promise((resolve) => {
        const tx = db.transaction(STORE, "readonly");
        const req = tx.objectStore(STORE).getAll(bookRange(this.book));
        req.onsuccess = () => {
          for (const r of req.result || []) {
            if (r && r.uid && r.memberUid && r.jpeg) this.remember(r);
          }
          resolve();
        };
        req.onerror = function () { resolve(); };
      });
    }).then(() => {
      if (this.items.size) this.changed();
    }, (e) => {
      console.warn("Ảnh:", e);
      this.db = null;
    });
  }

  remember(p) {
    const old = this.items.get(p.uid);
    if (old) this.byMember.delete(old.memberUid);
    const rec = { uid: p.uid, memberUid: p.memberUid, jpeg: p.jpeg, updatedAt: p.updatedAt || 0 };
    this.items.set(rec.uid, rec);
    this.byMember.set(rec.memberUid, rec.uid);
    return rec;
  }

  subscribe(listener) {
    this.listeners.push(listener);
    return () => {
      const i = this.listeners.indexOf(listener);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }

  changed() {
    for (const l of this.listeners.slice()) {
      try {
        l();
      } catch (e) {
        console.error(e);
      }
    }
  }

  get size() {
    return this.items.size;
  }

  get(uid) {
    return this.items.get(uid) || null;
  }

  /** The photo of the person with this uid, or null. */
  ofMember(memberUid) {
    const uid = this.byMember.get(memberUid);
    return uid ? this.items.get(uid) || null : null;
  }

  all() {
    return Array.from(this.items.values());
  }

  put(p) {
    const rec = this.remember(p);
    const key = this.book + "|" + rec.uid;
    this.write(function (store) {
      store.put({ key: key, uid: rec.uid, memberUid: rec.memberUid, jpeg: rec.jpeg, updatedAt: rec.updatedAt });
    });
    this.changed();
  }

  remove(uid) {
    const old = this.items.get(uid);
    if (!old) return;
    this.items.delete(uid);
    if (this.byMember.get(old.memberUid) === uid) this.byMember.delete(old.memberUid);
    const key = this.book + "|" + uid;
    this.write(function (store) { store.delete(key); });
    this.changed();
  }

  clear() {
    if (this.items.size === 0) return;
    this.items = new Map();
    this.byMember = new Map();
    const range = this.idb ? bookRange(this.book) : null;
    this.write(function (store) { store.delete(range); });
    this.changed();
  }

  /** Writes to IndexedDB after the writes before it. */
  write(op) {
    if (!this.db) return;
    const db = this.db;
    this.saving = this.saving.then(() => new Promise((resolve) => {
      let tx;
      try {
        tx = db.transaction(STORE, "readwrite");
        op(tx.objectStore(STORE));
      } catch (e) {
        this.lastError = e;
        resolve();
        return;
      }
      tx.oncomplete = function () { resolve(); };
      tx.onerror = tx.onabort = () => {
        this.lastError = tx.error || new Error("write failed");
        console.warn("Ảnh:", this.lastError);
        resolve();
      };
    }));
  }
}

/** Forgets the photos of a book removed from this device. */
export function deleteBookPhotos(book, idb) {
  const base = idb === undefined ? defaultIdb() : idb;
  if (!base) return Promise.resolve();
  return openDb(base).then(function (db) {
    return new Promise(function (resolve) {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(bookRange(book));
      tx.oncomplete = tx.onerror = tx.onabort = function () { resolve(); };
    });
  }).catch(function () {});
}
