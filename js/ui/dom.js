// Building blocks of the screens, drawn to look like the Material 3 components of the Android
// app: top bar, buttons, text fields, cards, rows, dialogs, menus and the snackbar.

import { initial } from "../text.js";

const SVG = "http://www.w3.org/2000/svg";

/** document.createElement with attributes, listeners ("onClick") and children. */
export function h(tag, attrs) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const k of Object.keys(attrs)) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k.slice(0, 2) === "on" && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === "value" || k === "checked" || k === "disabled" || k === "selected") el[k] = v;
      else el.setAttribute(k, v === true ? "" : String(v));
    }
  }
  for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
  return el;
}

export function append(el, child) {
  if (child == null || child === false) return;
  if (Array.isArray(child)) {
    for (const c of child) append(el, c);
  } else if (typeof child === "string" || typeof child === "number") {
    el.appendChild(document.createTextNode(String(child)));
  } else {
    el.appendChild(child);
  }
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

// Material icons (filled), 24x24.
const ICONS = {
  back: "M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z",
  close: "M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z",
  add: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z",
  camera: "M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM9 2 7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2H9zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5z",
  edit: "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z",
  more: "M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z",
  search: "M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z",
  delete: "M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z",
  info: "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z",
  call: "M20.01 15.38c-1.23 0-2.42-.2-3.53-.56-.35-.12-.74-.03-1.01.24l-1.57 1.97c-2.83-1.35-5.48-3.9-6.89-6.83l1.95-1.66c.27-.28.35-.67.24-1.02-.37-1.11-.56-2.3-.56-3.53 0-.54-.45-.99-.99-.99H4.19C3.65 3 3 3.24 3 3.99 3 13.28 10.73 21 20.01 21c.71 0 .99-.63.99-1.18v-3.45c0-.54-.45-.99-.99-.99z",
  chevron: "M8.59 16.59L13.17 12 8.59 7.41 10 6l6 6-6 6-1.41-1.41z",
  bell: "M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z",
  refresh: "M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z",
  person: "M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z",
  home: "M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z",
  check: "M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z",
  drop: "M7 10l5 5 5-5z",
  calendar: "M9 11H7v2h2v-2zm4 0h-2v2h2v-2zm4 0h-2v2h2v-2zm2-7h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 20c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V9h14v11z",
  settings: "M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z",
  tree: "M22,11V3h-7v3H9V3H2v8h7V8h2v10h4v3h7v-8h-7v3h-2V8h2v3z",
  people: "M16,11c1.66,0 2.99,-1.34 2.99,-3S17.66,5 16,5c-1.66,0 -3,1.34 -3,3s1.34,3 3,3zM8,11c1.66,0 2.99,-1.34 2.99,-3S9.66,5 8,5C6.34,5 5,6.34 5,8s1.34,3 3,3zM8,13c-2.33,0 -7,1.17 -7,3.5L1,19h14v-2.5c0,-2.33 -4.67,-3.5 -7,-3.5zM16,13c-0.29,0 -0.62,0.02 -0.97,0.05 1.16,0.84 1.97,1.97 1.97,3.45L17,19h6v-2.5c0,-2.33 -4.67,-3.5 -7,-3.5z",
  share: "M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92 1.61 0 2.92-1.31 2.92-2.92s-1.31-2.92-2.92-2.92z",
};

export function icon(name, cls) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "icon" + (cls ? " " + cls : ""));
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", ICONS[name] || "");
  svg.appendChild(path);
  return svg;
}

/** The red bar at the top of every screen. actions: elements placed on the right. */
/** opts: title, subtitle, back, backIcon, actions; onTitleClick makes the title a button with ▾. */
export function topBar(opts) {
  const title = h("div", { class: "topbar-title" }, opts.title || "");
  const titles = h("div", { class: "topbar-titles" },
    opts.onTitleClick ? h("div", { class: "topbar-title-row" }, title, icon("drop", "topbar-drop")) : title,
    opts.subtitle ? h("div", { class: "topbar-subtitle" }, opts.subtitle) : null);
  if (opts.onTitleClick) {
    titles.classList.add("clickable");
    titles.setAttribute("role", "button");
    titles.setAttribute("tabindex", "0");
    if (opts.titleHint) titles.setAttribute("title", opts.titleHint);
    titles.addEventListener("click", function () { opts.onTitleClick(); });
    titles.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        opts.onTitleClick();
      }
    });
  }
  const bar = h("header", { class: "topbar" + (opts.back ? " has-nav" : "") },
    opts.back ? iconButton(opts.backIcon || "back", "Quay lại", opts.back) : null,
    titles,
    h("div", { class: "topbar-actions" }, opts.actions || []));
  bar.setTitle = function (t, s) {
    title.textContent = t;
    let sub = titles.querySelector(".topbar-subtitle");
    if (s) {
      if (!sub) {
        sub = h("div", { class: "topbar-subtitle" });
        titles.appendChild(sub);
      }
      sub.textContent = s;
    } else if (sub) {
      titles.removeChild(sub);
    }
  };
  bar.setActions = function (actions) {
    const box = bar.querySelector(".topbar-actions");
    clear(box);
    append(box, actions);
  };
  return bar;
}

