// Vietnamese text helpers (VnText.kt).

const SPACES = /\s+/;
const SPACES_ALL = /\s+/g;
const COMBINING_MARKS = /[\u0300-\u036f]+/g;

/** Lowercase and without accents: "Nguyễn Văn Đức" -> "nguyen van duc". */
export function fold(text) {
  const lower = String(text == null ? "" : text).toLowerCase().replace(/đ/g, "d");
  return lower.normalize("NFD").replace(COMBINING_MARKS, "");
}

/** True when every word of `query` appears in `text`, ignoring case and accents. */
export function matches(text, query) {
  const words = fold(query).split(SPACES).filter(function (w) { return w.length > 0; });
  if (words.length === 0) return true;
  const target = fold(text);
  return words.every(function (w) { return target.indexOf(w) >= 0; });
}

function words(text) {
  return String(text == null ? "" : text).trim().split(SPACES).filter(function (w) { return w.length > 0; });
}

/** First letter of the given name (the last word), for avatars: "Nguyễn Văn An" -> "A". */
export function initial(fullName) {
  const parts = words(String(fullName || "").normalize("NFC"));
  if (parts.length === 0) return "?";
  return parts[parts.length - 1].charAt(0).toUpperCase();
}

/** Family name (the first word): "Nguyễn Văn An" -> "Nguyễn". */
export function surname(fullName) {
  const parts = words(fullName);
  return parts.length ? parts[0] : "";
}

/** Trims and collapses runs of spaces. */
export function clean(text) {
  return String(text == null ? "" : text).trim().replace(SPACES_ALL, " ");
}

function isLetter(c) {
  return c.toLowerCase() !== c.toUpperCase();
}

/**
 * Capital first letter for every word of a name, the rest left as typed:
 * "nguyễn văn an" -> "Nguyễn Văn An", "(tư)" -> "(Tư)". Keeps the length, so it can also be
 * applied while the name is being typed without moving the cursor.
 */
export function capitalizeWords(text) {
  const s = String(text == null ? "" : text);
  let out = "";
  let wordStart = true;
  for (let i = 0; i < s.length; i++) {
    let c = s.charAt(i);
    if (/\s/.test(c)) {
      wordStart = true;
    } else if (!wordStart) {
      // inside a word: left as typed
    } else if (isLetter(c)) {
      const upper = c.toUpperCase();
      if (upper.length === 1) c = upper;
      wordStart = false;
    } else if (/[0-9]/.test(c)) {
      wordStart = false;
    }
    // Brackets and quotes before a word: wait for its first letter.
    out += c;
  }
  return out;
}

/** How a name is stored: single spaces, capital first letters. */
export function cleanName(text) {
  return capitalizeWords(clean(text));
}
