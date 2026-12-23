// The "Ngày giỗ" tab (AnniversaryScreen.kt): every known death anniversary, soonest first,
// and the reminders. A web page cannot wake itself up on an iPhone, so the reminders are shown
// when the app is opened instead of as notifications.

import { h, clear, topBar, icon, emptyState, switchControl, dialog } from "./dom.js";
import * as Lunar from "../lunar.js";
import { upcomingGio, gioOf, solarWithWeekday, countdownText } from "../dates.js";
import { dueReminders, stillNeeded, reminderTitle, reminderText } from "../reminders.js";
import { DAYS_BEFORE_CHOICES } from "../settings.js";

export function GioScreen(ctx) {
  const bar = topBar({ title: "Ngày giỗ", subtitle: "Sắp xếp theo ngày gần nhất" });
  const body = h("div", { class: "screen-body" });
  const el = h("div", { class: "screen" }, bar, body);
  let shownKey = null;
  let shownData = null;

  function update() {
    const data = ctx.family();
    const today = Lunar.today();
    const s = ctx.settings.value;
    // Redrawn when the family, the reminder settings or the day change.
    const key = [Lunar.jdOf(today), s.gioReminders, s.gioDaysBefore].join("|");
    if (data === shownData && key === shownKey) return;
    shownData = data;
    shownKey = key;

    const list = upcomingGio(data, today);
    const missing = data.members.filter(function (m) { return m.isDeceased && !gioOf(m); }).length;
    const top = body.scrollTop;
    clear(body);
    if (list.length === 0) {
      body.appendChild(emptyState("calendar", "Chưa có ngày giỗ", missing > 0
        ? "Có " + missing + " người đã mất nhưng chưa có ngày mất. Hãy nhập ngày mất " +
          "(âm lịch: chỉ cần ngày và tháng) để ứng dụng tính ngày giỗ."
        : "Khi bạn nhập ngày mất cho người đã khuất, ngày giỗ hằng năm sẽ hiện ở đây."));
      return;
    }
    const content = h("div", { class: "content padded" },
      todayCard(today),
      h("div", { style: "height:10px" }),
      reminderCard(ctx),
      h("div", { style: "height:10px" }),
      list.map(function (o) { return gioCard(o); }),
      missing > 0 ? h("div", { class: "gio-missing" }, missing + " người đã mất chưa có ngày mất nên chưa tính được ngày giỗ.") : null,
      h("div", { style: "height:8px" }));
    body.appendChild(content);
    body.scrollTop = top;
  }

  function gioCard(o) {
    const soon = o.daysLeft <= 7;
    const extra = [o.nth != null ? (o.nth === 1 ? "Giỗ đầu" : "Giỗ lần thứ " + o.nth) : null,
      o.member.generation != null ? "Đời " + o.member.generation : null].filter(function (s) { return s; }).join(" · ");
    const count = o.daysLeft <= 1
      ? h("div", { class: "gio-count soon" }, h("div", { class: "gio-count-today" }, countdownText(o.daysLeft)))
      : h("div", { class: "gio-count" + (soon ? " soon" : "") },
        h("div", { class: "gio-count-number" }, String(o.daysLeft)),
        h("div", { class: "gio-count-word" }, "ngày nữa"));
    return h("button", { type: "button", class: "gio-card", onClick: function () { ctx.open("/member/" + o.member.id); } },
      h("div", { class: "gio-date" + (soon ? " soon" : "") },
        h("div", { class: "gio-date-day" }, o.gio.day + "/" + o.gio.month),
        h("div", { class: "gio-date-cal" }, "âm lịch")),
      h("div", { class: "gio-texts" },
        h("div", { class: "gio-name" }, o.member.fullName),
        h("div", { class: "gio-when" }, solarWithWeekday(o.date)),
        extra ? h("div", { class: "gio-extra" }, extra) : null),
      count);
  }

  return { el: el, update: update };
}

function todayCard(today) {
  const lunar = Lunar.toLunarDate(today);
  return h("div", { class: "today-card" },
    h("div", { class: "today-label" }, "Hôm nay"),
    h("div", { class: "today-date" }, solarWithWeekday(today)),
    h("div", { class: "today-lunar" }, "Âm lịch: ngày " + lunar.day + " tháng " + lunar.month + (lunar.leap ? " nhuận" : "") +
      " năm " + Lunar.yearName(lunar.year)));
}

