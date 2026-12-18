/* 角色管理：新建自定义角色弹窗（演示） */
(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    var openBtn = document.getElementById("btn-new-role");
    var form = document.getElementById("new-role-form");
    if (openBtn) openBtn.addEventListener("click", function () {
      if (form) form.reset();
      CC.openModal("role-modal");
    });
    if (form) form.addEventListener("submit", function (e) {
      e.preventDefault();
      var code = document.getElementById("new-role-code").value.trim();
      var name = document.getElementById("new-role-name").value.trim();
      if (!code || !name) {
        CC.toast("请填写角色编码与角色名称", { warn: true });
        return;
      }
      CC.closeModal("role-modal");
      CC.toast("已创建自定义角色「" + name + "」（" + code + "），默认为空权限（演示）");
      form.reset();
    });
  });
})();
