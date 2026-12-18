/* 403 无权限页：解析 ?perm= 并校验权限码，非法值回退 agent:delete */
(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    var D = window.CC_DATA;
    var valid = {};
    (D ? D.allCodes : []).forEach(function (c) { valid[c.code] = c; });

    var codeEl = document.getElementById("required-perm");
    var nameEl = document.getElementById("required-perm-name");
    if (!codeEl) return;

    var raw = new URLSearchParams(location.search).get("perm");
    var perm = "agent:delete";
    if (raw !== null && raw !== "") {
      var candidate = raw.trim();
      if (Object.prototype.hasOwnProperty.call(valid, candidate)) {
        perm = candidate;
      } else {
        console.warn("[403 原型] 非法权限码 " + JSON.stringify(raw) + "，已回退为默认值 agent:delete");
      }
    } else if (raw !== null) {
      console.warn("[403 原型] 缺少权限码参数，已回退为默认值 agent:delete");
    }

    codeEl.textContent = perm;
    if (nameEl) {
      nameEl.textContent = valid[perm] ? valid[perm].name : "";
    }
    document.title = "无权限访问 — 辰光Agent平台";

    var copyBtn = document.getElementById("copy-perm");
    if (copyBtn) copyBtn.addEventListener("click", function () {
      var done = function () { CC.toast("已复制所需权限码：" + perm); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(perm).then(done).catch(done);
      } else {
        done();
      }
    });
  });
})();
