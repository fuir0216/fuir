/* 知识库：切换知识库、文档搜索、检索测试（演示） */
(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    var kbItems = document.querySelectorAll(".kb-item");
    var kbTitle = document.getElementById("kb-title");
    var kbDesc = document.getElementById("kb-desc");
    var kbSearch = document.getElementById("kb-search");

    kbItems.forEach(function (btn) {
      btn.addEventListener("click", function () {
        kbItems.forEach(function (b) { b.classList.toggle("on", b === btn); });
        var name = btn.getAttribute("data-kb-name") || "";
        if (kbTitle) kbTitle.textContent = name;
        if (kbDesc) kbDesc.textContent = btn.getAttribute("data-kb-desc") || "";
        CC.toast("已切换演示知识库：" + name + "（明细沿用产品手册演示数据）");
      });
    });

    if (kbSearch) {
      kbSearch.addEventListener("input", function () {
        var q = kbSearch.value.trim().toLowerCase();
        kbItems.forEach(function (b) {
          b.hidden = q !== "" && b.textContent.toLowerCase().indexOf(q) === -1;
        });
      });
    }

    /* 文档列表搜索 */
    var docSearch = document.getElementById("doc-search");
    var docRows = Array.prototype.slice.call(document.querySelectorAll("#doc-table tbody tr:not(#doc-empty)"));
    var docEmpty = document.getElementById("doc-empty");
    var docCount = document.getElementById("doc-count");
    function filterDocs() {
      if (!docSearch) return;
      var q = docSearch.value.trim().toLowerCase();
      var shown = 0;
      docRows.forEach(function (tr) {
        var hit = q === "" || tr.textContent.toLowerCase().indexOf(q) !== -1;
        tr.hidden = !hit;
        if (hit) shown++;
      });
      if (docEmpty) docEmpty.hidden = shown !== 0;
      if (docCount) docCount.textContent = "显示 " + shown + " / 5 条 · 共 36 个文档";
    }
    if (docSearch) docSearch.addEventListener("input", filterDocs);

    /* 检索测试 */
    var form = document.getElementById("retrieval-form");
    var input = document.getElementById("retrieval-input");
    var btn = document.getElementById("retrieval-btn");
    var meta = document.getElementById("retrieval-meta");
    if (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var q = input.value.trim();
        if (!q) { CC.toast("请输入检索问题", { warn: true }); input.focus(); return; }
        btn.disabled = true;
        btn.textContent = "检索中…";
        setTimeout(function () {
          btn.disabled = false;
          btn.textContent = "检索测试";
          if (meta) meta.textContent = "查询改写 → 向量召回 Top 4 → 重排 → 3 条结果 · 118 ms · 刚刚";
          CC.toast("检索完成：Top 3 分段，最高相关度 0.94（演示）");
        }, 520);
      });
    }
  });
})();