/** On/off switch for the reminders, how early the first one comes, and a sample. */
function reminderCard(ctx) {
  const s = ctx.settings.value;
  const enabled = !!s.gioReminders;
  const head = h("button", { type: "button", class: "reminder-head", role: "switch", "aria-checked": enabled ? "true" : "false" },
    icon("bell"),
    h("div", { class: "reminder-texts" },
      h("div", { class: "reminder-title" }, "Nhắc ngày giỗ"),
      h("div", { class: "reminder-sub" }, enabled
        ? "Báo trước " + s.gioDaysBefore + " ngày và đúng ngày giỗ, khi bạn mở Gia Phả."
        : "Đang tắt. Bật để Gia Phả nhắc trước ngày giỗ mỗi khi bạn mở.")),
    switchControl(enabled));
  head.addEventListener("click", function () {
    ctx.settings.update({ gioReminders: !enabled });
    if (!enabled) showDueReminders(ctx);
  });
  const card = h("div", { class: "card outlined" }, head);
  if (enabled) {
    card.appendChild(h("div", { class: "reminder-options" },
      h("div", { class: "note", style: "padding:0" }, "Báo trước bao nhiêu ngày:"),
      h("div", { class: "chips" }, DAYS_BEFORE_CHOICES.map(function (days) {
        return h("button", {
          type: "button",
          class: "chip" + (days === s.gioDaysBefore ? " selected" : ""),
          onClick: function () {
            ctx.settings.update({ gioDaysBefore: days });
            showDueReminders(ctx);
          },
        }, days + " ngày");
      })),
      h("div", { class: "reminder-sub" },
        "Trang web trên iPhone, iPad không tự báo khi đang đóng, nên lời nhắc hiện lúc bạn mở Gia Phả."),
      h("button", { type: "button", class: "btn btn-text", style: "margin-left:-12px", onClick: function () { sampleReminder(ctx); } },
        h("span", null, "Xem thử lời nhắc"))));
  }
  return card;
}

function sampleReminder(ctx) {
  const list = upcomingGio(ctx.family(), Lunar.today());
  const content = h("div", { class: "dialog-text reminder-list" });
  if (list.length) {
    content.appendChild(reminderItem(list[0]));
  }
  content.appendChild(h("div", null, "Lời nhắc ngày giỗ sẽ hiện như thế này mỗi khi bạn mở Gia Phả, trong những ngày sắp tới giỗ."));
  dialog({ title: "Thử nhắc ngày giỗ", content: content, actions: [{ label: "Đóng" }] });
}

function reminderItem(o) {
  return h("div", null,
    h("div", { class: "reminder-item-title" }, reminderTitle(o)),
    h("div", null, reminderText(o)));
}

/**
 * Shows the reminders that are due (giỗ within the chosen number of days, and on the day
 * itself), each only once. Called when the app opens or comes back to the screen.
 */
export function showDueReminders(ctx) {
  const today = Lunar.today();
  const sources = ctx.reminderSources();
  const groups = [];
  for (const source of sources) {
    // Each book has its own reminder settings (Ngày giỗ tab of that book).
    const s = source.settings.value;
    if (!s.gioReminders) continue;
    const kept = stillNeeded(s.gioSent, today);
    const due = dueReminders(source.family(), today, s.gioDaysBefore, kept);
    if (due.length === 0) {
      if (kept.length !== (s.gioSent || []).length) source.settings.update({ gioSent: kept });
      continue;
    }
    source.settings.update({ gioSent: kept.concat(due.map(function (d) { return d.key; })) });
    groups.push({ title: source.title, due: due });
  }
  if (groups.length === 0) return;
  const named = sources.length > 1;
  const content = h("div", { class: "dialog-text reminder-list" },
    groups.map(function (g) {
      return [named ? h("div", { class: "reminder-book" }, g.title) : null]
        .concat(g.due.map(function (d) { return reminderItem(d.occurrence); }));
    }));
  dialog({
    title: "Nhắc ngày giỗ",
    content: content,
    actions: [
      { label: "Đóng" },
      { label: "Xem ngày giỗ", bold: true, onClick: function () { ctx.openTab("gio"); } },
    ],
  });
}
