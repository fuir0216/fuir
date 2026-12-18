/* Prompt 管理：切换 Prompt 并刷新右侧预览 */
(function () {
  "use strict";

  var PROMPTS = {
    refund: {
      title: "客服话术-退款场景",
      badge: "v4 · 已发布",
      badgeClass: "badge b-ok",
      versionTag: "v4",
      sub: "售后服务 · 更新于 12-18 09:12 · 被 2 个 Agent 引用",
      editor:
        '<span class="tok-comment"># 角色</span>\n' +
        '你是辰光科技的售后客服专员，语气专业、克制、有同理心。\n\n' +
        '<span class="tok-comment"># 任务</span>\n' +
        '根据订单信息（<span class="tok-var">{{order_id}}</span>）与退款政策（<span class="tok-var">{{policy}}</span>），\n' +
        '判断是否符合退款条件，并生成给用户 <span class="tok-var">{{user_name}}</span> 的回复。\n\n' +
        '<span class="tok-comment"># 约束</span>\n' +
        '- 不做超出退款政策的承诺\n' +
        '- 涉及金额必须引用订单实付金额\n' +
        '- 无法判断时转人工，不编造处理结果',
      vars: [
        { name: "order_id", sample: "ORD-20261218-0842", type: "String · 必填" },
        { name: "policy", sample: "7 天无理由 / 已发货商品", type: "Enum · 必填" },
        { name: "user_name", sample: "陈女士", type: "String · 必填" }
      ],
      versions: [
        { tag: "v4", title: "当前发布版本", meta: "2026-12-18 09:12 · admin", desc: "优化退款金额边界与转人工条件" },
        { tag: "v3", title: "线上历史版本", meta: "2026-12-12 15:30 · operator", desc: "增加政策引用与金额校验约束" },
        { tag: "v2", title: "线上历史版本", meta: "2026-12-05 10:08 · operator", desc: "补充多轮澄清与礼貌收尾话术" }
      ]
    },
    contract: {
      title: "合同条款抽取",
      badge: "v2 · 已发布",
      badgeClass: "badge b-ok",
      versionTag: "v2",
      sub: "法务审查 · 更新于 12-17 16:40 · 被 1 个 Agent 引用",
      editor:
        '<span class="tok-comment"># 任务</span>\n' +
        '从合同文本片段中抽取指定条款，并输出结构化 JSON。\n\n' +
        '<span class="tok-comment"># 输入</span>\n' +
        '合同类型：<span class="tok-var">{{contract_type}}</span>\n' +
        '条款范围：<span class="tok-var">{{clause_scope}}</span>\n' +
        '审查立场：<span class="tok-var">{{party}}</span> · 风险阈值：<span class="tok-var">{{risk_level}}</span>\n\n' +
        '<span class="tok-comment"># 输出约束</span>\n' +
        '- 每条风险必须给出原文摘录与条款编号\n' +
        '- 缺失字段填 null，不推测未出现的内容',
      vars: [
        { name: "contract_type", sample: "采购合同", type: "String · 必填" },
        { name: "clause_scope", sample: "违约责任 / 验收 / 付款", type: "String[] · 必填" },
        { name: "party", sample: "甲方（采购方）", type: "Enum · 必填" },
        { name: "risk_level", sample: "medium", type: "Enum · 默认 medium" }
      ],
      versions: [
        { tag: "v2", title: "当前发布版本", meta: "2026-12-17 16:40 · admin", desc: "输出结构改为 JSON Schema，减少自由文本" },
        { tag: "v1", title: "线上历史版本", meta: "2026-12-09 11:22 · admin", desc: "首版条款抽取模板" }
      ]
    },
    sql: {
      title: "数据分析 SQL 生成",
      badge: "v6 · 已发布",
      badgeClass: "badge b-ok",
      versionTag: "v6",
      sub: "数据洞察 · 更新于 12-16 14:20 · 被 1 个 Agent 引用",
      editor:
        '<span class="tok-comment"># 角色</span>\n' +
        '你是熟悉电商经营分析的数据分析师，只生成只读 SELECT 语句。\n\n' +
        '<span class="tok-comment"># 上下文</span>\n' +
        '指标口径：<span class="tok-var">{{metric_definition}}</span>\n' +
        '分析周期：<span class="tok-var">{{time_range}}</span>\n\n' +
        '<span class="tok-comment"># 约束</span>\n' +
        '- 禁止 INSERT / UPDATE / DELETE / DDL\n' +
        '- 明细查询必须带 LIMIT 500\n' +
        '- 先说明口径，再给出 SQL 与结果解读',
      vars: [
        { name: "metric_definition", sample: "净销售额 = 实付金额 - 退款金额", type: "String · 必填" },
        { name: "time_range", sample: "2026-11-01 ~ 2026-11-30", type: "String · 必填" }
      ],
      versions: [
        { tag: "v6", title: "当前发布版本", meta: "2026-12-16 14:20 · operator", desc: "增加只读限制与 LIMIT 500 约束" },
        { tag: "v5", title: "线上历史版本", meta: "2026-12-08 09:45 · operator", desc: "优化指标口径解释" }
      ]
    },
    xhs: {
      title: "营销文案-小红书",
      badge: "v3 · 已发布",
      badgeClass: "badge b-ok",
      versionTag: "v3",
      sub: "内容创作 · 更新于 12-15 11:05 · 被 1 个 Agent 引用",
      editor:
        '<span class="tok-comment"># 任务</span>\n' +
        '为产品 <span class="tok-var">{{product}}</span> 创作小红书风格文案。\n\n' +
        '<span class="tok-comment"># 输入</span>\n' +
        '核心卖点：<span class="tok-var">{{selling_points}}</span>\n' +
        '目标人群：<span class="tok-var">{{audience}}</span>\n' +
        '语气风格：<span class="tok-var">{{tone}}</span>\n\n' +
        '<span class="tok-comment"># 约束</span>\n' +
        '- 输出 3 个标题与 1 段正文，正文 180 字以内\n' +
        '- 不使用绝对化用语与医疗功效承诺\n' +
        '- 结尾附 5 个话题标签',
      vars: [
        { name: "product", sample: "轻氧办公桌面净化器", type: "String · 必填" },
        { name: "selling_points", sample: "静音 / 小巧 / 可充电", type: "String[] · 必填" },
        { name: "audience", sample: "22-30 岁办公室人群", type: "String · 必填" },
        { name: "tone", sample: "真实分享 · 轻松", type: "Enum · 默认 real" }
      ],
      versions: [
        { tag: "v3", title: "当前发布版本", meta: "2026-12-15 11:05 · operator", desc: "新增绝对化用语与功效承诺限制" },
        { tag: "v2", title: "线上历史版本", meta: "2026-12-06 13:18 · operator", desc: "调整为三标题 + 正文 + 标签结构" }
      ]
    },
    ticket: {
      title: "工单分类路由",
      badge: "v1 · 草稿",
      badgeClass: "badge b-neutral",
      versionTag: "v1",
      sub: "客服调度 · 更新于 12-18 08:30 · 暂未被 Agent 引用",
      editor:
        '<span class="tok-comment"># 草稿 · 待补充</span>\n' +
        '阅读工单内容 <span class="tok-var">{{ticket_content}}</span>，判断业务分类、SLA 等级与建议处理组。\n\n' +
        '<span class="tok-comment"># 待确认</span>\n' +
        '- 分类枚举尚未与客服系统字典对齐\n' +
        '- P1 / P2 的判定边界需要在联调后补充',
      vars: [
        { name: "ticket_content", sample: "用户反馈退款未到账，订单 ORD-…", type: "String · 必填" }
      ],
      versions: [
        { tag: "v1", title: "草稿版本", meta: "2026-12-18 08:30 · operator", desc: "首版草稿，等待补充分类枚举与 SLA 边界" }
      ]
    },
    rag: {
      title: "知识库问答 RAG",
      badge: "v5 · 已发布",
      badgeClass: "badge b-ok",
      versionTag: "v5",
      sub: "通用问答 · 更新于 12-14 09:35 · 被 3 个 Agent 引用",
      editor:
        '<span class="tok-comment"># 角色</span>\n' +
        '你是企业知识库问答助手，只依据检索到的资料回答。\n\n' +
        '<span class="tok-comment"># 输入</span>\n' +
        '用户问题：<span class="tok-var">{{question}}</span>\n' +
        '检索片段：<span class="tok-var">{{context}}</span>\n\n' +
        '<span class="tok-comment"># 约束</span>\n' +
        '- 每个结论标注来源文档与段落\n' +
        '- 检索片段不足以回答时，明确说明并给出转人工入口\n' +
        '- 回答控制在 300 字以内',
      vars: [
        { name: "question", sample: "如何升级到企业版？", type: "String · 必填" },
        { name: "context", sample: "Top 3 检索片段（含来源）", type: "String · 必填" }
      ],
      versions: [
        { tag: "v5", title: "当前发布版本", meta: "2026-12-14 09:35 · admin", desc: "强化来源标注与无法回答时的兜底" },
        { tag: "v4", title: "线上历史版本", meta: "2026-12-03 17:10 · operator", desc: "限制回答长度并精简引用格式" }
      ]
    }
  };

  document.addEventListener("DOMContentLoaded", function () {
    var rows = document.querySelectorAll("[data-prompt-row]");
    var titleEl = document.getElementById("pv-title");
    if (!rows.length || !titleEl) return;

    function esc(s) {
      return String(s).replace(/[&<>"]/g, function (c) {
        return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c];
      });
    }

    function render(key) {
      var d = PROMPTS[key];
      if (!d) return;
      titleEl.textContent = d.title;
      var badge = document.getElementById("pv-badge");
      if (badge) { badge.textContent = d.badge; badge.className = d.badgeClass; }
      var tag = document.getElementById("pv-version-tag");
      if (tag) tag.textContent = d.versionTag;
      var sub = document.getElementById("pv-sub");
      if (sub) sub.textContent = d.sub;
      var editor = document.getElementById("pv-editor");
      if (editor) editor.innerHTML = d.editor;
      var varCount = document.getElementById("pv-var-count");
      if (varCount) varCount.textContent = String(d.vars.length);
      var vars = document.getElementById("pv-vars");
      if (vars) {
        vars.innerHTML = d.vars.map(function (v) {
          return '<div class="var-row"><span class="var-name">{{' + esc(v.name) + '}}</span><span class="var-sample">' +
            esc(v.sample) + '</span><span class="var-type">' + esc(v.type) + "</span></div>";
        }).join("");
      }
      var versions = document.getElementById("pv-versions");
      if (versions) {
        versions.innerHTML = d.versions.map(function (v) {
          return '<div class="version-row"><span class="version-tag">' + esc(v.tag) + '</span><div class="version-body"><b>' +
            esc(v.title) + "</b><span>" + esc(v.meta) + "</span><p>" + esc(v.desc) + "</p></div></div>";
        }).join("");
      }
      rows.forEach(function (row) {
        row.classList.toggle("is-selected", row.getAttribute("data-prompt-row") === key);
      });
    }

    rows.forEach(function (row) {
      row.addEventListener("click", function () { render(row.getAttribute("data-prompt-row")); });
    });

    render("refund");
  });
})();
