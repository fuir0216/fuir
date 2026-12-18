/* 登录页：验证码刷新、密码可见切换与演示登录 */
(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    var codes = ["A7K9", "K3M8", "7Q2D", "P9X4", "B6N2", "R4T7"];
    var idx = 0;
    var captcha = codes[0];
    var tile = document.getElementById("captcha-tile");
    var form = document.getElementById("login-form");
    var error = document.getElementById("login-error");
    var submit = document.getElementById("login-submit");
    var captchaInput = document.getElementById("captcha-code");
    var password = document.getElementById("password");
    var toggle = document.getElementById("toggle-password");
    if (!form) return;

    function showError(msg) {
      error.textContent = msg;
      error.classList.add("show");
    }
    function clearError() {
      error.textContent = "";
      error.classList.remove("show");
    }

    if (tile) {
      tile.addEventListener("click", function () {
        idx = (idx + 1) % codes.length;
        captcha = codes[idx];
        tile.textContent = captcha;
        if (captchaInput) {
          captchaInput.value = "";
          captchaInput.focus();
        }
        clearError();
        CC.toast("验证码已刷新（演示）");
      });
    }

    if (toggle && password) {
      toggle.addEventListener("click", function () {
        var visible = password.type === "text";
        password.type = visible ? "password" : "text";
        toggle.dataset.icon = visible ? "eye" : "eye";
        toggle.setAttribute("aria-label", visible ? "显示密码" : "隐藏密码");
        toggle.setAttribute("title", visible ? "显示密码" : "隐藏密码");
        CC.hydrateIcons(toggle);
      });
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var username = document.getElementById("username").value.trim();
      var pwd = password ? password.value : "";
      var cap = captchaInput ? captchaInput.value.trim().toUpperCase() : "";

      if (!username) { showError("请输入账号"); return; }
      if (!pwd) { showError("请输入登录密码"); return; }
      if (!cap) { showError("请输入右侧 4 位验证码"); return; }
      if (cap !== captcha) {
        showError("验证码不正确，请重新输入（演示验证码：" + captcha + "）");
        if (captchaInput) { captchaInput.value = ""; captchaInput.focus(); }
        return;
      }

      clearError();
      submit.disabled = true;
      submit.textContent = "正在验证身份…";
      setTimeout(function () {
        location.href = "dashboard.html";
      }, 480);
    });

    [document.getElementById("username"), password, captchaInput].forEach(function (el) {
      if (el) el.addEventListener("input", clearError);
    });
  });
})();
