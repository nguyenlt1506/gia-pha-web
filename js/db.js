// The family kept on this device (in localStorage): people, couples and the events of the
// family, with the outbox of changes waiting for
// Google Drive (GiaPhaDatabase, FamilyDao, SyncDao and FamilyRepository in the Android app).
//
// Every change runs in transaction(): it works on copies and is written to storage in one
// piece, so a relationship is never left half-written, and a failed write (storage full)
// leaves everything as it was.

import { FamilyData, Generations } from "./family.js";
import { newMarriage, newUid, otherPartner, now as clockNow, MEMBER, MARRIAGE, META, EVENT, PHOTO, FAMILY_UID } from "./model.js";
import { PhotoStore, photoUid } from "./photos.js";

const STORAGE_KEY = "giapha.data";

export class FamilyDb {
  constructor(storage, key) {
    this.storage = storage;
    this.key = key || STORAGE_KEY;
    this.listeners = [];
    this.load();
  }

  load() {
    let raw = null;
    try {
      raw = JSON.parse(this.storage.getItem(this.key) || "null");
    } catch (e) {
      raw = null;
    }
    raw = raw || {};
    this.members = new Map();
    for (const m of raw.members || []) this.members.set(m.id, m);
    this.marriages = new Map();
    for (const m of raw.marriages || []) this.marriages.set(m.id, m);
    this.events = new Map();
    for (const e of raw.events || []) if (e && e.uid) this.events.set(e.uid, e);
    this.outbox = new Map();
    const box = raw.outbox || {};
    for (const uid of Object.keys(box)) this.outbox.set(uid, box[uid]);
    this.seq = { member: 0, marriage: 0 };
    if (raw.seq) {
      this.seq.member = raw.seq.member || 0;
      this.seq.marriage = raw.seq.marriage || 0;
    }
    this.members.forEach((m) => { if (m.id > this.seq.member) this.seq.member = m.id; });
    this.marriages.forEach((m) => { if (m.id > this.seq.marriage) this.seq.marriage = m.id; });
    this.snapshotCache = null;
    this.eventsCache = null;
    this.reindex();
  }

  reindex() {
    this.memberUids = new Map();
    this.members.forEach((m, id) => this.memberUids.set(m.uid, id));
    this.marriageUids = new Map();
    this.marriages.forEach((m, id) => this.marriageUids.set(m.uid, id));
  }

