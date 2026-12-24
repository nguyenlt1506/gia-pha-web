// The "Cài đặt" tab (SettingsScreen.kt and the SyncSection of SyncUi.kt): family name, Google
// Drive, statistics, backup and import, the sample and wiping the data.

import { h, clear, topBar, button, textField, sectionCard, dialog, linearProgress, copyText, icon } from "./dom.js";
import * as Lunar from "../lunar.js";
import { two } from "../dates.js";
import { encode, decode } from "../backup.js";
import { Invite } from "../sync.js";
import { WEB_URL, VERSION_NAME, SYNC_URL } from "../config.js";
import { bookTitle } from "../books.js";
import { showBooks, confirmAddBook, confirmRemoveBook } from "./books.js";

const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

export function SettingsScreen(ctx) {
  let busy = false;
  let shownKey = null;
  let shownData = null;

  const bar = topBar({ title: "Cài đặt" });
  const progress = linearProgress();
  const nameField = textField({
    label: "Tên dòng họ / chi họ",
    placeholder: "Ví dụ: họ Nguyễn – chi Giáp",
    value: ctx.familyName(),
    autocapitalize: "sentences",
    enterKeyHint: "done",
    onInput: function (v) { ctx.setFamilyName(v); },
    onEnter: function () { nameField.input.blur(); },
  });
  const nameNote = h("p", { class: "note" });
  const nameCard = sectionCard("Dòng họ", [nameField.el, nameNote]);
  const cards = h("div", { class: "stack" });
  const content = h("div", { class: "content padded stack" }, progress, nameCard, cards);
  const body = h("div", { class: "screen-body" }, content);
  const el = h("div", { class: "screen" }, bar, body);
  const fileInput = h("input", { type: "file", style: "display:none" });
  el.appendChild(fileInput);
  fileInput.addEventListener("change", function () {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = "";
    if (file) readFile(file);
  });

  function setBusy(on) {
    busy = on;
    shownKey = null;
    update();
  }

  function update() {
    const data = ctx.family();
    const sync = ctx.syncState();
    const canEdit = ctx.canEdit();
    const running = ctx.syncRunning();
    progress.style.display = busy ? "" : "none";

    if (document.activeElement !== nameField.input && nameField.input.value !== ctx.familyName()) {
      nameField.input.value = ctx.familyName();
    }
    nameField.input.disabled = !canEdit;
    nameNote.textContent = canEdit ? "Hiện ở tiêu đề trang Thành viên, ví dụ “Gia phả họ Nguyễn”."
      : "Tên dòng họ do người quản lý gia phả đặt.";

    // The cards are drawn again only when something they show has changed.
    const key = JSON.stringify([sync, running, busy, canEdit, ctx.familyName(), ctx.waitingForServer()]);
    if (key === shownKey && data === shownData) return;
    shownKey = key;
    shownData = data;
    const top = body.scrollTop;
    clear(cards);
    cards.appendChild(booksCard());
    cards.appendChild(syncSection(sync, running));
    if (!data.isEmpty) cards.appendChild(statsCard(data.stats()));
    cards.appendChild(backupCard(data, sync, canEdit));
    // Trying the sample or wiping everything would also change the family on Google Drive.
    if (data.isEmpty && !ctx.connected()) {
      cards.appendChild(sectionCard("Dùng thử", [
        h("p", { class: "note" }, "Nạp một gia phả mẫu (họ Nguyễn, 5 đời, 22 người – hoàn toàn hư cấu) để xem thử các tính năng."),
        h("div", { class: "text-button-row" }, button("Nạp dữ liệu mẫu", function () { ctx.loadSample(); }, { kind: "text" })),
      ]));
    }
    if (!ctx.connected()) {
      cards.appendChild(sectionCard("Xóa dữ liệu", [
        h("p", { class: "note" }, "Xóa toàn bộ thành viên khỏi máy này. Hãy sao lưu trước khi xóa."),
        h("div", { class: "section-button" }, button("Xóa toàn bộ dữ liệu", confirmClear,
          { kind: "outlined", danger: true, disabled: busy || data.isEmpty })),
      ]));
    }
    let footer = "Gia Phả " + VERSION_NAME + " (bản web) · Dữ liệu lưu ngay trên máy; chỉ cần Internet khi đồng bộ Google Drive.\n" +
      "Lịch âm tính theo thuật toán thiên văn của Hồ Ngọc Đức (giờ Việt Nam).";
    if (ctx.platform.ios && !ctx.platform.standalone) {
      footer += "\nMẹo: trong Safari bấm nút Chia sẻ rồi “Thêm vào MH chính” để mở Gia Phả như một ứng dụng.";
    }
    cards.appendChild(h("p", { class: "footer-note" }, footer, "\n",
      h("a", { class: "link", href: "huong-dan.html" }, "Hướng dẫn dùng trên iPhone, iPad")));
    body.scrollTop = top;
  }

  // ---- family books on this device ----

  function booksCard() {
    const list = ctx.books();
    const items = [];
    if (list.length > 1) {
      items.push(h("p", { class: "note" }, "Máy này có " + list.length + " gia phả, mỗi gia phả có dữ liệu và khóa " +
        "Google Drive riêng. Đang mở: " + bookTitle(ctx.familyName()) + "."));
      items.push(h("div", { class: "btn-row" },
        button("Đổi gia phả", function () { showBooks(ctx); }),
        button("Xóa khỏi máy", function () { confirmRemoveBook(ctx); }, { kind: "outlined", danger: true })));
    } else {
      items.push(h("p", { class: "note" }, "Lập thêm gia phả họ khác (ví dụ họ ngoại) mà không chia sẻ chung với " +
        "gia phả này: thêm một gia phả riêng, có dữ liệu và khóa Google Drive riêng."));
      items.push(h("div", { class: "section-button" },
        button("Thêm gia phả khác", function () { confirmAddBook(ctx); }, { kind: "outlined" })));
    }
    return sectionCard("Gia phả trên máy này", items);
  }

  // ---- Google Drive ----

  function syncSection(state, running) {
    const items = [];
    if (!ctx.connected()) {
      items.push(h("p", { class: "note" },
        "Lưu gia phả lên Google Drive để mở trên nhiều điện thoại: máy nào nhập khóa thì tải về " +
        "và tự đồng bộ. Khóa xem chỉ để xem, khóa sửa thì sửa được."));
      items.push(h("div", { class: "section-button" }, button("Kết nối Google Drive", function () { ctx.open("/join"); })));
      items.push(h("p", { class: "note" },
        "Lần đầu, người quản lý tạo máy chủ trên Google Drive của mình (làm một lần, theo hướng dẫn " +
        "kèm ứng dụng) rồi gửi khóa cho mọi người."));
      return sectionCard("Đồng bộ Google Drive", items);
    }
    items.push(statusRow("Trạng thái", state.role === "edit" ? "Đã kết nối · xem và sửa" : "Đã kết nối · chỉ xem"));
    items.push(statusRow("Đồng bộ lần cuối", running ? "Đang đồng bộ…" : timeText(state.lastSyncAt)));
    if (running) items.push(h("div", { style: "padding:4px 16px" }, linearProgress()));
    if (state.lastError) items.push(h("p", { class: "note error" }, state.lastError));
    if (ctx.waitingForServer() > 0) {
      items.push(h("p", { class: "note error" },
        "Sự kiện và ảnh chưa gửi lên Google Drive được: máy chủ cần bản Code.gs mới (xem hướng dẫn máy chủ, Phần 8)."));
    }
    if (ctx.photosFull()) {
      items.push(h("p", { class: "note error" },
        "Chỗ chứa ảnh của gia phả trên Google Drive đã đầy (khoảng 300 ảnh): ảnh mới chỉ lưu trên máy này."));
    }
    // Like the access code of the Mía app: the key stays on this device, shown only in part.
    items.push(h("div", { class: "saved-key" }, icon("check"),
      h("span", { class: "note", style: "padding:0" }, "Đã lưu khóa trên máy này (…" + String(state.key).slice(-4) + ").")));
    items.push(h("div", { class: "btn-row" },
      button("Đồng bộ ngay", function () {
        ctx.syncNow().then(ctx.snackbar);
      }, { disabled: running }),
      button("Ngắt kết nối", confirmDisconnect, { kind: "outlined" })));
    items.push(h("div", { class: "text-button-row" }, button("Nhập lại khóa", function () { ctx.open("/join"); }, { kind: "text" })));
    if (state.role === "edit" && (state.viewKey || state.editKey)) {
      items.push(h("div", { class: "divider wide" }));
      items.push(h("p", { class: "note" },
        "Gửi khóa cho người thân qua Zalo, tin nhắn…: họ cài ứng dụng (hoặc mở trang web trên iPhone, iPad), " +
        "dán tin nhắn vào là mở được gia phả."));
      if (state.viewKey) {
        items.push(keyRow("Khóa xem", state.viewKey));
        items.push(h("div", { class: "section-button" }, button("Gửi khóa xem", function () {
          share(Invite.message(ctx.familyName(), state.url, state.viewKey, false, WEB_URL, state.url === SYNC_URL));
        }, { kind: "outlined" })));
      }
      if (state.editKey) {
        items.push(keyRow("Khóa sửa", state.editKey));
        items.push(h("div", { class: "section-button" }, button("Gửi khóa sửa", function () {
          share(Invite.message(ctx.familyName(), state.url, state.editKey, true, WEB_URL, state.url === SYNC_URL));
        }, { kind: "outlined" })));
        items.push(h("p", { class: "note" }, "Khóa sửa cho phép thay đổi gia phả của cả họ: chỉ gửi người tin cậy."));
      }
    }
    return sectionCard("Đồng bộ Google Drive", items);
  }

  function confirmDisconnect() {
    dialog({
      title: "Ngắt kết nối Google Drive?",
      text: "Máy này sẽ thôi đồng bộ. Gia phả trên Google Drive và trên các máy khác không bị ảnh hưởng; " +
        "muốn kết nối lại thì nhập khóa.",
      vertical: true,
      actions: [
        {
          label: "Giữ dữ liệu trên máy",
          onClick: function () {
            ctx.disconnectSync(false).then(function () { ctx.snackbar("Đã ngắt kết nối. Gia phả vẫn giữ trên máy này."); });
          },
        },
        {
          label: "Xóa dữ liệu trên máy",
          danger: true,
          onClick: function () {
            ctx.disconnectSync(true).then(function () { ctx.snackbar("Đã ngắt kết nối và xóa gia phả trên máy này."); });
          },
        },
        { label: "Hủy" },
      ],
    });
  }

  /** Sends the invitation with the phone's share sheet, or copies it. */
  function share(text) {
    if (navigator.share) {
      navigator.share({ text: text }).catch(function (e) {
        if (!e || e.name !== "AbortError") copyInvite(text);
      });
    } else {
      copyInvite(text);
    }
  }

  function copyInvite(text) {
    copyText(text).then(function (ok) {
      if (ok) ctx.snackbar("Đã sao chép lời mời. Hãy dán vào Zalo, tin nhắn hoặc email.");
      else showText("Lời mời", "Hãy sao chép nội dung dưới đây và gửi cho người thân.", text);
    });
  }

  // ---- backup ----

  function backupCard(data, sync, canEdit) {
    const items = [];
    items.push(h("p", { class: "note" }, ctx.connected()
      ? "Gia phả đang đồng bộ với Google Drive. Vẫn nên thỉnh thoảng sao lưu ra tệp để giữ một bản riêng."
      : "Dữ liệu chỉ nằm trong trình duyệt trên máy này. Nên sao lưu ra tệp định kỳ (lưu vào Tệp/iCloud, " +
        "gửi qua Zalo hoặc email) để không mất khi đổi máy hay xóa dữ liệu trình duyệt. " +
        "Tệp sao lưu cũng dùng để chép gia phả sang máy của người khác trong họ."));
    const row = h("div", { class: "btn-row" },
      button("Sao lưu ra tệp", exportBackup, { disabled: busy || data.isEmpty }));
    if (canEdit) {
      row.appendChild(button("Nhập từ tệp", function () { fileInput.click(); }, { kind: "outlined", disabled: busy }));
    }
    items.push(row);
    if (canEdit) {
      // The page is published next to the app, so it can be opened from here.
      items.push(h("p", { class: "note" },
        "Nhập được tệp sao lưu, hoặc tệp JSON soạn trên máy tính bằng trang “",
        h("a", { href: "tao-gia-pha.html", target: "_blank", rel: "noopener", class: "link" }, "Tạo gia phả"),
        "” (tao-gia-pha.html). Nếu đã sao chép nội dung JSON, ví dụ từ tin nhắn, thì bấm “Dán JSON”."));
      items.push(h("div", { class: "section-button" },
        button("Dán JSON đã sao chép", pasteJson, { kind: "outlined", full: true, disabled: busy })));
    }
    return sectionCard("Sao lưu & nhập dữ liệu", items);
  }

  function exportBackup() {
    const data = ctx.family();
    const json = encode(data.members, data.marriages, ctx.familyName(), Date.now(), ctx.events(), ctx.photosForBackup());
    const name = backupFileName();
    const count = data.size;
    const done = function () { ctx.snackbar("Đã sao lưu " + count + " người ra tệp."); };
    let file = null;
    try {
      file = new File([json], name, { type: "application/json" });
    } catch (e) {
      file = null;
    }
    if (file && navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).then(done, function (e) {
        if (!e || e.name !== "AbortError") download(json, name, count) || showBackupText(json, count);
      });
      return;
    }
    if (!download(json, name, count)) showBackupText(json, count);
  }

  function download(json, name, count) {
    const a = document.createElement("a");
    if (!("download" in a) || !window.Blob || !window.URL || !URL.createObjectURL) return false;
    try {
      const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      a.href = url;
      a.download = name;
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 4000);
      ctx.snackbar("Đã sao lưu " + count + " người ra tệp " + name + ".");
      return true;
    } catch (e) {
      return false;
    }
  }

  /** On iPhones that cannot save files from a web page: the backup as text to copy. */
  function showBackupText(json, count) {
    showText("Sao lưu " + count + " người",
      "Máy này chưa lưu được tệp từ trang web. Hãy bấm “Sao chép” rồi dán vào Ghi chú, Zalo hoặc email " +
      "để giữ bản sao lưu; khi cần, dán lại bằng nút “Dán JSON đã sao chép”.", json);
  }

  function showText(title, explanation, text) {
    const area = h("textarea", { class: "field-input", readonly: true, rows: 6, style: "width:100%;font-size:12px;line-height:16px" });
    area.value = text;
    const d = dialog({
      title: title,
      content: h("div", { class: "dialog-text" }, h("p", { style: "margin-bottom:12px" }, explanation), area),
      actions: [
        { label: "Đóng" },
        {
          label: "Sao chép",
          bold: true,
          keepOpen: true,
          onClick: function () {
            copyText(text).then(function (ok) {
              if (ok) {
                d.close();
                ctx.snackbar("Đã sao chép.");
              } else {
                area.focus();
                area.setSelectionRange(0, text.length);
              }
            });
          },
        },
      ],
    });
  }

  function readFile(file) {
    if (file.size > MAX_BACKUP_BYTES) {
      ctx.snackbar("Tệp quá lớn, không phải tệp sao lưu gia phả.");
      return;
    }
    setBusy(true);
    const reader = new FileReader();
    reader.onload = function () {
      setBusy(false);
      check(String(reader.result || ""));
    };
    reader.onerror = function () {
      setBusy(false);
      ctx.snackbar("Không đọc được tệp.");
    };
    reader.readAsText(file, "utf-8");
  }

  function pasteJson() {
    const area = h("textarea", { class: "field-input", rows: 6, placeholder: "Dán nội dung JSON vào đây",
      style: "width:100%;font-size:16px" });
    const box = h("div", { class: "field multiline paste-box", style: "margin-top:4px" }, area);
    const d = dialog({
      title: "Dán JSON",
      content: h("div", { class: "dialog-text" },
        h("p", { style: "margin-bottom:12px" }, "Chạm vào ô dưới đây, chọn “Dán”, rồi bấm “Đọc dữ liệu”."), box),
      actions: [
        { label: "Hủy" },
        {
          label: "Đọc dữ liệu",
          bold: true,
          keepOpen: true,
          onClick: function () {
            const text = area.value;
            if (!text.trim()) {
              ctx.snackbar("Chưa có gì để dán. Hãy sao chép nội dung JSON trước.");
              return;
            }
            d.close();
            check(text);
          },
        },
      ],
    });
    setTimeout(function () { area.focus(); }, 50);
  }

  /** Reads and checks a file or pasted text; asks before anything is changed. */
  function check(text) {
    let incoming;
    try {
      incoming = decode(text);
    } catch (e) {
      ctx.snackbar(e && e.message ? e.message : "Không đọc được dữ liệu.");
      return;
    }
    if (incoming.members.length === 0) {
      ctx.snackbar("Không có người nào trong dữ liệu này.");
      return;
    }
    confirmImport(incoming);
  }

  function confirmImport(incoming) {
    const current = ctx.family().size;
    // While connected, an import only adds people: replacing would wipe the family for everyone.
    const connected = ctx.connected();
    const n = incoming.members.length;
    let text = describe(incoming);
    if (connected) {
      text += "\n\nNhững người này được thêm vào gia phả và đưa lên Google Drive cho mọi máy " +
        "(nhập cùng dữ liệu hai lần sẽ bị trùng người).";
    } else if (current > 0) {
      text += "\n\n• Thêm vào: giữ " + current + " người đang có, thêm " + n + " người mới " +
        "(nhập cùng dữ liệu hai lần sẽ bị trùng người).\n" +
        "• Thay toàn bộ: xóa " + current + " người đang có, chỉ giữ dữ liệu mới.";
    }
    function importNow(append) {
      let message;
      try {
        if (append) {
          ctx.append(incoming);
          message = "Đã thêm " + n + " người vào gia phả.";
        } else {
          ctx.restore(incoming);
          message = "Đã nhập " + n + " người.";
        }
      } catch (e) {
        message = "Nhập không thành công: " + (e && e.message ? e.message : "lỗi không rõ");
      }
      ctx.snackbar(message);
    }
    const actions = [{ label: "Hủy" }];
    if (current > 0 || connected) actions.push({ label: "Thêm vào", onClick: function () { importNow(true); } });
    if (!connected) actions.push({ label: current > 0 ? "Thay toàn bộ" : "Nhập", onClick: function () { importNow(false); } });
    dialog({ title: "Nhập dữ liệu?", text: text, actions: actions, vertical: actions.length > 2 });
  }

  function confirmClear() {
    dialog({
      title: "Xóa toàn bộ dữ liệu?",
      text: "Toàn bộ " + ctx.family().size + " người" + (ctx.events().length ? " và " + ctx.events().length + " sự kiện" : "") +
        " sẽ bị xóa khỏi máy này. Không thể hoàn tác nếu chưa sao lưu.",
      actions: [
        { label: "Hủy" },
        { label: "Xóa hết", danger: true, bold: true, onClick: function () { ctx.clearAll(); } },
      ],
    });
  }

  return { el: el, update: update };
}

