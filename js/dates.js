// Dates that may be incomplete or lunar, death anniversaries (giỗ), life span and age
// (Dates.kt). A date is {day, month, year, lunar}; every part may be null.

import * as Lunar from "./lunar.js";

export function emptyDate(lunar) {
  return { day: null, month: null, year: null, lunar: !!lunar };
}

export function isEmptyDate(d) {
  return !d || (d.day == null && d.month == null && d.year == null);
}

export function two(n) {
  const s = String(n);
  return s.length < 2 ? "0" + s : s;
}

/** "05/03/1950", "05/03", "tháng 3/1950" or "năm 1950", without the calendar name. */
export function formatShort(date) {
  const d = date.day;
  const m = date.month;
  const y = date.year;
  if (d != null && m != null && y != null) return two(d) + "/" + two(m) + "/" + y;
  if (d != null && m != null) return two(d) + "/" + two(m);
  if (m != null && y != null) return "tháng " + m + "/" + y;
  if (y != null) return "năm " + y;
  if (m != null) return "tháng " + m;
  return "";
}

/** E.g. "05/03/1950 (âm lịch)", or just "năm 1950" when only the year is known. */
export function formatDate(date) {
  if (isEmptyDate(date)) return "";
  if (date.day == null && date.month == null) return formatShort(date);
  return formatShort(date) + (date.lunar ? " (âm lịch)" : " (dương lịch)");
}

/** "Thứ tư, 23/12/2026" */
export function solarWithWeekday(s) {
  return Lunar.weekday(Lunar.jdOf(s)) + ", " + two(s.day) + "/" + two(s.month) + "/" + s.year;
}

/** "26/03 năm Canh Dần", "01/06 nhuận năm Ất Tỵ" */
export function lunarText(l) {
  return two(l.day) + "/" + two(l.month) + (l.leap ? " nhuận" : "") + " năm " + Lunar.yearName(l.year);
}

/** The same day on the other calendar, e.g. "Âm lịch: 26/03 năm Canh Dần", when the date is complete. */
export function convertedText(date) {
  const d = date.day;
  const m = date.month;
  const y = date.year;
  if (d == null || m == null || y == null) return null;
  if (validateDate(date) != null) return null;
  if (date.lunar) {
    if (d > Lunar.monthLength(m, y)) return "Tháng " + m + " âm lịch năm " + y + " chỉ có 29 ngày";
    const s = Lunar.toSolar(d, m, y);
    return s ? "Dương lịch: " + solarWithWeekday(s) : null;
  }
  return "Âm lịch: " + lunarText(Lunar.toLunar(d, m, y));
}

