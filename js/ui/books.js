// Choosing among the family books on this device, adding one, deleting one (BooksUi.kt).

import { h, dialog, icon, textField } from "./dom.js";
import { bookTitle } from "../books.js";

function describe(b) {
  const where = !b.connected ? "chỉ trên máy này" : b.role === "view" ? "Google Drive, chỉ xem" : "Google Drive";
  return b.members + " người · " + where;
}

/** The list of books here: tap one to open it, or add another. */
export function showBooks(ctx) {
  const list = ctx.books();
  const rows = list.map(function (b) {
    return h("button", {
      type: "button",
      class: "book-row" + (b.current ? " current" : ""),
      "aria-current": b.current ? "true" : "false",
      onClick: function () {
        d.close();
        ctx.switchBook(b.id);
      },
    },
    h("span", { class: "book-row-text" },
      h("span", { class: "book-row-title" }, bookTitle(b.familyName)),
      h("span", { class: "book-row-sub" }, describe(b))),
    b.current ? icon("check") : null);
  });
  const d = dialog({
    title: "Gia phả trên máy này",
    content: h("div", { class: "dialog-text" },
      h("div", { class: "book-list" }, rows),
      h("p", { class: "book-note" },
        "Mỗi gia phả có dữ liệu và khóa Google Drive riêng: người chỉ có khóa của gia phả này không xem được gia phả kia.")),
    actions: [
      { label: "Đóng" },
      { label: "Thêm gia phả", bold: true, onClick: function () { confirmAddBook(ctx); } },
    ],
  });
}

/** Asks for the new book's family name (may be left empty), then adds it. */
export function confirmAddBook(ctx) {
  const nameField = textField({
    label: "Tên dòng họ / chi họ",
    placeholder: "Ví dụ: họ Trần (bên ngoại)",
    autocapitalize: "sentences",
    enterKeyHint: "done",
    hint: "Có thể để trống và đặt sau ở Cài đặt.",
    onEnter: function () {
      d.close();
      add();
    },
  });
  function add() { ctx.addBook(nameField.input.value); }
  const d = dialog({
    title: "Thêm gia phả khác?",
    content: h("div", { class: "dialog-text" },
      h("p", null, "Gia phả mới bắt đầu trống và tách riêng với gia phả đang có, ví dụ để lập gia phả họ ngoại. " +
        "Bạn tự nhập, nhập từ tệp, hoặc mở gia phả trên Google Drive bằng khóa của gia phả đó."),
      h("div", { class: "book-name-field" }, nameField.el),
      h("p", { class: "book-note" }, "Muốn đổi qua lại, bấm tên gia phả ở đầu trang Thành viên.")),
    actions: [
      { label: "Hủy" },
      { label: "Thêm", bold: true, onClick: add },
    ],
  });
  setTimeout(function () { nameField.input.focus(); }, 0);
}

/** Deletes the book in use from this device, after asking. */
export function confirmRemoveBook(ctx) {
  const current = ctx.books().filter(function (b) { return b.current; })[0];
  const title = bookTitle(current ? current.familyName : "");
  dialog({
    title: "Xóa gia phả này khỏi máy?",
    text: "“" + title + "” sẽ bị xóa khỏi máy này; các gia phả khác vẫn giữ nguyên. " +
      (current && current.connected
        ? "Bản trên Google Drive không bị xóa: muốn mở lại thì nhập khóa."
        : "Gia phả này chưa đưa lên Google Drive: nếu cần giữ, hãy “Sao lưu ra tệp” trước."),
    actions: [
      { label: "Hủy" },
      { label: "Xóa", bold: true, danger: true, onClick: function () { ctx.removeBook(); } },
    ],
  });
}
