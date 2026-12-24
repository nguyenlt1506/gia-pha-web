// The add/edit form (MemberEditScreen.kt and EditMemberViewModel.kt). Opened from a relative's
// page, the form is pre-filled: parents and generation for a child, the opposite gender for a
// spouse, the family name taken from the father, and so on.

import { h, clear, topBar, icon, iconButton, button, emptyState, textField, segmented, switchControl, avatar, dialog, digitsOnly } from "./dom.js";
import { pickMember } from "./picker.js";
import * as Lunar from "../lunar.js";
import { validateDate, convertedText, gioOf, emptyDate } from "../dates.js";
import { surname, cleanName, capitalizeWords } from "../text.js";
import { Generations } from "../family.js";
import { newMember } from "../model.js";
import { parentLink } from "../db.js";
import { pictureToJpeg, photoUrl } from "../photos.js";

const RELATIONS = ["NONE", "CHILD_OF", "SPOUSE_OF", "FATHER_OF", "MOTHER_OF"];

function dateFields(d, lunarDefault) {
  if (!d || (d.day == null && d.month == null && d.year == null)) {
    return { day: "", month: "", year: "", lunar: !!lunarDefault };
  }
  return {
    day: d.day != null ? String(d.day) : "",
    month: d.month != null ? String(d.month) : "",
    year: d.year != null ? String(d.year) : "",
    lunar: !!d.lunar,
  };
}

function toInt(text) {
  if (!/^[0-9]+$/.test(text || "")) return null;
  return parseInt(text, 10);
}

function toDate(f) {
  return { day: toInt(f.day), month: toInt(f.month), year: toInt(f.year), lunar: f.lunar };
}

/** Every field of the form, always in the same order (compared as JSON to tell if it changed). */
function makeForm(f) {
  const o = f || {};
  return {
    fullName: o.fullName || "",
    otherName: o.otherName || "",
    gender: o.gender === "FEMALE" ? "FEMALE" : "MALE",
    generation: o.generation || "",
    birthOrder: o.birthOrder || "",
    birth: o.birth || dateFields(null, false),
    isDeceased: !!o.isDeceased,
    death: o.death || dateFields(null, true),
    fatherId: o.fatherId != null ? o.fatherId : null,
    motherId: o.motherId != null ? o.motherId : null,
    spouseIds: o.spouseIds || [],
    birthPlace: o.birthPlace || "",
    address: o.address || "",
    burialPlace: o.burialPlace || "",
    occupation: o.occupation || "",
    phone: o.phone || "",
    notes: o.notes || "",
    // Left out (undefined) until a photo is chosen (base64 JPEG) or taken away (null).
    photo: o.photo,
  };
}

function formOf(m, spouseIds) {
  return makeForm({
    fullName: m.fullName,
    otherName: m.otherName,
    gender: m.gender,
    generation: m.generation != null ? String(m.generation) : "",
    birthOrder: m.birthOrder != null ? String(m.birthOrder) : "",
    birth: dateFields(m.birth, false),
    isDeceased: m.isDeceased,
    death: dateFields(m.death, true),
    fatherId: m.fatherId,
    motherId: m.motherId,
    spouseIds: spouseIds,
    birthPlace: m.birthPlace,
    address: m.address,
    burialPlace: m.burialPlace,
    occupation: m.occupation,
    phone: m.phone,
    notes: m.notes,
  });
}

