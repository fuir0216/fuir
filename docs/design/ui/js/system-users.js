/* 用户管理：搜索、状态筛选与新建用户弹窗（演示） */
(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    var chips = document.querySelectorAll(".js-user-filter");
    var rows = Array.prototype.slice.call(document.querySelectorAll("[data-user-row]"));
    var search = document.getElementById("user-search");
    var countEl = document.getElementById("user-count");
    var empty = document.getElementById("user-empty");
    var active = "all";
    if (!rows.length) return;

    function apply() {
      var q = search ? search.value.trim().toLowerCase() : "";
      var shown = 0;
      rows.forEach(function (tr) {
        var statusOk = active === "all" || tr.getAttribute("data-status") === active;
        var searchOk = q === "" || tr.textContent.toLowerCase().indexOf(q) !== -1;
        var hit = statusOk && searchOk;
        tr.hidden = !hit;
        if (hit) shown++;
      });
      if (countEl) countEl.textContent = "显示 " + shown + " 条 · 演示账号 6 个 / 共 14 个";
      if (empty) empty.hidden = shown !== 0;
    }
    chips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        chips.forEach(function (c) { c.classList.toggle("on", c === chip); });
        active = chip.getAttribute("data-filter") || "all";
        apply();
      });
    });
    if (search) search.addEventListener("input", apply);

    var openBtn = document.getElementById("btn-new-user");
    if (openBtn) openBtn.addEventListener("click", function () {
      var form = document.getElementById("new-user-form");
      if (form) form.reset();
      CC.openModal("user-modal");
    });
    var form = document.getElementById("new-user-form");
    if (form) form.addEventListener("submit", function (e) {
      e.preventDefault();
      var username = document.getElementById("new-username").value.trim();
      var email = document.getElementById("new-email").value.trim();
      var pwd = document.getElementById("new-password").value;
      if (!username || !email || !pwd) {
        CC.toast("请填写用户名、邮箱与初始密码", { warn: true });
        return;
      }
      CC.closeModal("user-modal");
      CC.toast("已创建用户「" + username + "」并分配角色（演示）");
      form.reset();
    });
  });
})();
