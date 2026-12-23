// Connecting this device to the family on Google Drive (JoinScreen in SyncUi.kt): the key, or a
// pasted invitation; then what will happen; then the download or the first upload.

import { h, clear, topBar, button, textField, linearProgress, dialog } from "./dom.js";
import { Invite } from "../sync.js";
import { SYNC_URL } from "../config.js";
import { bookTitle } from "../books.js";

export function JoinScreen(ctx, params) {
  let url = ctx.defaultSyncUrl();
  let key = "";
  // Opened from a link with a key (#khoa=…): the key is checked at once.
  const fromLink = params && params.link ? ctx.takeLinkKey() : null;
  if (fromLink && SYNC_URL) {
    url = SYNC_URL;
    key = fromLink;
  }
  let info = null;
  let error = null;
  let working = false;
  let finished = false;

  const bar = topBar({ title: "Mở gia phả trên Google Drive", back: back });
  const body = h("div", { class: "screen-body" });
  const el = h("div", { class: "screen" }, bar, body);

  // ---- first step: address and key ----

  const urlField = textField({
    label: "Địa chỉ máy chủ",
    placeholder: "https://script.google.com/macros/s/…/exec",
    value: url,
    type: "url",
    enterKeyHint: "next",
    onEnter: function () { keyField.input.focus(); },
    onInput: function (v) {
      if (/\s/.test(v) && takeInvite(v)) return;
      url = v.trim();
    },
  });
  const keyField = textField({
    label: "Khóa",
    placeholder: "Ví dụ: ABCDE-FGHJK",
    autocapitalize: "characters",
    enterKeyHint: "go",
    onEnter: function () { if (!working) check(); },
    onInput: function (v, input) {
      if (v.length > 11 && takeInvite(v)) return;
      const upper = v.toUpperCase();
      if (upper !== v) {
        const start = input.selectionStart;
        const end = input.selectionEnd;
        input.value = upper;
        try { input.setSelectionRange(start, end); } catch (e) { /* not focused */ }
      }
      key = upper;
    },
  });

  keyField.input.value = key;

  // A whole invitation pasted into one of the boxes: read it with its line breaks, which a
  // one-line box would drop.
  [urlField.input, keyField.input].forEach(function (input) {
    input.addEventListener("paste", function (e) {
      const data = e.clipboardData || window.clipboardData;
      const text = data ? data.getData("text") : "";
      if (text && /\s/.test(text.trim()) && takeInvite(text)) e.preventDefault();
    });
  });

  /** Takes the address and key out of a pasted invitation; false when there is neither. */
  function takeInvite(text) {
    const u = Invite.url(text);
    const k = Invite.key(text);
    if (u != null) url = u;
    if (k != null) key = k;
    if (u != null || k != null) error = null;
    urlField.input.value = url;
    keyField.input.value = key;
    if (u != null || k != null) render();
    return u != null || k != null;
  }

  function pasteInvite() {
    const fallback = function () { pasteDialog(); };
    if (navigator.clipboard && navigator.clipboard.readText) {
      navigator.clipboard.readText().then(function (text) {
        if (!text || !takeInvite(text)) {
          error = "Chưa có lời mời để dán. Hãy sao chép tin nhắn mời trước.";
          render();
        }
      }, fallback);
    } else {
      fallback();
    }
  }

  /** Where the clipboard cannot be read by the page (older iPhones): a box to paste into. */
  function pasteDialog() {
    const area = h("textarea", { class: "field-input", rows: 5, placeholder: "Dán tin nhắn mời vào đây", style: "width:100%;font-size:16px" });
    const d = dialog({
      title: "Dán lời mời",
      content: h("div", { class: "dialog-text" },
        h("p", { style: "margin-bottom:12px" }, "Chạm vào ô dưới đây, chọn “Dán”, rồi bấm “Xong”."),
        h("div", { class: "field multiline paste-box" }, area)),
      actions: [
        { label: "Hủy" },
        {
          label: "Xong",
          bold: true,
          keepOpen: true,
          onClick: function () {
            if (takeInvite(area.value)) {
              d.close();
            } else {
              d.close();
              error = "Chưa có lời mời để dán. Hãy sao chép tin nhắn mời trước.";
              render();
            }
          },
        },
      ],
    });
    setTimeout(function () { area.focus(); }, 50);
  }

  function check() {
    const u = url.trim();
    const k = Invite.key(key) || key.trim();
    if (!u) error = "Hãy nhập địa chỉ máy chủ (người quản lý gửi kèm khóa).";
    else if (!k) error = "Hãy nhập khóa.";
    else error = null;
    if (error) {
      render();
      return;
    }
    key = k;
    keyField.input.value = k;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    working = true;
    render();
    ctx.probe(u, k).then(function (result) {
      info = result;
      working = false;
      render();
    }, function (e) {
      error = e && e.message ? e.message : "Không kết nối được máy chủ.";
      working = false;
      render();
    });
  }

  // ---- second step: what will happen ----

  function connect(upload, members) {
    const here = ctx.family().size;
    working = true;
    error = null;
    render();
    ctx.connectSync(url.trim(), key, upload).then(function () {
      finished = true;
      let message;
      if (upload && here > 0) message = "Đã đưa " + here + " người lên Google Drive. Các máy có khóa sẽ tự đồng bộ.";
      else if (upload) message = "Đã kết nối Google Drive. Mọi thay đổi sẽ tự đưa lên.";
      else message = "Đã tải về " + members + " người. Máy này sẽ tự đồng bộ với Google Drive.";
      ctx.back(true);
      ctx.snackbar(message);
    }, function (e) {
      error = e && e.message ? e.message : "Không kết nối được máy chủ.";
      working = false;
      render();
    });
  }

  function back() {
    if (working) return; // leaving now would cut the download or upload short
    if (info) {
      info = null;
      error = null;
      render();
      return;
    }
    if (dropLinkBook()) return;
    ctx.back(true);
  }

  /** The empty book opened for a link is not kept when the user gives up on it. */
  function dropLinkBook() {
    if (!fromLink || !ctx.family().isEmpty || ctx.connected() || ctx.books().length < 2) return false;
    ctx.removeBook();
    return true;
  }

  function render() {
    if (finished) return;
    const here = ctx.family().size;
    const items = [];
    if (!info) {
      items.push(h("p", { class: "join-message" },
        "Nhập khóa người quản lý gia phả gửi cho bạn. Nếu nhận được tin nhắn mời (Zalo, tin " +
        "nhắn…), hãy sao chép cả tin nhắn rồi bấm “Dán lời mời”."));
      items.push(button("Dán lời mời", pasteInvite, { kind: "outlined", full: true, disabled: working }));
      // With the address built into the app, relatives only type the key.
      const askUrl = !SYNC_URL || url.trim() !== SYNC_URL;
      if (askUrl) items.push(urlField.el);
      items.push(keyField.el);
      urlField.input.disabled = working;
      keyField.input.disabled = working;
      if (error) items.push(h("p", { class: "join-error" }, error));
      if (working) items.push(linearProgress());
      items.push(button("Tiếp tục", check, { full: true, disabled: working }));
      items.push(h("p", { class: "note", style: "padding:0" },
        "Người quản lý lập gia phả lần đầu: tạo máy chủ trên Google Drive của mình theo hướng dẫn " +
        "kèm ứng dụng, rồi nhập địa chỉ máy chủ và khóa sửa ở đây."));
    } else {
      const download = info.members > 0 || info.role === "view";
      const what = info.role === "edit" ? "được xem và sửa" : "chỉ được xem";
      let message = "";
      if (download) {
        message += "Trên Google Drive: ";
        if (info.familyName.trim()) message += "gia phả " + info.familyName + ", ";
        message += info.members + " người. Khóa này " + what + ".";
        if (info.members === 0) {
          message += "\n\nGia phả trên Google Drive chưa có ai. Khi người quản lý đưa dữ liệu lên, máy này sẽ tự tải về.";
        }
        if (here > 0) {
          message += "\n\n" + here + " người đang có trên máy này sẽ được thay bằng gia phả trên Google Drive. " +
            "Nếu cần giữ, hãy bấm Quay lại, vào Cài đặt chọn “Sao lưu ra tệp” trước.";
        }
      } else {
        message += "Gia phả trên Google Drive đang trống. Khóa này được xem và sửa.";
        message += here > 0
          ? "\n\n" + here + " người đang có trên máy này sẽ được đưa lên. Từ nay mọi máy dùng khóa đều thấy và tự đồng bộ."
          : "\n\nHãy nhập gia phả trên máy này; mọi thay đổi sẽ tự đưa lên Google Drive.";
      }
      items.push(h("h2", { class: "join-title" }, download ? "Tải gia phả về máy này?" : "Đưa gia phả lên Google Drive?"));
      items.push(h("p", { class: "join-message" }, message));
      // Already here, in another book: opening that one beats a second copy.
      const other = ctx.linkedBook(url.trim(), key, info.epoch);
      if (other) {
        items.push(h("p", { class: "join-message join-note" },
          "Gia phả này đã có trên máy này: " + bookTitle(other.familyName) + ". Mở gia phả đó để khỏi có hai bản."));
        items.push(button("Mở " + bookTitle(other.familyName), function () { ctx.switchBook(other.id); },
          { kind: "tonal", full: true, disabled: working }));
      }
      if (error) items.push(h("p", { class: "join-error" }, error));
      if (working) items.push(linearProgress());
      const members = info.members;
      items.push(h("div", { class: "btn-row" },
        button("Quay lại", back, { kind: "outlined", disabled: working }),
        button(download ? "Tải về" : here > 0 ? "Đưa lên" : "Kết nối", function () { connect(!download, members); },
          { disabled: working })));
    }
    const content = h("div", { class: "content padded stack-12" }, items);
    clear(body).appendChild(content);
  }
  render();
  if (fromLink) setTimeout(check, 0);

  return {
    el: el,
    update: function () { if (info && !working) render(); },
    beforeLeave: function () {
      if (working) return false;
      if (info) {
        back();
        return false;
      }
      return !dropLinkBook();
    },
  };
}
