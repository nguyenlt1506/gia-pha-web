// Small preferences and the Google Drive link of this device (SettingsStore.kt, SyncStore.kt).

export const DAYS_BEFORE_CHOICES = [1, 3, 7];
export const DEFAULT_DAYS_BEFORE = 3;

class JsonStore {
  constructor(storage, key, defaults) {
    this.storage = storage;
    this.key = key;
    this.defaults = defaults;
    this.listeners = [];
    let raw = null;
    try {
      raw = JSON.parse(storage.getItem(key) || "null");
    } catch (e) {
      raw = null;
    }
    this.value = Object.assign({}, defaults, raw && typeof raw === "object" ? raw : {});
  }

  subscribe(listener) {
    this.listeners.push(listener);
    return () => {
      const i = this.listeners.indexOf(listener);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }

  update(change) {
    const next = Object.assign({}, this.value, change);
    let same = true;
    for (const k of Object.keys(next)) {
      if (JSON.stringify(next[k]) !== JSON.stringify(this.value[k])) same = false;
    }
    if (same) return;
    this.value = next;
    try {
      this.storage.setItem(this.key, JSON.stringify(next));
    } catch (e) {
      console.error(e);
    }
    for (const l of this.listeners.slice()) l(next);
  }

  reset() {
    this.value = Object.assign({}, this.defaults);
    try {
      this.storage.removeItem(this.key);
    } catch (e) {
      console.error(e);
    }
    for (const l of this.listeners.slice()) l(this.value);
  }
}

/** Family name, tree and reminder preferences. */
export class SettingsStore extends JsonStore {
  constructor(storage, key) {
    super(storage, key || "giapha.settings", {
      /** Free text shown in the title, e.g. "họ Nguyễn – chi Giáp". */
      familyName: "",
      /** When the family name last changed, here or on another device (for the sync). */
      familyNameAt: 0,
      /** The tree shows only sons and their lines (the traditional "dòng nội" view). */
      hideDaughters: false,
      /** The tree shows daughters but not their children (cháu ngoại). */
      hideDaughtersChildren: false,
      /** Reminders of the coming death anniversaries and events when the app is opened. */
      gioReminders: false,
      gioDaysBefore: DEFAULT_DAYS_BEFORE,
      /** Keys of the reminders already shown (see dueReminders). */
      gioSent: [],
    });
  }

  get familyName() {
    return this.value.familyName || "";
  }

  setFamilyName(name, updatedAt) {
    this.update({ familyName: name, familyNameAt: updatedAt });
  }
}

/**
 * The link between this device and the family kept on Google Drive:
 * {url, key, role: null | "view" | "edit", epoch, version, server, kindsLevel, photosFull,
 * lastSyncAt, lastError, viewKey, editKey}. `server` is the version of the server's Code.gs (0
 * until it answers). `kindsLevel` is which kinds of records this device read at its last sync
 * (KINDS_LEVEL in sync.js; 0 for a device that synced with version 1.3 or older, which passed
 * over events and photos). `photosFull`: the server had no room left for the last photos sent.
 */
export class SyncStore extends JsonStore {
  constructor(storage, key) {
    super(storage, key || "giapha.sync", {
      url: "",
      key: "",
      role: null,
      epoch: null,
      version: 0,
      server: 0,
      kindsLevel: 0,
      photosFull: false,
      lastSyncAt: 0,
      lastError: null,
      viewKey: null,
      editKey: null,
    });
  }

  get state() {
    return this.value;
  }

  clear() {
    this.reset();
  }
}

export function isConnected(s) {
  return s.role != null && !!s.url && !!s.key;
}

/** Changes can be made here: not connected, or connected with the edit key. */
export function canEdit(s) {
  return s.role !== "view";
}
