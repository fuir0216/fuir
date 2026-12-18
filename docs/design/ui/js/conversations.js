/* 对话日志：会话切换、对话记录与链路追踪渲染 */
(function () {
  "use strict";

  var CONVS = {
    "C-20261218-0842": {
      title: "企业版 50 人怎么收费？",
      agent: "智能客服助手 v2.3",
      status: "已完成", statusClass: "b-ok",
      meta: "4 轮 · 1,284 tokens · ¥1.28 · 满意度 4.6",
      total: "2.21s",
      legend: "意图识别 24ms · 知识检索 96ms · 模型生成 1.42s · 工具调用 82ms · 输出 18ms",
      messages: [
        { role: "user", text: "我们公司 50 人，想从专业版升级到企业版，费用怎么计算？", meta: "10:24:06" },
        { role: "ai", text: "企业版面向 50 人以上团队，按席位计费：标准席位 ¥1,680/席/年，年付享 85 折。50 人团队年付约 ¥71,400，并包含专属模型配额、SSO 与审计日志。", meta: "1.28s · 386 tokens", cite: "知识库 · 产品手册 v3 · 第 12 页" },
        { role: "user", text: "能先试用 14 天再决定吗？", meta: "10:24:12" },
        { role: "ai", text: "可以。企业版支持 14 天全功能试用，试用期包含 50 个席位与 200 万 tokens 额度，到期后数据保留 30 天。", meta: "0.94s · 248 tokens", cite: "知识库 · 产品手册 v3 · 第 14 页" }
      ],
      trace: [
        { name: "意图识别", ms: "24ms", width: "w-8", detail: "识别为「升级 / 计费」双意图，置信度 0.97", sub: "query_rewrite · DeepSeek-V3", icon: "zap" },
        { name: "知识检索", ms: "96ms", width: "w-24", detail: "召回 4 条，重排后保留 Top 3，最高分 0.94", sub: "bge-m3 + bge-reranker · 产品手册", icon: "database" },
        { name: "模型生成", ms: "1.42s", width: "w-86", detail: "首字延迟 318 ms，输出 1,284 tokens", sub: "DeepSeek-V3 · temperature 0.3", icon: "cpu" },
        { name: "工具调用", ms: "82ms", width: "w-12", detail: "quote.calculator → HTTP 200", sub: "按席位与年付折扣试算", icon: "wrench" },
        { name: "回复输出", ms: "18ms", width: "w-8", detail: "SSE 流式输出完成，写入会话日志", sub: "trace_id 7f3a…c91e", icon: "send" }
      ]
    },
    "C-20261218-0817": {
      title: "合同违约条款怎么界定？",
      agent: "合同审查助手 v3.1",
      status: "已完成", statusClass: "b-ok",
      meta: "3 轮 · 1,642 tokens · ¥1.64 · 满意度 4.8",
      total: "2.76s",
      legend: "条款定位 42ms · 知识检索 118ms · 模型生成 2.04s · 输出 24ms",
      messages: [
        { role: "user", text: "采购合同里约定「延期交货按日万分之五承担违约金」，这个比例合理吗？", meta: "09:38:12" },
        { role: "ai", text: "该比例低于常见的日万分之八至千分之一区间，对乙方约束偏弱。建议结合合同总价设置违约金上限（如合同总额的 10%），并明确逾期超过 15 日的解除权。", meta: "2.04s · 892 tokens", cite: "知识库 · 合同范本库 · 违约责任条款" }
      ],
      trace: [
        { name: "条款定位", ms: "42ms", width: "w-12", detail: "定位违约责任第 8.2 条", sub: "clause_extractor", icon: "search" },
        { name: "知识检索", ms: "118ms", width: "w-20", detail: "召回 6 条，保留 Top 3 类似条款", sub: "bge-m3 · 合同范本库", icon: "database" },
        { name: "模型生成", ms: "2.04s", width: "w-100", detail: "对比 3 份范本并给出修订建议", sub: "GLM-4-Plus · temperature 0.2", icon: "cpu" },
        { name: "回复输出", ms: "24ms", width: "w-8", detail: "流式输出完成", sub: "trace_id 3b91…d207", icon: "send" }
      ]
    },
    "C-20261218-0792": {
      title: "拆解上月华东区销量",
      agent: "数据分析师 v1.8",
      status: "已完成", statusClass: "b-ok",
      meta: "5 轮 · 2,104 tokens · ¥0.94 · 满意度 4.5",
      total: "4.12s",
      legend: "意图识别 31ms · SQL 生成 1.28s · 查询执行 512ms · 解读 2.16s",
      messages: [
        { role: "user", text: "上月华东区销量环比下滑，帮我按渠道和省份拆解一下主要原因。", meta: "09:02:44" },
        { role: "ai", text: "华东区上月销量环比 -8.4%。直营渠道 -2.1%，经销商渠道 -14.6%；经销商渠道中江苏贡献 62% 降幅。建议优先核查江苏经销商库存周转与返利政策执行情况。", meta: "2.16s · 604 tokens", cite: "分析链路 · sales_monthly · 2026-11" }
      ],
      trace: [
        { name: "意图识别", ms: "31ms", width: "w-8", detail: "分析任务：维度拆解 + 归因", sub: "query_rewrite", icon: "zap" },
        { name: "SQL 生成", ms: "1.28s", width: "w-45", detail: "生成只读 SELECT，带 LIMIT 500", sub: "DeepSeek-R1 · 只读数据源", icon: "terminal" },
        { name: "查询执行", ms: "512ms", width: "w-20", detail: "扫描 128,420 行，返回 36 行汇总", sub: "readonly_replica · dw_sales", icon: "database" },
        { name: "结果解读", ms: "2.16s", width: "w-68", detail: "按渠道与省份贡献度归因", sub: "DeepSeek-R1", icon: "cpu" }
      ]
    },
    "C-20261218-0755": {
      title: "退款 8,200 元如何处理",
      agent: "智能客服助手 v2.3",
      status: "转人工", statusClass: "b-warn",
      meta: "6 轮 · 2,860 tokens · ¥1.72 · 已升级人工坐席",
      total: "3.08s",
      legend: "意图识别 28ms · 政策检索 104ms · 模型生成 1.86s · 转人工 320ms",
      messages: [
        { role: "user", text: "订单实付 8,200 元，商品已经拆封使用，还能退吗？", meta: "08:42:18" },
        { role: "ai", text: "已拆封的电子产品不支持 7 天无理由退货；如存在质量问题，请在 15 天内提交检测报告。该订单金额较大，已为你转接人工坐席进一步核实。", meta: "1.86s · 742 tokens", cite: "知识库 · 售后 FAQ · 退货政策" }
      ],
      trace: [
        { name: "意图识别", ms: "28ms", width: "w-8", detail: "售后 / 退货政策咨询", sub: "query_rewrite", icon: "zap" },
        { name: "政策检索", ms: "104ms", width: "w-16", detail: "命中「拆封退货」与「质量问题」条款", sub: "bge-m3 · 售后 FAQ", icon: "database" },
        { name: "模型生成", ms: "1.86s", width: "w-64", detail: "金额较大触发人工兜底策略", sub: "DeepSeek-V3 · 安全策略", icon: "cpu" },
        { name: "转人工", ms: "320ms", width: "w-12", detail: "创建工单 #4831 并分配至售后退款组", sub: "create_ticket → 201", icon: "users" }
      ]
    },
    "C-20261218-0631": {
      title: "生成新品小红书文案",
      agent: "营销文案生成 v4.0",
      status: "已完成", statusClass: "b-ok",
      meta: "2 轮 · 986 tokens · ¥0.86 · 满意度 4.3",
      total: "1.64s",
      legend: "意图识别 19ms · 品牌词检索 48ms · 模型生成 1.56s · 输出 12ms",
      messages: [
        { role: "user", text: "为「轻氧办公」桌面净化器写 3 版小红书风格的开头。", meta: "08:08:31" },
        { role: "ai", text: "版本 A：工位空气感拉满，打工人的续命小物。版本 B：连续加班一周，我的桌面居然变清新了。版本 C：办公室也能有森林感？这杯「轻氧」我先冲了。", meta: "1.56s · 512 tokens", cite: "Prompt · 营销文案-小红书 v3" }
      ],
      trace: [
        { name: "意图识别", ms: "19ms", width: "w-8", detail: "内容创作 / 多版本生成", sub: "prompt_router", icon: "zap" },
        { name: "品牌词检索", ms: "48ms", width: "w-8", detail: "载入品牌语气与禁用词清单", sub: "brand_guideline · v2", icon: "book-open" },
        { name: "模型生成", ms: "1.56s", width: "w-55", detail: "生成 3 个标题与 1 段正文", sub: "GLM-4-Plus · temperature 0.8", icon: "cpu" },
        { name: "输出", ms: "12ms", width: "w-8", detail: "敏感词校验通过", sub: "content_guard", icon: "send" }
      ]
    },
    "C-20261217-0588": {
      title: "工单 #4821 应该分给谁",
      agent: "工单分派助手 v1.5",
      status: "已完成", statusClass: "b-ok",
      meta: "3 轮 · 672 tokens · ¥0.62 · 满意度 4.7",
      total: "1.12s",
      legend: "意图识别 22ms · 规则匹配 38ms · 模型生成 620ms · 工具调用 420ms",
      messages: [
        { role: "user", text: "工单 #4821 同时涉及退款和发票，应该分给哪个组？", meta: "17:26:10" },
        { role: "ai", text: "建议主责分派至「售后退款组」，并抄送「财务开票组」。SLA 等级 P2，首次响应时限 4 小时；已在工单中写入分派说明。", meta: "620ms · 248 tokens", cite: "工具 · create_ticket → 201" }
      ],
      trace: [
        { name: "意图识别", ms: "22ms", width: "w-8", detail: "工单分派 / 多诉求识别", sub: "ticket_router", icon: "zap" },
        { name: "规则匹配", ms: "38ms", width: "w-8", detail: "退款 + 发票双标签，主责取优先级高者", sub: "routing_rules · v4", icon: "sliders" },
        { name: "模型生成", ms: "620ms", width: "w-24", detail: "生成分派理由与 SLA 建议", sub: "Qwen-Max · temperature 0.2", icon: "cpu" },
        { name: "工具调用", ms: "420ms", width: "w-16", detail: "create_ticket → HTTP 201", sub: "工单系统 API", icon: "wrench" }
      ]
    }
  };

  document.addEventListener("DOMContentLoaded", function () {
    var rows = document.querySelectorAll("[data-conv-row]");
    if (!rows.length) return;
    var current = "C-20261218-0842";

    function el(tag, cls, text) {
      var node = document.createElement(tag);
      if (cls) node.className = cls;
      if (text !== undefined && text !== null) node.textContent = text;
      return node;
    }

    function render(key) {
      var d = CONVS[key];
      if (!d) return;
      current = key;
      document.getElementById("conv-id").textContent = key;
      var st = document.getElementById("conv-status");
      st.textContent = d.status;
      st.className = "badge " + d.statusClass;
      document.getElementById("conv-agent").textContent = d.agent;
      document.getElementById("conv-meta").textContent = d.meta;

      var thread = document.getElementById("thread");
      thread.innerHTML = "";
      d.messages.forEach(function (m) {
        var msg = el("div", "thread-msg " + m.role);
        var av = el("span", "thread-av");
        if (m.role === "user") av.textContent = "我";
        else {
          var ic = el("span", "ic");
          ic.setAttribute("data-icon", "bot");
          av.appendChild(ic);
        }
        var bubble = el("div", "thread-bubble");
        bubble.appendChild(document.createTextNode(m.text));
        if (m.meta) bubble.appendChild(el("span", "t-meta", m.meta));
        if (m.cite) bubble.appendChild(el("div", "t-cite", m.cite));
        msg.appendChild(av);
        msg.appendChild(bubble);
        thread.appendChild(msg);
      });
      CC.hydrateIcons(thread);

      document.getElementById("trace-total").textContent = d.total;
      document.getElementById("trace-legend").textContent = d.legend;
      var steps = document.getElementById("trace-steps");
      steps.innerHTML = "";
      d.trace.forEach(function (t) {
        var row = el("div", "trace-row");
        var nm = el("div", "trace-name");
        var ic = el("span", "ic");
        ic.setAttribute("data-icon", t.icon);
        nm.appendChild(ic);
        nm.appendChild(document.createTextNode(t.name));
        var middle = el("div", "trace-detail");
        middle.appendChild(el("b", "", t.detail));
        middle.appendChild(el("span", "", t.sub));
        var line = el("div", "trace-line");
        line.appendChild(el("i", t.width.indexOf("w-8") === 0 ? "w-8 cyan" : t.width));
        middle.appendChild(line);
        row.appendChild(nm);
        row.appendChild(middle);
        row.appendChild(el("div", "trace-ms", t.ms));
        steps.appendChild(row);
      });
      CC.hydrateIcons(steps);

      rows.forEach(function (tr) {
        tr.classList.toggle("is-selected", tr.getAttribute("data-conv-row") === key);
      });
    }

    rows.forEach(function (tr) {
      tr.addEventListener("click", function (e) {
        if (e.target.closest("a,button,input")) return;
        render(tr.getAttribute("data-conv-row"));
      });
    });

    render(current);
  });
})();
