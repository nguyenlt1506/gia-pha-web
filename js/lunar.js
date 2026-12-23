// Vietnamese lunar calendar (âm lịch), after the astronomical algorithm published by
// Hồ Ngọc Đức (itself based on Jean Meeus, "Astronomical Algorithms"). Same as
// LunarCalendar.kt in the Android app, so both give the same dates.
//
// Almanacs were computed for UTC+8 until the end of 1967 and for UTC+7 from 1968-01-01;
// the time zone is picked by date, which matters for old death dates in a gia phả.
//
// Solar dates are {day, month, year}; lunar dates are {day, month, year, leap}.

const SYNODIC_MONTH = 29.530588853;
const NEW_MOON_EPOCH = 2415021.076998695;

const CAN = ["Giáp", "Ất", "Bính", "Đinh", "Mậu", "Kỷ", "Canh", "Tân", "Nhâm", "Quý"];
const CHI = ["Tý", "Sửu", "Dần", "Mão", "Thìn", "Tỵ", "Ngọ", "Mùi", "Thân", "Dậu", "Tuất", "Hợi"];
const WEEKDAYS = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"];

/** Integer division as in Kotlin (towards zero). */
function div(a, b) {
  return Math.trunc(a / b);
}

/** Remainder that is never negative. */
function mod(a, n) {
  return ((a % n) + n) % n;
}

/** Julian day number of a Gregorian (or, before 1582-10-15, Julian) date. */
export function julianDay(day, month, year) {
  const a = div(14 - month, 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  const jd = day + div(153 * m + 2, 5) + 365 * y + div(y, 4) - div(y, 100) + div(y, 400) - 32045;
  return jd < 2299161 ? day + div(153 * m + 2, 5) + 365 * y + div(y, 4) - 32083 : jd;
}

export function fromJulianDay(jd) {
  let b;
  let c;
  if (jd > 2299160) {
    const a = jd + 32044;
    b = div(4 * a + 3, 146097);
    c = a - div(b * 146097, 4);
  } else {
    b = 0;
    c = jd + 32082;
  }
  const d = div(4 * c + 3, 1461);
  const e = c - div(1461 * d, 4);
  const m = div(5 * e + 2, 153);
  return {
    day: e - div(153 * m + 2, 5) + 1,
    month: m + 3 - 12 * div(m, 10),
    year: b * 100 + d - 4800 + div(m, 10),
  };
}

/** Julian day of a solar date object. */
export function jdOf(date) {
  return julianDay(date.day, date.month, date.year);
}

/** 1968-01-01: from this day on the calendar is computed for UTC+7. */
const UTC7_FROM = julianDay(1, 1, 1968);

function timeZoneAt(jd) {
  return jd < UTC7_FROM ? 8 : 7;
}

/** Today on this device's calendar. */
export function today() {
  const now = new Date();
  return { day: now.getDate(), month: now.getMonth() + 1, year: now.getFullYear() };
}

export function toLunar(day, month, year) {
  const dayNumber = julianDay(day, month, year);
  const tz = timeZoneAt(dayNumber);
  const k = Math.floor((dayNumber - NEW_MOON_EPOCH) / SYNODIC_MONTH);

  // k is estimated from the mean lunation; the real new moon can come up to about 14 hours
  // later, so step back until the month has started.
  let newMoonIndex = k + 1;
  let monthStart = newMoonDay(newMoonIndex, tz);
  while (monthStart > dayNumber) {
    newMoonIndex--;
    monthStart = newMoonDay(newMoonIndex, tz);
  }

  let a11 = lunarMonth11(year, tz);
  let b11 = a11;
  let lunarYear;
  if (a11 >= monthStart) {
    lunarYear = year;
    a11 = lunarMonth11(year - 1, tz);
  } else {
    lunarYear = year + 1;
    b11 = lunarMonth11(year + 1, tz);
  }

  const lunarDay = dayNumber - monthStart + 1;
  const diff = Math.floor((monthStart - a11) / 29);
  let leap = false;
  let lunarMonth = diff + 11;
  // A lunar year longer than 365 days has a leap month; every month from it on slides back by one.
  if (b11 - a11 > 365) {
    const leapMonthDiff = leapMonthOffset(a11, tz);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) leap = true;
    }
  }
  if (lunarMonth > 12) lunarMonth -= 12;
  if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;
  return { day: lunarDay, month: lunarMonth, year: lunarYear, leap: leap };
}

export function toLunarDate(solar) {
  return toLunar(solar.day, solar.month, solar.year);
}

/**
 * Solar date of a lunar date, or null when `leap` is asked for a month that is not the leap
 * month of that year.
 */
export function toSolar(day, month, year, leap) {
  leap = !!leap;
  // The two time zones can put the leap month in different places (1917 for instance), so
  // each answer is only trusted inside its own period.
  const utc7 = toSolarJulianDay(day, month, year, leap, 7);
  if (utc7 != null && utc7 >= UTC7_FROM) return fromJulianDay(utc7);
  const utc8 = toSolarJulianDay(day, month, year, leap, 8);
  if (utc8 != null && utc8 < UTC7_FROM) return fromJulianDay(utc8);
  // Only around the change at the end of 1967.
  const either = utc7 != null ? utc7 : utc8;
  return either != null ? fromJulianDay(either) : null;
}

/** Number of days (29 or 30) of a lunar month. */
export function monthLength(month, year, leap) {
  const first = toSolar(1, month, year, leap);
  if (first == null) return 30;
  const thirtieth = toLunarDate(fromJulianDay(jdOf(first) + 29));
  return thirtieth.day === 30 ? 30 : 29;
}