export function iconButton(name, label, onClick, cls) {
  return h("button", { class: "icon-button" + (cls ? " " + cls : ""), type: "button", "aria-label": label, title: label, onClick: onClick },
    icon(name));
}

/** kind: "filled" (default), "outlined", "text", "tonal"; options: icon, disabled, full, danger, cls. */
export function button(text, onClick, options) {
  const o = options || {};
  const cls = "btn btn-" + (o.kind || "filled") + (o.full ? " btn-full" : "") + (o.danger ? " btn-danger" : "") +
    (o.cls ? " " + o.cls : "");
  return h("button", { class: cls, type: "button", disabled: !!o.disabled, onClick: onClick },
    o.icon ? icon(o.icon) : null, h("span", null, text));
}

/**
 * Outlined text field with a floating label. Returns {el, input, setError(text), setHint(text)}.
 * opts: label, value, placeholder, type, inputmode, autocapitalize, multiline, rows, maxLength,
 * leading (icon name), trailing (element), round, onInput(value, input), onEnter, error, hint.
 */
export function textField(opts) {
  const input = opts.multiline
    ? h("textarea", { rows: opts.rows || 3 })
    : h("input", { type: opts.type || "text" });
  input.className = "field-input";
  input.value = opts.value != null ? opts.value : "";
  input.setAttribute("placeholder", opts.placeholder || " ");
  if (opts.inputmode) input.setAttribute("inputmode", opts.inputmode);
  if (opts.pattern) input.setAttribute("pattern", opts.pattern);
  input.setAttribute("autocapitalize", opts.autocapitalize || "off");
  input.setAttribute("autocomplete", "off");
  input.setAttribute("autocorrect", opts.autocorrect ? "on" : "off");
  input.setAttribute("spellcheck", "false");
  if (opts.maxLength) input.setAttribute("maxlength", opts.maxLength);
  if (opts.disabled) input.disabled = true;
  if (opts.enterKeyHint) input.setAttribute("enterkeyhint", opts.enterKeyHint);
  const label = opts.label ? h("span", { class: "field-label" }, opts.label) : null;
  const box = h("label", {
    class: "field" + (opts.label ? " has-label" : "") + (opts.leading ? " has-leading" : "") +
      (opts.trailing ? " has-trailing" : "") + (opts.round ? " round" : "") + (opts.multiline ? " multiline" : "") +
      (opts.placeholder ? " has-placeholder" : ""),
  }, opts.leading ? icon(opts.leading, "field-leading") : null, input, label,
  opts.trailing ? h("span", { class: "field-trailing" }, opts.trailing) : null);
  const support = h("div", { class: "field-support" });
  const el = h("div", { class: "field-wrap" + (opts.cls ? " " + opts.cls : "") }, box, support);

  function setError(text) {
    box.classList.toggle("error", !!text);
    support.classList.toggle("error", !!text);
    support.textContent = text || opts.hint || "";
    support.style.display = support.textContent ? "" : "none";
  }
  setError(opts.error);
  if (opts.onInput) {
    input.addEventListener("input", function () { opts.onInput(input.value, input); });
  }
  if (opts.onEnter && !opts.multiline) {
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.keyCode === 13) {
        e.preventDefault();
        opts.onEnter();
      }
    });
  }
  return { el: el, input: input, setError: setError };
}

/** Two or more buttons side by side, one selected (Material segmented buttons). */
export function segmented(options, selected, onChange) {
  const el = h("div", { class: "segmented", role: "radiogroup" });
  let value = selected;
  const buttons = options.map(function (o) {
    const b = h("button", { type: "button", class: "segment", role: "radio" },
      icon("check", "segment-check"), h("span", null, o.label));
    b.addEventListener("click", function () {
      if (value === o.value) return;
      set(o.value);
      onChange(o.value);
    });
    el.appendChild(b);
    return b;
  });
  function set(v) {
    value = v;
    options.forEach(function (o, i) {
      buttons[i].classList.toggle("selected", o.value === v);
      buttons[i].setAttribute("aria-checked", o.value === v ? "true" : "false");
    });
  }
  set(selected);
  el.set = set;
  return el;
}

