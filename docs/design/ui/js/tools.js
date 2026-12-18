/* 工具管理：状态筛选、搜索与测试控制台（演示） */
(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    var chips = document.querySelectorAll(".js-tool-filter");
    var rows = Array.prototype.slice.call(document.querySelectorAll("#tool-table tbody tr"));
    var search = document.getElementById("tool-search");
    var countEl = document.getElementById("tool-count");
    var activeFilter = "all";

    function applyFilter() {
      var q = search ? search.value.trim().toLowerCase() : "";
      var shown = 0;
      rows.forEach(function (tr) {
        var statusOk = activeFilter === "all" || tr.getAttribute("data-status") === activeFilter;
        var searchOk = q === "" || tr.textContent.toLowerCase().indexOf(q) !== -1;
        var hit = statusOk && searchOk;
        tr.hidden = !hit;
        if (hit) shown++;
      });
      if (countEl) countEl.textContent = "显示 " + shown + " 条 · 共 12 个工具";
    }
    chips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        chips.forEach(function (c) { c.classList.toggle("on", c === chip); });
        activeFilter = chip.getAttribute("data-filter") || "all";
        applyFilter();
      });
    });
    if (search) search.addEventListener("input", applyFilter);

    var form = document.getElementById("tool-test-form");
    var seats = document.getElementById("tool-seats");
    var runBtn = document.getElementById("tool-run-btn");
    var totalEl = document.getElementById("resp-total");
    var respMeta = document.getElementById("tool-resp-meta");
    var runHTML = runBtn ? runBtn.innerHTML : "";
    if (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var n = parseInt(seats.value, 10);
        if (!(n >= 1 && n <= 5000)) {
          CC.toast("席位数量需在 1 到 5000 之间", { warn: true });
          seats.focus();
          return;
        }
        runBtn.disabled = true;
        runBtn.textContent = "执行中…";
        setTimeout(function () {
          runBtn.disabled = false;
          runBtn.innerHTML = runHTML;
          CC.hydrateIcons(runBtn);
          var total = Math.round(n * 1680 * 0.85);
          if (totalEl) totalEl.textContent = total.toLocaleString("en-US");
          if (respMeta) respMeta.textContent = "HTTP 200 OK · 82 ms · 刚刚";
          CC.toast("测试通过：HTTP 200 · 82 ms（演示）");
        }, 540);
      });
    }
  });
})();