function initialForm(data, memberId, relation, relativeId) {
  const relative = data.get(relativeId);
  switch (relation) {
    case "CHILD_OF": {
      if (!relative) return makeForm();
      // With exactly one spouse of the other sex, that spouse is the other parent.
      const others = data.spouses(relative.id).filter(function (s) { return s.gender !== relative.gender; });
      const partner = others.length === 1 ? others[0] : null;
      const father = relative.gender === "FEMALE" ? partner : relative;
      const mother = relative.gender === "FEMALE" ? relative : partner;
      return makeForm({
        fullName: father ? surname(father.fullName) + " " : "",
        fatherId: father ? father.id : null,
        motherId: mother ? mother.id : null,
        generation: relative.generation != null ? String(relative.generation + 1) : "",
        birthOrder: String(data.children(relative.id).length + 1),
      });
    }
    case "SPOUSE_OF":
      if (!relative) return makeForm();
      return makeForm({
        gender: relative.gender === "FEMALE" ? "MALE" : "FEMALE",
        generation: relative.generation != null ? String(relative.generation) : "",
        spouseIds: [relative.id],
      });
    case "FATHER_OF":
      return makeForm({
        gender: "MALE",
        fullName: relative ? surname(relative.fullName) + " " : "",
        generation: relative && relative.generation != null && relative.generation - 1 >= 1 ? String(relative.generation - 1) : "",
      });
    case "MOTHER_OF":
      return makeForm({
        gender: "FEMALE",
        generation: relative && relative.generation != null && relative.generation - 1 >= 1 ? String(relative.generation - 1) : "",
      });
    default:
      return makeForm({ generation: data.isEmpty ? "1" : "" });
  }
}

function validate(f) {
  const maxYear = Lunar.today().year;
  const name = f.fullName.trim() === "" ? "Vui lòng nhập họ và tên" : null;
  const birth = validateDate(toDate(f.birth), maxYear);
  let death = f.isDeceased ? validateDate(toDate(f.death), maxYear) : null;
  if (death == null && f.isDeceased) {
    const born = toInt(f.birth.year);
    const died = toInt(f.death.year);
    if (born != null && died != null && died < born) death = "Năm mất không thể trước năm sinh";
  }
  const gen = toInt(f.generation);
  const generation = f.generation !== "" && (gen == null || gen < 1) ? "Đời phải từ 1 trở lên" : null;
  return { name: name, birth: birth, death: death, generation: generation, hasAny: !!(name || birth || death || generation) };
}

const NO_ERRORS = { name: null, birth: null, death: null, generation: null, hasAny: false };