/** Sexagenary name of a lunar year, e.g. 2026 -> "Bính Ngọ". */
export function yearName(lunarYear) {
  return CAN[mod(lunarYear + 6, 10)] + " " + CHI[mod(lunarYear + 8, 12)];
}

export function weekday(jd) {
  return WEEKDAYS[mod(jd + 1, 7)];
}

// ------------------------------------------------------------------------------------------
// Astronomy
// ------------------------------------------------------------------------------------------

function toSolarJulianDay(day, month, year, leap, tz) {
  let a11;
  let b11;
  if (month < 11) {
    a11 = lunarMonth11(year - 1, tz);
    b11 = lunarMonth11(year, tz);
  } else {
    a11 = lunarMonth11(year, tz);
    b11 = lunarMonth11(year + 1, tz);
  }
  const k = Math.floor(0.5 + (a11 - NEW_MOON_EPOCH) / SYNODIC_MONTH);
  let off = month - 11;
  if (off < 0) off += 12;
  if (b11 - a11 > 365) {
    const leapOff = leapMonthOffset(a11, tz);
    let leapMonth = leapOff - 2;
    if (leapMonth < 0) leapMonth += 12;
    if (leap && month !== leapMonth) return null;
    if (leap || off >= leapOff) off += 1;
  } else if (leap) {
    return null;
  }
  return newMoonDay(k + off, tz) + day - 1;
}

/** Julian day (fractional, UTC) of the k-th new moon after 1900-01-01. */
function newMoon(k) {
  const t = k / 1236.85;
  const t2 = t * t;
  const t3 = t2 * t;
  const dr = Math.PI / 180;
  let jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * t2 - 0.000000155 * t3;
  jd1 += 0.00033 * Math.sin((166.56 + 132.87 * t - 0.009173 * t2) * dr);
  // Mean anomaly of the sun, of the moon, and the moon's argument of latitude.
  const m = 359.2242 + 29.10535608 * k - 0.0000333 * t2 - 0.00000347 * t3;
  const mpr = 306.0253 + 385.81691806 * k + 0.0107306 * t2 + 0.00001236 * t3;
  const f = 21.2964 + 390.67050646 * k - 0.0016528 * t2 - 0.00000239 * t3;
  let c1 = (0.1734 - 0.000393 * t) * Math.sin(m * dr) + 0.0021 * Math.sin(2 * dr * m);
  c1 = c1 - 0.4068 * Math.sin(mpr * dr) + 0.0161 * Math.sin(dr * 2 * mpr);
  c1 = c1 - 0.0004 * Math.sin(dr * 3 * mpr);
  c1 = c1 + 0.0104 * Math.sin(dr * 2 * f) - 0.0051 * Math.sin(dr * (m + mpr));
  c1 = c1 - 0.0074 * Math.sin(dr * (m - mpr)) + 0.0004 * Math.sin(dr * (2 * f + m));
  c1 = c1 - 0.0004 * Math.sin(dr * (2 * f - m)) - 0.0006 * Math.sin(dr * (2 * f + mpr));
  c1 = c1 + 0.001 * Math.sin(dr * (2 * f - mpr)) + 0.0005 * Math.sin(dr * (2 * mpr + m));
  const deltaT = t < -11
    ? 0.001 + 0.000839 * t + 0.0002261 * t2 - 0.00000845 * t3 - 0.000000081 * t * t3
    : -0.000278 + 0.000265 * t + 0.000262 * t2;
  return jd1 + c1 - deltaT;
}

/** Apparent longitude of the sun, in radians, at the given Julian day. */
function sunLongitude(jdn) {
  const t = (jdn - 2451545.0) / 36525;
  const t2 = t * t;
  const dr = Math.PI / 180;
  const m = 357.5291 + 35999.0503 * t - 0.0001559 * t2 - 0.00000048 * t * t2;
  const l0 = 280.46645 + 36000.76983 * t + 0.0003032 * t2;
  let dl = (1.9146 - 0.004817 * t - 0.000014 * t2) * Math.sin(dr * m);
  dl += (0.019993 - 0.000101 * t) * Math.sin(dr * 2 * m) + 0.00029 * Math.sin(dr * 3 * m);
  let l = (l0 + dl) * dr;
  l -= Math.PI * 2 * Math.floor(l / (Math.PI * 2));
  return l;
}

/** Which 30-degree sector the sun is in at local midnight starting `dayNumber`. */
function sunSector(dayNumber, tz) {
  return Math.floor(sunLongitude(dayNumber - 0.5 - tz / 24) / Math.PI * 6);
}

/** Local day on which the k-th new moon falls. */
function newMoonDay(k, tz) {
  return Math.floor(newMoon(k) + 0.5 + tz / 24);
}

/** First day of lunar month 11 (the month containing the winter solstice) of `year`. */
function lunarMonth11(year, tz) {
  const off = julianDay(31, 12, year) - 2415021;
  const k = Math.floor(off / SYNODIC_MONTH);
  const nm = newMoonDay(k, tz);
  return sunSector(nm, tz) >= 9 ? newMoonDay(k - 1, tz) : nm;
}

/** Offset of the leap month after month 11 starting at `a11`: the first month without a major solar term. */
function leapMonthOffset(a11, tz) {
  const k = Math.floor((a11 - NEW_MOON_EPOCH) / SYNODIC_MONTH + 0.5);
  let last;
  let i = 1;
  let arc = sunSector(newMoonDay(k + i, tz), tz);
  do {
    last = arc;
    i++;
    arc = sunSector(newMoonDay(k + i, tz), tz);
  } while (arc !== last && i < 14);
  return i - 1;
}
