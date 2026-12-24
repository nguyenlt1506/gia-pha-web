// Plain JSON backup, the same file format as the Android app (Backup.kt), so a backup made on
// one can be opened on the other. decode() also reads the shorter form people write by hand
// or with the page tao-gia-pha.html: the "format" line may be left out (or the whole file may
// be just the list of people), ids may be any text, gender may be "nam"/"nữ", dates may be
// text such as "12/3/1950", "3/1950", "1950" or "8/7 âm", and each person may list their
// husband or wife in "spouseIds" instead of a separate "marriages" list. The events of the
// family are in "events"; a file without that list says nothing about them. Photos are in
// "photos": [{memberId, jpeg}], the square JPEG in base64.

import { fold, clean } from "./text.js";
import { emptyDate, isEmptyDate, validateDate } from "./dates.js";
import { newMember, newMarriage, newEvent, newUid } from "./model.js";

const FORMAT = "giapha-backup";
const VERSION = 1;

/** An error whose message can be shown to the user as it is. */
export class BackupError extends Error {
  constructor(message) {
    super(message);
    this.name = "BackupError";
  }
}

/** `photos`: [{memberId, jpeg}] for the people who have one. */
export function encode(members, marriages, familyName, exportedAt, events, photos) {
  const root = {
    format: FORMAT,
    version: VERSION,
    exportedAt: exportedAt,
    familyName: familyName,
    members: members.slice().sort(byId).map(memberToJson),
    marriages: marriages.slice().sort(byId).map(function (m) {
      return { partner1Id: m.partner1Id, partner2Id: m.partner2Id };
    }),
  };
  if (events) {
    root.events = events.slice().sort(function (a, b) { return (a.createdAt - b.createdAt) || (a.uid < b.uid ? -1 : 1); })
      .map(eventToJson);
  }
  if (photos && photos.length) {
    root.photos = photos.slice().sort(function (a, b) { return a.memberId - b.memberId; })
      .map(function (p) { return { memberId: p.memberId, jpeg: p.jpeg }; });
  }
  return JSON.stringify(root, null, 2);
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
/** The same limit as the server's for one photo. */
const MAX_PHOTO_CHARS = 400000;

/** Photos of people in the file, by the ids the file gives them (the ones that are kept). */
function photosFromJson(list, ids) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const o of list) {
    if (!isObject(o)) continue;
    const id = ids.get(keyOf(o.memberId));
    let jpeg = typeof o.jpeg === "string" ? o.jpeg.trim() : "";
    if (jpeg.indexOf("data:image/jpeg;base64,") === 0) jpeg = jpeg.slice(23);
    if (id == null || seen.has(id) || !jpeg || jpeg.length > MAX_PHOTO_CHARS || !BASE64.test(jpeg)) continue;
    seen.add(id);
    out.push({ memberId: id, jpeg: jpeg });
  }
  return out;
}

function eventToJson(e) {
  const o = { uid: e.uid, title: e.title, date: dateToJson(e.date) };
  if (e.time) o.time = e.time;
  o.yearly = !!e.yearly;
  putText(o, "details", e.details);
  o.createdAt = e.createdAt;
  o.updatedAt = e.updatedAt;
  return o;
}

/**
 * The events of a file, or null when it has no "events" list. An event that cannot be used
 * (no title, no day and month) is left out.
 */
function eventsFromJson(list) {
  if (!Array.isArray(list)) return null;
  const out = [];
  const seen = new Set();
  for (const o of list) {
    if (!isObject(o)) continue;
    const title = text(o, "title");
    const date = isObject(o.date) ? dateFromJson(o.date) : typeof o.date === "string" ? parseDate(o.date) : null;
    if (!title || !date || date.day == null || date.month == null) continue;
    const yearly = optBoolean(o.yearly);
    if (date.year == null && !yearly) continue;
    if (validateDate(date, 9999) != null) continue;
    let uid = typeof o.uid === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(o.uid) ? o.uid : newUid();
    if (seen.has(uid)) uid = newUid();
    seen.add(uid);
    const time = typeof o.time === "string" && /^\d{2}:\d{2}$/.test(o.time) ? o.time : "";
    out.push(newEvent({
      uid: uid,
      title: title,
      date: date,
      time: time,
      yearly: yearly,
      details: o.details == null ? "" : String(o.details).trim(),
      createdAt: optLong(o.createdAt, 0),
      updatedAt: optLong(o.updatedAt, 0),
    }));
  }
  return out;
}

