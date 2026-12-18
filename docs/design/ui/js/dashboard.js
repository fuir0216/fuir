/* 工作台：时间范围切换（演示） */
(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    var seg = document.getElementById("dash-range");
    var note = document.getElementById("chart-range-note");
    if (!seg) return;
    seg.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-range]");
      if (!btn || btn.classList.contains("on")) return;
      seg.querySelectorAll("button[data-range]").forEach(function (b) {
        b.classList.toggle("on", b === btn);
      });
      var label = btn.getAttribute("data-range") === "30" ? "近 30 天" : "近 7 天";
      if (note) note.textContent = label;
      CC.toast("已切换为" + label + "，原型展示保留演示数据");
    });
  });
})();
