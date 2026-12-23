// The app shell: storage, the screens and the way between them (AppNavigation.kt), the bottom
// tabs, the automatic sync (SyncScheduler) and the giỗ reminders when the app is opened.

import { FamilyDb, FamilyRepository, MemoryStorage } from "./db.js";
import { SettingsStore, SyncStore, isConnected, canEdit } from "./settings.js";
import { SyncEngine } from "./sync.js";
import { sampleFamily, SAMPLE_FAMILY_NAME } from "./sample.js";
import { now as clockNow } from "./model.js";
import { SYNC_URL } from "./config.js";
import { h, icon, setHosts, snackbar, closeAllOverlays } from "./ui/dom.js";
import { MembersScreen } from "./ui/members.js";
import { DetailScreen } from "./ui/detail.js";
import { EditScreen } from "./ui/edit.js";
import { TreeScreen } from "./ui/tree.js";
import { GioScreen, showDueReminders } from "./ui/gio.js";
import { SettingsScreen } from "./ui/settings.js";
import { JoinScreen } from "./ui/join.js";

const SYNC_AFTER_CHANGE_MS = 5000;
const SYNC_EVERY_MS = 15 * 60 * 1000;
const SYNC_WHEN_BACK_MS = 60 * 1000;
const DATA_KEYS = ["giapha.data", "giapha.settings", "giapha.sync"];

const TABS = [
  { name: "members", label: "Thành viên", icon: "people", make: MembersScreen },
  { name: "tree", label: "Cây gia phả", icon: "tree", make: TreeScreen },
  { name: "gio", label: "Ngày giỗ", icon: "calendar", make: GioScreen },
  { name: "settings", label: "Cài đặt", icon: "settings", make: SettingsScreen },
];

/** localStorage, or memory when the browser refuses it (private browsing on old iPhones). */
function openStorage() {
  try {
    const s = window.localStorage;
    s.setItem("giapha.probe", "1");
    s.removeItem("giapha.probe");
    return { storage: s, persistent: true };
  } catch (e) {
    return { storage: new MemoryStorage(), persistent: false };
  }
}

function detectPlatform() {
  const ua = navigator.userAgent || "";
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.navigator.standalone === true ||
    (window.matchMedia ? window.matchMedia("(display-mode: standalone)").matches : false);
  return { ios: ios, standalone: standalone };
}

/** "/member/12?x=1" -> {name: "member", params: {id: "12", x: "1"}} */
function parse(path) {
  const q = path.indexOf("?");
  const pathname = q >= 0 ? path.slice(0, q) : path;
  const params = {};
  if (q >= 0) {
    for (const pair of path.slice(q + 1).split("&")) {
      if (!pair) continue;
      const eq = pair.indexOf("=");
      const k = decodeURIComponent(eq >= 0 ? pair.slice(0, eq) : pair);
      params[k] = eq >= 0 ? decodeURIComponent(pair.slice(eq + 1)) : "";
    }
  }
  const parts = pathname.split("/").filter(function (s) { return s; });
  const name = parts[0] || "members";
  if (parts[1] != null) params.id = parts[1];
  return { name: name, params: params };
}

