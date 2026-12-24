// One person's page: details, parents, spouses, children and siblings, with buttons to add
// relatives (MemberDetailScreen.kt).

import { h, clear, topBar, iconButton, icon, button, emptyState, sectionCard, infoRow, tag, avatar, memberRow, menu, dialog } from "./dom.js";
import { pickMember } from "./picker.js";
import * as Lunar from "../lunar.js";
import { formatDate, convertedText, isEmptyDate, ageInfo, gioOf, nextGio, solarWithWeekday, countdownText, lifeSpan } from "../dates.js";
import { Relations } from "../family.js";

export function DetailScreen(ctx, params) {
  const memberId = Number(params.id);
  let deleted = false;
  let shownData = null;
  let shownEdit = null;

  const bar = topBar({ title: "Thông tin", back: function () { ctx.back(); } });
  const body = h("div", { class: "screen-body" });
  const el = h("div", { class: "screen" }, bar, body);

  function current() {
    return ctx.family().get(memberId);
  }

  function update() {
    if (deleted) return;
    const data = ctx.family();
    const canEdit = ctx.canEdit();
    if (data === shownData && canEdit === shownEdit) return;
    shownData = data;
    shownEdit = canEdit;
    const member = data.get(memberId);
    bar.setTitle(member ? member.fullName : "Thông tin");
    if (!member) {
      bar.setActions([]);
      clear(body).appendChild(emptyState("info", "Không tìm thấy", "Người này không còn trong gia phả (có thể đã bị xóa).",
        [button("Quay lại", function () { ctx.back(); }, { kind: "outlined" })]));
      return;
    }
    const actions = [];
    if (canEdit) actions.push(iconButton("edit", "Sửa thông tin", function () { ctx.open("/edit?id=" + memberId); }));
    const more = iconButton("more", "Thêm thao tác", function () {
      const items = [{
        icon: "tree",
        label: "Xem cây từ người này",
        onClick: function () { ctx.showTreeFrom(memberId); },
      }];
      if (ctx.canEdit()) {
        items.push({ icon: "delete", label: "Xóa khỏi gia phả", onClick: confirmDelete });
      }
      menu(more, items);
    });
    actions.push(more);
    bar.setActions(actions);

    const top = body.scrollTop;
    clear(body).appendChild(h("div", { class: "content padded stack" },
      head(member),
      infoSection(member),
      familySection(member, data, canEdit),
      h("div", { style: "height:8px" })));
    body.scrollTop = top;
  }

  function confirmDelete() {
    const member = current();
    if (!member) return;
    dialog({
      title: "Xóa " + member.fullName + "?",
      text: "Liên kết cha mẹ, vợ chồng và con cái với người này sẽ bị gỡ bỏ; " +
        "những người đó vẫn được giữ lại trong gia phả. Không thể hoàn tác.",
      actions: [
        { label: "Hủy" },
        {
          label: "Xóa",
          danger: true,
          onClick: function () {
            deleted = true;
            ctx.deleteMember(member.id);
            ctx.back();
          },
        },
      ],
    });
  }

  function head(member) {
    const tags = [];
    if (member.generation != null) tags.push(tag("Đời thứ " + member.generation));
    tags.push(tag(member.gender === "FEMALE" ? "Nữ" : "Nam", "neutral"));
    if (member.birthOrder != null) tags.push(tag(member.birthOrder === 1 ? "Con trưởng" : "Con thứ " + member.birthOrder, "neutral"));
    tags.push(member.isDeceased ? tag("Đã mất", "neutral") : tag("Còn sống", "green"));
    const picture = avatar(member, 72);
    const photo = ctx.photoOf(member);
    if (photo) {
      // The photo, bigger.
      picture.classList.add("clickable");
      picture.setAttribute("role", "button");
      picture.setAttribute("aria-label", "Xem ảnh");
      picture.addEventListener("click", function () {
        dialog({
          title: member.fullName,
          content: h("div", { class: "photo-view" }, h("img", { src: photo, alt: "Ảnh " + member.fullName })),
          actions: [{ label: "Đóng" }],
        });
      });
    }
    return h("div", { class: "person-head" },
      picture,
      h("div", { class: "person-head-texts" },
        h("h1", { class: "person-name" }, member.fullName),
        member.otherName.trim() ? h("div", { class: "person-other" }, member.otherName) : null,
        h("div", { class: "person-tags" }, tags)));
  }

  function infoSection(member) {
    const today = Lunar.today();
    const rows = [];
    let shown = 0;
    if (!isEmptyDate(member.birth)) {
      shown++;
      rows.push(infoRow("Ngày sinh", formatDate(member.birth), convertedText(member.birth)));
    }
    const age = ageInfo(member, today.year);
    if (age) {
      shown++;
      rows.push(infoRow(age[0], age[1]));
    }
    if (member.isDeceased) {
      shown++;
      rows.push(infoRow("Ngày mất", isEmptyDate(member.death) ? "Chưa rõ" : formatDate(member.death), convertedText(member.death)));
      const gio = gioOf(member);
      if (gio) {
        const next = nextGio(gio, today).date;
        rows.push(infoRow("Ngày giỗ (âm lịch)", "Ngày " + gio.day + " tháng " + gio.month,
          "Lần tới: " + solarWithWeekday(next) + " · " +
          countdownText(Lunar.jdOf(next) - Lunar.jdOf(today)).toLowerCase()));
      }
      if (member.burialPlace.trim()) rows.push(infoRow("Nơi an táng", member.burialPlace));
    }
    if (member.birthPlace.trim()) {
      shown++;
      rows.push(infoRow("Quê quán / nơi sinh", member.birthPlace));
    }
    if (member.address.trim()) {
      shown++;
      rows.push(infoRow("Nơi ở", member.address));
    }
    if (member.occupation.trim()) {
      shown++;
      rows.push(infoRow("Nghề nghiệp", member.occupation));
    }
    if (member.phone.trim()) {
      shown++;
      rows.push(infoRow("Điện thoại", member.phone, null, {
        onClick: function () { dial(member.phone); },
        trailing: icon("call"),
      }));
    }
    if (member.notes.trim()) {
      shown++;
      rows.push(infoRow("Tiểu sử / ghi chú", member.notes));
    }
    if (shown === 0) {
      rows.push(h("p", { class: "note", style: "padding:8px 16px" }, "Chưa có thông tin chi tiết. Bấm nút bút chì ở trên để bổ sung."));
    }
    return sectionCard("Thông tin", rows);
  }

  function familySection(member, data, canEdit) {
    const father = data.father(member);
    const mother = data.mother(member);
    const spouses = data.spouses(member.id);
    const children = data.children(member.id);
    const siblings = data.siblings(member);
    const male = member.gender === "MALE";
    const rows = [];

    rows.push(groupLabel("Cha mẹ"));
    if (father) rows.push(relativeRow(father, "Cha"));
    else if (canEdit) rows.push(addRelativeButton("Thêm cha", "FATHER_OF", "FATHER"));
    if (mother) rows.push(relativeRow(mother, "Mẹ"));
    else if (canEdit) rows.push(addRelativeButton("Thêm mẹ", "MOTHER_OF", "MOTHER"));
    if (!canEdit && !father && !mother) rows.push(notRecorded());

    rows.push(h("div", { class: "divider" }));
    rows.push(groupLabel(male ? "Vợ" : "Chồng"));
    spouses.forEach(function (spouse, i) {
      rows.push(relativeRow(spouse, Relations.spouseLabel(spouse, i, spouses.length)));
    });
    if (canEdit) rows.push(addRelativeButton(male ? "Thêm vợ" : "Thêm chồng", "SPOUSE_OF", "SPOUSE"));
    else if (spouses.length === 0) rows.push(notRecorded());

    rows.push(h("div", { class: "divider" }));
    rows.push(groupLabel(children.length === 0 ? "Con" : "Con (" + children.length + ")"));
    for (const child of children) {
      let label = Relations.childLabel(child);
      // With several spouses, say which one is the other parent.
      if (spouses.length > 1) {
        const otherParent = male ? data.mother(child) : data.father(child);
        if (otherParent) label += " · " + (male ? "mẹ" : "cha") + " " + otherParent.fullName;
      }
      rows.push(relativeRow(child, label));
    }
    if (canEdit) rows.push(addRelativeButton("Thêm con", "CHILD_OF", "CHILD"));
    else if (children.length === 0) rows.push(notRecorded());

    if (siblings.length) {
      rows.push(h("div", { class: "divider" }));
      rows.push(groupLabel("Anh chị em (" + siblings.length + ")"));
      for (const s of siblings) rows.push(relativeRow(s, Relations.siblingLabel(member, s)));
    }
    return sectionCard("Gia đình", rows);
  }

  function groupLabel(text) {
    return h("div", { class: "group-label" }, text);
  }

  function notRecorded() {
    return h("p", { class: "note", style: "padding:8px 16px" }, "Chưa ghi");
  }

  function relativeRow(person, label) {
    const supporting = [label, lifeSpan(person)].filter(function (s) { return s; }).join(" · ");
    return memberRow(person, supporting, function () { ctx.open("/member/" + person.id); }, icon("chevron"));
  }

  /** "+ Thêm ..." with a choice between creating a new person and linking an existing one. */
  function addRelativeButton(text, relation, pickMode) {
    const b = h("button", { type: "button", class: "add-relative" }, icon("add"), h("span", null, text));
    b.addEventListener("click", function () {
      menu(b, [
        {
          icon: "add",
          label: "Người mới (nhập thông tin)",
          onClick: function () { ctx.open("/edit?rel=" + relation + "&relId=" + memberId); },
        },
        {
          icon: "search",
          label: "Chọn người đã có trong gia phả",
          onClick: function () { pickRelative(pickMode); },
        },
      ]);
    });
    return h("div", null, b);
  }

  function pickRelative(mode) {
    const data = ctx.family();
    const member = data.get(memberId);
    if (!member) return;
    const descendants = data.descendants(member.id);
    const ancestors = data.ancestors(member.id);
    const spouses = new Set(data.spouses(member.id).map(function (s) { return s.id; }));
    const asFather = member.gender === "MALE";
    const titles = { FATHER: "Chọn cha", MOTHER: "Chọn mẹ", SPOUSE: asFather ? "Chọn vợ" : "Chọn chồng", CHILD: "Chọn con" };
    let suggested = [];
    if (mode === "FATHER") {
      const m = data.mother(member);
      if (m) suggested = data.spouses(m.id).map(function (s) { return s.id; });
    } else if (mode === "MOTHER") {
      const f = data.father(member);
      if (f) suggested = data.spouses(f.id).map(function (s) { return s.id; });
    }
    pickMember({
      title: titles[mode],
      data: data,
      suggestedIds: suggested,
      candidates: function (c) {
        if (c.id === member.id) return false;
        if (mode === "FATHER") return c.gender === "MALE" && !descendants.has(c.id);
        if (mode === "MOTHER") return c.gender === "FEMALE" && !descendants.has(c.id);
        if (mode === "SPOUSE") return !spouses.has(c.id) && !descendants.has(c.id) && !ancestors.has(c.id);
        // Only people whose matching parent is still empty, so nobody loses a parent by accident.
        return !ancestors.has(c.id) && (asFather ? c.fatherId == null : c.motherId == null);
      },
      onPick: function (picked) {
        if (mode === "FATHER") ctx.setParent(member.id, picked.id, true);
        else if (mode === "MOTHER") ctx.setParent(member.id, picked.id, false);
        else if (mode === "SPOUSE") ctx.addSpouse(member.id, picked.id);
        else ctx.setParent(picked.id, member.id, asFather);
      },
    });
  }

  return { el: el, update: update };
}

function dial(phone) {
  const number = phone.replace(/[^0-9+]/g, "");
  if (number) window.location.href = "tel:" + number;
}
