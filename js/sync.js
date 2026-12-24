// Keeps this device and the family on Google Drive in step (server: server/Code.gs), the same
// way as the Android app (SyncEngine.kt, SyncRecords.kt, SyncTransport.kt, Invite.kt).
//
// Changes made here wait in the outbox; a sync sends them, then applies whatever other devices
// sent since this device's last version. Each person, couple, event, photo and the family name
// is a separate record, and for each record the latest change wins. Events and photos go up
// only to a server that knows them (version 3 on): until its Code.gs is updated they wait in
// the outbox.

import { dateToJson, dateFromJson } from "./backup.js";
import { newMember, newMarriage, newEvent, now as clockNow, MEMBER, MARRIAGE, META, EVENT, PHOTO, EVENTS_SERVER_VERSION, FAMILY_UID } from "./model.js";
import { PhotoStore } from "./photos.js";
import { isConnected } from "./settings.js";

const APP = "giapha-sync";
const MAX_ROUNDS = 5;
/** Photos sent in one request at most (in base64 characters); the rest go in the next round. */
const PHOTO_CHARS_PER_ROUND = 1500000;
/** Kinds that servers before version 3 drop. */
const NEW_KINDS = [EVENT, PHOTO];
/**
 * Kinds of records this version reads: 1 people, couples and the family name; 2 also events and
 * photos (1.4). A device last synced by an older version passed over the records it did not
 * know, so it reads everything once more (SyncState.kindsLevel).
 */
export const KINDS_LEVEL = 2;
const TEMPORARY = ["network", "busy", "server_error", "http"];

/** A sync problem, with a message for the user. */
export class SyncError extends Error {
  constructor(message, code) {
    super(message);
    this.name = "SyncError";
    this.code = code || "error";
  }

  /** Likely to go away by itself (no network, server busy): worth trying again later. */
  get temporary() {
    return TEMPORARY.indexOf(this.code) >= 0;
  }
}

// ------------------------------------------------------------------------------------------
// Transport
// ------------------------------------------------------------------------------------------

const MAX_REPLY_CHARS = 50 * 1024 * 1024;

/**
 * Posts `request` to the Apps Script web app at `url` and returns its JSON reply. The body
 * is sent as text/plain, so the browser sends it straight away without asking first (Apps
 * Script cannot answer that question); Google answers with a redirect to
 * script.googleusercontent.com, which the browser follows and which allows any web page to
 * read the reply.
 */
export async function httpPost(url, request, timeoutMs) {
  let target;
  try {
    target = new URL(String(url).trim());
  } catch (e) {
    throw new SyncError("Địa chỉ máy chủ không đúng dạng (phải bắt đầu bằng https://).", "bad_url");
  }
  if (target.protocol !== "https:" && target.protocol !== "http:") {
    throw new SyncError("Địa chỉ máy chủ không đúng dạng (phải bắt đầu bằng https://).", "bad_url");
  }
  let response;
  try {
    response = await withTimeout(fetch(target.href, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(request),
      redirect: "follow",
      credentials: "omit",
      cache: "no-store",
    }), timeoutMs || 60000);
  } catch (e) {
    if (e instanceof SyncError) throw e;
    throw new SyncError(
      "Không kết nối được tới máy chủ. Hãy kiểm tra mạng Internet và địa chỉ máy chủ (kết thúc bằng /exec) rồi thử lại.",
      "network"
    );
  }
  let text;
  try {
    text = await withTimeout(response.text(), timeoutMs || 60000);
  } catch (e) {
    if (e instanceof SyncError) throw e;
    throw new SyncError("Không kết nối được tới máy chủ. Hãy kiểm tra mạng Internet rồi thử lại.", "network");
  }
  if (text.length > MAX_REPLY_CHARS) throw new SyncError("Máy chủ trả về quá nhiều dữ liệu.", "not_server");
  return reply(response.status, text, response.url || target.href);
}

function withTimeout(promise, ms) {
  return new Promise(function (resolve, reject) {
    const timer = setTimeout(function () {
      reject(new SyncError("Máy chủ không trả lời. Hãy kiểm tra mạng Internet rồi thử lại.", "network"));
    }, ms);
    promise.then(
      function (v) { clearTimeout(timer); resolve(v); },
      function (e) { clearTimeout(timer); reject(e); }
    );
  });
}

