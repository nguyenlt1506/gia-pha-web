// Events of the family that whoever manages it announces to everyone (thanh minh, họp họ,
// đóng góp…): the day they fall on, how they read, the form's checks, and what goes into a
// calendar (Events.kt).

import * as Lunar from "./lunar.js";
import { validateDate, solarWithWeekday, countdownText, daysInSolarMonth, formatDate, two } from "./dates.js";

/** How far ahead an event may be planned. */
export const MAX_YEARS_AHEAD = 100;

/** "8", "8h", "8h30", "8:30", "14.30", "14,30" (the number pad of a Vietnamese iPhone)… */
const TIME = /^(\d{1,2})\s*(?:[:.,hH]\s*(\d{1,2})?)?\s*$/;

/** The time typed in the form as "HH:mm"; "" when nothing was typed, null when it cannot be read. */
export function parseTime(text) {
  const t = String(text == null ? "" : text).trim();
  if (t === "") return "";
  const m = TIME.exec(t);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = m[2] != null ? Number(m[2]) : 0;
  if (hour > 23 || minute > 59) return null;
  return two(hour) + ":" + two(minute);
}

/** "08:30" as people write it: "8:30". "" when there is no time. */
export function timeText(time) {
  const m = /^(\d{2}):(\d{2})$/.exec(time || "");
  return m ? Number(m[1]) + ":" + m[2] : "";
}

/**
 * The checks of the event form. `f` holds the title, the date as numbers, the time as typed
 * and `yearly`. Returns {title, date, time, hasAny}: an error message or null for each.
 */
export function validateEvent(f, today) {
  const title = String(f.title || "").trim() === "" ? "Hãy nhập tiêu đề." : null;
  const d = f.date;
  let date = null;
  if (d.day == null || d.month == null) date = "Hãy nhập ngày và tháng.";
  else if (d.year == null && !f.yearly) date = "Hãy nhập năm, hoặc chọn Lặp lại hằng năm.";
  else date = validateDate(d, today.year + MAX_YEARS_AHEAD);
  const time = parseTime(f.time) == null ? "Giờ chưa đúng, ví dụ 8:00 hoặc 14:30." : null;
  return { title: title, date: date, time: time, hasAny: !!(title || date || time) };
}

/** The solar day of day/month of `d` in `year` (a lunar year when `d` is lunar). */
function dayIn(d, year) {
  if (d.lunar) return Lunar.toSolar(Math.min(d.day, Lunar.monthLength(d.month, year)), d.month, year);
  return { day: Math.min(d.day, daysInSolarMonth(d.month, year)), month: d.month, year: year };
}

function usable(d) {
  return d && d.day != null && d.month != null && d.month >= 1 && d.month <= 12 &&
    d.day >= 1 && d.day <= (d.lunar ? 30 : 31);
}

/**
 * The day `event` falls on, seen from `today`: {date (solar), daysLeft}. A yearly event gives
 * its next day, today included, and never one before its first year; a one-time event gives
 * its own day even when it is over (daysLeft < 0). Null when the date is incomplete. As for
 * the giỗ, a lunar 30th falls on the 29th in months of 29 days, and leap months are not used;
 * the 29th of February falls on the 28th in other years.
 */
export function occurrence(event, today) {
  const d = event.date;
  if (!usable(d)) return null;
  const todayJd = Lunar.jdOf(today);
  let date = null;
  if (!event.yearly) {
    if (d.year == null) return null;
    date = dayIn(d, d.year);
  } else {
    const thisYear = d.lunar ? Lunar.toLunarDate(today).year : today.year;
    const start = d.year != null && d.year > thisYear ? d.year : thisYear;
    for (let year = start; year <= start + 2 && date == null; year++) {
      const s = dayIn(d, year);
      if (s && Lunar.jdOf(s) >= todayJd) date = s;
    }
  }
  return date ? { date: date, daysLeft: Lunar.jdOf(date) - todayJd } : null;
}

/**
 * Every event with its day, as listed: the coming ones soonest first, then the ones that are
 * over, latest first, then any whose day cannot be known. [{event, date, daysLeft}]
 */
export function eventList(events, today) {
  const coming = [];
  const over = [];
  const unknown = [];
  for (const e of events) {
    const o = occurrence(e, today);
    const item = { event: e, date: o ? o.date : null, daysLeft: o ? o.daysLeft : null };
    if (!o) unknown.push(item);
    else if (o.daysLeft >= 0) coming.push(item);
    else over.push(item);
  }
  function byTitle(a, b) {
    return a.event.title.localeCompare(b.event.title, "vi") || (a.event.createdAt - b.event.createdAt);
  }
  coming.sort(function (a, b) { return (a.daysLeft - b.daysLeft) || byTitle(a, b); });
  over.sort(function (a, b) { return (b.daysLeft - a.daysLeft) || byTitle(a, b); });
  unknown.sort(byTitle);
  return coming.concat(over, unknown);
}

/** "ngày 10 tháng 3 âm lịch" for a lunar date, else null. */
export function lunarDayText(d) {
  return d && d.lunar && d.day != null && d.month != null ? "ngày " + d.day + " tháng " + d.month + " âm lịch" : null;
}

/** "Thứ bảy, 17/04/2027 · 8:00 · ngày 10 tháng 3 âm lịch"; `date` is the day it falls on. */
export function eventWhen(event, date) {
  const parts = [date ? solarWithWeekday(date) : formatDate(event.date)];
  const time = timeText(event.time);
  if (time) parts.push(time);
  const lunar = lunarDayText(event.date);
  if (lunar) parts.push(lunar);
  return parts.filter(function (p) { return p; }).join(" · ");
}