export function EditScreen(ctx, params) {
  const memberId = params.id ? Number(params.id) : null;
  const relation = RELATIONS.indexOf(params.rel) >= 0 ? params.rel : "NONE";
  const relativeId = params.relId ? Number(params.relId) : null;
  const isNew = memberId == null;
  const snapshot = ctx.family();
  const original = memberId != null ? snapshot.get(memberId) : null;
  const notFound = memberId != null && !original;

  let form = notFound ? makeForm()
    : original ? formOf(original, snapshot.spouses(original.id).map(function (s) { return s.id; }))
      : initialForm(snapshot, memberId, relation, relativeId);
  let initial = JSON.stringify(form);
  let saving = false;
  let showErrors = false;
  let saved = false;

  const relative = snapshot.get(relativeId);
  let title = "Thêm thành viên";
  if (!isNew) title = "Sửa thông tin";
  else if (relation === "CHILD_OF") title = "Thêm con";
  else if (relation === "SPOUSE_OF") title = relative && relative.gender === "FEMALE" ? "Thêm chồng" : "Thêm vợ";
  else if (relation === "FATHER_OF") title = "Thêm cha";
  else if (relation === "MOTHER_OF") title = "Thêm mẹ";

  const saveAction = h("button", { type: "button", class: "btn btn-text save-action", onClick: save }, h("span", null, "LƯU"));
  const bar = topBar({
    title: title,
    subtitle: relative ? "của " + relative.fullName : null,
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
    body.appendChild(emptyState("info", "Không tìm thấy", "Người này không còn trong gia phả."));
    return { el: el, update: function () {} };
  }

  // ---- fields ----

  function change(patch) {
    form = Object.assign({}, form, patch);
    refresh();
  }

  function input(opts, key) {
    const field = textField(Object.assign({
      value: form[key],
      enterKeyHint: "next",
      autocapitalize: "sentences",
      onEnter: function () { focusNext(field.input); },
      onInput: function (v) {
        const patch = {};
        patch[key] = v;
        change(patch);
      },
    }, opts));
    return field;
  }

  /** A name field: each word starts with a capital letter while typing, as in the Android form. */
  function nameInput(opts, key) {
    // Typing is followed below instead, so that letters being composed are left alone.
    const field = input(Object.assign({ autocapitalize: "words", onInput: null }, opts), key);
    const el = field.input;
    let composing = false;
    function fix() {
      const fixed = capitalizeWords(el.value);
      if (fixed !== el.value) {
        const start = el.selectionStart;
        const end = el.selectionEnd;
        el.value = fixed;
        try { el.setSelectionRange(start, end); } catch (e) { /* not focused */ }
      }
    }
    el.addEventListener("compositionstart", function () { composing = true; });
    el.addEventListener("compositionend", function () {
      composing = false;
      fix();
      const patch = {};
      patch[key] = el.value;
      change(patch);
    });
    el.addEventListener("input", function () {
      if (composing) return;
      fix();
      if (form[key] !== el.value) {
        const patch = {};
        patch[key] = el.value;
        change(patch);
      }
    });
    return field;
  }

  function numberInput(label, key, max, onValue) {
    const field = textField({
      label: label,
      value: key ? form[key] : "",
      inputmode: "numeric",
      pattern: "[0-9]*",
      enterKeyHint: "next",
      onEnter: function () { focusNext(field.input); },
    });
    digitsOnly(field.input, max);
    field.input.addEventListener("input", function () {
      if (onValue) onValue(field.input.value);
      else {
        const patch = {};
        patch[key] = field.input.value;
        change(patch);
      }
    });
    return field;
  }

  function dateInput(titleText, key, hintText) {
    const value = function () { return form[key]; };
    function set(patch) {
      const p = {};
      p[key] = Object.assign({}, value(), patch);
      change(p);
    }
    const calendar = segmented([{ value: false, label: "Dương lịch" }, { value: true, label: "Âm lịch" }], value().lunar,
      function (v) { set({ lunar: v }); });
    const day = numberInput("Ngày", null, 2, function (v) { set({ day: v }); });
    const month = numberInput("Tháng", null, 2, function (v) { set({ month: v }); });
    const year = numberInput("Năm", null, 4, function (v) { set({ year: v }); });
    year.el.classList.add("wide");
    day.input.value = value().day;
    month.input.value = value().month;
    year.input.value = value().year;
    const hint = h("div", { class: "hint" });
    const el = h("div", { class: "date-input" },
      h("div", { class: "form-label" }, titleText),
      calendar,
      h("div", { class: "fields-row" }, day.el, month.el, year.el),
      hint);
    return {
      el: el,
      refresh: function (error) {
        const fields = [day, month, year];
        for (const f of fields) {
          f.el.querySelector(".field").classList.toggle("error", !!error);
        }
        const converted = convertedText(toDate(value()));
        if (error) {
          hint.className = "hint error";
          hint.textContent = error;
        } else if (converted) {
          hint.className = "hint converted";
          hint.textContent = "→ " + converted;
        } else {
          hint.className = "hint";
          hint.textContent = hintText || "";
        }
      },
    };
  }

  function sectionTitle(text) {
    return h("h2", { class: "form-title" }, text);
  }

  const fullName = nameInput({ label: "Họ và tên *" }, "fullName");
  const otherName = nameInput({ label: "Tên gọi khác", placeholder: "Tên húy, tên tự, thụy hiệu, tên thường gọi…" }, "otherName");
  const gender = segmented([{ value: "MALE", label: "Nam" }, { value: "FEMALE", label: "Nữ" }], form.gender,
    function (v) { change({ gender: v }); });
  const generation = numberInput("Đời thứ", "generation", 3);
  const birthOrder = numberInput("Con thứ", "birthOrder", 2);
  const generationHint = h("div", { class: "hint" });
  const moveNote = h("div", { class: "form-note" });
  const birth = dateInput("Ngày sinh", "birth", "Không nhớ rõ có thể chỉ nhập năm.");
  const deceasedSwitch = switchControl(form.isDeceased);
  const deceasedRow = h("button", { type: "button", class: "switch-row" },
    h("span", { class: "switch-text" }, "Đã mất"), deceasedSwitch);
  deceasedRow.addEventListener("click", function () { change({ isDeceased: !form.isDeceased }); });
  const death = dateInput("Ngày mất", "death",
    "Chỉ nhớ ngày giỗ? Chọn “Âm lịch” rồi nhập ngày và tháng, năm có thể bỏ trống.");
  const gioText = h("div", { class: "form-gio" });
  const burialPlace = input({ label: "Nơi an táng (mộ phần)" }, "burialPlace");
  const deathBox = h("div", { class: "stack-12" }, death.el, gioText, burialPlace.el);
  const relations = h("div", { class: "stack-12" });
  const birthPlace = input({ label: "Quê quán / nơi sinh" }, "birthPlace");
  const address = input({ label: "Nơi ở hiện nay" }, "address");
  const phone = input({ label: "Số điện thoại", type: "tel", autocapitalize: "off" }, "phone");
  const occupation = input({ label: "Nghề nghiệp, chức vụ, học vị" }, "occupation");
  const notes = textField({
    label: "Tiểu sử, công đức, ghi chú",
    value: form.notes,
    multiline: true,
    rows: 3,
    autocapitalize: "sentences",
    onInput: function (v) { change({ notes: v }); },
  });
  const saveButton = button("Lưu", save, { full: true, cls: "save-button" });

  // ---- photo ----
  const photoInput = h("input", { type: "file", accept: "image/*", class: "hidden-input", tabindex: "-1", "aria-hidden": "true" });
  const photoBox = h("div", { class: "photo-field" });
  let photoBusy = false;
  let photoKey = null;
  photoInput.addEventListener("change", function () {
    const file = photoInput.files && photoInput.files[0];
    photoInput.value = "";
    if (!file) return;
    photoBusy = true;
    refresh();
    pictureToJpeg(file).then(function (jpeg) {
      photoBusy = false;
      change({ photo: jpeg });
    }, function (e) {
      photoBusy = false;
      refresh();
      ctx.snackbar(e && e.message ? e.message : "Không đọc được ảnh này.");
    });
  });

  /** The photo the form shows: chosen now, taken away, or the person's own. */
  function shownPhoto() {
    if (form.photo === null) return null;
    if (typeof form.photo === "string") return photoUrl(form.photo);
    return original ? ctx.photoOf(original) : null;
  }

  function renderPhoto() {
    const url = shownPhoto();
    const key = [url, form.gender, form.isDeceased, form.fullName.trim().charAt(0), photoBusy].join("|");
    if (key === photoKey) return;
    photoKey = key;
    clear(photoBox);
    photoBox.appendChild(avatar({ fullName: form.fullName || "?", gender: form.gender, isDeceased: form.isDeceased }, 72, url));
    photoBox.appendChild(h("div", { class: "photo-texts" },
      h("div", { class: "photo-actions" },
        button(photoBusy ? "Đang thu nhỏ ảnh…" : url ? "Đổi ảnh" : "Chọn ảnh", function () { photoInput.click(); },
          { kind: "tonal", icon: "camera", disabled: photoBusy }),
        url && !photoBusy ? button("Bỏ ảnh", function () { change({ photo: null }); }, { kind: "text" }) : null),
      h("div", { class: "hint" }, "Ảnh được cắt vuông và thu nhỏ. Ảnh dọc lấy phần trên, nơi thường có khuôn mặt.")));
  }

  const formEl = h("div", { class: "form content" },
    sectionTitle("Thông tin chính"),
    photoBox,
    photoInput,
    fullName.el,
    otherName.el,
    h("div", { class: "form-label" }, "Giới tính"),
    gender,
    h("div", { class: "fields-row" }, generation.el, birthOrder.el),
    generationHint,
    moveNote,
    birth.el,
    h("div", { class: "divider" }),
    deceasedRow,
    deathBox,
    h("div", { class: "divider" }),
    sectionTitle("Quan hệ gia đình"),
    relations,
    h("div", { class: "divider" }),
    sectionTitle("Thông tin khác"),
    birthPlace.el,
    address.el,
    phone.el,
    occupation.el,
    notes.el,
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

  // ---- generation move note ----

  let moveFor = null;
  let moveValue = null;
  function generationMove(text) {
    if (text === moveFor) return moveValue;
    moveFor = text;
    moveValue = null;
    if (original && original.generation != null) {
      const next = toInt(text);
      if (next != null && next >= 1) {
        const count = Generations.followers(snapshot, original.id, original.generation, next).size;
        if (count > 0) moveValue = { count: count, delta: next - original.generation };
      }
    }
    return moveValue;
  }

  // ---- relatives ----

  let relationsKey = null;
  let shownData = null;
  function renderRelations() {
    const data = ctx.family();
    const key = [form.fatherId, form.motherId, form.spouseIds.join(",")].join("|");
    if (key === relationsKey && data === shownData) return;
    relationsKey = key;
    shownData = data;
    const items = [];
    items.push(personField("Cha", data.get(form.fatherId), function () { pick("FATHER"); },
      function () { change({ fatherId: null }); }));
    items.push(personField("Mẹ", data.get(form.motherId), function () { pick("MOTHER"); },
      function () { change({ motherId: null }); }));
    for (const id of form.spouseIds) {
      const spouse = data.get(id);
      if (!spouse) continue;
      items.push(personField(spouse.gender === "FEMALE" ? "Vợ" : "Chồng", spouse, null, function () {
        change({ spouseIds: form.spouseIds.filter(function (s) { return s !== id; }) });
      }));
    }
    items.push(button("Chọn vợ/chồng có trong gia phả", function () { pick("SPOUSE"); }, { kind: "outlined", icon: "add", full: true }));
    items.push(h("div", { class: "hint" },
      "Vợ/chồng chưa có trong gia phả: lưu người này trước, rồi bấm “Thêm vợ/chồng” ở trang chi tiết."));
    clear(relations);
    for (const item of items) relations.appendChild(item);
  }

  function personField(label, person, onPick, onClear) {
    const row = h("div", { class: "person-field" + (onPick ? " clickable" : "") },
      person ? avatar(person, 36) : null,
      h("div", { class: "person-field-texts" },
        h("div", { class: "person-field-label" }, label),
        h("div", { class: "person-field-name" + (person ? "" : " empty-choice") }, person ? person.fullName : "Chưa chọn – bấm để chọn")),
      person ? iconButton("close", "Bỏ chọn " + label, function (e) {
        e.stopPropagation();
        onClear();
      }) : icon("chevron"));
    if (onPick) {
      row.setAttribute("role", "button");
      row.setAttribute("tabindex", "0");
      row.style.cursor = "pointer";
      row.addEventListener("click", onPick);
    }
    return row;
  }

  function pick(target) {
    const data = ctx.family();
    // Nobody can be their own ancestor: leave out this person and everyone below them, and,
    // when adding a parent, the child and everyone below the child.
    const excluded = new Set();
    if (memberId != null) {
      excluded.add(memberId);
      data.descendants(memberId).forEach(function (id) { excluded.add(id); });
    }
    if ((relation === "FATHER_OF" || relation === "MOTHER_OF") && relativeId != null) {
      excluded.add(relativeId);
      data.descendants(relativeId).forEach(function (id) { excluded.add(id); });
    }
    let suggested = [];
    if (target === "FATHER" && form.motherId != null) suggested = data.spouses(form.motherId).map(function (s) { return s.id; });
    if (target === "MOTHER" && form.fatherId != null) suggested = data.spouses(form.fatherId).map(function (s) { return s.id; });
    pickMember({
      title: target === "FATHER" ? "Chọn cha" : target === "MOTHER" ? "Chọn mẹ" : "Chọn vợ/chồng",
      data: data,
      suggestedIds: suggested,
      candidates: function (c) {
        if (excluded.has(c.id)) return false;
        if (target === "FATHER") return c.gender === "MALE";
        if (target === "MOTHER") return c.gender === "FEMALE";
        return form.spouseIds.indexOf(c.id) < 0;
      },
      onPick: function (picked) { applyPick(target, picked); },
    });
  }

  /** Applies a person chosen in the picker, filling the generation if it is still empty. */
  function applyPick(target, picked) {
    const f = form;
    const blankGeneration = f.generation.trim() === "";
    if (target === "FATHER") {
      change({
        fatherId: picked.id,
        generation: blankGeneration ? (picked.generation != null ? String(picked.generation + 1) : "") : f.generation,
        fullName: f.fullName.trim() === "" ? surname(picked.fullName) + " " : f.fullName,
      });
    } else if (target === "MOTHER") {
      change({
        motherId: picked.id,
        generation: blankGeneration ? (picked.generation != null ? String(picked.generation + 1) : "") : f.generation,
      });
    } else {
      change({
        spouseIds: f.spouseIds.concat([picked.id]),
        generation: blankGeneration ? (picked.generation != null ? String(picked.generation) : "") : f.generation,
      });
    }
    // The picker may have filled these two.
    fullName.input.value = form.fullName;
    generation.input.value = form.generation;
  }

  // ---- state on screen ----

  function refresh() {
    const errors = showErrors ? validate(form) : NO_ERRORS;
    renderPhoto();
    fullName.setError(errors.name);
    generation.el.querySelector(".field").classList.toggle("error", !!errors.generation);
    generationHint.className = "hint" + (errors.generation ? " error" : "");
    generationHint.textContent = errors.generation || "Đời 1 là cụ thủy tổ. Con thứ 1 là con trưởng (dùng để xếp anh chị em).";
    const move = errors.generation ? null : generationMove(form.generation);
    moveNote.style.display = move ? "" : "none";
    if (move) {
      moveNote.textContent = "Khi lưu, " + move.count + " người cùng nhánh (vợ/chồng, con cháu) cũng " +
        (move.delta < 0 ? "giảm" : "tăng") + " " + Math.abs(move.delta) + " đời theo.";
    }
    birth.refresh(errors.birth);
    deceasedSwitch.set(form.isDeceased);
    deathBox.style.display = form.isDeceased ? "" : "none";
    if (form.isDeceased) {
      death.refresh(errors.death);
      const gio = gioOf({ isDeceased: true, death: toDate(form.death) });
      gioText.style.display = gio ? "" : "none";
      if (gio) gioText.textContent = "Ngày giỗ hằng năm: ngày " + gio.day + " tháng " + gio.month + " âm lịch";
    }
    address.el.style.display = form.isDeceased ? "none" : "";
    phone.el.style.display = form.isDeceased ? "none" : "";
    renderRelations();
    saveAction.disabled = saving;
    saveButton.disabled = saving;
    saveButton.querySelector("span").textContent = saving ? "Đang lưu…" : "Lưu";
  }
  refresh();

  function toMember(f) {
    const base = original || newMember({ fullName: "" });
    return Object.assign({}, base, {
      fullName: cleanName(f.fullName),
      otherName: cleanName(f.otherName),
      gender: f.gender,
      generation: toInt(f.generation),
      birthOrder: toInt(f.birthOrder),
      birth: toDate(f.birth),
      isDeceased: f.isDeceased,
      death: f.isDeceased ? toDate(f.death) : emptyDate(false),
      fatherId: f.fatherId,
      motherId: f.motherId,
      birthPlace: f.birthPlace.trim(),
      address: f.address.trim(),
      burialPlace: f.isDeceased ? f.burialPlace.trim() : "",
      occupation: f.occupation.trim(),
      phone: f.phone.trim(),
      notes: f.notes.trim(),
    });
  }

  function save() {
    if (saving || saved) return;
    if (validate(form).hasAny) {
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
    saving = true;
    refresh();
    let link = null;
    if (relation === "FATHER_OF" && relativeId != null) link = parentLink(relativeId, true);
    if (relation === "MOTHER_OF" && relativeId != null) link = parentLink(relativeId, false);
    let id;
    try {
      id = ctx.saveMember(toMember(form), form.spouseIds, link);
      if (form.photo !== undefined) ctx.setPhoto(id, form.photo);
    } catch (e) {
      saving = false;
      refresh();
      dialog({ title: "Có lỗi", text: "Không lưu được: " + (e && e.message ? e.message : "lỗi không rõ"), actions: [{ label: "Đóng" }] });
      return;
    }
    saved = true;
    initial = JSON.stringify(form);
    if (isNew && relation === "NONE") {
      // A brand-new person: show their page, ready to add relatives.
      ctx.replace("/member/" + id);
    } else {
      ctx.back(true);
    }
  }

  return {
    el: el,
    update: function () { if (!saved) renderRelations(); },
    /** Asked before the screen is left by the browser's back gesture: false keeps it open. */
    beforeLeave: function (leave) {
      if (!isDirty() || saving) return true;
      confirmDiscard(leave);
      return false;
    },
  };
}
