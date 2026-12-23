// Records of the family: people and couples (Model.kt).

import { emptyDate } from "./dates.js";

/** A new identifier that is the same on every device (32 hex digits). Local ids differ per device. */
export function newUid() {
  const bytes = new Uint8Array(16);
  const c = typeof crypto !== "undefined" ? crypto : null;
  if (c && c.getRandomValues) {
    c.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let s = "";
  for (let i = 0; i < 16; i++) s += (bytes[i] + 0x100).toString(16).slice(1);
  return s;
}

function dateOrEmpty(d, lunar) {
  if (!d || typeof d !== "object") return emptyDate(lunar);
  return {
    day: d.day != null ? d.day : null,
    month: d.month != null ? d.month : null,
    year: d.year != null ? d.year : null,
    lunar: !!d.lunar,
  };
}

/** A person with every field present; `fields` may leave any of them out. */
export function newMember(fields) {
  const f = fields || {};
  return {
    id: f.id || 0,
    uid: f.uid || newUid(),
    fullName: f.fullName || "",
    otherName: f.otherName || "",
    gender: f.gender === "FEMALE" ? "FEMALE" : "MALE",
    generation: f.generation != null ? f.generation : null,
    birthOrder: f.birthOrder != null ? f.birthOrder : null,
    birth: dateOrEmpty(f.birth, false),
    isDeceased: !!f.isDeceased,
    death: dateOrEmpty(f.death, false),
    fatherId: f.fatherId != null ? f.fatherId : null,
    motherId: f.motherId != null ? f.motherId : null,
    birthPlace: f.birthPlace || "",
    address: f.address || "",
    burialPlace: f.burialPlace || "",
    occupation: f.occupation || "",
    phone: f.phone || "",
    notes: f.notes || "",
    createdAt: f.createdAt || 0,
    updatedAt: f.updatedAt || 0,
  };
}

/** A couple. The order of the two ids carries no meaning; a person may have several. */
export function newMarriage(partner1Id, partner2Id, fields) {
  const f = fields || {};
  return {
    id: f.id || 0,
    uid: f.uid || newUid(),
    partner1Id: partner1Id,
    partner2Id: partner2Id,
    updatedAt: f.updatedAt || 0,
  };
}

/** The other partner of `marriage`, seen from `memberId`, or null. */
export function otherPartner(marriage, memberId) {
  if (memberId === marriage.partner1Id) return marriage.partner2Id;
  if (memberId === marriage.partner2Id) return marriage.partner1Id;
  return null;
}

export const MEMBER = "member";
export const MARRIAGE = "marriage";
export const META = "meta";
/** The family name is a single record with this uid. */
export const FAMILY_UID = "family";

/**
 * Change times. Two changes made one after the other always get different, increasing times,
 * even within the same millisecond, so the sync can tell a newer change of a record from the
 * one it is sending.
 */
let lastStamp = 0;
export function now() {
  const t = Math.max(lastStamp + 1, Date.now());
  lastStamp = t;
  return t;
}