function start() {
  const opened = openStorage();
  const storage = opened.storage;
  const settings = new SettingsStore(storage);
  const syncStore = new SyncStore(storage);
  const db = new FamilyDb(storage);
  const repo = new FamilyRepository(db, function () { scheduleSync(SYNC_AFTER_CHANGE_MS); });
  const engine = new SyncEngine(db, syncStore, settings);
  const prefsKey = "giapha.prefs";

  // ---- the page ----
  const app = document.getElementById("app");
  while (app.firstChild) app.removeChild(app.firstChild);
  const screensHost = h("div", { id: "screens" });
  const tabBar = h("nav", { class: "tabs" });
  const overlays = h("div", { id: "overlays" });
  const snackbars = h("div", { id: "snackbars" });
  app.appendChild(screensHost);
  app.appendChild(tabBar);
  document.body.appendChild(overlays);
  document.body.appendChild(snackbars);
  setHosts(overlays, snackbars);

  const tabButtons = TABS.map(function (tab) {
    const b = h("button", { type: "button", class: "tab", "aria-label": tab.label },
      h("span", { class: "tab-pill" }, icon(tab.icon)),
      h("span", { class: "tab-label" }, tab.label));
    b.addEventListener("click", function () { ctx.openTab(tab.name); });
    tabBar.appendChild(b);
    return b;
  });

  // ---- what every screen can use ----
  const ctx = {
    settings: settings,
    platform: detectPlatform(),
    /** Person the tree tab starts from; null means the head of the largest branch. */
    treeRootId: null,
    prefs: {
      get: function (k) {
        try {
          return (JSON.parse(storage.getItem(prefsKey) || "{}") || {})[k];
        } catch (e) {
          return undefined;
        }
      },
      set: function (k, v) {
        let all = {};
        try {
          all = JSON.parse(storage.getItem(prefsKey) || "{}") || {};
        } catch (e) {
          all = {};
        }
        all[k] = v;
        try {
          storage.setItem(prefsKey, JSON.stringify(all));
        } catch (e) {
          console.error(e);
        }
      },
    },
    family: function () { return db.snapshot(); },
    familyName: function () { return settings.familyName; },
    syncState: function () { return syncStore.state; },
    connected: function () { return isConnected(syncStore.state); },
    canEdit: function () { return canEdit(syncStore.state); },
    syncRunning: function () { return engine.running; },
    defaultSyncUrl: function () { return syncStore.state.url || SYNC_URL; },
    snackbar: function (text) { snackbar(text); },

    open: open,
    replace: replace,
    back: back,
    openTab: openTab,
    showTreeFrom: function (id) {
      ctx.treeRootId = id;
      openTab("tree");
    },
    setHideDaughters: function (hide) { settings.update({ hideDaughters: hide }); },

    // Typed in Settings: shown at once, and queued for the other devices.
    setFamilyName: function (name) { nameFamily(name); },
    saveMember: function (member, spouseIds, link) { return repo.saveMember(member, spouseIds, link); },
    deleteMember: function (id) { repo.deleteMember(id); },
    addSpouse: function (a, b) { repo.addSpouse(a, b); },
    setParent: function (childId, parentId, asFather) { repo.setParent(childId, parentId, asFather); },
    loadSample: function () {
      const sample = sampleFamily();
      repo.replaceAll(sample.members, sample.marriages);
      if (!settings.familyName.trim()) nameFamily(SAMPLE_FAMILY_NAME);
      ctx.treeRootId = null;
    },
    clearAll: function () {
      repo.clearAll();
      // Someone who tried the sample and starts over should not keep its title.
      if (settings.familyName === SAMPLE_FAMILY_NAME) nameFamily("");
      ctx.treeRootId = null;
    },
    /** Replaces everything here with the backup. */
    restore: function (backup) {
      repo.replaceAll(backup.members, backup.marriages);
      if (backup.familyName != null) nameFamily(backup.familyName);
      ctx.treeRootId = null;
    },
    /** Adds the people of the backup next to the ones already here; returns how many. */
    append: function (backup) {
      const count = repo.appendAll(backup.members, backup.marriages);
      if (!settings.familyName.trim() && backup.familyName && backup.familyName.trim()) nameFamily(backup.familyName);
      return count;
    },

    // ---- Google Drive ----
    probe: function (url, key) { return engine.probe(url, key); },
    connectSync: function (url, key, upload) {
      return engine.connect(url, key, upload).then(function (report) {
        ctx.treeRootId = null;
        scheduleSync(SYNC_EVERY_MS);
        return report;
      });
    },
    /** Syncs now and says how it went. */
    syncNow: function () {
      return engine.sync().then(function (report) {
        scheduleSync(SYNC_EVERY_MS);
        if (report == null) return "Máy này chưa kết nối Google Drive.";
        if (report.sent === 0 && report.received === 0) return "Đã đồng bộ, không có gì mới.";
        return "Đã đồng bộ: gửi lên " + report.sent + ", nhận về " + report.received + " thay đổi.";
      }, function (e) {
        scheduleRetry();
        return e && e.message ? e.message : "Không đồng bộ được.";
      });
    },
    /** Stops syncing; the family stays here unless `deleteData`. */
    disconnectSync: function (deleteData) {
      clearTimeout(syncTimer);
      return engine.disconnect(deleteData).then(function () { ctx.treeRootId = null; });
    },
  };

  function nameFamily(name) {
    const stamp = clockNow();
    settings.setFamilyName(name, stamp);
    repo.familyNameChanged(stamp);
  }

  // ---- screens and history ----
  // stack[0] is the current tab; pages opened from it follow. history.state.depth is the
  // index of the page on top, so the browser's back gesture pops pages like the Android back key.
  const tabScreens = {};
  let currentTab = null;
  const stack = [];
  let lastOpen = 0;
  let leaving = false;
  let pendingTab = null;

  function makeScreen(path) {
    const route = parse(path);
    switch (route.name) {
      case "member": return DetailScreen(ctx, route.params);
      case "edit": return EditScreen(ctx, route.params);
      case "join": return JoinScreen(ctx, route.params);
      default: return null;
    }
  }

  function tabScreen(name) {
    if (!tabScreens[name]) {
      const tab = TABS.filter(function (t) { return t.name === name; })[0] || TABS[0];
      const screen = tab.make(ctx);
      screen.el.classList.add("hidden");
      screensHost.appendChild(screen.el);
      tabScreens[name] = screen;
    }
    return tabScreens[name];
  }

  function top() {
    return stack[stack.length - 1];
  }

  /** Shows the screen on top and hides the others; the tabs only show on the tab screens. */
  function show() {
    const current = top();
    for (const entry of stack) {
      entry.screen.el.classList.toggle("hidden", entry !== current);
    }
    for (const name of Object.keys(tabScreens)) {
      if (tabScreens[name] !== current.screen) tabScreens[name].el.classList.add("hidden");
    }
    const onTab = stack.length === 1;
    tabBar.classList.toggle("hidden", !onTab);
    document.body.classList.toggle("no-tabs", !onTab);
    tabButtons.forEach(function (b, i) {
      b.classList.toggle("selected", TABS[i].name === currentTab);
      b.setAttribute("aria-current", TABS[i].name === currentTab ? "page" : "false");
    });
    current.screen.update();
    if (current.screen.onShow) current.screen.onShow();
  }

  function setTab(name) {
    const tab = TABS.filter(function (t) { return t.name === name; })[0] || TABS[0];
    currentTab = tab.name;
    stack[0] = { path: "/" + tab.name, screen: tabScreen(tab.name) };
  }

  function popTo(depth) {
    while (stack.length - 1 > depth) {
      const entry = stack.pop();
      if (entry.screen.destroy) entry.screen.destroy();
      if (entry.screen.el.parentNode) entry.screen.el.parentNode.removeChild(entry.screen.el);
    }
  }

  function pushScreen(path) {
    const screen = makeScreen(path);
    if (!screen) return false;
    screensHost.appendChild(screen.el);
    stack.push({ path: path, screen: screen });
    return true;
  }

  function open(path) {
    // A double tap must not open the same page twice.
    const t = Date.now();
    if (t - lastOpen < 400) return;
    lastOpen = t;
    closeAllOverlays();
    if (!pushScreen(path)) return;
    history.pushState({ depth: stack.length - 1, path: path }, "", "#" + path);
    show();
  }

  function replace(path) {
    closeAllOverlays();
    popTo(stack.length - 2);
    if (!pushScreen(path)) return;
    history.replaceState({ depth: stack.length - 1, path: path }, "", "#" + path);
    show();
  }

  /** Back one page. With `force`, without asking the page (it asked the user itself). */
  function back(force) {
    if (stack.length <= 1) return;
    leaving = !!force;
    history.back();
  }

  function openTab(name) {
    const run = function () {
      closeAllOverlays();
      if (stack.length > 1) {
        // Back to the tab level first; the tab is switched when the browser has gone back.
        pendingTab = name;
        leaving = true;
        history.go(-(stack.length - 1));
        return;
      }
      setTab(name);
      history.replaceState({ depth: 0, path: "/" + name }, "", "#/" + name);
      show();
    };
    const current = top();
    if (stack.length > 1 && current.screen.beforeLeave && !current.screen.beforeLeave(run)) return;
    run();
  }

  window.addEventListener("popstate", function (e) {
    const state = e.state || { depth: 0, path: (location.hash || "#/members").slice(1) };
    const depth = typeof state.depth === "number" ? state.depth : 0;
    const force = leaving;
    leaving = false;
    if (depth < stack.length - 1) {
      const current = top();
      if (!force && current.screen.beforeLeave) {
        const target = depth;
        const allowed = current.screen.beforeLeave(function () {
          // The user agreed to leave: go back the same way again, this time for good.
          leaving = true;
          history.go(target - (stack.length - 1));
        });
        if (!allowed) {
          // Stay: put the page back on top of the history.
          history.pushState({ depth: stack.length - 1, path: current.path }, "", "#" + current.path);
          return;
        }
      }
      closeAllOverlays();
      popTo(depth);
      if (depth === 0 && pendingTab) {
        const name = pendingTab;
        pendingTab = null;
        setTab(name);
        history.replaceState({ depth: 0, path: "/" + name }, "", "#/" + name);
      }
      show();
    } else if (depth > stack.length - 1 && state.path) {
      // Forward again (a browser button): open the page that was there.
      if (pushScreen(state.path)) show();
    } else if (depth === 0) {
      const route = parse(state.path || "/members");
      if (TABS.some(function (t) { return t.name === route.name; }) && route.name !== currentTab) {
        setTab(route.name);
        show();
      }
    }
  });

  // ---- keeping the screen up to date ----
  let refreshQueued = false;
  function refresh() {
    if (refreshQueued) return;
    refreshQueued = true;
    Promise.resolve().then(function () {
      refreshQueued = false;
      top().screen.update();
    });
  }
  db.subscribe(refresh);
  settings.subscribe(refresh);
  syncStore.subscribe(refresh);
  engine.onRunning(refresh);

  // ---- automatic sync ----
  let syncTimer = 0;
  let retryDelay = 30 * 1000;

  function scheduleSync(delay) {
    if (!isConnected(syncStore.state)) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(syncInBackground, delay);
  }

  function scheduleRetry() {
    scheduleSync(retryDelay);
    retryDelay = Math.min(retryDelay * 2, SYNC_EVERY_MS);
  }

  function syncInBackground() {
    if (!isConnected(syncStore.state)) return;
    if (navigator.onLine === false) {
      scheduleSync(SYNC_EVERY_MS);
      return;
    }
    engine.sync().then(function () {
      retryDelay = 30 * 1000;
      scheduleSync(SYNC_EVERY_MS);
    }, function (e) {
      // A wrong or changed key needs the user; anything else is tried again later.
      if (e && e.temporary === false) scheduleSync(SYNC_EVERY_MS);
      else scheduleRetry();
    });
  }

  window.addEventListener("online", function () { scheduleSync(1000); });

  // ---- coming back to the app ----
  let staleFromOtherTab = false;
  window.addEventListener("storage", function (e) {
    if (DATA_KEYS.indexOf(e.key) < 0 && e.key !== null) return;
    // Another tab of this browser changed the family: read it again when this one is used.
    staleFromOtherTab = true;
    if (!document.hidden) reloadIfSafe();
  });

  function reloadIfSafe() {
    const current = top();
    if (current.screen.beforeLeave && !current.screen.beforeLeave(function () { location.reload(); })) return;
    location.reload();
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) return;
    if (staleFromOtherTab) {
      reloadIfSafe();
      return;
    }
    const s = syncStore.state;
    if (isConnected(s) && Date.now() - (s.lastSyncAt || 0) > SYNC_WHEN_BACK_MS) scheduleSync(500);
    refresh();
    showDueReminders(ctx);
  });

  // ---- first screen ----
  const first = parse((location.hash || "#/members").slice(1));
  const firstTab = TABS.some(function (t) { return t.name === first.name; }) ? first.name : "members";
  setTab(firstTab);
  history.replaceState({ depth: 0, path: "/" + firstTab }, "", "#/" + firstTab);
  if (first.name === "member" && first.params.id) {
    // Opened again on a person's page (after a reload): keep it, above the list.
    const path = (location.hash || "").slice(1);
    if (pushScreen(path)) history.pushState({ depth: 1, path: path }, "", "#" + path);
  }
  show();

  if (!opened.persistent) {
    snackbar("Trình duyệt đang chặn lưu dữ liệu (có thể do chế độ riêng tư): dữ liệu sẽ mất khi đóng trang.");
  }
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(function () {});
  }
  if (isConnected(syncStore.state)) scheduleSync(800);
  setTimeout(function () { showDueReminders(ctx); }, 600);

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(function (e) { console.warn("Service worker:", e); });
  }
  return ctx;
}

try {
  window.giaPha = start();
  document.documentElement.classList.add("ready");
} catch (e) {
  console.error(e);
  const box = document.querySelector(".boot-error");
  if (box) {
    box.style.display = "block";
    box.textContent = "Không mở được Gia Phả: " + (e && e.message ? e.message : e);
  }
}