function byId(a, b) {
  return a.id - b.id;
}

function isObject(v) {
  return v != null && typeof v === "object" && !Array.isArray(v);
}

/**
 * Parses and cleans a backup or a hand-written family file: {familyName, members, marriages,
 * events, photos}; `events` is null when the file has no such list.
 */
export function decode(text) {
  const body = String(text).replace(/^\uFEFF/, "").trim();
  let root;
  try {
    const parsed = JSON.parse(body);
    if (body.charAt(0) === "[") root = { members: parsed };
    else if (isObject(parsed)) root = parsed;
    else throw new Error("not an object");
  } catch (e) {
    throw new BackupError("Tệp không phải dữ liệu gia phả (không đọc được JSON).");
  }
  const format = root.format == null ? "" : String(root.format);
  if (format !== "" && format !== FORMAT) {
    throw new BackupError("Đây không phải tệp sao lưu của ứng dụng Gia Phả.");
  }
  if (optInt(root.version, 0) > VERSION) {
    throw new BackupError("Tệp được tạo bởi phiên bản mới hơn. Hãy cập nhật ứng dụng.");
  }
  if (format === "" && !Array.isArray(root.members)) {
    throw new BackupError("Tệp không có danh sách người (mục \"members\").");
  }
  return readContents(root);
}

function readContents(root) {
  const memberArray = Array.isArray(root.members) ? root.members : [];
  const objects = memberArray.map(function (o, i) {
    if (!isObject(o)) throw new BackupError("Tệp bị lỗi: mục thứ " + (i + 1) + " trong danh sách không phải một người.");
    return o;
  });

  // Numeric ids are kept, so a backup comes back exactly as it was saved. Any other id (text
  // such as "ong-noi") only links people inside the file and gets a new number.
  const keys = objects.map(function (o) { return keyOf(o.id); });
  const seen = new Set();
  for (const key of keys) {
    if (key != null) {
      if (seen.has(key)) throw new BackupError("Tệp bị lỗi: mã người “" + key + "” bị trùng.");
      seen.add(key);
    }
  }
  const ids = new Map();
  for (const key of keys) {
    if (key != null && /^-?\d+$/.test(key)) {
      const n = Number(key);
      if (n > 0 && n <= Number.MAX_SAFE_INTEGER) ids.set(key, n);
    }
  }
  let next = 1;
  ids.forEach(function (v) { if (v + 1 > next) next = v + 1; });
  const memberIds = keys.map(function (key) {
    if (key != null && ids.has(key)) return ids.get(key);
    const id = next++;
    if (key != null) ids.set(key, id);
    return id;
  });

  // References to people who are not in the file are dropped.
  const members = objects.map(function (o, i) { return memberFromJson(o, memberIds[i], ids); });

  const pairs = [];
  const pairKeys = new Set();
  function marry(a, b) {
    if (a == null || b == null || a === b) return;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const k = lo + ":" + hi;
    if (!pairKeys.has(k)) {
      pairKeys.add(k);
      pairs.push([lo, hi]);
    }
  }
  const marriageArray = Array.isArray(root.marriages) ? root.marriages : [];
  for (const o of marriageArray) {
    if (!isObject(o)) continue;
    marry(ids.get(keyOf(o.partner1Id)), ids.get(keyOf(o.partner2Id)));
  }
  objects.forEach(function (o, i) {
    const v = o.spouseIds;
    const spouses = v == null ? [] : Array.isArray(v) ? v : [v];
    for (const spouse of spouses) marry(memberIds[i], ids.get(keyOf(spouse)));
  });
  // The two parents of a child are a couple, the same rule as when a child is added in the app.
  for (const m of members) marry(m.fatherId, m.motherId);
  const marriages = pairs.map(function (p) { return newMarriage(p[0], p[1]); });

  const familyName = root.familyName == null ? null : String(root.familyName).trim();
  return {
    familyName: familyName,
    members: members,
    marriages: marriages,
    events: eventsFromJson(root.events),
    photos: photosFromJson(root.photos, ids),
  };
}