  /** Called after every change with nothing; screens read snapshot() again. */
  subscribe(listener) {
    this.listeners.push(listener);
    return () => {
      const i = this.listeners.indexOf(listener);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }

  /** The whole family as an indexed snapshot; the same object until the next change. */
  snapshot() {
    if (!this.snapshotCache) {
      const members = Array.from(this.members.values()).sort(function (a, b) { return a.id - b.id; });
      const marriages = Array.from(this.marriages.values());
      this.snapshotCache = new FamilyData(members, marriages);
    }
    return this.snapshotCache;
  }

  /** Screens draw again (a photo arrived): the next snapshot is a new object. */
  touch() {
    this.snapshotCache = null;
    for (const l of this.listeners.slice()) {
      try {
        l();
      } catch (e) {
        console.error(e);
      }
    }
  }

  /** Every event of the family, in no order; the same array until the next change. */
  eventsSnapshot() {
    if (!this.eventsCache) this.eventsCache = Array.from(this.events.values());
    return this.eventsCache;
  }

  /** Runs `block(db)` as one change, written to storage at the end. Returns what it returns. */
  transaction(block) {
    const saved = {
      members: this.members,
      marriages: this.marriages,
      events: this.events,
      outbox: this.outbox,
      seq: this.seq,
      memberUids: this.memberUids,
      marriageUids: this.marriageUids,
    };
    this.members = new Map(this.members);
    this.marriages = new Map(this.marriages);
    this.events = new Map(this.events);
    this.outbox = new Map(this.outbox);
    this.seq = { member: this.seq.member, marriage: this.seq.marriage };
    this.memberUids = new Map(this.memberUids);
    this.marriageUids = new Map(this.marriageUids);
    let result;
    try {
      result = block(this);
      this.persist();
    } catch (e) {
      Object.assign(this, saved);
      throw e;
    }
    this.snapshotCache = null;
    this.eventsCache = null;
    for (const l of this.listeners.slice()) {
      try {
        l();
      } catch (e) {
        console.error(e);
      }
    }
    return result;
  }

  persist() {
    const box = {};
    this.outbox.forEach(function (e, uid) { box[uid] = e; });
    const data = {
      version: 1,
      seq: this.seq,
      members: Array.from(this.members.values()),
      marriages: Array.from(this.marriages.values()),
      events: Array.from(this.events.values()),
      outbox: box,
    };
    try {
      this.storage.setItem(this.key, JSON.stringify(data));
    } catch (e) {
      const error = new Error("Bộ nhớ của trình duyệt đã đầy, không lưu được.");
      error.cause = e;
      throw error;
    }
  }

  // ---- people ----

  allMembers() {
    return Array.from(this.members.values());
  }

  allMarriages() {
    return Array.from(this.marriages.values());
  }

  member(id) {
    return this.members.get(id) || null;
  }

  /** Inserts a person; a person without an id gets the next free one. Returns the id. */
  insertMember(m) {
    let id = m.id;
    if (!id) id = ++this.seq.member;
    else if (id > this.seq.member) this.seq.member = id;
    const row = Object.assign({}, m, { id: id, uid: m.uid || newUid() });
    const old = this.members.get(id);
    if (old) this.memberUids.delete(old.uid);
    this.members.set(id, row);
    this.memberUids.set(row.uid, id);
    return id;
  }

  updateMember(m) {
    const old = this.members.get(m.id);
    if (!old) return;
    this.memberUids.delete(old.uid);
    this.members.set(m.id, Object.assign({}, m));
    this.memberUids.set(m.uid, m.id);
  }

  change(id, fields) {
    const old = this.members.get(id);
    if (old) this.members.set(id, Object.assign({}, old, fields));
  }

  setFather(childId, fatherId, stamp) {
    this.change(childId, { fatherId: fatherId, updatedAt: stamp });
  }

  setMother(childId, motherId, stamp) {
    this.change(childId, { motherId: motherId, updatedAt: stamp });
  }

  setGeneration(id, generation, stamp) {
    this.change(id, { generation: generation, updatedAt: stamp });
  }

  /** Sets both parents as they arrived from Google Drive (the change time stays). */
  setParents(id, fatherId, motherId) {
    this.change(id, { fatherId: fatherId, motherId: motherId });
  }

  unlinkAsFather(memberId) {
    this.members.forEach((m, id) => {
      if (m.fatherId === memberId) this.members.set(id, Object.assign({}, m, { fatherId: null }));
    });
  }

  unlinkAsMother(memberId) {
    this.members.forEach((m, id) => {
      if (m.motherId === memberId) this.members.set(id, Object.assign({}, m, { motherId: null }));
    });
  }

  deleteMember(id) {
    const old = this.members.get(id);
    if (!old) return;
    this.memberUids.delete(old.uid);
    this.members.delete(id);
  }

  deleteAllMembers() {
    this.members = new Map();
    this.memberUids = new Map();
  }

  memberByUid(uid) {
    const id = this.memberUids.get(uid);
    return id != null ? this.members.get(id) || null : null;
  }

  // ---- couples ----

  insertMarriage(m) {
    let id = m.id;
    if (!id) id = ++this.seq.marriage;
    else if (id > this.seq.marriage) this.seq.marriage = id;
    const row = Object.assign({}, m, { id: id, uid: m.uid || newUid() });
    const old = this.marriages.get(id);
    if (old) this.marriageUids.delete(old.uid);
    this.marriages.set(id, row);
    this.marriageUids.set(row.uid, id);
    return id;
  }

  /** Couples of `memberId`, oldest record first. */
  marriagesOf(memberId) {
    return this.allMarriages()
      .filter(function (m) { return m.partner1Id === memberId || m.partner2Id === memberId; })
      .sort(function (a, b) { return a.id - b.id; });
  }

  deleteMarriage(id) {
    const old = this.marriages.get(id);
    if (!old) return;
    this.marriageUids.delete(old.uid);
    this.marriages.delete(id);
  }

  deleteMarriagesOf(memberId) {
    for (const m of this.marriagesOf(memberId)) this.deleteMarriage(m.id);
  }

  deleteAllMarriages() {
    this.marriages = new Map();
    this.marriageUids = new Map();
  }

  marriageByUid(uid) {
    const id = this.marriageUids.get(uid);
    return id != null ? this.marriages.get(id) || null : null;
  }

  updateMarriage(id, partner1Id, partner2Id, updatedAt) {
    const old = this.marriages.get(id);
    if (old) {
      this.marriages.set(id, Object.assign({}, old, { partner1Id: partner1Id, partner2Id: partner2Id, updatedAt: updatedAt }));
    }
  }

  // ---- events of the family (by uid: they have no local id) ----

  allEvents() {
    return Array.from(this.events.values());
  }

  event(uid) {
    return this.events.get(uid) || null;
  }

  putEvent(e) {
    this.events.set(e.uid, Object.assign({}, e));
  }

  deleteEvent(uid) {
    this.events.delete(uid);
  }

  deleteAllEvents() {
    this.events = new Map();
  }

  // ---- outbox: changes made here that Google Drive has not received yet ----

  queue(uid, kind, deleted, stamp) {
    this.outbox.set(uid, { uid: uid, kind: kind, deleted: !!deleted, stamp: stamp });
  }

  queueMember(id, stamp) {
    const m = this.members.get(id);
    if (m) this.queue(m.uid, MEMBER, false, stamp);
  }

  queueMemberDeletion(id, stamp) {
    const m = this.members.get(id);
    if (m) this.queue(m.uid, MEMBER, true, stamp);
  }

  queueMarriage(id, stamp) {
    const m = this.marriages.get(id);
    if (m) this.queue(m.uid, MARRIAGE, false, stamp);
  }

  queueMarriageDeletion(id, stamp) {
    const m = this.marriages.get(id);
    if (m) this.queue(m.uid, MARRIAGE, true, stamp);
  }

  queueMarriageDeletionsOf(memberId, stamp) {
    for (const m of this.marriagesOf(memberId)) this.queue(m.uid, MARRIAGE, true, stamp);
  }

  queueAllMembers(deleted, stamp) {
    this.members.forEach((m) => this.queue(m.uid, MEMBER, deleted, stamp));
  }

  queueAllMarriages(deleted, stamp) {
    this.marriages.forEach((m) => this.queue(m.uid, MARRIAGE, deleted, stamp));
  }

  queueEvent(uid, deleted, stamp) {
    this.queue(uid, EVENT, deleted, stamp);
  }

  queueAllEvents(deleted, stamp) {
    this.events.forEach((e) => this.queue(e.uid, EVENT, deleted, stamp));
  }

  outboxEntries() {
    return Array.from(this.outbox.values());
  }

  outboxSize() {
    return this.outbox.size;
  }

  /** The entry went up: forgotten, unless it changed again in the meantime. */
  sent(uid, stamp) {
    const e = this.outbox.get(uid);
    if (e && e.stamp === stamp) this.outbox.delete(uid);
  }

  forget(uid) {
    this.outbox.delete(uid);
  }

  clearOutbox() {
    this.outbox = new Map();
  }
}

/** Asks saveMember to also make the saved person a parent of `childId`. */
export function parentLink(childId, asFather) {
  return { childId: childId, asFather: asFather };
}

/**
 * Single entry point for changing the family (FamilyRepository.kt). Every change also queues
 * the records it touched in the outbox, in the same transaction; `onLocalChange` runs after
 * each one so the sync can follow soon. Changes that arrive from Google Drive are written by
 * the sync itself, not through here.
 */
export class FamilyRepository {
  /** `photos`: the PhotoStore of this book (one in memory when not given). */
  constructor(db, onLocalChange, photos) {
    this.db = db;
    this.onLocalChange = onLocalChange || function () {};
    this.photos = photos || new PhotoStore("memory", null);
  }