function reply(code, text, from) {
  const trimmed = text.replace(/^\s+/, "");
  if (trimmed.charAt(0) === "{") {
    try {
      return JSON.parse(trimmed);
    } catch (e) {
      throw new SyncError("Máy chủ trả về dữ liệu không đọc được.", "not_server");
    }
  }
  if (from.indexOf("accounts.google") >= 0 || trimmed.indexOf("accounts.google.com") >= 0 || trimmed.indexOf("ServiceLogin") >= 0) {
    throw new SyncError(
      "Máy chủ đòi đăng nhập Google. Khi triển khai Apps Script, mục “Người có quyền truy cập” phải chọn “Bất kỳ ai”.",
      "login"
    );
  }
  if (code === 404) {
    throw new SyncError("Không thấy máy chủ ở địa chỉ này. Hãy kiểm tra lại địa chỉ (kết thúc bằng /exec).", "not_found");
  }
  if (code >= 500) throw new SyncError("Máy chủ Google đang lỗi (" + code + "), sẽ thử lại sau.", "http");
  if (code >= 400) throw new SyncError("Máy chủ từ chối yêu cầu (" + code + "). Hãy kiểm tra lại địa chỉ.", "not_found");
  throw new SyncError("Địa chỉ này không phải máy chủ Gia Phả. Hãy kiểm tra lại địa chỉ (kết thúc bằng /exec).", "not_server");
}

// ------------------------------------------------------------------------------------------
// Records as they travel to and from the server: {uid, kind, updatedAt, deleted, data}.
// People refer to each other by uid, since local ids differ from device to device.
// ------------------------------------------------------------------------------------------

function record(uid, kind, updatedAt, data) {
  return { uid: uid, kind: kind, updatedAt: updatedAt, deleted: false, data: data };
}

function memberRecord(m, uidOf) {
  const data = {
    fullName: m.fullName,
    otherName: m.otherName,
    gender: m.gender === "FEMALE" ? "FEMALE" : "MALE",
  };
  if (m.generation != null) data.generation = m.generation;
  if (m.birthOrder != null) data.birthOrder = m.birthOrder;
  const birth = dateToJson(m.birth);
  if (birth) data.birth = birth;
  data.isDeceased = !!m.isDeceased;
  const death = dateToJson(m.death);
  if (death) data.death = death;
  if (m.fatherId != null && uidOf.has(m.fatherId)) data.fatherUid = uidOf.get(m.fatherId);
  if (m.motherId != null && uidOf.has(m.motherId)) data.motherUid = uidOf.get(m.motherId);
  data.birthPlace = m.birthPlace;
  data.address = m.address;
  data.burialPlace = m.burialPlace;
  data.occupation = m.occupation;
  data.phone = m.phone;
  data.notes = m.notes;
  data.createdAt = m.createdAt;
  return record(m.uid, MEMBER, m.updatedAt, data);
}

/** Null when one of the couple is unknown (nothing worth sending). */
function marriageRecord(m, uidOf) {
  const a = uidOf.get(m.partner1Id);
  const b = uidOf.get(m.partner2Id);
  if (a == null || b == null) return null;
  return record(m.uid, MARRIAGE, m.updatedAt, { partner1Uid: a, partner2Uid: b });
}

function eventRecord(e) {
  return record(e.uid, EVENT, e.updatedAt, {
    title: e.title,
    date: dateToJson(e.date),
    time: e.time,
    yearly: !!e.yearly,
    details: e.details,
    createdAt: e.createdAt,
  });
}

function familyNameRecord(name, updatedAt) {
  return record(FAMILY_UID, META, updatedAt, { familyName: name });
}

function deletionRecord(uid, kind, deletedAt) {
  return { uid: uid, kind: kind, updatedAt: deletedAt, deleted: true };
}

function str(o, key) {
  const v = o ? o[key] : null;
  return v == null ? "" : String(v);
}

function num(o, key, fallback) {
  const v = o ? o[key] : null;
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return isFinite(n) ? Math.trunc(n) : fallback;
}