/**
 * Reads "12/3/1950", "3/1950", "1950", "8/7" (day and month only, enough for a death
 * anniversary) or "1950-03-12". A trailing "âm" / "âm lịch" / "AL" marks a lunar date,
 * "dương" / "DL" a solar one. Returns null when the text is not a date.
 */
export function parseDate(text) {
  const words = String(text).replace(/[()]/g, " ").trim().split(/\s+/).filter(function (w) { return w.length > 0; });
  if (words.length === 0) return emptyDate();
  const calendar = fold(words.slice(1).join(" "));
  let lunar;
  if (calendar === "" || calendar === "dl" || calendar === "duong" || calendar === "duong lich") lunar = false;
  else if (calendar === "al" || calendar === "am" || calendar === "am lich") lunar = true;
  else return null;

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(words[0]);
  if (iso) return { day: Number(iso[3]), month: Number(iso[2]), year: Number(iso[1]), lunar: lunar };

  const parts = words[0].split(/[/.\-]/);
  for (const p of parts) {
    if (p.length === 0 || p.length > 4 || !/^[0-9]+$/.test(p)) return null;
  }
  const n = parts.map(Number);
  if (parts.length === 1) return parts[0].length >= 3 ? { day: null, month: null, year: n[0], lunar: lunar } : null;
  if (parts.length === 2) {
    return parts[1].length >= 3
      ? { day: null, month: n[0], year: n[1], lunar: lunar }
      : { day: n[0], month: n[1], year: null, lunar: lunar };
  }
  if (parts.length === 3) return parts[2].length >= 3 ? { day: n[0], month: n[1], year: n[2], lunar: lunar } : null;
  return null;
}

function memberToJson(m) {
  const o = { id: m.id, fullName: m.fullName };
  putText(o, "otherName", m.otherName);
  o.gender = m.gender === "FEMALE" ? "FEMALE" : "MALE";
  if (m.generation != null) o.generation = m.generation;
  if (m.birthOrder != null) o.birthOrder = m.birthOrder;
  const birth = dateToJson(m.birth);
  if (birth) o.birth = birth;
  o.isDeceased = !!m.isDeceased;
  const death = dateToJson(m.death);
  if (death) o.death = death;
  if (m.fatherId != null) o.fatherId = m.fatherId;
  if (m.motherId != null) o.motherId = m.motherId;
  putText(o, "birthPlace", m.birthPlace);
  putText(o, "address", m.address);
  putText(o, "burialPlace", m.burialPlace);
  putText(o, "occupation", m.occupation);
  putText(o, "phone", m.phone);
  putText(o, "notes", m.notes);
  o.createdAt = m.createdAt || 0;
  o.updatedAt = m.updatedAt || 0;
  return o;
}

