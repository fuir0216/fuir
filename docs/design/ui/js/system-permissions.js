/* 权限矩阵：由 CC_DATA 统一渲染权限列表与角色×权限矩阵，保证 45 / 26 / 11 / 40 口径一致 */
(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    var D = window.CC_DATA;
    var wrap = document.getElementById("matrix-wrap");
    if (!D || !wrap) return;

    var roleOrder = D.roleOrder;
    var matrixTotal = D.globalCodes.length + D.allOperationCodes.length; /* 1 + 39 = 40 */
    var groups = [{
      key: "global", label: "全局通配", code: "*", rows: D.globalCodes
    }].concat(D.modules.map(function (m) {
      return { key: m.key, label: m.label, code: m.key, rows: m.codes };
    }));

    var preview = false;
    var roleLocked = false;
    var listType = "all";
    var listSearch = "";
    var listBody = document.getElementById("perm-list-body");
    var listCount = document.getElementById("perm-list-count");
    var listEmpty = document.getElementById("perm-list-empty");
    var btnNewPerm = document.getElementById("btn-new-perm");
    var previewToggle = document.getElementById("preview-toggle");
    var previewNote = document.getElementById("preview-note");

    function esc(s) {
      return String(s).replace(/[&<>"]/g, function (c) {
        return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c];
      });
    }
    function syncRoleLock() {
      /* 当前演示角色缺少 role:manage 时，矩阵同样只读（operator / user 均不持有该码） */
      roleLocked = !!(window.CC && CC.hasPerm && !CC.hasPerm("role:manage"));
    }
    function roleHas(role, code) {
      var codes = D.roles[role].codes;
      return codes.indexOf("*") !== -1 || codes.indexOf(code) !== -1;
    }

    /* ---------- 角色 × 权限矩阵 ---------- */
    function renderMatrix() {
      var html = '<table class="matrix-table"><colgroup><col class="col-perm"><col class="col-role"><col class="col-role"><col class="col-role"></colgroup><thead><tr>';
      html += '<th class="col-perm">权限码 / 权限名称</th>';
      roleOrder.forEach(function (role) {
        html += '<th class="col-role role-col is-sys"><b>' + role + '</b><small id="mhead-' + role + '"></small></th>';
      });
      html += "</tr></thead><tbody>";

      groups.forEach(function (g) {
        html += '<tr class="matrix-group" data-matrix-group="' + g.key + '"><td colspan="4"><div class="mg-left">' +
          '<span class="mg-caret">▾</span><span class="mg-name">' + esc(g.label) + '</span>' +
          '<span class="mg-code">' + (g.code === "*" ? "*" : esc(g.code) + ":*") + "</span>" +
          '<span class="mg-counts">' + roleOrder.map(function (role) {
            return "<span>" + role + ' <b data-group-count="' + g.key + ":" + role + '"></b></span>';
          }).join("") + "</span></div></td></tr>";

        g.rows.forEach(function (row) {
          html += '<tr data-matrix-row="' + esc(row.code) + '" data-group="' + g.key + '">' +
            '<td><div class="perm-cell"><code class="p-code">' + esc(row.code) + '</code><span class="p-name">' + esc(row.name) + "</span></div></td>";
          roleOrder.forEach(function (role) {
            var checked = roleHas(role, row.code);
            var baseDisabled = role === "admin";
            html += '<td class="role-cell"><input type="checkbox" data-matrix-role="' + role + '" data-matrix-code="' + esc(row.code) + '"' +
              (checked ? " checked" : "") + (baseDisabled ? ' disabled data-base-disabled="1"' : ' data-base-disabled="0"') +
              ' aria-label="' + role + " " + esc(row.code) + '"></td>';
          });
          html += "</tr>";
        });
      });
      html += "</tbody></table>";
      wrap.innerHTML = html;

      wrap.querySelectorAll(".matrix-group").forEach(function (tr) {
        tr.addEventListener("click", function () {
          var collapsed = !tr.classList.contains("is-collapsed");
          tr.classList.toggle("is-collapsed", collapsed);
          var n = tr.nextElementSibling;
          while (n && !n.classList.contains("matrix-group")) {
            n.classList.toggle("collapsed-row", collapsed);
            n = n.nextElementSibling;
          }
        });
      });
      wrap.querySelectorAll('input[type="checkbox"]').forEach(function (cb) {
        cb.addEventListener("change", updateCounts);
      });
      applyPreviewToMatrix();
      updateCounts();
    }

    function updateCounts() {
      roleOrder.forEach(function (role) {
        var boxes = wrap.querySelectorAll('input[data-matrix-role="' + role + '"]');
        var checked = 0;
        boxes.forEach(function (cb) { if (cb.checked) checked++; });
        var head = document.getElementById("mhead-" + role);
        if (head) head.textContent = checked + " / " + matrixTotal + " 已勾选";
        var sum = document.getElementById("sum-" + role);
        if (sum) sum.textContent = checked;
      });
      groups.forEach(function (g) {
        roleOrder.forEach(function (role) {
          /* 按行过滤所属分组，避免依赖属性选择器拼接 */
          var rows = wrap.querySelectorAll('tr[data-group="' + g.key + '"]');
          var total = rows.length;
          var checked = 0;
          rows.forEach(function (tr) {
            var cb = tr.querySelector('input[data-matrix-role="' + role + '"]');
            if (cb && cb.checked) checked++;
          });
          var badge = wrap.querySelector('[data-group-count="' + g.key + ":" + role + '"]');
          if (badge) badge.textContent = checked + "/" + total;
        });
      });
    }

    function applyPreviewToMatrix() {
      wrap.classList.toggle("preview-on", preview);
      wrap.querySelectorAll('input[type="checkbox"]').forEach(function (cb) {
        var baseDisabled = cb.getAttribute("data-base-disabled") === "1";
        cb.disabled = preview || roleLocked || baseDisabled;
        if (cb.disabled) {
          if (preview) cb.title = "operator 视角：缺少 role:manage，矩阵只读";
          else if (roleLocked) cb.title = "当前视角缺少 role:manage，矩阵只读";
          else cb.title = "admin 为内置角色，矩阵全量勾选";
        } else {
          cb.removeAttribute("title");
        }
      });
    }

    /* ---------- 权限列表 ---------- */
    function renderList() {
      if (!listBody) return;
      var q = listSearch.toLowerCase();
      var rows = D.allCodes.filter(function (row) {
        var typeOk = listType === "all" || row.type === listType;
        var text = (row.code + " " + row.name + " " + row.desc + " " + row.moduleLabel).toLowerCase();
        return typeOk && (q === "" || text.indexOf(q) !== -1);
      });

      listBody.innerHTML = rows.map(function (row) {
        var moduleTag;
        if (row.type === "global") moduleTag = '<span class="mtag mtag-global">全局</span>';
        else if (row.type === "legacy") moduleTag = '<span class="mtag mtag-legacy">存量兼容</span>';
        else moduleTag = '<span class="mtag mtag-' + row.module + '">' + esc(row.moduleLabel) + "</span>";

        var typeBadge, legacyType = "";
        if (row.type === "global") { typeBadge = '<span class="badge b-info">全局通配</span>'; legacyType = "perm-type-global"; }
        else if (row.type === "legacy") { typeBadge = '<span class="badge b-neutral">存量兼容</span>'; legacyType = "perm-type-legacy"; }
        else { typeBadge = '<span class="badge b-soft">操作级</span>'; }

        var actionDisabled = preview || !(window.CC && CC.hasPerm && CC.hasPerm("permission:manage"));
        return '<tr data-perm-type="' + row.type + '">' +
          '<td><code class="code code-strong">' + esc(row.code) + "</code></td>" +
          '<td><div class="cell-title">' + esc(row.name) + "</div></td>" +
          '<td><span class="perm-module-cell">' + moduleTag + "</span></td>" +
          '<td><span class="' + legacyType + '">' + esc(row.desc) + "</span></td>" +
          '<td>' + typeBadge + "</td>" +
          '<td><div class="row-actions">' +
            '<button type="button" class="btn btn-ghost btn-sm" data-toast="编辑权限 ' + esc(row.code) + "（演示）" + '" data-perm="permission:manage"' + (actionDisabled ? ' disabled title="' + (preview ? "operator 视角：缺少 permission:manage" : "当前视角缺少 permission:manage") + '"' : "") + ">编辑</button>" +
            '<button type="button" class="btn btn-ghost btn-sm" data-toast="删除权限 ' + esc(row.code) + "（演示）" + '" data-warn data-perm="permission:manage"' + (actionDisabled ? ' disabled title="' + (preview ? "operator 视角：缺少 permission:manage" : "当前视角缺少 permission:manage") + '"' : "") + ">删除</button>" +
          "</div></td></tr>";
      }).join("");

      if (listCount) listCount.textContent = "显示 " + rows.length + " / " + D.allCodes.length + " 条";
      if (listEmpty) listEmpty.hidden = rows.length !== 0;
      if (window.CC) CC.applyPermissions();
    }

    /* ---------- 事件绑定 ---------- */
    var typeChips = document.querySelectorAll(".js-perm-type");
    typeChips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        typeChips.forEach(function (c) { c.classList.toggle("on", c === chip); });
        listType = chip.getAttribute("data-type") || "all";
        renderList();
      });
    });
    var search = document.getElementById("perm-list-search");
    if (search) search.addEventListener("input", function () {
      listSearch = search.value.trim();
      renderList();
    });

    if (previewToggle) {
      previewToggle.addEventListener("click", function () {
        preview = previewToggle.getAttribute("aria-checked") !== "true";
        previewToggle.setAttribute("aria-checked", preview ? "true" : "false");
        if (previewNote) previewNote.classList.toggle("show", preview);
        if (btnNewPerm) {
          btnNewPerm.disabled = preview;
          if (preview) btnNewPerm.title = "operator 视角：缺少 permission:manage";
          else btnNewPerm.removeAttribute("title");
        }
        applyPreviewToMatrix();
        renderList();
        CC.toast(preview ? "已开启 operator 预览：权限矩阵只读，缺少 role:manage" : "已退出 operator 预览，恢复 admin 编辑态");
      });
    }

    syncRoleLock();
    document.addEventListener("cc:rolechange", function () {
      syncRoleLock();
      applyPreviewToMatrix();
      renderList();
    });
    renderMatrix();
    renderList();
  });
})();