function positive(o, key) {
  const n = num(o, key, null);
  return n != null && n > 0 ? n : null;
}

/** A person from the server; parents are linked separately, once everyone has arrived. */
function memberFrom(uid, updatedAt, d) {
  return newMember({
    uid: uid,
    fullName: str(d, "fullName") || "(Chưa có tên)",
    otherName: str(d, "otherName"),
    gender: str(d, "gender") === "FEMALE" ? "FEMALE" : "MALE",
    generation: positive(d, "generation"),
    birthOrder: positive(d, "birthOrder"),
    birth: dateFromJson(d.birth),
    isDeceased: d.isDeceased === true,
    death: dateFromJson(d.death),
    birthPlace: str(d, "birthPlace"),
    address: str(d, "address"),
    burialPlace: str(d, "burialPlace"),
    occupation: str(d, "occupation"),
    phone: str(d, "phone"),
    notes: str(d, "notes"),
    createdAt: num(d, "createdAt", updatedAt),
    updatedAt: updatedAt,
  });
}

function eventFrom(uid, updatedAt, d) {
  const time = str(d, "time");
  return newEvent({
    uid: uid,
    title: str(d, "title") || "(Chưa có tiêu đề)",
    date: dateFromJson(d.date),
    time: /^\d{2}:\d{2}$/.test(time) ? time : "",
    yearly: d.yearly === true,
    details: str(d, "details"),
    createdAt: num(d, "createdAt", updatedAt),
    updatedAt: updatedAt,
  });
}

/** Events and photos can go up: the server said it knows them. */
export function serverTakesNewKinds(state) {
  return (state.server || 0) >= EVENTS_SERVER_VERSION;
}

/**
 * Changes to events and photos waiting here only because the server is older than version 3
 * (it has answered at least once), so that the app can say its Code.gs needs updating.
 */
export function waitingForServer(state, db) {
  if (state.role !== "edit" || !state.lastSyncAt || serverTakesNewKinds(state)) return 0;
  return db.outboxEntries().filter(function (e) { return NEW_KINDS.indexOf(e.kind) >= 0; }).length;
}

// ------------------------------------------------------------------------------------------
// Engine
// ------------------------------------------------------------------------------------------

export class SyncEngine {
  /**
   * db: FamilyDb, store: SyncStore, settings: SettingsStore,
   * post(url, request): the transport (httpPost unless testing), photos: PhotoStore.
   */
  constructor(db, store, settings, post, photos) {
    this.db = db;
    this.store = store;
    this.settings = settings;
    this.post = post || httpPost;
    this.photos = photos || new PhotoStore("memory", null);
    this.lock = Promise.resolve();
    this.running = false;
    this.listeners = [];
  }

  /** Called with true while a sync is talking to the server, then false. */
  onRunning(listener) {
    this.listeners.push(listener);
  }

  setRunning(on) {
    this.running = on;
    for (const l of this.listeners.slice()) l(on);
  }

  get state() {
    return this.store.state;
  }

  /** One operation at a time, in the order asked. */
  exclusive(block) {
    const run = this.lock.then(block, block);
    this.lock = run.then(function () {}, function () {});
    return run;
  }

  /** Asks the server what it holds and what `key` allows: {role, members, familyName, epoch, version, server}. */
  async probe(url, key) {
    const r = await this.call(url, { action: "info", key: key });
    return {
      role: roleOf(r),
      members: num(r, "members", 0),
      familyName: str(r, "familyName"),
      epoch: str(r, "epoch"),
      version: num(r, "version", 0),
      server: num(r, "server", 0),
    };
  }