function memberFromJson(o, id, ids) {
  const name = clean(text(o, "fullName") || text(o, "name")) || "(Chưa có tên)";
  const birth = dateOf(o, "birth", "Ngày sinh", name);
  const death = dateOf(o, "death", "Ngày mất", name);
  const explicitDeceased = o.isDeceased == null ? null : optBoolean(o.isDeceased);
  const father = ids.get(keyOf(o.fatherId));
  const mother = ids.get(keyOf(o.motherId));
  return newMember({
    id: id,
    fullName: name,
    otherName: text(o, "otherName"),
    gender: genderOf(text(o, "gender")),
    generation: positiveIntOrNull(o.generation),
    birthOrder: positiveIntOrNull(o.birthOrder),
    birth: birth,
    // A hand-written file may just give a death date, or "death": true when it is unknown.
    isDeceased: explicitDeceased != null ? explicitDeceased : (o.death === true || !isEmptyDate(death)),
    death: death,
    fatherId: father != null && father !== id ? father : null,
    motherId: mother != null && mother !== id ? mother : null,
    birthPlace: text(o, "birthPlace"),
    address: text(o, "address"),
    burialPlace: text(o, "burialPlace"),
    occupation: text(o, "occupation"),
    phone: text(o, "phone"),
    notes: text(o, "notes"),
    createdAt: optLong(o.createdAt, 0),
    updatedAt: optLong(o.updatedAt, 0),
  });
}

function genderOf(t) {
  const f = fold(t.trim());
  return f === "female" || f === "f" || f === "nu" || f === "gai" ? "FEMALE" : "MALE";
}

/** A backup stores dates as objects; a hand-written file may use text, which is checked. */
function dateOf(o, key, label, who) {
  const v = o[key];
  if (v == null || typeof v === "boolean") return emptyDate();
  if (isObject(v)) return dateFromJson(v);
  let date;
  if (typeof v === "number") {
    date = { day: null, month: null, year: Math.trunc(v), lunar: false };
  } else {
    date = parseDate(String(v));
    if (date == null) {
      throw new BackupError(
        label + " của “" + who + "” không đọc được: “" + v + "”. Hãy ghi kiểu 12/3/1950, 3/1950 hoặc 1950, " +
        "thêm chữ “âm” nếu là ngày âm lịch."
      );
    }
  }
  const error = validateDate(date);
  if (error != null) throw new BackupError(label + " của “" + who + "” không hợp lệ: " + error + ".");
  return date;
}

/** An id as written in the file. 7, 7.0 and "7" are the same person. */
function keyOf(value) {
  if (value == null) return null;
  if (typeof value === "number") {
    return isFinite(value) && Math.floor(value) === value ? String(value) : String(value);
  }
  const s = String(value).trim();
  if (s === "") return null;
  if (/^[+-]?\d+$/.test(s)) {
    const n = Number(s);
    if (Math.abs(n) <= Number.MAX_SAFE_INTEGER) return String(n);
  }
  return s;
}

function positiveIntOrNull(v) {
  let n = null;
  if (typeof v === "number" && isFinite(v)) n = Math.trunc(v);
  else if (typeof v === "string" && /^\s*[+-]?\d+\s*$/.test(v)) n = Number(v.trim());
  return n != null && n > 0 ? n : null;
}

function optInt(v, fallback) {
  if (typeof v === "number" && isFinite(v)) return Math.trunc(v);
  if (typeof v === "string" && v.trim() !== "" && isFinite(Number(v))) return Math.trunc(Number(v));
  return fallback;
}

function optLong(v, fallback) {
  return optInt(v, fallback);
}

function optBoolean(v) {
  return v === true || (typeof v === "string" && v.toLowerCase() === "true");
}

function text(o, key) {
  const v = o[key];
  return v == null ? "" : String(v).trim();
}

export function dateToJson(d) {
  if (isEmptyDate(d)) return null;
  const o = {};
  if (d.day != null) o.day = d.day;
  if (d.month != null) o.month = d.month;
  if (d.year != null) o.year = d.year;
  o.lunar = !!d.lunar;
  return o;
}

export function dateFromJson(o) {
  if (!isObject(o)) return emptyDate();
  return { day: intOrNull(o.day), month: intOrNull(o.month), year: intOrNull(o.year), lunar: optBoolean(o.lunar) };
}

function intOrNull(v) {
  if (v == null) return null;
  return optInt(v, 0);
}

function putText(o, key, value) {
  if (value) o[key] = value;
}
