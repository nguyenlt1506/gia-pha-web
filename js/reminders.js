// When to remind about death anniversaries (GioReminders.kt). Every giỗ gets one reminder as
// soon as it is `daysBefore` days away or closer, and one more on the day itself. What was
// shown is remembered by key, so a day the app was not opened is caught up the next time and
// opening it twice on the same day never repeats a reminder.

import { upcomingGio, solarWithWeekday } from "./dates.js";
import { jdOf } from "./lunar.js";

export function reminderTitle(o) {
  const name = o.member.fullName;
  if (o.daysLeft === 0) return "Hôm nay giỗ " + name;
  if (o.daysLeft === 1) return "Ngày mai giỗ " + name;
  return "Còn " + o.daysLeft + " ngày đến giỗ " + name;
}

/** "Thứ bảy, 26/12/2026 · ngày 8 tháng 7 âm lịch · giỗ lần thứ 36" */
export function reminderText(o) {
  const parts = [solarWithWeekday(o.date), "ngày " + o.gio.day + " tháng " + o.gio.month + " âm lịch"];
  if (o.nth != null) parts.push(o.nth === 1 ? "giỗ đầu" : "giỗ lần thứ " + o.nth);
  return parts.join(" · ");
}

/** Reminders to show now: [{occurrence, key}]. */
export function dueReminders(data, today, daysBefore, alreadySent) {
  const sent = new Set(alreadySent || []);
  const out = [];
  for (const o of upcomingGio(data, today)) {
    if (o.daysLeft < 0 || o.daysLeft > daysBefore) continue;
    const kind = o.daysLeft === 0 ? "day" : "ahead";
    const key = o.member.uid + "@" + jdOf(o.date) + ":" + kind;
    if (!sent.has(key)) out.push({ occurrence: o, key: key });
  }
  return out;
}

/** Drops the keys of anniversaries that are over, so the list never grows. */
export function stillNeeded(keys, today) {
  const todayJd = jdOf(today);
  return (keys || []).filter(function (key) {
    const at = key.indexOf("@");
    const colon = key.indexOf(":", at + 1);
    if (at < 0 || colon < 0) return false;
    const day = Number(key.slice(at + 1, colon));
    return isFinite(day) && day >= todayJd;
  });
}