  /**
   * Connects this device. With `upload` (the server is empty and `key` is the edit key), the
   * family here goes up to Google Drive. Otherwise the family here is replaced by the one on
   * Google Drive, once it has arrived. Returns {sent, received}.
   */
  connect(url, key, upload) {
    url = String(url).trim();
    key = String(key).trim();
    return this.exclusive(() => this.busy(async () => {
      await this.photos.ready;
      if (upload) {
        const info = await this.probe(url, key);
        if (info.role !== "edit") throw new SyncError("Khóa xem chỉ để xem, không đưa dữ liệu lên được.", "read_only");
        this.db.transaction((db) => {
          db.clearOutbox();
          this.queueEverything(db);
        });
        this.store.update(Object.assign({}, this.store.defaults, {
          url: url, key: key, role: "edit", epoch: info.epoch, version: info.version, server: info.server,
        }));
        return this.rounds();
      }
      const r = await this.call(url, syncRequest(key, null, 0, []));
      const received = this.db.transaction((db) => this.replaceWith(db, r));
      this.store.update(Object.assign({}, this.store.defaults, { url: url, key: key, role: roleOf(r) }));
      this.remember(r);
      this.store.update({ lastSyncAt: Date.now(), lastError: null });
      return { sent: 0, received: received };
    }));
  }

  /** Sends what changed here and fetches what changed elsewhere. Null when not connected. */
  sync() {
    return this.exclusive(() => {
      if (!isConnected(this.store.state)) return null;
      return this.busy(() => this.rounds());
    });
  }

  /**
   * Stops syncing on this device. The family stays here (as a family of its own) unless
   * `deleteData`. The family on Google Drive is not touched.
   */
  disconnect(deleteData) {
    return this.exclusive(() => {
      this.db.transaction(function (db) {
        db.clearOutbox();
        if (deleteData) {
          db.deleteAllMarriages();
          db.deleteAllMembers();
          db.deleteAllEvents();
        }
      });
      if (deleteData) this.photos.clear();
      if (deleteData) this.settings.setFamilyName("", clockNow());
      this.store.clear();
    });
  }

  async busy(block) {
    this.setRunning(true);
    try {
      return await block();
    } catch (e) {
      if (e instanceof SyncError && isConnected(this.store.state)) this.store.update({ lastError: e.message });
      throw e;
    } finally {
      this.setRunning(false);
    }
  }

  async rounds() {
    // Photos are read from the browser's storage first; sending before would lose them.
    await this.photos.ready;
    let sent = 0;
    let received = 0;
    // More than one round when changes were made while sending, or after a reset.
    for (let i = 0; i < MAX_ROUNDS; i++) {
      const r = await this.round();
      sent += r.sent;
      received += r.received;
      if (!r.again) break;
    }
    this.store.update({ lastSyncAt: Date.now(), lastError: null });
    return { sent: sent, received: received };
  }

  async round() {
    const s = this.store.state;
    const canSend = s.role === "edit";
    const outgoing = canSend ? this.readOutbox() : { entries: [], changes: [] };
    // Everything from the start, once, after an update from a version that passed over events
    // and photos; the server merges as usual (only a different epoch makes it a reset).
    const since = (s.kindsLevel || 0) < KINDS_LEVEL ? 0 : s.version;

    let r;
    try {
      r = await this.call(s.url, syncRequest(s.key, s.epoch, since, outgoing.changes));
    } catch (e) {
      if (!(e instanceof SyncError) || e.code !== "read_only") throw e;
      // The key turned out to be a view key: from now on this device only reads.
      this.store.update({ role: "view" });
      this.db.transaction(function (db) { db.clearOutbox(); });
      return { sent: 0, received: 0, again: true };
    }
    const role = roleOf(r);
    const records = Array.isArray(r.records) ? r.records : [];

    if (r.reset === true) {
      // The data on Google Drive was replaced (restored from a backup): this device starts
      // again from it, and changes made against the old data are dropped. If it is simply
      // empty (its file was deleted), the family here is not thrown away: the edit key puts it
      // back, a view key waits for the manager to do so.
      if (records.length === 0 && (this.db.allMembers().length > 0 || this.db.allEvents().length > 0 || this.photos.size > 0)) {
        if (role !== "edit") {
          throw new SyncError(
            "Gia phả trên Google Drive đang trống. Dữ liệu trên máy này vẫn giữ nguyên; hãy báo người quản lý.",
            "empty"
          );
        }
        this.db.transaction((db) => {
          db.clearOutbox();
          this.queueEverything(db);
        });
        this.store.update({ role: role, epoch: str(r, "epoch"), version: num(r, "version", 0), server: num(r, "server", 0) });
        return { sent: 0, received: 0, again: true };
      }
      const got = this.db.transaction((db) => this.replaceWith(db, r));
      this.remember(r);
      return { sent: 0, received: got, again: false };
    }

    const received = this.db.transaction((db) => {
      for (const e of outgoing.entries) db.sent(e.uid, e.stamp);
      const n = this.apply(db, records, role);
      if (role !== "edit") db.clearOutbox();
      return n;
    });
    this.remember(r);
    if (outgoing.photos > 0) this.store.update({ photosFull: r.photosFull === true });
    // Changes made while this round was on its way, duplicates removed just now, photos left
    // for the next round, or events and photos held back until the server said it takes
    // them; never what a server cannot take.
    const again = role === "edit" && this.sendable() > 0;
    return { sent: outgoing.entries.length, received: received, again: again };
  }

