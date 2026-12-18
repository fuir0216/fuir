/* ============================================================
   辰光 Agent 平台 · UI 原型公共交互
   职责：图标注入、角色视角切换、权限过滤、标签页、提示、模态框
   ============================================================ */
(function () {
  "use strict";

  /* ---------- 线性图标库（全部为内联 SVG 路径，由 JS 统一注入） ---------- */
  var ICONS = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/>',
    bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4"/><circle cx="12" cy="3" r="1"/><circle cx="9" cy="14" r="1"/><circle cx="15" cy="14" r="1"/><path d="M9 17.5h6"/>',
    cpu: '<rect x="6" y="6" width="12" height="12" rx="2.2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 2.5v3.5M15 2.5v3.5M9 18v3.5M15 18v3.5M2.5 9H6M2.5 15H6M18 9h3.5M18 15h3.5"/>',
    "file-text": '<path d="M6 2.5h8l4.5 4.5v14.5H6z"/><path d="M14 2.5V7h4.5"/><path d="M9 12h6M9 15.5h6M9 19h3.5"/>',
    database: '<ellipse cx="12" cy="5" rx="7.5" ry="2.8"/><path d="M4.5 5v14c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V5"/><path d="M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
    wrench: '<path d="M14.7 6.3a4.6 4.6 0 0 0-6.1 6.1L3 18l3 3 5.6-5.6a4.6 4.6 0 0 0 6.1-6.1l-3 3-2.1-2.1z"/>',
    "message-square": '<path d="M20.5 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2.5V11.5a7.5 7.5 0 0 1 7.5-7.5h2.5a7.5 7.5 0 0 1 7.5 7.5z"/><path d="M8 10.5h.01M12 10.5h.01M16 10.5h.01"/>',
    "bar-chart": '<path d="M3.5 20.5h17"/><path d="M6.5 17v-5M11 17V7M15.5 17v-8M20 17V4"/>',
    users: '<circle cx="9" cy="8" r="3.4"/><path d="M2.5 20c.8-3.2 3.3-5 6.5-5s5.7 1.8 6.5 5"/><circle cx="17.5" cy="9.5" r="2.4"/><path d="M16 15.2c2.5.3 4.6 1.8 5.4 4.8"/>',
    shield: '<path d="M12 2.5 19.5 5.5v6c0 4.8-3.2 8-7.5 9.8-4.3-1.8-7.5-5-7.5-9.8v-6z"/><path d="m9 12 2.2 2.2L15.2 10"/>',
    "shield-off": '<path d="M12 2.5 19.5 5.5v6c0 4.8-3.2 8-7.5 9.8-4.3-1.8-7.5-5-7.5-9.8v-6z"/><path d="m9.5 9.5 5 5M14.5 9.5l-5 5"/>',
    key: '<circle cx="8" cy="15.5" r="4"/><path d="m11 12.5 7.5-7.5M15.5 8l2.5 2.5M18 5.5 20.5 8"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.2-4.2"/>',
    bell: '<path d="M18 9a6 6 0 0 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9z"/><path d="M9.8 20a2.3 2.3 0 0 0 4.4 0"/>',
    "log-out": '<path d="M9.5 21H5.5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    download: '<path d="M12 3v12"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M4 20h16"/>',
    "refresh-cw": '<path d="M20 7v5h-5"/><path d="M4 17v-5h5"/><path d="M6.2 8.4A7 7 0 0 1 19 10M17.8 15.6A7 7 0 0 1 5 14"/>',
    play: '<path d="m8 5 11 7-11 7z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z"/>',
    trash: '<path d="M3.5 6.5h17M9 6.5V4h6v2.5M6 6.5l1 14h10l1-14"/><path d="M10 10.5v6M14 10.5v6"/>',
    lock: '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>',
    copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2"/><path d="M15.5 8.5v-3a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3"/>',
    check: '<path d="m4.5 12.5 5 5L19.5 7"/>',
    "check-circle": '<circle cx="12" cy="12" r="9"/><path d="m8 12.2 2.6 2.6 5.4-5.4"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5h.01"/>',
    "alert-triangle": '<path d="M12 3.5 22 20H2z"/><path d="M12 9v5M12 17h.01"/>',
    zap: '<path d="m13 2.5-8.5 12H11l-1 7 8.5-12H12z"/>',
    layers: '<path d="m12 3 9 4.8-9 4.8-9-4.8z"/><path d="m3 12.2 9 4.8 9-4.8"/><path d="m3 16.4 9 4.8 9-4.8"/>',
    server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01M11 7.5h6M11 16.5h6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.4l3.5 2"/>',
    activity: '<path d="M2.5 12h4l2.5-6 4.5 12 2.5-6h5.5"/>',
    "chevron-right": '<path d="m9 5 7 7-7 7"/>',
    "arrow-up-right": '<path d="M7 17 17 7M8 7h9v9"/>',
    "arrow-down-right": '<path d="m7 7 10 10M17 8v9H8"/>',
    x: '<path d="m5 5 14 14M19 5 5 19"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    "book-open": '<path d="M3 5.5c3-1 6-1 9 1 3-2 6-2 9-1v13c-3-1-6-1-9 1-3-2-6-2-9-1z"/><path d="M12 6.5v13"/>',
    terminal: '<path d="m4 6 5 5-5 5M12 17h7"/>',
    send: '<path d="M21.5 2.5 10.8 13.2M21.5 2.5l-7 19-3.7-8.3-8.3-3.7z"/>',
    eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    "git-branch": '<circle cx="6" cy="5" r="2.2"/><circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="8" r="2.2"/><path d="M6 7.2v9.6M18 10.2c0 4-6 3.2-9.5 5.6"/>',
    filter: '<path d="M3 5h18l-7 8v6l-4 1v-7z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 21c1-4 4-6 7.5-6s6.5 2 7.5 6"/>',
    dot: '<circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/>'
  };

  function hydrateIcons(root) {
    (root || document).querySelectorAll("[data-icon]").forEach(function (el) {
      if (el.dataset.iconReady === "1") return;
      var name = el.dataset.icon || "dot";
      var body = ICONS[name] || ICONS.dot;
      el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + body + "</svg>";
      el.dataset.iconReady = "1";
    });
  }

  /* ---------- 角色与权限 ---------- */
  function data() { return window.CC_DATA || { roles: {}, roleOrder: [] }; }
  function roleKey(role) { return data().roles[role] ? role : "admin"; }
  var activeRole = null;
  function getRole() {
    try {
      var saved = localStorage.getItem("cc_role");
      if (saved) { activeRole = roleKey(saved); return activeRole; }
    } catch (e) { /* localStorage 不可用时退回内存态 */ }
    return activeRole || "admin";
  }
  function setRole(role) {
    activeRole = roleKey(role);
    try { localStorage.setItem("cc_role", activeRole); } catch (e) { /* 忽略 */ }
  }
  function codesOf(role) {
    var r = data().roles[role];
    return r ? r.codes.slice() : ["*"];
  }
  function hasPerm(code, role) {
    var key = roleKey(role || getRole());
    if (key === "admin") return true;
    var codes = codesOf(key);
    for (var i = 0; i < codes.length; i++) {
      var c = codes[i];
      if (c === "*" || c === code) return true;
      if (c.slice(-2) === ":*" && code.indexOf(c.slice(0, -1)) === 0) return true;
    }
    return false;
  }
  function applyPermissions() {
    var role = getRole();
    document.querySelectorAll("[data-perm]").forEach(function (el) {
      var ok = String(el.getAttribute("data-perm")).split(",").some(function (c) { return hasPerm(c.trim(), role); });
      el.classList.toggle("perm-hidden", !ok);
      if (ok) el.removeAttribute("aria-hidden"); else el.setAttribute("aria-hidden", "true");
    });
  }
  function syncIdentity(role) {
    var key = roleKey(role || getRole());
    var info = data().roles[key] || { name: "系统管理员", code: "admin" };
    var avatar = document.getElementById("user-avatar");
    var name = document.getElementById("user-name");
    var roleText = document.getElementById("user-role");
    var sel = document.getElementById("role-select");
    if (avatar) avatar.textContent = info.name.slice(0, 1);
    if (name) name.textContent = info.code;
    if (roleText) roleText.textContent = info.name + " · 演示视角";
    if (sel) sel.value = key;
  }

  /* ---------- 轻提示 ---------- */
  function toast(message, options) {
    options = options || {};
    var root = document.getElementById("toast-root");
    if (!root) {
      root = document.createElement("div");
      root.id = "toast-root";
      root.className = "toast-root";
      root.setAttribute("aria-live", "polite");
      document.body.appendChild(root);
    }
    var el = document.createElement("div");
    el.className = "toast" + (options.warn ? " is-warn" : "");
    el.setAttribute("role", "status");
    var ic = document.createElement("span");
    ic.className = "ic";
    ic.dataset.icon = options.warn ? "alert-triangle" : "check-circle";
    var txt = document.createElement("span");
    txt.textContent = message;
    el.appendChild(ic);
    el.appendChild(txt);
    hydrateIcons(el);
    root.appendChild(el);
    while (root.children.length > 4) root.removeChild(root.firstElementChild);
    setTimeout(function () { el.classList.add("is-leaving"); }, 2800);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 3100);
  }

  /* ---------- 标签页 ---------- */
  function initTabs(root) {
    var scope = root || document;
    scope.querySelectorAll("[data-tab]").forEach(function (btn) {
      if (btn.dataset.tabReady === "1") return;
      btn.dataset.tabReady = "1";
      btn.addEventListener("click", function () {
        var group = btn.getAttribute("data-tab-group") || "";
        var target = btn.getAttribute("data-tab");
        document.querySelectorAll("[data-tab]").forEach(function (b) {
          if ((b.getAttribute("data-tab-group") || "") !== group) return;
          var on = b === btn;
          b.classList.toggle("on", on);
          b.setAttribute("aria-selected", on ? "true" : "false");
          b.setAttribute("tabindex", on ? "0" : "-1");
        });
        document.querySelectorAll("[data-tab-panel]").forEach(function (panel) {
          if ((panel.getAttribute("data-tab-group") || "") !== group) return;
          panel.hidden = panel.getAttribute("data-tab-panel") !== target;
        });
      });
    });
    /* 初始化：补齐 role / aria-controls / aria-selected / tabindex */
    var seen = {};
    scope.querySelectorAll("[data-tab]").forEach(function (btn) {
      var group = btn.getAttribute("data-tab-group") || "";
      var target = btn.getAttribute("data-tab");
      btn.setAttribute("role", "tab");
      if (!btn.id) {
        var baseId = "tab-" + group + "-" + target, cand = baseId, n = 2;
        while (document.getElementById(cand)) { cand = baseId + "-" + (n++); }
        btn.id = cand;
      }
      var panel = null;
      document.querySelectorAll("[data-tab-panel]").forEach(function (p) {
        if ((p.getAttribute("data-tab-group") || "") === group && p.getAttribute("data-tab-panel") === target) panel = p;
      });
      if (panel) {
        if (!panel.id) panel.id = "tabpanel-" + group + "-" + target;
        btn.setAttribute("aria-controls", panel.id);
        panel.setAttribute("role", "tabpanel");
        panel.setAttribute("aria-labelledby", btn.id);
      }
      if (!seen[group]) {
        seen[group] = true;
        var groupBtns = document.querySelectorAll('[data-tab][data-tab-group="' + group + '"]');
        var anyOn = Array.prototype.some.call(groupBtns, function (b) { return b.classList.contains("on"); });
        if (!anyOn) btn.classList.add("on");
        groupBtns.forEach(function (b) {
          var on = b.classList.contains("on") || (!anyOn && b === btn);
          b.setAttribute("aria-selected", on ? "true" : "false");
          b.setAttribute("tabindex", on ? "0" : "-1");
        });
      }
    });
  }

  /* ---------- 模态框 ---------- */
  var lastFocus = null;
  function openModal(id) {
    var modal = document.getElementById(id);
    if (!modal) return;
    lastFocus = document.activeElement;
    modal.hidden = false;
    var focusable = modal.querySelector("input, select, textarea, button");
    if (focusable) setTimeout(function () { focusable.focus(); }, 30);
  }
  function closeModal(id) {
    var modal = document.getElementById(id);
    if (modal) modal.hidden = true;
    if (lastFocus && typeof lastFocus.focus === "function" && document.contains(lastFocus)) lastFocus.focus();
    lastFocus = null;
  }

  /* ---------- 全局委托 ---------- */
  function initDelegates() {
    document.addEventListener("click", function (e) {
      var closer = e.target.closest("[data-close-modal]");
      if (closer) {
        e.preventDefault();
        closeModal(closer.getAttribute("data-close-modal"));
        return;
      }
      if (e.target.classList && e.target.classList.contains("modal-layer")) {
        closeModal(e.target.id);
        return;
      }
      var toastEl = e.target.closest("[data-toast]");
      if (toastEl) {
        var href = toastEl.getAttribute("href");
        if (toastEl.tagName === "A" && href && href !== "#" && href.indexOf("javascript:") !== 0) return;
        e.preventDefault();
        toast(toastEl.getAttribute("data-toast"), { warn: toastEl.hasAttribute("data-warn") });
      }
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        document.querySelectorAll(".modal-layer:not([hidden])").forEach(function (m) { closeModal(m.id); });
      }
      if ((e.key === "Enter" || e.key === " ") && e.target && e.target.matches &&
          e.target.matches("tr[data-agent-row], tr[data-prompt-row], tr[data-conv-row]")) {
        e.preventDefault();
        e.target.click();
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        toast("全局搜索为演示入口：可按 Agent、知识库或会话检索");
      }
    });
  }

  function initRole() {
    var sel = document.getElementById("role-select");
    if (!sel) return;
    var role = getRole();
    activeRole = role;
    sel.value = role;
    syncIdentity(role);
    applyPermissions();
    sel.addEventListener("change", function () {
      var next = roleKey(sel.value);
      setRole(next);
      syncIdentity(next);
      applyPermissions();
      document.dispatchEvent(new CustomEvent("cc:rolechange", { detail: { role: next } }));
      toast("已切换为「" + (data().roles[next] ? data().roles[next].name : next) + "」视角，菜单与操作按钮已按权限收敛");
    });
  }

  function init() {
    hydrateIcons(document);
    initTabs(document);
    initRole();
    initDelegates();
    /* 可点击表格行补键盘入口 */
    document.querySelectorAll("tr[data-agent-row], tr[data-prompt-row], tr[data-conv-row]").forEach(function (tr) {
      if (!tr.hasAttribute("tabindex")) tr.setAttribute("tabindex", "0");
    });
  }

  window.CC = {
    icons: ICONS,
    hydrateIcons: hydrateIcons,
    role: getRole,
    setRole: setRole,
    hasPerm: hasPerm,
    applyPermissions: applyPermissions,
    toast: toast,
    openModal: openModal,
    closeModal: closeModal,
    initTabs: initTabs
  };
  window.ccToast = toast;

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