function isLeapYear(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

/** Days of a solar month; February has 29 when the year is not known. */
export function daysInSolarMonth(month, year) {
  if (month === 2) return year == null || isLeapYear(year) ? 29 : 28;
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
  return 31;
}

/** A Vietnamese error message, or null when `date` is acceptable. */
export function validateDate(date, maxYear) {
  if (maxYear == null) maxYear = Lunar.today().year;
  const d = date.day;
  const m = date.month;
  const y = date.year;
  if (d == null && m == null && y == null) return null;
  if (d != null && m == null) return "Đã có ngày thì cần nhập cả tháng";
  if (m != null && (m < 1 || m > 12)) return "Tháng phải từ 1 đến 12";
  if (y != null && (y < 1 || y > maxYear)) return "Năm phải từ 1 đến " + maxYear;
  if (d != null && m != null) {
    if (date.lunar) {
      if (d < 1 || d > 30) return "Ngày âm lịch phải từ 1 đến 30";
    } else {
      const max = daysInSolarMonth(m, y);
      if (d < 1 || d > max) return "Tháng " + m + " chỉ có " + max + " ngày";
    }
  }
  return null;
}

// ------------------------------------------------------------------------------------------
// Death anniversaries (ngày giỗ)
// ------------------------------------------------------------------------------------------

/**
 * The giỗ of a deceased person: {day, month, deathLunarYear} on the lunar calendar,
 * converted when the death date was entered in solar. Null when it cannot be known.
 */
export function gioOf(member) {
  if (!member.isDeceased) return null;
  const d = member.death || emptyDate();
  if (d.day == null || d.month == null) return null;
  if (validateDate(d) != null) return null;
  if (d.lunar) return { day: d.day, month: d.month, deathLunarYear: d.year };
  if (d.year == null) return null;
  const lunar = Lunar.toLunar(d.day, d.month, d.year);
  return { day: lunar.day, month: lunar.month, deathLunarYear: lunar.year };
}

/**
 * The next solar date, on or after `today`, on which `gio` falls, with its lunar year.
 * A death on the 30th is remembered on the 29th in years whose month has only 29 days, and
 * a death in a leap month is remembered in the regular month of the same number.
 */
export function nextGio(gio, today) {
  const todayJd = Lunar.jdOf(today);
  const startYear = Lunar.toLunarDate(today).year;
  for (let year = startYear; year <= startYear + 2; year++) {
    const day = Math.min(gio.day, Lunar.monthLength(gio.month, year));
    const date = Lunar.toSolar(day, gio.month, year);
    if (date == null) continue;
    if (Lunar.jdOf(date) >= todayJd) return { date: date, lunarYear: year };
  }
  // Not reachable: every lunar month comes round within two lunar years.
  return { date: today, lunarYear: startYear };
}

/** Every known giỗ, soonest first: {member, gio, date, lunarYear, daysLeft, nth}. */
export function upcomingGio(data, today) {
  const todayJd = Lunar.jdOf(today);
  const list = [];
  for (const m of data.members) {
    const gio = gioOf(m);
    if (!gio) continue;
    const next = nextGio(gio, today);
    const nth = gio.deathLunarYear != null ? next.lunarYear - gio.deathLunarYear : null;
    list.push({
      member: m,
      gio: gio,
      date: next.date,
      lunarYear: next.lunarYear,
      daysLeft: Lunar.jdOf(next.date) - todayJd,
      // 1 = giỗ đầu. Null when the year of death is unknown.
      nth: nth != null && nth > 0 ? nth : null,
    });
  }
  const big = Number.MAX_SAFE_INTEGER;
  list.sort(function (a, b) {
    return (a.daysLeft - b.daysLeft) ||
      ((a.member.generation != null ? a.member.generation : big) - (b.member.generation != null ? b.member.generation : big)) ||
      (a.member.id - b.member.id);
  });
  return list;
}

export function countdownText(days) {
  if (days === 0) return "Hôm nay";
  if (days === 1) return "Ngày mai";
  return "Còn " + days + " ngày";
}

// ------------------------------------------------------------------------------------------
// Life span and age
// ------------------------------------------------------------------------------------------

/** The years alone: "1920 – 1990", "1920 – ?", "Sinh năm 1950", or "" when none is known. */
export function lifeYears(m) {
  const b = m.birth ? m.birth.year : null;
  const d = m.death ? m.death.year : null;
  if (m.isDeceased && b != null && d != null) return b + " – " + d;
  if (m.isDeceased && b != null) return b + " – ?";
  if (m.isDeceased && d != null) return "? – " + d;
  if (!m.isDeceased && b != null) return "Sinh năm " + b;
  return "";
}

/** "1920 – 1990", "Sinh năm 1950", "Đã mất"... for lists. */
export function lifeSpan(m) {
  return lifeYears(m) || (m.isDeceased ? "Đã mất" : "");
}

/**
 * The age at death written in family records: tuổi âm, year of death − year of birth + 1.
 * Null when a year is missing.
 */
function ageAtDeath(m) {
  const b = m.birth ? m.birth.year : null;
  const d = m.death ? m.death.year : null;
  if (b == null || d == null) return null;
  const age = d - b + 1;
  return age > 0 ? age : null;
}

/** "hưởng thọ" from 60 on, "hưởng dương" below. */
function ageAtDeathWord(age) {
  return age >= 60 ? "hưởng thọ" : "hưởng dương";
}

/**
 * [label, value] for the age row. For the deceased this is the traditional age written in
 * family records (see ageAtDeath), called "hưởng thọ" from 60 on and "hưởng dương" below.
 */
export function ageInfo(m, currentYear) {
  if (m.isDeceased) {
    const age = ageAtDeath(m);
    if (age == null) return null;
    const word = ageAtDeathWord(age);
    return [word.charAt(0).toUpperCase() + word.slice(1), age + " tuổi (tuổi âm)"];
  }
  const b = m.birth ? m.birth.year : null;
  if (b == null) return null;
  const age = currentYear - b;
  return age >= 0 ? ["Tuổi", age + " tuổi"] : null;
}

/**
 * Whether the person is alive, for the tree: "Còn sống · 46 tuổi", "Đã mất · hưởng thọ 76",
 * "Đã mất · hưởng dương 41", or "Còn sống" / "Đã mất" when the years are not known.
 */
export function lifeStatus(m, currentYear) {
  if (m.isDeceased) {
    const age = ageAtDeath(m);
    return age == null ? "Đã mất" : "Đã mất · " + ageAtDeathWord(age) + " " + age;
  }
  const info = ageInfo(m, currentYear);
  return info ? "Còn sống · " + info[1] : "Còn sống";
}