function statsCard(s) {
  const rows = [
    statRow("Tổng số người", String(s.total)),
    statRow("Nam / Nữ", s.male + " / " + s.female),
    statRow("Còn sống / Đã mất", s.living + " / " + s.deceased),
  ];
  if (s.minGeneration != null && s.maxGeneration != null) {
    rows.push(statRow("Số đời", s.minGeneration === s.maxGeneration ? "Đời " + s.minGeneration
      : s.generationCount + " đời (đời " + s.minGeneration + " – " + s.maxGeneration + ")"));
  }
  return sectionCard("Thống kê", rows);
}

function statRow(label, value) {
  return h("div", { class: "stat-row" }, h("span", null, label), h("span", null, value));
}

function statusRow(label, value) {
  return h("div", { class: "status-row" }, h("span", null, label), h("span", null, value));
}

function keyRow(label, key) {
  return h("div", { class: "key-row" }, h("span", null, label), h("span", { class: "key-value" }, key));
}

/** "Dữ liệu có 6 người (3 nam, 3 nữ), 2 cặp vợ chồng – họ Nguyễn." */
function describe(b) {
  const women = b.members.filter(function (m) { return m.gender === "FEMALE"; }).length;
  const couples = b.marriages.length ? ", " + b.marriages.length + " cặp vợ chồng" : "";
  const events = (b.events && b.events.length ? ", " + b.events.length + " sự kiện" : "") +
    (b.photos && b.photos.length ? ", " + b.photos.length + " ảnh" : "");
  const family = b.familyName && b.familyName.trim() ? " – " + b.familyName : "";
  return "Dữ liệu có " + b.members.length + " người (" + (b.members.length - women) + " nam, " + women + " nữ)" + couples +
    events + family + ".";
}

function timeText(millis) {
  if (!millis || millis <= 0) return "Chưa";
  const d = new Date(millis);
  return two(d.getHours()) + ":" + two(d.getMinutes()) + ", " + two(d.getDate()) + "/" + two(d.getMonth() + 1) + "/" + d.getFullYear();
}

function backupFileName() {
  const t = Lunar.today();
  return "gia-pha-" + t.year + "-" + two(t.month) + "-" + two(t.day) + ".json";
}