  /** Outbox entries the server can take now. */
  sendable() {
    if (serverTakesNewKinds(this.store.state)) return this.db.outboxSize();
    return this.db.outboxEntries().filter(function (e) { return NEW_KINDS.indexOf(e.kind) < 0; }).length;
  }

  /** Keeps the server's position and version (and, for the edit key, the keys to pass on). */
  remember(r) {
    const role = roleOf(r);
    const edit = role === "edit";
    const s = this.store.state;
    this.store.update({
      role: role,
      epoch: str(r, "epoch"),
      version: num(r, "version", 0),
      server: num(r, "server", 0),
      kindsLevel: KINDS_LEVEL,
      viewKey: edit ? str(r, "viewKey") || s.viewKey : null,
      editKey: edit ? str(r, "editKey") || s.editKey : null,
    });
  }

  /**
   * The records waiting to go up, read in one go so that they agree with each other, and how
   * many photos are among them.
   */
  readOutbox() {
    const entries = this.db.outboxEntries();
    if (entries.length === 0) return { entries: entries, changes: [], photos: 0 };
    const uidOf = new Map();
    for (const m of this.db.allMembers()) uidOf.set(m.id, m.uid);
    const current = serverTakesNewKinds(this.store.state);
    const used = [];
    const changes = [];
    const gone = [];
    let photos = 0;
    let photoChars = 0;
    for (const e of entries) {
      let rec = null;
      // An older server would drop them: they wait for its update.
      if (NEW_KINDS.indexOf(e.kind) >= 0 && !current) continue;
      if (e.deleted) {
        rec = deletionRecord(e.uid, e.kind, e.stamp);
      } else if (e.kind === MEMBER) {
        const m = this.db.memberByUid(e.uid);
        rec = m ? memberRecord(m, uidOf) : null;
      } else if (e.kind === MARRIAGE) {
        const m = this.db.marriageByUid(e.uid);
        rec = m ? marriageRecord(m, uidOf) : null;
      } else if (e.kind === META) {
        rec = familyNameRecord(this.settings.familyName, this.settings.value.familyNameAt || 0);
      } else if (e.kind === EVENT) {
        const ev = this.db.event(e.uid);
        rec = ev ? eventRecord(ev) : null;
      } else if (e.kind === PHOTO) {
        const p = this.photos.get(e.uid);
        if (p) {
          // A request stays small enough for Google: the other photos follow in the next round.
          if (photoChars > 0 && photoChars + p.jpeg.length > PHOTO_CHARS_PER_ROUND) continue;
          photoChars += p.jpeg.length;
          rec = record(p.uid, PHOTO, p.updatedAt, { memberUid: p.memberUid, jpeg: p.jpeg });
        }
      }
      if (rec == null) {
        gone.push(e.uid); // gone in the meantime: nothing left to send
      } else {
        changes.push(rec);
        used.push(e);
        if (e.kind === PHOTO && !e.deleted) photos++;
      }
    }
    if (gone.length) this.db.transaction(function (db) { for (const uid of gone) db.forget(uid); });
    return { entries: used, changes: changes, photos: photos };
  }

  /** Puts everything on this device in the outbox (first upload, or refilling an emptied server). */
  queueEverything(db) {
    const stamp = clockNow();
    db.queueAllMembers(false, stamp);
    db.queueAllMarriages(false, stamp);
    db.queueAllEvents(false, stamp);
    for (const p of this.photos.all()) db.queue(p.uid, PHOTO, false, stamp);
    if (this.settings.familyName.trim() !== "") db.queue(FAMILY_UID, META, false, stamp);
  }

