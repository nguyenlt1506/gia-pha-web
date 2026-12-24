// The form for an event of the family (EventEditScreen.kt): a whole page like the person form,
// opened from the "Giỗ & sự kiện" tab by whoever may change the family.

import { h, topBar, button, emptyState, textField, segmented, checkbox, dialog, digitsOnly } from "./dom.js";
import * as Lunar from "../lunar.js";
import { solarWithWeekday, convertedText } from "../dates.js";
import { newEvent } from "../model.js";
import { validateEvent, parseTime, timeText, occurrence } from "../events.js";

function toInt(text) {
  if (!/^[0-9]+$/.test(text || "")) return null;
  return parseInt(text, 10);
}

/** Every field of the form, always in the same order (compared as JSON to tell if it changed). */
function formOf(e) {
  const d = e ? e.date : null;
  return {
    title: e ? e.title : "",
    day: d && d.day != null ? String(d.day) : "",
    month: d && d.month != null ? String(d.month) : "",
    year: d && d.year != null ? String(d.year) : "",
    lunar: d ? !!d.lunar : false,
    time: e ? timeText(e.time) : "",
    yearly: e ? !!e.yearly : false,
    details: e ? e.details : "",
  };
}

function dateOf(f) {
  return { day: toInt(f.day), month: toInt(f.month), year: toInt(f.year), lunar: f.lunar };
}

const NO_ERRORS = { title: null, date: null, time: null, hasAny: false };

