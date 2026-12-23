// The "Cây gia phả" tab (FamilyTreeScreen.kt). The tree is painted on one canvas (only the
// boxes on screen are drawn), so it stays smooth with hundreds of people. Drag and pinch move
// and zoom it; a tap opens the person, a long press folds or unfolds their branch.

import { h, clear, topBar, iconButton, icon, emptyState, checkbox } from "./dom.js";
import { pickMember } from "./picker.js";
import { buildTree, countBelow } from "../family.js";
import { lifeSpan } from "../dates.js";

const METRICS = { nodeWidth: 176, nodeHeight: 76, horizontalGap: 16, verticalGap: 48 };
const MIN_ZOOM = 0.15;
const MAX_ZOOM = 2.5;
const MARGIN = 24;
const PAD = 10;
const LONG_PRESS_MS = 500;
const TOUCH_SLOP = 10;
const FONT_FAMILY = "-apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif";
const NAME_FONT = "bold 14px " + FONT_FAMILY;
const SMALL_FONT = "12px " + FONT_FAMILY;
const BADGE_FONT = "500 11px " + FONT_FAMILY;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function TreeScreen(ctx) {
  let data = null;
  let rootId = null;
  let shownHide = null;
  let hiddenByToggle = 0;
  let collapsed = new Set();
  let layout = null;
  let zoom = 1;
  let pan = { x: 0, y: 0 };
  let needsHome = true;
  let viewW = 0;
  let viewH = 0;
  let texts = new Map();
  let colors = null;
  let frame = 0;

  const rootButton = iconButton("person", "Chọn người làm gốc cây", chooseRoot);
  const bar = topBar({ title: "Cây gia phả" });
  const toggleBox = checkbox(false);
  const toggleCount = h("span", { class: "toggle-count" });
  const toggle = h("button", { type: "button", class: "toggle-row", role: "checkbox" },
    toggleBox, h("span", null, "Ẩn con gái"), toggleCount);
  toggle.addEventListener("click", function () {
    ctx.setHideDaughters(!ctx.settings.value.hideDaughters);
  });

  const canvas = h("canvas", { class: "tree-canvas" });
  const view = h("div", { class: "tree-view" }, canvas,
    h("div", { class: "tree-hint" }, "Chạm: xem chi tiết · Giữ: thu gọn/mở nhánh · Hai ngón: phóng to"),
    h("div", { class: "tree-buttons" },
      smallFab(icon("add"), "Phóng to", function () { zoomBy(1.25); }),
      smallFab("−", "Thu nhỏ", function () { zoomBy(0.8); }),
      smallFab(icon("tree"), "Xem toàn bộ cây", showWholeTree),
      smallFab(icon("home"), "Về người gốc", function () {
        zoom = 1;
        pan = homePan();
        redraw();
      })));
  const empty = emptyState("tree", "Chưa có cây gia phả",
    "Hãy thêm thành viên ở thẻ “Thành viên”. Cây sẽ tự vẽ từ cụ tổ xuống các đời con cháu.");
  const body = h("div", { class: "screen-fixed" });
  const el = h("div", { class: "screen" }, bar, body);

  function smallFab(content, label, onClick) {
    return h("button", { type: "button", class: "small-fab", "aria-label": label, title: label, onClick: onClick }, content);
  }

  function chooseRoot() {
    const family = ctx.family();
    const defaultRoot = family.defaultRootId();
    pickMember({
      title: "Vẽ cây bắt đầu từ…",
      data: family,
      candidates: function () { return true; },
      suggestedIds: defaultRoot != null ? [defaultRoot] : [],
      onPick: function (m) {
        ctx.treeRootId = m.id;
        update();
      },
    });
  }

  // ---- state ----

  function update() {
    const family = ctx.family();
    const wanted = ctx.treeRootId;
    const nextRoot = wanted != null && family.get(wanted) ? wanted : family.defaultRootId();
    if (nextRoot !== rootId) {
      collapsed = new Set();
      needsHome = true;
    }
    // People the tick box would hide: the daughters below the root, with their own lines.
    hiddenByToggle = nextRoot == null ? 0 : countBelow(family, nextRoot, false) - countBelow(family, nextRoot, true);
    const hide = !!ctx.settings.value.hideDaughters && hiddenByToggle > 0;
    // Hiding or showing daughters redraws the whole tree, so the view starts again at the root.
    if (hide !== shownHide) needsHome = true;
    const changed = family !== data || nextRoot !== rootId || hide !== shownHide;
    data = family;
    rootId = nextRoot;
    shownHide = hide;

    const root = family.get(rootId);
    bar.setTitle("Cây gia phả", root ? "Từ: " + root.fullName : null);
    bar.setActions(family.isEmpty ? [] : [rootButton]);

    // Only offered when there is a daughter to hide, so a ticked box is never stranded.
    const hidden = !!ctx.settings.value.hideDaughters;
    toggleBox.set(hidden);
    toggle.setAttribute("aria-checked", hidden ? "true" : "false");
    toggleCount.textContent = hidden ? "\u00a0\u00a0·\u00a0\u00a0đang ẩn " + hiddenByToggle + " người" : "";

    const parts = [];
    if (hiddenByToggle > 0) parts.push(toggle);
    parts.push(rootId == null ? empty : view);
    if (body.childNodes.length !== parts.length || parts.some(function (p, i) { return body.childNodes[i] !== p; })) {
      clear(body);
      for (const p of parts) body.appendChild(p);
    }
    if (rootId == null) {
      layout = null;
      return;
    }
    if (changed) relayout();
    measureView();
    redraw();
  }

  function relayout() {
    layout = buildTree(data, rootId, collapsed, METRICS, shownHide);
    texts = new Map();
  }

  function measureView() {
    const w = view.clientWidth;
    const hgt = view.clientHeight;
    if (!w || !hgt) return;
    const dpr = window.devicePixelRatio || 1;
    if (w !== viewW || hgt !== viewH || canvas.width !== Math.round(w * dpr)) {
      viewW = w;
      viewH = hgt;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(hgt * dpr);
      canvas.style.width = w + "px";
      canvas.style.height = hgt + "px";
    }
  }

  function homePan() {
    if (!layout) return { x: 0, y: MARGIN };
    return { x: viewW / 2 - (layout.root.x + METRICS.nodeWidth / 2), y: MARGIN };
  }

  function zoomBy(factor, center) {
    const c = center || { x: viewW / 2, y: viewH / 2 };
    const newZoom = clamp(zoom * factor, MIN_ZOOM, MAX_ZOOM);
    const k = newZoom / zoom;
    pan = { x: c.x - (c.x - pan.x) * k, y: c.y - (c.y - pan.y) * k };
    zoom = newZoom;
    redraw();
  }

  function showWholeTree() {
    if (!layout) return;
    const fit = clamp(Math.min(viewW / (layout.width + 2 * MARGIN), viewH / (layout.height + 2 * MARGIN)), MIN_ZOOM, 1);
    zoom = fit;
    pan = { x: (viewW - layout.width * fit) / 2, y: MARGIN * fit };
    redraw();
  }

  function toggleFold(node) {
    if (!node || node.childCount === 0) return;
    const id = node.member.id;
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    // Keep the pressed box where it is on screen after the re-layout.
    const after = buildTree(data, rootId, next, METRICS, shownHide);
    const moved = after ? after.find(id) : null;
    if (moved) pan = { x: pan.x + (node.x - moved.x) * zoom, y: pan.y + (node.y - moved.y) * zoom };
    collapsed = next;
    layout = after;
    texts = new Map();
    redraw();
  }

  function nodeAtScreen(p) {
    if (!layout) return null;
    return layout.nodeAt((p.x - pan.x) / zoom, (p.y - pan.y) / zoom);
  }

  // ---- painting ----

  function readColors() {
    const s = window.getComputedStyle(document.documentElement);
    function v(name) { return s.getPropertyValue(name).trim(); }
    colors = {
      surface: v("--surface"),
      line: v("--tree-line"),
      text: v("--tree-text"),
      subText: v("--tree-sub-text"),
      male: v("--male-container"),
      female: v("--female-container"),
      deceasedMale: v("--deceased-male"),
      deceasedFemale: v("--deceased-female"),
      maleBorder: v("--male-border"),
      femaleBorder: v("--female-border"),
      primary: v("--primary"),
      badge: v("--secondary-container"),
      onBadge: v("--on-secondary-container"),
    };
    texts = new Map();
  }
  if (window.matchMedia) {
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    const onScheme = function () {
      colors = null;
      redraw();
    };
    if (dark.addEventListener) dark.addEventListener("change", onScheme);
    else if (dark.addListener) dark.addListener(onScheme);
  }

  function redraw() {
    if (!frame) frame = window.requestAnimationFrame(draw);
  }

  function fit(g, text, maxWidth) {
    if (g.measureText(text).width <= maxWidth) return text;
    let lo = 0;
    let hi = text.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (g.measureText(text.slice(0, mid) + "…").width <= maxWidth) lo = mid;
      else hi = mid - 1;
    }
    return text.slice(0, lo).replace(/\s+$/, "") + "…";
  }

  function textsOf(g, node) {
    let t = texts.get(node.member.id);
    if (t) return t;
    const m = node.member;
    const max = METRICS.nodeWidth - 2 * PAD;
    g.font = NAME_FONT;
    const name = fit(g, m.fullName, max);
    g.font = SMALL_FONT;
    const infoText = [m.generation != null ? "Đời " + m.generation : null, lifeSpan(m) || null]
      .filter(function (s) { return s; }).join(" · ");
    const info = infoText ? fit(g, infoText, max) : null;
    const spouse = node.spouses.length === 0 ? null
      : fit(g, (m.gender === "FEMALE" ? "Chồng: " : "Vợ: ") + node.spouses.map(function (s) { return s.fullName; }).join(", "), max);
    let badge = null;
    let badgeWidth = 0;
    if (node.hiddenCount > 0) {
      g.font = BADGE_FONT;
      badge = "+" + node.hiddenCount + " người";
      badgeWidth = g.measureText(badge).width;
    }
    t = { name: name, info: info, spouse: spouse, badge: badge, badgeWidth: badgeWidth };
    texts.set(m.id, t);
    return t;
  }

  function roundRect(g, x, y, w, hgt, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y);
    g.arcTo(x + w, y, x + w, y + r, r);
    g.lineTo(x + w, y + hgt - r);
    g.arcTo(x + w, y + hgt, x + w - r, y + hgt, r);
    g.lineTo(x + r, y + hgt);
    g.arcTo(x, y + hgt, x, y + hgt - r, r);
    g.lineTo(x, y + r);
    g.arcTo(x, y, x + r, y, r);
    g.closePath();
  }

  function draw() {
    frame = 0;
    if (!layout) return;
    measureView();
    if (!viewW || !viewH) return;
    if (!colors) readColors();
    if (needsHome) {
      needsHome = false;
      zoom = 1;
      pan = homePan();
    }
    const g = canvas.getContext("2d");
    const dpr = canvas.width / viewW;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = colors.surface;
    g.fillRect(0, 0, viewW, viewH);
    g.translate(pan.x, pan.y);
    g.scale(zoom, zoom);

    const w = METRICS.nodeWidth;
    const hgt = METRICS.nodeHeight;
    const left = -pan.x / zoom;
    const top = -pan.y / zoom;
    const right = left + viewW / zoom;
    const bottom = top + viewH / zoom;

    g.strokeStyle = colors.line;
    g.lineWidth = 1.5;
    g.beginPath();
    for (const c of layout.connectors) {
      g.moveTo(c[0], c[1]);
      g.lineTo(c[2], c[3]);
    }
    g.stroke();

    g.textBaseline = "top";
    for (const node of layout.nodes) {
      if (node.x > right || node.x + w < left || node.y > bottom || node.y + hgt + 40 < top) continue;
      const m = node.member;
      const female = m.gender === "FEMALE";
      let fill = female ? colors.female : colors.male;
      if (m.isDeceased) fill = female ? colors.deceasedFemale : colors.deceasedMale;
      const border = node.depth === 0 ? colors.primary : female ? colors.femaleBorder : colors.maleBorder;
      roundRect(g, node.x, node.y, w, hgt, 12);
      g.fillStyle = fill;
      g.fill();
      g.lineWidth = node.depth === 0 ? 2.5 : 1;
      g.strokeStyle = border;
      g.stroke();

      const t = textsOf(g, node);
      let y = node.y + PAD;
      g.font = NAME_FONT;
      g.fillStyle = colors.text;
      g.fillText(t.name, node.x + PAD, y + 1);
      y += 20;
      g.font = SMALL_FONT;
      g.fillStyle = colors.subText;
      if (t.info) {
        g.fillText(t.info, node.x + PAD, y + 1);
        y += 16;
      }
      if (t.spouse) g.fillText(t.spouse, node.x + PAD, y + 1);

      if (t.badge) {
        const bw = t.badgeWidth + 16;
        const bh = 22;
        const bx = node.x + w / 2 - bw / 2;
        const by = node.y + hgt + 6;
        roundRect(g, bx, by, bw, bh, bh / 2);
        g.fillStyle = colors.badge;
        g.fill();
        g.font = BADGE_FONT;
        g.fillStyle = colors.onBadge;
        g.fillText(t.badge, bx + 8, by + 4);
      }
    }
  }

  // ---- touch, mouse ----

  let touch = null;

  function local(t) {
    const r = view.getBoundingClientRect();
    return { x: t.clientX - r.left, y: t.clientY - r.top };
  }

  function touchesOf(e) {
    const out = [];
    for (let i = 0; i < e.touches.length; i++) out.push(local(e.touches[i]));
    return out;
  }

  function startLongPress(p) {
    cancelLongPress();
    touch.timer = setTimeout(function () {
      touch.timer = 0;
      if (!touch || touch.moved || touch.multi) return;
      touch.longPressed = true;
      toggleFold(nodeAtScreen(p));
    }, LONG_PRESS_MS);
  }

  function cancelLongPress() {
    if (touch && touch.timer) {
      clearTimeout(touch.timer);
      touch.timer = 0;
    }
  }

  canvas.addEventListener("touchstart", function (e) {
    e.preventDefault();
    const pts = touchesOf(e);
    if (!touch) {
      touch = { start: pts[0], last: pts, moved: false, multi: false, longPressed: false, timer: 0 };
      if (pts.length === 1) startLongPress(pts[0]);
    }
    if (pts.length > 1) {
      touch.multi = true;
      cancelLongPress();
    }
    touch.last = pts;
  }, { passive: false });

  canvas.addEventListener("touchmove", function (e) {
    e.preventDefault();
    if (!touch) return;
    const pts = touchesOf(e);
    const prev = touch.last;
    if (pts.length >= 2 && prev.length >= 2) {
      const c0 = { x: (prev[0].x + prev[1].x) / 2, y: (prev[0].y + prev[1].y) / 2 };
      const c = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      const d0 = Math.max(1, Math.hypot(prev[0].x - prev[1].x, prev[0].y - prev[1].y));
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const newZoom = clamp(zoom * d / d0, MIN_ZOOM, MAX_ZOOM);
      const k = newZoom / zoom;
      // The point under the fingers stays under them.
      pan = { x: c.x - (c0.x - pan.x) * k, y: c.y - (c0.y - pan.y) * k };
      zoom = newZoom;
      touch.moved = true;
      redraw();
    } else if (pts.length === 1 && prev.length === 1) {
      const dx = pts[0].x - prev[0].x;
      const dy = pts[0].y - prev[0].y;
      if (!touch.moved && Math.hypot(pts[0].x - touch.start.x, pts[0].y - touch.start.y) < TOUCH_SLOP) return;
      if (!touch.moved) {
        touch.moved = true;
        cancelLongPress();
      }
      pan = { x: pan.x + dx, y: pan.y + dy };
      redraw();
    }
    touch.last = pts;
  }, { passive: false });

  function touchEnd(e) {
    e.preventDefault();
    if (!touch) return;
    const pts = touchesOf(e);
    if (pts.length > 0) {
      // One finger left after a pinch: carry on moving from where it is.
      touch.last = pts;
      return;
    }
    cancelLongPress();
    const tapped = !touch.moved && !touch.multi && !touch.longPressed && e.type === "touchend";
    const start = touch.start;
    touch = null;
    if (tapped) {
      const node = nodeAtScreen(start);
      if (node) ctx.open("/member/" + node.member.id);
    }
  }
  canvas.addEventListener("touchend", touchEnd, { passive: false });
  canvas.addEventListener("touchcancel", touchEnd, { passive: false });
  // Safari's own pinch would zoom the whole page.
  view.addEventListener("gesturestart", function (e) { e.preventDefault(); });
  view.addEventListener("gesturechange", function (e) { e.preventDefault(); });

  let mouse = null;
  canvas.addEventListener("mousedown", function (e) {
    if (e.button !== 0) return;
    const p = local(e);
    mouse = { start: p, last: p, moved: false, longPressed: false, timer: 0 };
    mouse.timer = setTimeout(function () {
      if (!mouse || mouse.moved) return;
      mouse.longPressed = true;
      toggleFold(nodeAtScreen(p));
    }, LONG_PRESS_MS);
  });
  window.addEventListener("mousemove", function (e) {
    if (!mouse) return;
    const p = local(e);
    if (!mouse.moved && Math.hypot(p.x - mouse.start.x, p.y - mouse.start.y) < 4) return;
    if (!mouse.moved) {
      mouse.moved = true;
      clearTimeout(mouse.timer);
    }
    pan = { x: pan.x + p.x - mouse.last.x, y: pan.y + p.y - mouse.last.y };
    mouse.last = p;
    canvas.style.cursor = "grabbing";
    redraw();
  });
  window.addEventListener("mouseup", function () {
    if (!mouse) return;
    clearTimeout(mouse.timer);
    const m = mouse;
    mouse = null;
    canvas.style.cursor = "";
    if (!m.moved && !m.longPressed) {
      const node = nodeAtScreen(m.start);
      if (node) ctx.open("/member/" + node.member.id);
    }
  });
  canvas.addEventListener("contextmenu", function (e) {
    // Right click folds a branch, like a long press.
    e.preventDefault();
    if (mouse) {
      clearTimeout(mouse.timer);
      mouse = null;
    }
    toggleFold(nodeAtScreen(local(e)));
  });
  canvas.addEventListener("wheel", function (e) {
    e.preventDefault();
    zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), local(e));
  }, { passive: false });

  window.addEventListener("resize", function () {
    if (el.offsetParent === null) return;
    measureView();
    redraw();
  });

  return {
    el: el,
    update: update,
    onShow: function () {
      measureView();
      redraw();
    },
  };
}
