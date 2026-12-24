// Several family books on one device (họ nội, họ ngoại…), each with its own people, settings
// and Google Drive link, so a family can be shared without the other (Books.kt in the Android
// app). Book 1 keeps the storage keys the app had before there were several: nothing moves
// for people who already use it.

import { SettingsStore } from "./settings.js";
import { now as clockNow } from "./model.js";

const REGISTRY_KEY = "giapha.books";

/** Where a book keeps its people, its settings and its Google Drive link. */
export function keysOf(id) {
  if (id === 1) return { data: "giapha.data", settings: "giapha.settings", sync: "giapha.sync" };
  const p = "giapha.b" + id + ".";
  return { data: p + "data", settings: p + "settings", sync: p + "sync" };
}

/** "abcde fghjk", "ABCDE-FGHJK" and "ABCDEFGHJK" are the same key (as on the server). */
export function sameKey(a, b) {
  const norm = function (k) { return String(k || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); };
  return norm(a) !== "" && norm(a) === norm(b);
}

function readJson(storage, key) {
  try {
    const v = JSON.parse(storage.getItem(key) || "null");
    return v && typeof v === "object" ? v : null;
  } catch (e) {
    return null;
  }
}

/**
 * Adds an empty book to `books`; it becomes the current one. It keeps the giỗ reminder choices
 * of the book in use, and gets `familyName` (typed when adding it; may be empty).
 */
export function addBook(books, storage, familyName) {
  const from = new SettingsStore(storage, keysOf(books.current).settings).value;
  const id = books.add();
  const settings = new SettingsStore(storage, keysOf(id).settings);
  settings.update({ gioReminders: from.gioReminders, gioDaysBefore: from.gioDaysBefore });
  const name = String(familyName || "").trim();
  if (name) settings.setFamilyName(name, clockNow());
  return id;
}

export class Books {
  constructor(storage) {
    this.storage = storage;
    const raw = readJson(storage, REGISTRY_KEY);
    const ids = raw && Array.isArray(raw.ids)
      ? raw.ids.filter(function (n, i, all) { return Number.isInteger(n) && n > 0 && all.indexOf(n) === i; })
      : [];
    /** Book numbers in the order they were added. */
    this.ids = ids.length ? ids : [1];
    this.current = raw && this.ids.indexOf(raw.current) >= 0 ? raw.current : this.ids[0];
    // Numbers are never used twice, so a removed book's leftovers can never come back.
    this.next = Math.max(raw && Number.isInteger(raw.next) ? raw.next : 2, Math.max.apply(null, this.ids) + 1);
  }

  get several() {
    return this.ids.length > 1;
  }

  save() {
    this.storage.setItem(REGISTRY_KEY, JSON.stringify({ current: this.current, ids: this.ids, next: this.next }));
  }

  /** A new, empty book; it becomes the current one. */
  add() {
    const id = this.next++;
    this.ids.push(id);
    this.current = id;
    this.save();
    return id;
  }

  select(id) {
    if (this.ids.indexOf(id) < 0) return false;
    this.current = id;
    this.save();
    return true;
  }

  /** Deletes a book from this device (not from Google Drive). The last one stays. */
  remove(id) {
    if (this.ids.indexOf(id) < 0 || this.ids.length <= 1) return false;
    const keys = keysOf(id);
    [keys.data, keys.settings, keys.sync].forEach(function (k) {
      try {
        this.storage.removeItem(k);
      } catch (e) {
        console.error(e);
      }
    }, this);
    this.ids = this.ids.filter(function (x) { return x !== id; });
    if (this.current === id) this.current = this.ids[0];
    this.save();
    return true;
  }

  /** What a list of books shows: {id, familyName, members, connected, role, url, current}. */
  summary(id) {
    const keys = keysOf(id);
    const settings = readJson(this.storage, keys.settings) || {};
    const data = readJson(this.storage, keys.data) || {};
    const sync = readJson(this.storage, keys.sync) || {};
    return {
      id: id,
      familyName: typeof settings.familyName === "string" ? settings.familyName : "",
      members: Array.isArray(data.members) ? data.members.length : 0,
      connected: sync.role != null && !!sync.url && !!sync.key,
      role: sync.role || null,
      url: sync.url || "",
      current: id === this.current,
    };
  }

  summaries() {
    return this.ids.map(function (id) { return this.summary(id); }, this);
  }

  /**
   * The book on this device already linked to the same family on Google Drive: same server,
   * and one of its keys or (once the server has answered) the same epoch. Null when none.
   */
  findLinked(url, key, epoch) {
    const u = String(url || "").trim();
    for (const id of this.ids) {
      const s = readJson(this.storage, keysOf(id).sync);
      if (!s || !s.url || s.role == null || String(s.url).trim() !== u) continue;
      if (sameKey(s.key, key) || sameKey(s.viewKey, key) || sameKey(s.editKey, key)) return id;
      if (epoch && s.epoch === epoch) return id;
    }
    return null;
  }
}

/** "Gia phả họ Nguyễn", or "Gia phả chưa đặt tên". */
export function bookTitle(familyName) {
  const name = String(familyName || "").trim();
  return name ? "Gia phả " + name : "Gia phả chưa đặt tên";
}