export function EventEditScreen(ctx, params) {
  const uid = params.id || null;
  const original = uid ? ctx.event(uid) : null;
  const notFound = uid != null && !original;
  const isNew = uid == null;

  let form = formOf(original);
  let initial = JSON.stringify(form);
  let saving = false;
  let saved = false;
  let showErrors = false;

  const saveAction = h("button", { type: "button", class: "btn btn-text save-action", onClick: save }, h("span", null, "LƯU"));
  const bar = topBar({
    title: isNew ? "Thêm sự kiện" : "Sửa sự kiện",
    back: tryClose,
    backIcon: "close",
    actions: notFound ? [] : [saveAction],
  });
  const body = h("div", { class: "screen-body" });
  const el = h("div", { class: "screen" }, bar, body);

  function isDirty() {
    return !saved && JSON.stringify(form) !== initial;
  }

  function tryClose() {
    if (isDirty()) confirmDiscard(function () { ctx.back(true); });
    else ctx.back(true);
  }

  function confirmDiscard(leave) {
    dialog({
      title: "Bỏ các thay đổi?",
      text: "Thông tin vừa nhập chưa được lưu.",
      actions: [
        { label: "Tiếp tục sửa" },
        { label: "Bỏ thay đổi", onClick: leave },
      ],
    });
  }

  if (notFound) {
    body.appendChild(emptyState("info", "Không tìm thấy", "Sự kiện này đã bị xóa."));
    return { el: el, update: function () {} };
  }

  function change(patch) {
    form = Object.assign({}, form, patch);
    refresh();
  }

  function numberInput(label, key, max) {
    const field = textField({
      label: label,
      value: form[key],
      inputmode: "numeric",
      pattern: "[0-9]*",
      enterKeyHint: "next",
      onEnter: function () { focusNext(field.input); },
    });
    digitsOnly(field.input, max);
    field.input.addEventListener("input", function () {
      const patch = {};
      patch[key] = field.input.value;
      change(patch);
    });
    return field;
  }

  const title = textField({
    label: "Tiêu đề *",
    value: form.title,
    placeholder: "Ví dụ: Thanh minh, họp họ đầu năm",
    autocapitalize: "sentences",
    enterKeyHint: "next",
    maxLength: 200,
    onEnter: function () { focusNext(title.input); },
    onInput: function (v) { change({ title: v }); },
  });
  const calendar = segmented([{ value: false, label: "Dương lịch" }, { value: true, label: "Âm lịch" }], form.lunar,
    function (v) { change({ lunar: v }); });
  const day = numberInput("Ngày", "day", 2);
  const month = numberInput("Tháng", "month", 2);
  const year = numberInput("Năm", "year", 4);
  year.el.classList.add("wide");
  const dateHint = h("div", { class: "hint" });
  const time = textField({
    label: "Giờ (không bắt buộc)",
    value: form.time,
    placeholder: "8:00",
    inputmode: "decimal",
    enterKeyHint: "next",
    maxLength: 8,
    onEnter: function () { focusNext(time.input); },
    onInput: function (v) { change({ time: v }); },
  });
  const yearlyBox = checkbox(form.yearly);
  const yearlyRow = h("button", { type: "button", class: "switch-row check-row" },
    yearlyBox,
    h("span", { class: "switch-text" },
      h("span", { class: "check-title" }, "Lặp lại hằng năm"),
      h("span", { class: "check-sub" }, "Ví dụ: thanh minh, giỗ tổ, họp họ đầu năm. Năm có thể bỏ trống.")));
  yearlyRow.addEventListener("click", function () { change({ yearly: !form.yearly }); });
  const details = textField({
    label: "Chi tiết",
    value: form.details,
    placeholder: "Ví dụ: mời các ông trong họ, mỗi nhà đóng thêm 200.000 đ…",
    multiline: true,
    rows: 4,
    autocapitalize: "sentences",
    maxLength: 4000,
    onInput: function (v) { change({ details: v }); },
  });
  const saveButton = button("Lưu", save, { full: true, cls: "save-button" });

  const formEl = h("div", { class: "form content" },
    title.el,
    h("div", { class: "date-input" },
      h("div", { class: "form-label" }, "Ngày *"),
      calendar,
      h("div", { class: "fields-row" }, day.el, month.el, year.el),
      dateHint),
    time.el,
    yearlyRow,
    details.el,
    h("p", { class: "hint" }, ctx.connected()
      ? "Sự kiện hiện ở mục Giỗ & sự kiện trên mọi máy dùng chung gia phả, và được nhắc như ngày giỗ."
      : "Sự kiện hiện ở mục Giỗ & sự kiện và được nhắc như ngày giỗ."),
    saveButton,
    h("div", { style: "height:24px" }));
  body.appendChild(formEl);

  function focusNext(current) {
    const inputs = Array.prototype.filter.call(formEl.querySelectorAll(".field-input"), function (i) {
      return i.offsetParent !== null && !i.disabled;
    });
    const i = inputs.indexOf(current);
    if (i >= 0 && i + 1 < inputs.length) inputs[i + 1].focus();
    else current.blur();
  }

  function check() {
    return validateEvent({ title: form.title, date: dateOf(form), time: form.time, yearly: form.yearly }, Lunar.today());
  }

  /** Where the event falls, under the date: "→ Lần tới: Thứ sáu, 16/04/2027 · còn 113 ngày". */
  function datePreview() {
    if (check().date != null) return null;
    const event = newEvent({ date: dateOf(form), yearly: form.yearly });
    const o = occurrence(event, Lunar.today());
    if (!o) return null;
    const when = o.daysLeft < 0 ? "đã qua" : o.daysLeft === 0 ? "hôm nay" : o.daysLeft === 1 ? "ngày mai" : "còn " + o.daysLeft + " ngày";
    if (!form.yearly) {
      const converted = convertedText(dateOf(form));
      // A solar date says its lunar day and the other way round.
      return converted ? converted + " · " + when : solarWithWeekday(o.date) + " · " + when;
    }
    return "Lần tới: " + solarWithWeekday(o.date) + " · " + when;
  }

  function refresh() {
    const errors = showErrors ? check() : NO_ERRORS;
    title.setError(errors.title);
    for (const f of [day, month, year]) f.el.querySelector(".field").classList.toggle("error", !!errors.date);
    if (errors.date) {
      dateHint.className = "hint error";
      dateHint.textContent = errors.date;
    } else {
      const preview = datePreview();
      dateHint.className = "hint" + (preview ? " converted" : "");
      dateHint.textContent = preview ? "→ " + preview : form.yearly
        ? "Sự kiện hằng năm: năm có thể bỏ trống."
        : form.lunar ? "Âm lịch: nhập ngày, tháng, năm âm lịch." : "";
    }
    time.setError(errors.time);
    yearlyBox.set(form.yearly);
    saveAction.disabled = saving;
    saveButton.disabled = saving;
    saveButton.querySelector("span").textContent = saving ? "Đang lưu…" : "Lưu";
  }
  refresh();

  function save() {
    if (saving || saved) return;
    if (check().hasAny) {
      showErrors = true;
      refresh();
      const first = formEl.querySelector(".field.error, .hint.error");
      if (first && first.scrollIntoView) first.scrollIntoView({ block: "center" });
      return;
    }
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (!ctx.canEdit()) {
      dialog({ title: "Có lỗi", text: "Máy này chỉ được xem gia phả, không sửa được.", actions: [{ label: "Đóng" }] });
      return;
    }
    const event = newEvent(Object.assign({}, original || {}, {
      title: form.title.trim().replace(/\s+/g, " "),
      date: dateOf(form),
      time: parseTime(form.time),
      yearly: form.yearly,
      details: form.details.trim(),
    }));
    saving = true;
    refresh();
    try {
      ctx.saveEvent(event);
    } catch (e) {
      saving = false;
      refresh();
      dialog({ title: "Có lỗi", text: "Không lưu được: " + (e && e.message ? e.message : "lỗi không rõ"), actions: [{ label: "Đóng" }] });
      return;
    }
    saved = true;
    initial = JSON.stringify(form);
    ctx.snackbar(isNew ? "Đã thêm sự kiện." : "Đã lưu sự kiện.");
    ctx.back(true);
  }

  if (isNew) setTimeout(function () { if (!saved) title.input.focus(); }, 300);

  return {
    el: el,
    update: function () {},
    /** Asked before the screen is left by the browser's back gesture: false keeps it open. */
    beforeLeave: function (leave) {
      if (!isDirty() || saving) return true;
      confirmDiscard(leave);
      return false;
    },
  };
}