  /** Replaces the family on this device with the one in `r` (which holds all of it). */
  replaceWith(db, r) {
    db.deleteAllMarriages();
    db.deleteAllMembers();
    db.deleteAllEvents();
    this.photos.clear();
    db.clearOutbox();
    const records = Array.isArray(r.records) ? r.records : [];
    const received = this.apply(db, records, "view");
    const hasName = records.some(function (x) { return x && x.kind === META; });
    if (!hasName) this.settings.setFamilyName("", 0);
    return received;
  }

  /**
   * Writes records from the server into this device's tables. With the edit key, a change
   * still waiting here wins over an older one from the server. Returns how many records
   * changed something here.
   */
  apply(db, records, role) {
    const waiting = new Map();
    if (role === "edit") for (const e of db.outboxEntries()) waiting.set(e.uid, e);
    const people = [];
    const couples = [];
    const events = [];
    const photos = [];
    let meta = null;
    for (const r of records) {
      if (!r || typeof r !== "object" || str(r, "uid") === "") continue;
      if (r.kind === MEMBER) people.push(r);
      else if (r.kind === MARRIAGE) couples.push(r);
      else if (r.kind === EVENT) events.push(r);
      else if (r.kind === PHOTO) photos.push(r);
      else if (r.kind === META) meta = r;
    }

    let changed = 0;
    const parents = [];
    for (const r of people) {
      const uid = str(r, "uid");
      const updatedAt = num(r, "updatedAt", 0);
      const local = db.memberByUid(uid);
      if (newerHere(waiting.get(uid), local ? local.updatedAt : null, updatedAt)) continue;
      if (r.deleted === true) {
        db.forget(uid);
        if (local) {
          db.unlinkAsFather(local.id);
          db.unlinkAsMother(local.id);
          db.deleteMarriagesOf(local.id);
          db.deleteMember(local.id);
          changed++;
        }
        continue;
      }
      const data = r.data && typeof r.data === "object" ? r.data : null;
      if (!data) continue;
      db.forget(uid);
      const incoming = memberFrom(uid, updatedAt, data);
      let id;
      if (!local) {
        id = db.insertMember(incoming);
      } else {
        db.updateMember(Object.assign({}, incoming, { id: local.id, fatherId: local.fatherId, motherId: local.motherId }));
        id = local.id;
      }
      parents.push([id, str(data, "fatherUid"), str(data, "motherUid")]);
      changed++;
    }
    // Parents once everybody in this batch is here (a child may come before its father).
    for (const p of parents) {
      const id = p[0];
      const father = p[1] ? db.memberByUid(p[1]) : null;
      const fatherId = father && father.id !== id ? father.id : null;
      const mother = p[2] ? db.memberByUid(p[2]) : null;
      const motherId = mother && mother.id !== id && mother.id !== fatherId ? mother.id : null;
      db.setParents(id, fatherId, motherId);
    }

    for (const r of couples) {
      const uid = str(r, "uid");
      const updatedAt = num(r, "updatedAt", 0);
      const local = db.marriageByUid(uid);
      if (newerHere(waiting.get(uid), local ? local.updatedAt : null, updatedAt)) continue;
      db.forget(uid);
      const data = r.data && typeof r.data === "object" ? r.data : null;
      const pa = data ? db.memberByUid(str(data, "partner1Uid")) : null;
      const pb = data ? db.memberByUid(str(data, "partner2Uid")) : null;
      const a = pa ? pa.id : null;
      const b = pb ? pb.id : null;
      if (r.deleted === true || a == null || b == null || a === b) {
        if (local) {
          db.deleteMarriage(local.id);
          changed++;
        }
        continue;
      }
      if (!local) db.insertMarriage(newMarriage(a, b, { uid: uid, updatedAt: updatedAt }));
      else db.updateMarriage(local.id, a, b, updatedAt);
      changed++;
    }

    for (const r of events) {
      const uid = str(r, "uid");
      const updatedAt = num(r, "updatedAt", 0);
      const local = db.event(uid);
      if (newerHere(waiting.get(uid), local ? local.updatedAt : null, updatedAt)) continue;
      if (r.deleted === true) {
        db.forget(uid);
        if (local) {
          db.deleteEvent(uid);
          changed++;
        }
        continue;
      }
      const data = r.data && typeof r.data === "object" ? r.data : null;
      if (!data) continue;
      db.forget(uid);
      db.putEvent(eventFrom(uid, updatedAt, data));
      changed++;
    }

    for (const r of photos) {
      const uid = str(r, "uid");
      const updatedAt = num(r, "updatedAt", 0);
      const local = this.photos.get(uid);
      if (newerHere(waiting.get(uid), local ? local.updatedAt : null, updatedAt)) continue;
      if (r.deleted === true) {
        db.forget(uid);
        if (local) {
          this.photos.remove(uid);
          changed++;
        }
        continue;
      }
      const data = r.data && typeof r.data === "object" ? r.data : null;
      const jpeg = str(data, "jpeg");
      const memberUid = str(data, "memberUid");
      if (!jpeg || !memberUid) continue;
      db.forget(uid);
      this.photos.put({ uid: uid, memberUid: memberUid, jpeg: jpeg, updatedAt: updatedAt });
      changed++;
    }

    if (meta) {
      const updatedAt = num(meta, "updatedAt", 0);
      const keepOurs = waiting.has(FAMILY_UID) && (this.settings.value.familyNameAt || 0) > updatedAt;
      if (!keepOurs) {
        db.forget(FAMILY_UID);
        const name = meta.deleted === true ? "" : str(meta.data, "familyName");
        if (name !== this.settings.familyName) changed++;
        this.settings.setFamilyName(name, updatedAt);
      }
    }

    this.removeDuplicateCouples(db, role);
    return changed;
  }