/** Material 3 switch; the whole `row` (if given) toggles it. */
export function switchControl(checked) {
  const el = h("span", { class: "switch" + (checked ? " on" : ""), role: "switch", "aria-checked": checked ? "true" : "false" },
    h("span", { class: "switch-thumb" }, icon("check", "switch-icon")));
  el.set = function (on) {
    el.classList.toggle("on", on);
    el.setAttribute("aria-checked", on ? "true" : "false");
  };
  return el;
}

export function checkbox(checked) {
  const el = h("span", { class: "checkbox" + (checked ? " on" : ""), role: "checkbox", "aria-checked": checked ? "true" : "false" },
    icon("check"));
  el.set = function (on) {
    el.classList.toggle("on", on);
    el.setAttribute("aria-checked", on ? "true" : "false");
  };
  return el;
}

/** A titled card that groups rows on detail and settings screens. */
export function sectionCard(title, children, cls) {
  return h("section", { class: "card elevated section" + (cls ? " " + cls : "") },
    title ? h("h2", { class: "section-title" }, title) : null, children);
}

/** Label above a value, with an optional grey line below. */
export function infoRow(label, value, secondary, options) {
  const o = options || {};
  const row = h(o.onClick ? "button" : "div", { class: "info-row" + (o.onClick ? " clickable" : ""), type: o.onClick ? "button" : null, onClick: o.onClick },
    h("div", { class: "info-texts" },
      h("div", { class: "info-label" }, label),
      h("div", { class: "info-value" }, value),
      secondary ? h("div", { class: "info-secondary" }, secondary) : null),
    o.trailing || null);
  return row;
}

/** Small rounded label; kind: "gold" (default), "neutral", "green". */
export function tag(text, kind) {
  return h("span", { class: "tag tag-" + (kind || "gold") }, text);
}

let photoLookup = null;
/** Where avatars find photos: fn(member) returns a picture address or null. */
export function setPhotoLookup(fn) {
  photoLookup = fn;
}

/**
 * Round badge with the person's photo, or the first letter of their name, blue for men and
 * rose for women. `photo` (a picture address, or null for none) replaces the person's own.
 */
export function avatar(member, size, photo) {
  const s = size || 40;
  const url = photo !== undefined ? photo : photoLookup ? photoLookup(member) : null;
  const el = h("span", {
    class: "avatar " + (member.gender === "FEMALE" ? "female" : "male") + (member.isDeceased ? " deceased" : "") +
      (url ? " photo" : ""),
    style: "width:" + s + "px;height:" + s + "px;font-size:" + Math.round(s * 0.42) + "px",
  }, url ? null : initial(member.fullName));
  if (url) el.appendChild(h("img", { src: url, alt: "", draggable: "false" }));
  return el;
}

/** A person as a list row: avatar, name, one line of context. */
export function memberRow(member, supporting, onClick, trailing) {
  return h("button", { class: "list-item", type: "button", onClick: onClick },
    avatar(member, 40),
    h("span", { class: "list-texts" },
      h("span", { class: "list-headline" }, member.fullName),
      supporting ? h("span", { class: "list-supporting" }, supporting) : null),
    trailing || null);
}

/** Centred icon, title, explanation and optional buttons for an empty screen. */
export function emptyState(iconName, title, message, actions) {
  return h("div", { class: "empty" },
    h("div", { class: "empty-inner" },
      icon(iconName, "empty-icon"),
      h("h2", { class: "empty-title" }, title),
      h("p", { class: "empty-message" }, message),
      actions && actions.length ? h("div", { class: "empty-actions" }, actions) : null));
}

export function linearProgress() {
  return h("div", { class: "linear-progress" }, h("div", { class: "linear-progress-bar" }));
}

export function spinner(cls) {
  return h("span", { class: "spinner" + (cls ? " " + cls : "") });
}

// ------------------------------------------------------------------------------------------
// Overlays: dialogs, menus, full-screen pickers, snackbar
// ------------------------------------------------------------------------------------------

let overlayHost = null;
let snackbarHost = null;

export function setHosts(overlays, snackbars) {
  overlayHost = overlays;
  snackbarHost = snackbars;
}

const openDialogs = [];

/**
 * An alert dialog. opts: title, text (or content element), actions [{label, onClick, danger,
 * bold, keepOpen}], onDismiss, vertical (buttons stacked). Returns {close}.
 */