  get family() {
    return this.db.snapshot();
  }

  change(block) {
    const result = this.db.transaction(function (db) { return block(db, clockNow()); });
    this.onLocalChange();
    return result;
  }

  /**
   * Inserts or updates `member`, makes its spouse list exactly `spouseIds`, and optionally
   * links it as a parent of an existing child. When an existing person's generation changes,
   * the relatives counted from it move by the same amount. Returns the member id.
   */
  saveMember(member, spouseIds, link) {
    return this.change(function (db, now) {
      const before = member.id ? db.member(member.id) : null;
      const oldGeneration = before ? before.generation : null;
      const newGeneration = member.generation;
      let followers = new Map();
      if (oldGeneration != null && newGeneration != null && oldGeneration !== newGeneration) {
        followers = Generations.followers(new FamilyData(db.allMembers(), db.allMarriages()), member.id, oldGeneration, newGeneration);
      }

      let id;
      if (!member.id) {
        id = db.insertMember(Object.assign({}, member, { id: 0, createdAt: now, updatedAt: now }));
      } else {
        if (!before) throw new Error("Người này không còn trong gia phả.");
        // A person keeps their uid for good, whatever the form carried.
        db.updateMember(Object.assign({}, member, { updatedAt: now, uid: before.uid, createdAt: before.createdAt }));
        id = member.id;
      }
      db.queueMember(id, now);

      const wanted = new Set();
      for (const s of spouseIds || []) if (s !== id) wanted.add(s);
      const existing = db.marriagesOf(id);
      for (const marriage of existing) {
        if (!wanted.has(otherPartner(marriage, id))) removeMarriage(db, marriage.id, now);
      }
      const alreadyLinked = new Set(existing.map(function (m) { return otherPartner(m, id); }));
      wanted.forEach(function (spouseId) {
        if (!alreadyLinked.has(spouseId) && db.member(spouseId)) addMarriage(db, id, spouseId, now);
      });

      // The two parents of a child are a couple; record it if nobody did yet.
      ensureMarried(db, member.fatherId, member.motherId, now);

      if (link) {
        const child = db.member(link.childId);
        if (child && child.id !== id) {
          if (link.asFather) {
            db.setFather(child.id, id, now);
            ensureMarried(db, id, child.motherId, now);
          } else {
            db.setMother(child.id, id, now);
            ensureMarried(db, child.fatherId, id, now);
          }
          db.queueMember(child.id, now);
        }
      }
      followers.forEach(function (generation, followerId) {
        db.setGeneration(followerId, generation, now);
        db.queueMember(followerId, now);
      });
      return id;
    });
  }

