// The "Giỗ & sự kiện" tab (AnniversaryScreen.kt): the events of the family announced by whoever
// manages it, every known death anniversary, soonest first, and the reminders. A web page cannot
// wake itself up on an iPhone, so the reminders are shown when the app is opened instead of as
// notifications.

import { h, clear, topBar, icon, button, switchControl, dialog } from "./dom.js";
import * as Lunar from "../lunar.js";
import { upcomingGio, gioOf, solarWithWeekday, countdownText, formatDate } from "../dates.js";
import { eventList, eventWhen, eventCountdown, timeText, icsFile, googleCalendarUrl, LUNAR_YEARS_IN_FILE } from "../events.js";
import {
  dueReminders, dueEventReminders, stillNeeded, reminderTitle, reminderText, eventReminderTitle, eventReminderText,
} from "../reminders.js";
import { DAYS_BEFORE_CHOICES } from "../settings.js";

export function GioScreen(ctx) {
  const bar = topBar({ title: "Ngày giỗ & sự kiện", subtitle: "Sắp xếp theo ngày gần nhất" });
  const body = h("div", { class: "screen-body" });
  const el = h("div", { class: "screen" }, bar, body);
  let shownKey = null;
  let shownData = null;
  let shownEvents = null;

  function update() {
    const data = ctx.family();
    const events = ctx.events();
    const today = Lunar.today();
    const s = ctx.settings.value;
    // Redrawn when the family, the events, who may edit, the reminder settings or the day change.
    const key = [Lunar.jdOf(today), s.gioReminders, s.gioDaysBefore, ctx.canEdit()].join("|");
    if (data === shownData && events === shownEvents && key === shownKey) return;
    shownData = data;
    shownEvents = events;
    shownKey = key;

    const list = upcomingGio(data, today);
    const missing = data.members.filter(function (m) { return m.isDeceased && !gioOf(m); }).length;
    const top = body.scrollTop;
    clear(body);
    const content = h("div", { class: "content padded" },
      todayCard(today),
      h("div", { style: "height:10px" }),
      reminderCard(ctx),
      eventsSection(events, today),
      h("div", { class: "gio-section" }, h("h2", { class: "gio-section-title" }, "Ngày giỗ")),
      list.length === 0 ? h("div", { class: "gio-empty" }, missing > 0
        ? "Có " + missing + " người đã mất nhưng chưa có ngày mất. Hãy nhập ngày mất " +
          "(âm lịch: chỉ cần ngày và tháng) để ứng dụng tính ngày giỗ."
        : "Khi bạn nhập ngày mất cho người đã khuất, ngày giỗ hằng năm sẽ hiện ở đây.") : null,
      list.map(function (o) { return gioCard(o); }),
      list.length > 0 && missing > 0
        ? h("div", { class: "gio-missing" }, missing + " người đã mất chưa có ngày mất nên chưa tính được ngày giỗ.")
        : null,
      h("div", { style: "height:8px" }));
    body.appendChild(content);
    body.scrollTop = top;
  }

  function eventsSection(events, today) {
    const canEdit = ctx.canEdit();
    const list = eventList(events, today);
    const head = h("div", { class: "gio-section" },
      h("h2", { class: "gio-section-title" }, "Sự kiện của họ"),
      canEdit ? button("Thêm sự kiện", function () { ctx.open("/event"); }, { kind: "tonal", icon: "add", cls: "gio-add" }) : null);
    const box = h("div", null, head);
    if (list.length === 0) {
      box.appendChild(h("div", { class: "gio-empty" }, canEdit
        ? "Chưa có sự kiện nào. Bấm “Thêm sự kiện” để báo cho cả họ: thanh minh, họp họ, đóng góp…"
        : "Chưa có sự kiện nào. Khi người quản lý thêm, sự kiện sẽ hiện ở đây."));
    }
    for (const o of list) box.appendChild(eventCard(o));
    return box;
  }

  function eventCard(o) {
    const e = o.event;
    const past = o.daysLeft != null && o.daysLeft < 0;
    const soon = o.daysLeft != null && o.daysLeft >= 0 && o.daysLeft <= 7;
    const firstLine = String(e.details || "").split("\n")[0].trim();
    const extra = [e.yearly ? "Hằng năm" : null, firstLine || null].filter(function (s) { return s; }).join(" · ");
    const time = timeText(e.time);
    let count;
    if (o.daysLeft == null) count = h("div", { class: "gio-count" }, h("div", { class: "gio-count-today" }, "?"));
    else if (past) count = h("div", { class: "gio-count past" }, h("div", { class: "gio-count-today" }, "Đã qua"));
    else if (o.daysLeft <= 1) count = h("div", { class: "gio-count soon" }, h("div", { class: "gio-count-today" }, countdownText(o.daysLeft)));
    else {
      count = h("div", { class: "gio-count" + (soon ? " soon" : "") },
        h("div", { class: "gio-count-number" }, String(o.daysLeft)),
        h("div", { class: "gio-count-word" }, "ngày nữa"));
    }
    return h("button", { type: "button", class: "gio-card event-card" + (past ? " past" : ""), onClick: function () { showEvent(o); } },
      h("div", { class: "gio-date event-date" + (soon ? " soon" : "") },
        h("div", { class: "gio-date-day" }, e.date.day + "/" + e.date.month),
        h("div", { class: "gio-date-cal" }, e.date.lunar ? "âm lịch" : "dương lịch")),
      h("div", { class: "gio-texts" },
        h("div", { class: "gio-name" }, e.title),
        h("div", { class: "gio-when" }, (o.date ? solarWithWeekday(o.date) : formatDate(e.date)) + (time ? " · " + time : "")),
        extra ? h("div", { class: "gio-extra" }, extra) : null),
      count);
  }

  function showEvent(o) {
    const e = o.event;
    const canEdit = ctx.canEdit();
    const content = h("div", { class: "dialog-text event-detail" },
      h("div", { class: "event-detail-when" }, eventWhen(e, o.date)),
      h("div", { class: "event-detail-count" }, eventCountdown(e, o.daysLeft)),
      e.details ? h("div", { class: "event-detail-text" }, e.details) : null);
    const actions = [{ label: "Thêm vào lịch", onClick: function () { addToCalendar(e); } }];
    if (canEdit) {
      actions.push({ label: "Sửa", onClick: function () { ctx.open("/event/" + e.uid); } });
      actions.push({ label: "Xóa", danger: true, onClick: function () { confirmDelete(e); } });
    }
    actions.push({ label: "Đóng", bold: true });
    dialog({ title: e.title, content: content, actions: actions, vertical: true });
  }

  function confirmDelete(e) {
    dialog({
      title: "Xóa sự kiện này?",
      text: "Sự kiện sẽ bị xóa trên mọi máy dùng chung gia phả.",
      actions: [
        { label: "Hủy" },
        {
          label: "Xóa",
          danger: true,
          onClick: function () {
            ctx.deleteEvent(e.uid);
            ctx.snackbar("Đã xóa sự kiện.");
          },
        },
      ],
    });
  }

  /** Into the calendar of the phone (an .ics file) or Google Calendar. */
  function addToCalendar(e) {
    const lunarYearly = e.yearly && e.date.lunar;
    dialog({
      title: "Thêm vào lịch",
      text: lunarYearly
        ? "Lịch trên điện thoại chỉ lặp lại theo dương lịch, nên tệp lịch ghi sẵn " + LUNAR_YEARS_IN_FILE +
          " năm tới theo âm lịch; Google Lịch thêm lần gần nhất. Lịch sẽ báo trước một ngày."
        : "Chọn lịch muốn thêm sự kiện vào. Lịch sẽ báo trước một ngày.",
      vertical: true,
      actions: [
        { label: "Lịch trên máy (tệp .ics)", onClick: function () { saveIcs(e); } },
        { label: "Google Lịch", onClick: function () { openGoogleCalendar(e); } },
        { label: "Hủy" },
      ],
    });
  }

  function saveIcs(e) {
    const text = icsFile(e, Lunar.today(), Date.now());
    if (!text) {
      ctx.snackbar("Chưa rõ ngày của sự kiện này.");
      return;
    }
    // iPhone and iPad open a calendar file straight into the Calendar app.
    if (ctx.platform.ios) {
      window.location.href = "data:text/calendar;charset=utf-8," + encodeURIComponent(text);
      return;
    }
    const a = document.createElement("a");
    if (!("download" in a) || !window.Blob || !window.URL || !URL.createObjectURL) {
      window.location.href = "data:text/calendar;charset=utf-8," + encodeURIComponent(text);
      return;
    }
    const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
    a.href = url;
    a.download = "su-kien.ics";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 4000);
    ctx.snackbar("Đã tải tệp su-kien.ics: mở tệp để thêm vào lịch.");
  }

  function openGoogleCalendar(e) {
    const url = googleCalendarUrl(e, Lunar.today());
    if (!url) {
      ctx.snackbar("Chưa rõ ngày của sự kiện này.");
      return;
    }
    const w = window.open(url, "_blank", "noopener");
    if (!w) window.location.href = url;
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
      h("div", { class: "reminder-title" }, "Nhắc ngày giỗ và sự kiện"),
      h("div", { class: "reminder-sub" }, enabled
        ? "Báo trước " + s.gioDaysBefore + " ngày và đúng ngày, khi bạn mở Gia Phả."
        : "Đang tắt. Bật để Gia Phả nhắc trước ngày giỗ và sự kiện mỗi khi bạn mở.")),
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
        "Trang web trên iPhone, iPad không tự báo khi đang đóng, nên lời nhắc hiện lúc bạn mở Gia Phả. " +
        "Muốn điện thoại tự báo thì bấm vào sự kiện → “Thêm vào lịch”."),
      h("button", { type: "button", class: "btn btn-text", style: "margin-left:-12px", onClick: function () { sampleReminder(ctx); } },
        h("span", null, "Xem thử lời nhắc"))));
  }
  return card;
}