export function dialog(opts) {
  const scrim = h("div", { class: "scrim" });
  const actions = h("div", { class: "dialog-actions" + (opts.vertical ? " vertical" : "") });
  const box = h("div", { class: "dialog", role: "dialog", "aria-modal": "true" },
    opts.title ? h("h2", { class: "dialog-title" }, opts.title) : null,
    opts.text ? h("div", { class: "dialog-text" }, opts.text) : null,
    opts.content || null,
    actions);
  const layer = h("div", { class: "dialog-layer" }, scrim, box);
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    const i = openDialogs.indexOf(handle);
    if (i >= 0) openDialogs.splice(i, 1);
    if (layer.parentNode) layer.parentNode.removeChild(layer);
  }
  for (const a of opts.actions || []) {
    const b = h("button", { type: "button", class: "btn btn-text" + (a.danger ? " btn-danger" : "") + (a.bold ? " bold" : "") },
      h("span", null, a.label));
    b.addEventListener("click", function () {
      if (!a.keepOpen) close();
      if (a.onClick) a.onClick();
    });
    actions.appendChild(b);
  }
  scrim.addEventListener("click", function () {
    if (opts.modal) return;
    close();
    if (opts.onDismiss) opts.onDismiss();
  });
  const handle = { close: close, el: box };
  openDialogs.push(handle);
  overlayHost.appendChild(layer);
  return handle;
}

export function closeAllOverlays() {
  while (openDialogs.length) openDialogs[openDialogs.length - 1].close();
  const menus = overlayHost ? overlayHost.querySelectorAll(".menu-layer, .fullscreen-layer") : [];
  for (let i = 0; i < menus.length; i++) menus[i].parentNode.removeChild(menus[i]);
}

/** A dropdown menu under `anchor`. items: [{icon, label, onClick}]. */
export function menu(anchor, items) {
  const layer = h("div", { class: "menu-layer" });
  const list = h("div", { class: "menu", role: "menu" });
  function close() {
    if (layer.parentNode) layer.parentNode.removeChild(layer);
  }
  for (const item of items) {
    const b = h("button", { type: "button", class: "menu-item", role: "menuitem" },
      item.icon ? icon(item.icon) : null, h("span", null, item.label));
    b.addEventListener("click", function () {
      close();
      item.onClick();
    });
    list.appendChild(b);
  }
  layer.addEventListener("click", function (e) {
    if (e.target === layer) close();
  });
  layer.appendChild(list);
  overlayHost.appendChild(layer);
  const r = anchor.getBoundingClientRect();
  const width = Math.max(list.offsetWidth, 180);
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let left = r.left;
  if (left + width > vw - 8) left = Math.max(8, r.right - width);
  let top = r.bottom + 4;
  if (top + list.offsetHeight > vh - 8) top = Math.max(8, r.top - list.offsetHeight - 4);
  list.style.left = left + "px";
  list.style.top = top + "px";
  return { close: close };
}

/** A page over everything (person picker). Returns {el, close}. */
export function fullscreen(content, onClose) {
  const layer = h("div", { class: "fullscreen-layer" }, content);
  overlayHost.appendChild(layer);
  return {
    el: layer,
    close: function () {
      if (layer.parentNode) layer.parentNode.removeChild(layer);
      if (onClose) onClose();
    },
  };
}

let snackTimer = null;

/** A short message at the bottom of the screen for a few seconds. */
export function snackbar(text) {
  clear(snackbarHost);
  const el = h("div", { class: "snackbar", role: "status" }, h("span", null, text));
  snackbarHost.appendChild(el);
  document.body.classList.add("snackbar-visible");
  clearTimeout(snackTimer);
  snackTimer = setTimeout(function () {
    el.classList.add("hiding");
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
      if (!snackbarHost.firstChild) document.body.classList.remove("snackbar-visible");
    }, 200);
  }, Math.min(10000, 4000 + text.length * 25));
  el.addEventListener("click", function () {
    clearTimeout(snackTimer);
    if (el.parentNode) el.parentNode.removeChild(el);
    document.body.classList.remove("snackbar-visible");
  });
}

/** Keeps a number field to digits only and at most `max` of them, as the Android form does. */
export function digitsOnly(input, max) {
  input.addEventListener("input", function () {
    const v = input.value.replace(/[^0-9]/g, "").slice(0, max);
    if (v !== input.value) input.value = v;
  });
}

/** Copies text to the clipboard (works on old iPhones too). Resolves to true when it worked. */
export function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
  }
  return Promise.resolve(legacyCopy(text));
}

function legacyCopy(text) {
  const area = h("textarea", { readonly: true, style: "position:fixed;top:0;left:0;opacity:0;font-size:16px" });
  area.value = text;
  document.body.appendChild(area);
  let ok = false;
  try {
    const range = document.createRange();
    range.selectNodeContents(area);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    area.setSelectionRange(0, text.length);
    ok = document.execCommand("copy");
  } catch (e) {
    ok = false;
  }
  document.body.removeChild(area);
  return ok;
}