/** "Hôm nay", "Ngày mai", "Còn 5 ngày" or "Đã qua", with " · Hằng năm" for a yearly event. */
export function eventCountdown(event, daysLeft) {
  const when = daysLeft == null ? "Chưa rõ ngày" : daysLeft < 0 ? "Đã qua" : countdownText(daysLeft);
  return event.yearly ? when + " · Hằng năm" : when;
}

// ------------------------------------------------------------------------------------------
// Calendars: an .ics file (iPhone, iPad, Outlook…) and a Google Calendar link
// ------------------------------------------------------------------------------------------

/** How many years of a yearly lunar event go into the calendar file (calendars repeat only solar dates). */
export const LUNAR_YEARS_IN_FILE = 10;

/**
 * The text put with the event in a calendar: its details and, for a lunar date, which day it
 * is. `everyYear`: a single entry stands for a yearly lunar event, so the note says the app
 * reminds of the following years.
 */
export function calendarNote(event, everyYear) {
  const lines = [];
  const details = String(event.details || "").trim();
  if (details) lines.push(details);
  if (event.date.lunar) {
    lines.push("Ngày " + event.date.day + " tháng " + event.date.month + " âm lịch.");
    if (everyYear && event.yearly) lines.push("Các năm sau, ứng dụng Gia Phả sẽ nhắc theo âm lịch.");
  }
  return lines.join("\n");
}

function ymd(d) {
  return String(d.year).padStart(4, "0") + two(d.month) + two(d.day);
}

function nextDay(d) {
  return Lunar.fromJulianDay(Lunar.jdOf(d) + 1);
}

/** Start and end as calendars write them, the event lasting all day or one hour. */
function span(event, date) {
  const m = /^(\d{2}):(\d{2})$/.exec(event.time || "");
  if (!m) return { allDay: true, start: ymd(date), end: ymd(nextDay(date)) };
  const startMin = Number(m[1]) * 60 + Number(m[2]);
  const endMin = startMin + 60;
  const endDate = endMin >= 24 * 60 ? nextDay(date) : date;
  const e = endMin % (24 * 60);
  return {
    allDay: false,
    start: ymd(date) + "T" + m[1] + m[2] + "00",
    end: ymd(endDate) + "T" + two(Math.floor(e / 60)) + two(e % 60) + "00",
  };
}

function icsText(s) {
  return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

function utf8Length(ch) {
  const c = ch.codePointAt(0);
  return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
}

/** Lines of a calendar file are folded at 75 bytes, never inside a letter. */
function foldLine(line) {
  const out = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const n = utf8Length(ch);
    if (bytes + n > 75) {
      out.push(current);
      current = " ";
      bytes = 1;
    }
    current += ch;
    bytes += n;
  }
  out.push(current);
  return out.join("\r\n");
}

function utcStamp(ms) {
  const t = new Date(ms);
  return t.getUTCFullYear() + two(t.getUTCMonth() + 1) + two(t.getUTCDate()) + "T" +
    two(t.getUTCHours()) + two(t.getUTCMinutes()) + two(t.getUTCSeconds()) + "Z";
}

/**
 * A calendar file (.ics) for `event`, null when its day is unknown. A solar yearly event
 * repeats every year; a lunar yearly one gets its next LUNAR_YEARS_IN_FILE days, since
 * calendars cannot follow the lunar calendar. A reminder comes at 9:00 the day before (all-day
 * events) or one day ahead.
 */
export function icsFile(event, today, nowMs) {
  const o = occurrence(event, today);
  if (!o) return null;
  let days = [o.date];
  if (event.yearly && event.date.lunar) {
    const first = Lunar.toLunarDate(o.date).year;
    days = [];
    for (let k = 0; k < LUNAR_YEARS_IN_FILE; k++) {
      const s = dayIn(event.date, first + k);
      if (s) days.push(s);
    }
  }
  const repeat = event.yearly && !event.date.lunar;
  const note = calendarNote(event, false);
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Gia Pha//Su kien cua ho//VI", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  days.forEach(function (date, i) {
    const s = span(event, date);
    lines.push("BEGIN:VEVENT");
    lines.push("UID:" + event.uid + (days.length > 1 ? "-" + (i + 1) : "") + "@giapha");
    lines.push("DTSTAMP:" + utcStamp(nowMs));
    lines.push("SUMMARY:" + icsText(event.title));
    if (note) lines.push("DESCRIPTION:" + icsText(note));
    lines.push(s.allDay ? "DTSTART;VALUE=DATE:" + s.start : "DTSTART:" + s.start);
    lines.push(s.allDay ? "DTEND;VALUE=DATE:" + s.end : "DTEND:" + s.end);
    if (repeat) lines.push("RRULE:FREQ=YEARLY");
    lines.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + icsText(event.title),
      "TRIGGER:" + (s.allDay ? "-PT15H" : "-P1D"), "END:VALARM");
    lines.push("END:VEVENT");
  });
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

/** A link that opens Google Calendar with the event filled in (its next day), null when unknown. */
export function googleCalendarUrl(event, today) {
  const o = occurrence(event, today);
  if (!o) return null;
  const s = span(event, o.date);
  let url = "https://calendar.google.com/calendar/render?action=TEMPLATE" +
    "&text=" + encodeURIComponent(event.title) +
    "&dates=" + s.start + "/" + s.end;
  const note = calendarNote(event, true);
  if (note) url += "&details=" + encodeURIComponent(note);
  if (event.yearly && !event.date.lunar) url += "&recur=" + encodeURIComponent("RRULE:FREQ=YEARLY");
  return url;
}