  addSpouse(a, b) {
    return this.change(function (db, now) { ensureMarried(db, a, b, now); });
  }

  setParent(childId, parentId, asFather) {
    return this.change(function (db, now) {
      const child = db.member(childId);
      if (!child || childId === parentId) return;
      if (asFather) {
        db.setFather(childId, parentId, now);
        ensureMarried(db, parentId, child.motherId, now);
      } else {
        db.setMother(childId, parentId, now);
        ensureMarried(db, child.fatherId, parentId, now);
      }
      db.queueMember(childId, now);
    });
  }

  /**
   * Deletes one person. Relatives stay; only the links to this person are removed. The
   * children are not sent again: every device unlinks them itself when the deletion arrives.
   */
  deleteMember(id) {
    const photos = this.photos;
    return this.change(function (db, now) {
      const m = db.member(id);
      if (m) removePhoto(db, photos, photoUid(m.uid), now);
      db.unlinkAsFather(id);
      db.unlinkAsMother(id);
      db.queueMarriageDeletionsOf(id, now);
      db.deleteMarriagesOf(id);
      db.queueMemberDeletion(id, now);
      db.deleteMember(id);
    });
  }

  /**
   * Replaces the people and couples with these. `events`, when given (a backup that has them,
   * even none), replaces the events too; otherwise the events stay as they are.
   */
  replaceAll(members, marriages, events, photos) {
    const store = this.photos;
    return this.change(function (db, now) {
      for (const p of store.all()) removePhoto(db, store, p.uid, now);
      db.queueAllMarriages(true, now);
      db.queueAllMembers(true, now);
      db.deleteAllMarriages();
      db.deleteAllMembers();
      for (const m of members) db.insertMember(stamped(m, now));
      for (const m of marriages) db.insertMarriage(Object.assign({}, m, { updatedAt: now }));
      db.queueAllMembers(false, now);
      db.queueAllMarriages(false, now);
      // Photos of the file belong to its people by their id in the file, kept here.
      for (const p of photos || []) {
        const m = db.member(p.memberId);
        if (m) putPhoto(db, store, m.uid, p.jpeg, now);
      }
      if (events) {
        db.queueAllEvents(true, now);
        db.deleteAllEvents();
        for (const e of events) db.putEvent(stamped(e, now));
        db.queueAllEvents(false, now);
      }
    });
  }

