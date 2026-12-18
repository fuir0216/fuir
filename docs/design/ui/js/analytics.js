/* 数据统计：统计周期切换（演示） */
(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    var seg = document.getElementById("analytics-range");
    var period = document.getElementById("analytics-period");
    if (!seg) return;
    seg.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-range]");
      if (!btn || btn.classList.contains("on")) return;
      seg.querySelectorAll("button[data-range]").forEach(function (b) {
        b.classList.toggle("on", b === btn);
      });
      if (period) period.textContent = btn.textContent.trim();
      CC.toast("已切换统计周期为「" + btn.textContent.trim() + "」，原型保留演示数据");
    });
  });
})();