  /**
   * Two devices may each record the same couple. Every device keeps the one with the smallest
   * uid; with the edit key the other one is also deleted on Google Drive.
   */
  removeDuplicateCouples(db, role) {
    const groups = new Map();
    for (const m of db.allMarriages()) {
      const k = Math.min(m.partner1Id, m.partner2Id) + ":" + Math.max(m.partner1Id, m.partner2Id);
      const list = groups.get(k);
      if (list) list.push(m);
      else groups.set(k, [m]);
    }
    groups.forEach(function (list) {
      if (list.length < 2) return;
      let keep = list[0];
      for (const m of list) if (m.uid < keep.uid) keep = m;
      for (const m of list) {
        if (m.id === keep.id) continue;
        if (role === "edit") db.queueMarriageDeletion(m.id, clockNow());
        else db.forget(m.uid);
        db.deleteMarriage(m.id);
      }
    });
  }

  async call(url, request) {
    const r = await this.post(url, request);
    if (!r || typeof r !== "object" || r.app !== APP) {
      throw new SyncError("Địa chỉ này không phải máy chủ Gia Phả. Hãy kiểm tra lại địa chỉ (kết thúc bằng /exec).", "not_server");
    }
    if (r.ok !== true) {
      throw new SyncError(str(r, "error") || "Máy chủ báo lỗi.", r.code ? String(r.code) : "error");
    }
    return r;
  }
}

/** A change waiting here is kept when it is newer than the one from the server. */
function newerHere(waiting, localUpdatedAt, remoteUpdatedAt) {
  if (!waiting) return false;
  const changedAt = waiting.deleted ? waiting.stamp : localUpdatedAt;
  if (changedAt == null) return false;
  return changedAt > remoteUpdatedAt;
}

function roleOf(r) {
  return r && r.role === "edit" ? "edit" : "view";
}

function syncRequest(key, epoch, since, changes) {
  const req = { action: "sync", key: key, since: since, changes: changes };
  if (epoch) req.epoch = epoch;
  return req;
}

// ------------------------------------------------------------------------------------------
// The invitation a manager sends to relatives (Zalo, SMS…), and what is read back from it.
// ------------------------------------------------------------------------------------------

