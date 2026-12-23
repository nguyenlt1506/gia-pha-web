// The "Thành viên" tab: everyone, grouped by generation, with an accent-free search and
// filters (MemberListScreen.kt).

import { h, clear, topBar, iconButton, spinner, emptyState, button, memberRow, textField, icon } from "./dom.js";
import { matches } from "../text.js";
import { lifeSpan } from "../dates.js";
import { Relations } from "../family.js";
import { showBooks } from "./books.js";

const FILTERS = [
  { key: "ALL", label: "Tất cả", accepts: function () { return true; } },
  { key: "MALE", label: "Nam", accepts: function (m) { return m.gender !== "FEMALE"; } },
  { key: "FEMALE", label: "Nữ", accepts: function (m) { return m.gender === "FEMALE"; } },
  { key: "LIVING", label: "Còn sống", accepts: function (m) { return !m.isDeceased; } },
  { key: "DECEASED", label: "Đã mất", accepts: function (m) { return m.isDeceased; } },
];

export function MembersScreen(ctx) {
  let query = "";
  let filter = FILTERS[0];
  let shownData = null;
  let shownFor = "";

  // The title opens the list of family books on this device (họ nội, họ ngoại…).
  const bar = topBar({ title: "Gia phả", onTitleClick: function () { showBooks(ctx); }, titleHint: "Đổi hoặc thêm gia phả" });
  const tip = installTip(ctx);
  const body = h("div", { class: "screen-fixed" });
  const fab = h("button", { class: "fab", type: "button", onClick: function () { ctx.open("/edit"); } },
    icon("add"), h("span", null, "Thêm người"));
  const el = h("div", { class: "screen" }, bar, tip, body);

  // The list: search box and filter chips stay put while the list below changes.
  const clearButton = iconButton("close", "Xóa tìm kiếm", function () {
    search.input.value = "";
    setQuery("");
    search.input.blur();
  });
  const search = textField({
    placeholder: "Tìm tên (không cần gõ dấu)",
    leading: "search",
    trailing: clearButton,
    round: true,
    type: "search",
    enterKeyHint: "search",
    onInput: function (v) { setQuery(v); },
    onEnter: function () { search.input.blur(); },
  });
  const chipButtons = FILTERS.map(function (f) {
    return h("button", { type: "button", class: "chip", onClick: function () { setFilter(f); } }, f.label);
  });
  const scroller = h("div", { class: "screen-body" });
  const listView = h("div", { class: "screen-fixed" },
    h("div", { class: "search-box" }, search.el),
    h("div", { class: "chips" }, chipButtons),
    scroller);

  function setQuery(v) {
    query = v;
    clearButton.style.visibility = query ? "visible" : "hidden";
    renderList();
  }

  function setFilter(f) {
    filter = f;
    chipButtons.forEach(function (b, i) { b.classList.toggle("selected", FILTERS[i] === f); });
    renderList();
  }
  setFilter(filter);
  clearButton.style.visibility = "hidden";

  function syncNow() {
    ctx.syncNow().then(ctx.snackbar);
  }

  function renderList() {
    const data = ctx.family();
    const key = query + "\u0000" + filter.key;
    // New results start from the top; a change of the family keeps the place.
    const keepScroll = key === shownFor;
    const top = scroller.scrollTop;
    shownFor = key;
    shownData = data;
    const people = data.members
      .filter(function (m) { return filter.accepts(m) && matches(m.fullName + " " + m.otherName, query); })
      .sort(data.listOrder());
    const frag = document.createDocumentFragment();
    if (people.length === 0) {
      frag.appendChild(h("div", { class: "plain-message" }, "Không tìm thấy ai phù hợp."));
    }
    let i = 0;
    while (i < people.length) {
      const generation = people[i].generation;
      let j = i;
      while (j < people.length && people[j].generation === generation) j++;
      const group = h("div", { class: "group" },
        h("div", { class: "group-header" },
          (generation != null ? "Đời thứ " + generation : "Chưa rõ đời") + " · " + (j - i) + " người"));
      for (let k = i; k < j; k++) {
        const m = people[k];
        const supporting = [lifeSpan(m), Relations.context(m, data)].filter(function (s) { return s; }).join(" · ");
        group.appendChild(memberRow(m, supporting, open(m.id)));
      }
      frag.appendChild(group);
      i = j;
    }
    frag.appendChild(h("div", { class: "list-bottom-space" }));
    clear(scroller).appendChild(frag);
    scroller.scrollTop = keepScroll ? top : 0;
  }

  function open(id) {
    return function () { ctx.open("/member/" + id); };
  }

  function update() {
    const data = ctx.family();
    const name = ctx.familyName();
    const s = data.stats();
    let subtitle = null;
    if (!data.isEmpty) {
      subtitle = s.total + " người" + (s.generationCount > 0 ? " · " + s.generationCount + " đời" : "") +
        " · " + s.living + " còn sống" + (ctx.canEdit() ? "" : " · chỉ xem");
    }
    bar.setTitle(name.trim() ? "Gia phả " + name : "Gia phả", subtitle);
    if (ctx.connected()) {
      bar.setActions(ctx.syncRunning() ? spinner() : iconButton("refresh", "Đồng bộ Google Drive ngay", syncNow));
    } else {
      bar.setActions([]);
    }

    if (data.isEmpty) {
      clear(body);
      if (!ctx.canEdit()) {
        body.appendChild(emptyState("tree", "Gia phả chưa có ai",
          "Gia phả trên Google Drive chưa có ai. Khi người quản lý thêm người, máy này sẽ tự tải về.",
          [button("Đồng bộ ngay", syncNow, { kind: "outlined", disabled: ctx.syncRunning() })]));
      } else {
        const connected = ctx.connected();
        const actions = [button("Thêm người đầu tiên", function () { ctx.open("/edit"); }, { icon: "add" })];
        if (!connected) {
          actions.push(button("Mở gia phả trên Google Drive", function () { ctx.open("/join"); }, { kind: "outlined" }));
          actions.push(button("Dùng thử với dữ liệu mẫu", function () { ctx.loadSample(); }, { kind: "outlined" }));
        }
        body.appendChild(emptyState("tree", "Bắt đầu lập gia phả",
          "Hãy thêm cụ thủy tổ (người đứng đầu dòng họ) trước, rồi từ trang của từng người bấm “Thêm vợ”, " +
          "“Thêm con” để nối dài các đời." +
          (connected ? "" : "\n\nĐã có người trong họ lập gia phả trên Google Drive? Bấm “Mở gia phả trên Google Drive” và nhập khóa."),
          actions));
      }
      shownData = null;
      return;
    }
    if (listView.parentNode !== body) {
      clear(body).appendChild(listView);
      body.appendChild(fab);
    }
    fab.style.display = ctx.canEdit() ? "" : "none";
    if (shownData !== data) renderList();
  }

  return { el: el, update: update };
}

/**
 * In Safari on an iPhone or iPad (not yet opened from the home screen), a hint at how to add
 * the app to the home screen, where it opens full-screen and works without Internet.
 */
function installTip(ctx) {
  if (!ctx.platform.ios || ctx.platform.standalone) return null;
  if (ctx.prefs.get("installTipClosed")) return null;
  const tip = h("div", { class: "install-tip" },
    h("span", null, "Để dùng như ứng dụng: bấm nút Chia sẻ của Safari rồi chọn “Thêm vào MH chính”. " +
      "Từ đó Gia Phả mở toàn màn hình và dùng được cả khi không có mạng. ",
      h("a", { class: "link", href: "huong-dan.html" }, "Xem hướng dẫn")),
    iconButton("close", "Đóng", function () {
      ctx.prefs.set("installTipClosed", true);
      if (tip.parentNode) tip.parentNode.removeChild(tip);
    }));
  return tip;
}
