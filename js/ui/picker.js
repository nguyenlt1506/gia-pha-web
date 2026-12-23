// Full-screen list to choose an existing person, with accent-insensitive search
// (MemberPicker.kt). Suggested people are shown first (e.g. the father's wives when choosing a
// mother).

import { h, clear, iconButton, textField, memberRow, fullscreen } from "./dom.js";
import { matches } from "../text.js";
import { lifeSpan } from "../dates.js";
import { Relations } from "../family.js";

/** opts: title, data, candidates(member) -> bool, suggestedIds, onPick(member). */
export function pickMember(opts) {
  const data = opts.data;
  const candidates = opts.candidates;
  let query = "";
  const suggested = (opts.suggestedIds || [])
    .map(function (id) { return data.get(id); })
    .filter(function (m) { return m && candidates(m); });

  const list = h("div", { class: "screen-body" });
  const clearButton = iconButton("close", "Xóa", function () {
    search.input.value = "";
    query = "";
    clearButton.style.visibility = "hidden";
    render();
  });
  clearButton.style.visibility = "hidden";
  const search = textField({
    placeholder: "Tìm tên (gõ không dấu cũng được)",
    leading: "search",
    trailing: clearButton,
    type: "search",
    enterKeyHint: "search",
    onInput: function (v) {
      query = v;
      clearButton.style.visibility = v ? "visible" : "hidden";
      render();
    },
    onEnter: function () { search.input.blur(); },
  });
  const header = h("header", { class: "topbar has-nav" },
    iconButton("close", "Đóng", function () { layer.close(); }),
    h("div", { class: "topbar-titles" }, h("div", { class: "topbar-title" }, opts.title)));
  const page = h("div", { class: "screen-fixed" }, header,
    h("div", { class: "search-box", style: "padding-bottom:12px" }, search.el), list);
  const layer = fullscreen(page);

  function row(m) {
    const supporting = [m.generation != null ? "Đời " + m.generation : "", lifeSpan(m), Relations.context(m, data)]
      .filter(function (s) { return s; }).join(" · ");
    return memberRow(m, supporting, function () {
      layer.close();
      opts.onPick(m);
    });
  }

  function render() {
    const matching = data.members
      .filter(function (m) { return candidates(m) && matches(m.fullName + " " + m.otherName, query); })
      .sort(data.listOrder());
    const frag = document.createDocumentFragment();
    const blank = query.trim() === "";
    if (blank && suggested.length) {
      frag.appendChild(h("div", { class: "group-label", style: "color:var(--primary);padding-top:12px" }, "Gợi ý"));
      for (const m of suggested) frag.appendChild(row(m));
      frag.appendChild(h("div", { class: "group-label", style: "color:var(--primary);padding-top:12px" }, "Tất cả"));
    }
    if (matching.length === 0) {
      frag.appendChild(h("div", { class: "plain-message" },
        blank ? "Không có ai phù hợp trong gia phả." : "Không tìm thấy “" + query + "”."));
    }
    for (const m of matching) frag.appendChild(row(m));
    clear(list).appendChild(frag);
    list.scrollTop = 0;
  }
  render();
  return layer;
}