const URL_PATTERN = /https?:\/\/[^\s"'<>()\[\]]+/g;
/**
 * Up to the first "/exec", even when the message lost its line breaks ("…/execKhóa sửa: …"),
 * but not "/executive" and the like.
 */
const EXEC_URL = /https?:\/\/[^\s"'<>()\[\]]*?\/exec(?![a-z0-9_-])/;
const KEY_WITH_DASH = /(^|[^A-Za-z0-9])([A-HJKMNP-Za-hjkmnp-z2-9]{5})-([A-HJKMNP-Za-hjkmnp-z2-9]{5})(?![A-Za-z0-9])/;
const KEY_ALONE = /^[A-HJKMNP-Z2-9]{10}$/;
/** The key of a quick link: …/gia-pha-web/#khoa=ABCDE-FGHJK. */
const KEY_IN_LINK = /[#?&]khoa=([A-HJKMNP-Za-hjkmnp-z2-9]{5})-?([A-HJKMNP-Za-hjkmnp-z2-9]{5})(?![A-Za-z0-9])/;
/** A key in capitals run into the next word of a message that lost its line breaks ("…GSP3RTrên iPhone"). */
const KEY_RUN_ON = /(^|[^A-Za-z0-9])([A-HJKMNP-Z2-9]{5})-([A-HJKMNP-Z2-9]{5})(?=[A-ZÀ-ỸĐ][a-zà-ỹđ])/;

export const Invite = {
  /**
   * The server address in `text`, without trailing punctuation: the first one that ends with
   * /exec, else the first web address. A message pasted into a one-line box loses its line
   * breaks, so the address may run straight into the next word.
   */
  url: function (text) {
    const exec = EXEC_URL.exec(String(text));
    if (exec) return exec[0];
    const found = String(text).match(URL_PATTERN);
    if (!found) return null;
    // A quick link (#khoa=…) leads to the web app, not to the server.
    const clean = found.map(function (u) { return u.replace(/[.,;:!?]+$/, ""); })
      .filter(function (u) { return !KEY_IN_LINK.test(u); });
    for (const u of clean) if (/\/exec$/.test(u)) return u;
    return clean.length ? clean[0] : null;
  },

  /**
   * The key in `text` as "ABCDE-FGHJK": written with its dash anywhere in a message, or typed
   * on its own with or without the dash, spaces, in small letters.
   */
  key: function (text) {
    const link = KEY_IN_LINK.exec(String(text));
    if (link) return (link[1] + "-" + link[2]).toUpperCase();
    const withoutUrl = String(text).replace(URL_PATTERN, " ");
    const m = KEY_WITH_DASH.exec(withoutUrl) || KEY_RUN_ON.exec(withoutUrl);
    if (m) return (m[2] + "-" + m[3]).toUpperCase();
    const alone = withoutUrl.toUpperCase().replace(/[\s-]/g, "");
    return KEY_ALONE.test(alone) ? alone.slice(0, 5) + "-" + alone.slice(5) : null;
  },

  /**
   * The message to send. With `canEdit`, the key also allows changes. With `quickLink` (the
   * server is the one built into the web app), a link that opens the family straight away.
   */
  message: function (familyName, url, key, canEdit, webUrl, quickLink) {
    const family = String(familyName || "").trim() || "của gia đình";
    const what = canEdit ? "xem và sửa" : "xem";
    const lines = [
      "Mời bạn " + what + " gia phả " + family + " trên ứng dụng Gia Phả.",
      "Cách mở: cài ứng dụng Gia Phả, sao chép cả tin nhắn này, rồi trong ứng dụng bấm “Mở gia phả trên Google Drive” (hoặc Cài đặt → Kết nối Google Drive) → “Dán lời mời”.",
      "Địa chỉ: " + url,
      (canEdit ? "Khóa sửa (giữ kín, chỉ gửi người tin cậy): " : "Khóa xem: ") + key,
    ];
    if (webUrl && quickLink) {
      lines.push("Xem ngay trên trình duyệt (điện thoại, máy tính): " + webUrl + "#khoa=" + key);
    }
    if (webUrl) {
      // The guide's address ends the message, so no punctuation sticks to it.
      lines.push("Trên iPhone, iPad: mở " + webUrl + " bằng Safari rồi làm như trên. Hướng dẫn: " +
        webUrl + "huong-dan.html");
    }
    return lines.join("\n");
  },
};
