/* Agent 管理：切换测试对象、发送测试消息、新建 Agent 弹窗 */
(function () {
  "use strict";

  var AGENTS = {
    "智能客服助手": {
      meta: "客服 · 对话型 · DeepSeek-V3 · v2.3",
      q: "公司 50 人团队升级企业版怎么收费？",
      a: "企业版面向 50 人以上团队，按席位计费：标准席位 ¥1,680/席/年，年付享 85 折。50 人团队年付约 ¥71,400，包含专属模型配额、SSO 与审计日志。",
      reply: "企业版按席位计费，50 人团队年付约 ¥71,400，并包含专属模型配额与 SSO。",
      note: "1.28s · 386 tokens · 命中「产品手册」"
    },
    "合同审查助手": {
      meta: "法务 · 分析型 · GLM-4-Plus · v3.1",
      q: "采购合同里「视为验收合格」条款有什么风险？",
      a: "该条款把验收期限与默示验收绑定，可能导致甲方在未实际验收时即被视为通过。建议补充「书面验收确认」与最长不超过 15 个工作日的异议期。",
      reply: "建议将默示验收改为书面确认，并约定不超过 15 个工作日的异议期。",
      note: "1.64s · 512 tokens · 命中「合同范本库」"
    },
    "数据分析师": {
      meta: "分析 · 分析型 · DeepSeek-R1 · v1.8",
      q: "帮我拆解上月华东区销量下滑的原因",
      a: "华东区上月销量环比 -8.4%。按渠道拆解：直营下滑 2.1%，经销商渠道下滑 14.6%，其中江苏区域贡献了 62% 的降幅；建议优先核查经销商库存与返利政策。",
      reply: "华东区下滑主要来自经销商渠道（-14.6%），江苏区域贡献 62% 降幅。",
      note: "0.94s · 298 tokens · 分析链路：SQL 查询 + 归因"
    },
    "营销文案生成": {
      meta: "内容 · 创作型 · GLM-4-Plus · v4.0",
      q: "为新品「轻氧办公」写 3 条小红书风格标题",
      a: "1）打工人续命神器｜工位空气感直接拉满；2）连续加班一周，我的工位居然变清新了；3）办公室也能有森林感？这杯「轻氧」我先冲了。",
      reply: "已生成 3 条小红书风格标题，可继续扩写正文与话题标签。",
      note: "1.12s · 342 tokens · 当前成功率 95.8%（降级告警中）"
    },
    "工单分派助手": {
      meta: "客服 · 工具型 · Qwen-Max · v1.5",
      q: "工单 #4821 涉及退款和发票，应该分给哪个组？",
      a: "工单包含退款诉求与开票信息，建议主责分派至「售后退款组」，并抄送「财务开票组」；SLA 等级为 P2，建议 4 小时内首次响应。",
      reply: "建议分派至售后退款组，并抄送财务开票组，SLA 为 P2。",
      note: "0.71s · 196 tokens · 调用 create_ticket"
    },
    "售前咨询助手": {
      meta: "售前 · 对话型 · DeepSeek-V3 · 草稿",
      q: "企业版和旗舰版在数据隔离上有什么区别？",
      a: "企业版提供租户级逻辑隔离与独立向量库命名空间；旗舰版额外支持专属集群与私有化部署，适合对数据驻留和合规审计有更高要求的客户。",
      reply: "企业版为租户级逻辑隔离；旗舰版支持专属集群与私有化部署。",
      note: "草稿状态 · 预览回复基于演示配置"
    }
  };

  document.addEventListener("DOMContentLoaded", function () {
    var nameEl = document.getElementById("test-agent-name");
    var metaEl = document.getElementById("test-agent-meta");
    var statusEl = document.getElementById("test-agent-status");
    var thread = document.getElementById("test-thread");
    var input = document.getElementById("test-input");
    var send = document.getElementById("test-send");
    var current = "智能客服助手";
    if (!thread) return;

    function appendMsg(role, text, note) {
      var wrap = document.createElement("div");
      wrap.className = "msg " + role;
      var av = document.createElement("span");
      av.className = "msg-av";
      av.textContent = role === "user" ? "我" : "AI";
      var body = document.createElement("div");
      var bubble = document.createElement("div");
      bubble.className = "bubble";
      bubble.textContent = text;
      body.appendChild(bubble);
      if (note) {
        var meta = document.createElement("div");
        meta.className = "msg-meta";
        meta.textContent = note;
        body.appendChild(meta);
      }
      wrap.appendChild(av);
      wrap.appendChild(body);
      thread.appendChild(wrap);
      thread.scrollTop = thread.scrollHeight;
    }

    function resetThread() {
      var a = AGENTS[current];
      thread.innerHTML = "";
      appendMsg("user", a.q);
      appendMsg("ai", a.a, a.note);
    }

    function pickAgent(name) {
      if (!AGENTS[name]) return;
      current = name;
      var a = AGENTS[name];
      if (nameEl) nameEl.textContent = name;
      if (metaEl) metaEl.textContent = a.meta;
      if (statusEl) {
        statusEl.textContent = name === "售前咨询助手" ? "草稿" : (name === "营销文案生成" ? "降级" : "运行中");
        statusEl.className = "badge " + (name === "售前咨询助手" ? "b-neutral" : (name === "营销文案生成" ? "b-warn" : "b-ok"));
      }
      document.querySelectorAll("[data-agent-row]").forEach(function (tr) {
        tr.classList.toggle("is-selected", tr.getAttribute("data-agent-row") === name);
      });
      resetThread();
      CC.toast("已切换测试对象：" + name);
    }

    document.querySelectorAll(".js-agent-pick").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        pickAgent(btn.getAttribute("data-agent"));
      });
    });
    document.querySelectorAll("[data-agent-row]").forEach(function (tr) {
      tr.addEventListener("click", function (e) {
        if (e.target.closest("button,a,input")) return;
        pickAgent(tr.getAttribute("data-agent-row"));
      });
    });

    function sendMessage() {
      var text = input.value.trim();
      if (!text) { CC.toast("请输入测试消息", { warn: true }); input.focus(); return; }
      appendMsg("user", text);
      input.value = "";
      send.disabled = true;
      setTimeout(function () {
        appendMsg("ai", AGENTS[current].reply, "0.86s · 模拟回复 · 仅原型演示");
        send.disabled = false;
        input.focus();
      }, 460);
    }
    if (send) send.addEventListener("click", sendMessage);
    if (input) input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); sendMessage(); }
    });

    var openBtn = document.getElementById("btn-new-agent");
    if (openBtn) openBtn.addEventListener("click", function () { CC.openModal("agent-modal"); });
    var form = document.getElementById("new-agent-form");
    if (form) form.addEventListener("submit", function (e) {
      e.preventDefault();
      var n = document.getElementById("new-agent-name").value.trim() || "未命名 Agent";
      CC.closeModal("agent-modal");
      CC.toast("已创建 Agent「" + n + "」草稿（演示）");
      form.reset();
    });
  });
})();