  /**
   * Adds `members` next to the people already here. Their ids only link them to each other
   * inside the imported file; every one of them gets a new id. Returns the count.
   */
  appendAll(members, marriages, events, photos) {
    const store = this.photos;
    return this.change(function (db, now) {
      // Events keep their uid; one already here (the same file added twice) is not repeated.
      for (const e of events || []) {
        if (db.event(e.uid)) continue;
        db.putEvent(stamped(e, now));
        db.queueEvent(e.uid, false, now);
      }
      const newIds = new Map();
      for (const m of members) {
        newIds.set(m.id, db.insertMember(Object.assign({}, stamped(m, now), {
          id: 0, fatherId: null, motherId: null, uid: newUid(),
        })));
      }
      for (const m of members) {
        const id = newIds.get(m.id);
        if (m.fatherId != null && newIds.has(m.fatherId)) db.setFather(id, newIds.get(m.fatherId), now);
        if (m.motherId != null && newIds.has(m.motherId)) db.setMother(id, newIds.get(m.motherId), now);
        db.queueMember(id, now);
      }
      for (const marriage of marriages) {
        const a = newIds.get(marriage.partner1Id);
        const b = newIds.get(marriage.partner2Id);
        if (a != null && b != null && a !== b) ensureMarried(db, a, b, now);
      }
      for (const p of photos || []) {
        const m = newIds.has(p.memberId) ? db.member(newIds.get(p.memberId)) : null;
        if (m) putPhoto(db, store, m.uid, p.jpeg, now);
      }
      return members.length;
    });
  }

  clearAll() {
    const store = this.photos;
    return this.change(function (db, now) {
      for (const p of store.all()) removePhoto(db, store, p.uid, now);
      db.queueAllMarriages(true, now);
      db.queueAllMembers(true, now);
      db.queueAllEvents(true, now);
      db.deleteAllMarriages();
      db.deleteAllMembers();
      db.deleteAllEvents();
    });
  }

  /** Gives the person `memberId` this photo (a square JPEG in base64), or takes it away with null. */
  setPhoto(memberId, jpeg) {
    const store = this.photos;
    return this.change(function (db, now) {
      const m = db.member(memberId);
      if (!m) return;
      if (jpeg) putPhoto(db, store, m.uid, jpeg, now);
      else removePhoto(db, store, photoUid(m.uid), now);
    });
  }

  /** Adds or changes an event of the family. Returns its uid. */
  saveEvent(event) {
    return this.change(function (db, now) {
      const before = db.event(event.uid);
      const createdAt = before ? before.createdAt : event.createdAt > 0 ? event.createdAt : now;
      db.putEvent(Object.assign({}, event, { createdAt: createdAt, updatedAt: now }));
      db.queueEvent(event.uid, false, now);
      return event.uid;
    });
  }

  deleteEvent(uid) {
    return this.change(function (db, now) {
      if (!db.event(uid)) return;
      db.queueEvent(uid, true, now);
      db.deleteEvent(uid);
    });
  }

  /** The family name lives in the settings; this queues it for the sync, `stamp` being its change time. */
  familyNameChanged(stamp) {
    return this.change(function (db) { db.queue(FAMILY_UID, META, false, stamp); });
  }
}

function putPhoto(db, store, memberUid, jpeg, now) {
  const uid = photoUid(memberUid);
  store.put({ uid: uid, memberUid: memberUid, jpeg: jpeg, updatedAt: now });
  db.queue(uid, PHOTO, false, now);
}

function removePhoto(db, store, uid, now) {
  if (!store.get(uid)) return;
  store.remove(uid);
  db.queue(uid, PHOTO, true, now);
}

/** People and events typed into a file have no timestamps yet. */
function stamped(m, now) {
  if (m.createdAt > 0 && m.updatedAt > 0) return m;
  return Object.assign({}, m, { createdAt: m.createdAt > 0 ? m.createdAt : now, updatedAt: now });
}

function addMarriage(db, a, b, now) {
  const id = db.insertMarriage(newMarriage(a, b, { updatedAt: now }));
  db.queueMarriage(id, now);
}

function removeMarriage(db, id, now) {
  db.queueMarriageDeletion(id, now);
  db.deleteMarriage(id);
}

function ensureMarried(db, a, b, now) {
  if (a == null || b == null || a === b) return;
  const already = db.marriagesOf(a).some(function (m) { return otherPartner(m, a) === b; });
  if (!already) addMarriage(db, a, b, now);
}

/** A Storage-like object kept in memory (tests, or when the browser refuses localStorage). */
export class MemoryStorage {
  constructor() {
    this.items = new Map();
  }

  getItem(key) {
    return this.items.has(key) ? this.items.get(key) : null;
  }

  setItem(key, value) {
    this.items.set(key, String(value));
  }

  removeItem(key) {
    this.items.delete(key);
  }
}
