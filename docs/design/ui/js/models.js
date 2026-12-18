/* 模型管理：连接测试的加载反馈（演示） */
(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll("[data-model-test]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (btn.disabled) return;
        var name = btn.getAttribute("data-model-test");
        var old = btn.textContent;
        btn.disabled = true;
        btn.textContent = "测试中…";
        setTimeout(function () {
          btn.disabled = false;
          btn.textContent = old;
          CC.toast("「" + name + "」连接测试通过：318ms，流式输出正常（演示）");
        }, 520);
      });
    });
  });
})();