function sampleReminder(ctx) {
  const today = Lunar.today();
  const gio = upcomingGio(ctx.family(), today);
  const events = eventList(ctx.events(), today).filter(function (o) { return o.daysLeft != null && o.daysLeft >= 0; });
  const content = h("div", { class: "dialog-text reminder-list" });
  if (events.length && (!gio.length || events[0].daysLeft <= gio[0].daysLeft)) {
    content.appendChild(item(eventReminderTitle(events[0]), eventReminderText(events[0])));
  } else if (gio.length) {
    content.appendChild(item(reminderTitle(gio[0]), reminderText(gio[0])));
  }
  content.appendChild(h("div", null,
    "Lời nhắc sẽ hiện như thế này mỗi khi bạn mở Gia Phả, trong những ngày sắp tới giỗ hoặc sự kiện."));
  dialog({ title: "Thử nhắc", content: content, actions: [{ label: "Đóng" }] });
}

function item(title, text) {
  return h("div", null,
    h("div", { class: "reminder-item-title" }, title),
    h("div", null, text));
}

/**
 * Shows the reminders that are due (giỗ and events within the chosen number of days, and on
 * the day itself), each only once. Called when the app opens or comes back to the screen.
 */
export function showDueReminders(ctx) {
  const today = Lunar.today();
  const sources = ctx.reminderSources();
  const groups = [];
  let anyGio = false;
  let anyEvent = false;
  for (const source of sources) {
    // Each book has its own reminder settings (Giỗ & sự kiện tab of that book).
    const s = source.settings.value;
    if (!s.gioReminders) continue;
    const kept = stillNeeded(s.gioSent, today);
    const gio = dueReminders(source.family(), today, s.gioDaysBefore, kept);
    const events = dueEventReminders(source.events(), today, s.gioDaysBefore, kept);
    if (gio.length === 0 && events.length === 0) {
      if (kept.length !== (s.gioSent || []).length) source.settings.update({ gioSent: kept });
      continue;
    }
    source.settings.update({ gioSent: kept.concat(gio.concat(events).map(function (d) { return d.key; })) });
    anyGio = anyGio || gio.length > 0;
    anyEvent = anyEvent || events.length > 0;
    // Soonest first, events before giỗ on the same day.
    const items = events.map(function (d) {
      return { days: d.occurrence.daysLeft, order: 0, title: eventReminderTitle(d.occurrence), text: eventReminderText(d.occurrence) };
    }).concat(gio.map(function (d) {
      return { days: d.occurrence.daysLeft, order: 1, title: reminderTitle(d.occurrence), text: reminderText(d.occurrence) };
    }));
    items.sort(function (a, b) { return (a.days - b.days) || (a.order - b.order); });
    groups.push({ title: source.title, items: items });
  }
  if (groups.length === 0) return;
  const named = sources.length > 1;
  const content = h("div", { class: "dialog-text reminder-list" },
    groups.map(function (g) {
      return [named ? h("div", { class: "reminder-book" }, g.title) : null]
        .concat(g.items.map(function (i) { return item(i.title, i.text); }));
    }));
  dialog({
    title: anyGio && anyEvent ? "Nhắc ngày giỗ và sự kiện" : anyEvent ? "Nhắc sự kiện" : "Nhắc ngày giỗ",
    content: content,
    actions: [
      { label: "Đóng" },
      { label: "Xem tất cả", bold: true, onClick: function () { ctx.openTab("gio"); } },
    ],
  });
}
