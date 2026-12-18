# UI 静态原型实施计划书（RBAC V2 增量）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Spec**: [docs/prd/PROJECT_SPEC_V2.md](../../prd/PROJECT_SPEC_V2.md) §9；交互文案契约另见 `rbac-auth-plan.md`「UI 设计」节；下文"PRD"均指该文档
> **交付形式**: 纯文档计划书，不含代码实现（HTML/CSS/JS 原型在"执行期"产出，本计划书只定义做什么、长什么样、放哪）
>
> **Goal**: 用 HTML+CSS+JavaScript 静态原型补齐 RBAC 的两个 UI 缺口：403 无权限页、权限管理页增强。
>
> **实施结果（2026-12-18）**: 原型已按本计划口径重建于 `docs/design/ui/`（13 页，淡蓝商用科技主题，HTML/CSS/JS 独立文件 + `preview/*.png` 2x 高清截图）：权限管理落在 `system-permissions.html`（权限列表 45 行 + 40 行矩阵），角色/用户拆为 `system-roles.html` / `system-users.html`，403 页为 `forbidden.html`。下文 `docs/ui/v9_system.html` / `v10_forbidden.html` 的增量方案为历史执行记录，不再单独实施；规格与验收口径以下文表格为准。
>
> **Architecture**: 现行原型体系为 `docs/design/ui/`（共享 `css/main.css` + `css/pages.css` 设计系统与 `js/app.js` 交互层，13 页纯静态 mock）：权限矩阵与权限列表在 `system-permissions.html`，角色与用户在 `system-roles.html` / `system-users.html`，403 无权限页在 `forbidden.html`；各页通过侧边栏与页面内链接互链。历史方案 `docs/ui/v1_dashboard.html ~ v9_system.html`（V1 旧原型，含 `v9_system.html` 总览页与 `v10_forbidden.html` 增量）已被取代，仅保留作历史记录。纯静态：mock 数据内嵌 JS，不引入框架、不接网络。
>
> **Tech Stack**: HTML5 + CSS3（淡蓝商用科技设计变量：canvas `#f1f6fc` / navy `#07192e` / brand `#1d6fe8` / cyan `#0d9eb9`，禁用红/粉）+ 原生 JS；无移动端、无微信小程序。

## Global Constraints

- 风格统一采用 `docs/design/ui/css/main.css` / `pages.css` 的淡蓝商用科技设计变量、字号、间距与深海军蓝侧边栏体系（不使用红色、粉红及暖色强调；删除操作使用冷灰蓝）。
- 纯静态：数据 mock 内嵌；交互（勾选、置灰、标签切换、跳转）用原生 JS 完成。
- 前端真实页面（React）不由本模块改动——React 侧改造归 `rbac-permission-plan.md` T5，本模块只产原型作为视觉基准。
- commit 单行中文摘要；交付走 `/rongchuang-review-commit-push`。

## 模块定位与依赖

- 上游：`rbac-permission-plan.md` 的权限码表、角色矩阵（PRD §6.6）与 403 语义（原型里的提示文案与所需码展示）。
- 下游：真实前端开发时的视觉对照物（`app/src/pages/system/Permissions.tsx` 的模块色与分组、403 处理 UI）。

## 设计输入（两页各自规格）

### 1. `docs/design/ui/forbidden.html`（新增）— 403 无权限页

| 区域 | 内容 |
|------|------|
| 布局 | 复用 v1 框架：左侧侧边栏（**静态演示用完整菜单 = 工作台（始终可见） + 全部带权限码菜单项**；无码菜单项如对话日志/数据统计/API密钥/审计/告警/系统配置真实环境不渲染，原型不展示，页内注明"真实运行环境侧边栏已按权限收敛（F-C2），此页仅作视觉基准"）+ 顶部面包屑"系统 / 无权限" |
| 中央占位 | 盾牌/锁图标 + 大标题"无权限访问" + 副文案"你缺少该操作所需的权限，请联系管理员" + **所需权限码**展示区（默认 mock：`agent:delete`） |
| 操作 | "返回工作台"按钮（跳 `v1_dashboard.html`）、"申请权限"按钮（置灰 + tooltip"本期不提供"） |
| 边界 | URL `?perm=xxx` 改变所需码展示（演示用，原生 JS 读 query）：缺省/空值 → 默认 `agent:delete`；值在 PRD §6.1 权限码表内 → 展示该码；格式不符或不在码表 → 回退默认 `agent:delete` 并 `console.warn`（不报错、不空白） |
| mock 三档（演示用） | `agent:delete`（operator 有、user 无）、`model:delete`（operator 有、user 无）、`role:manage`（operator/user 均无） |

### 2. `docs/design/ui/system-permissions.html`（新增）— 权限管理区块增强

**实现方式（2026-12-18 落地）**：系统管理拆为 `system-users.html` / `system-roles.html` / `system-permissions.html` 三页，共用系统管理标签栏。`system-permissions.html` 内为全宽权限管理区块（`#matrix`）：权限列表（45 行）与角色×权限矩阵（40 行）两个标签页；`system-roles.html` 的"配置权限"链接至 `system-permissions.html#matrix`。

| 区域 | 内容 |
|------|------|
| 标签页 | 区块顶部两个 tab："权限列表"（默认）与"角色×权限矩阵"，原生 JS 切换，沿用 v9 现有卡片/表格样式 |
| 权限列表（按模块分组） | 按 9 个模块分组（user / role / permission / agent / model / provider / prompt / knowledge / tool），组头显示模块名 + 该模块权限码数量（user 5、role 3、permission 2、agent 6、model 5、provider 2、prompt 5、knowledge 6、tool 5，合计 39 个操作码）；行内列与现有 `Permissions.tsx` 表格一致：ID / 模块 Badge / 权限编码 / 权限名称 / 描述 / 操作（编辑、删除置灰示意）；列表末尾另设两组：**"存量兼容"组**（5 个模块通配码 `agent:*` `model:*` `prompt:*` `knowledge:*` `tool:*`，标注"通配码，V2 保留兼容"）与**"全局"组**（1 行 `*` / 全部权限，标注"全局通配，admin 持有"）；合计 **45 行**（39 操作码 + 5 通配 + 1 `*`） |
| 模块色表（冷色系，禁用红/粉） | 现有 `Permissions.tsx` 的 `MODULE_COLORS` 仅覆盖 agent/model/prompt/knowledge/tool/conversation/analytics/system，**缺 user/role/permission/provider**；原型与 React 统一采用冷色系色表：user=sky、role=teal、permission=cyan、agent=blue、model=indigo、provider=slate、prompt=sky、knowledge=teal、tool=blue、conversation=slate、analytics=cyan、system=blue、其他=gray（Tailwind 语义 `bg-{color}-100 text-{color}-700`；不使用 rose/pink/red 等红粉色系） |
| 角色×权限矩阵 | 第二个 tab：行=权限（顶部固定 1 行全局 `*` + 按模块分组可折叠的 39 个操作码，组头显示"模块名 + 已勾选数/总数"），列=角色（admin / operator / user）；单元格 checkbox 可勾选（mock，不持久化）。初始勾选状态严格按 PRD §6.6：admin 勾满矩阵全部 40 行（`*` 行 + 39 操作码）且 `disabled` 并带"内置"标记；operator 勾 26 码（9 个 `:list` + agent:create/update/delete/publish/test + model:create/update/delete/test + prompt:create/update/publish + knowledge:create/doc/search + tool:create/test），不勾 `*` 行；user 勾 11 码（9 个 `:list` + knowledge:search + tool:test）。**矩阵行只含 `*` 行 + 39 个操作码**；5 个存量通配码（`agent:*` 等）不在矩阵行内（§6.6 未将其分配给 operator/user，仅 admin 的种子绑定含这 5 行，只在"权限列表"的"存量兼容"组展示） |
| 操作按钮 | 区块内"删除角色"示意按钮在 `is_system=true` 角色（admin/operator/user）上置灰 + tooltip"内置角色不可删除"；右上角"以 operator 身份预览"开关开启后，仅将**本区块内**的写操作按钮（新建/编辑/保存/删除）置灰，**矩阵单元格 checkbox 同步禁用**（operator 的 26 码不含 `role:manage` / `permission:manage`，不能改角色权限），置灰元素 tooltip 标注缺失权限码（如"缺 role:manage"）。**作用域仅限本区块**，不代表 operator 在其他模块全站只读（operator 在其他模块拥有各自写权限） |

## 数据库设计

本模块无数据模型（纯展示层）。矩阵视图的"角色×权限"即 RBAC 三张表 + 两关联表的读侧投影，无新增。

## 文件结构

| 文件 | 动作 | 职责 |
|------|------|------|
| `docs/design/ui/forbidden.html` | 新增 | 403 无权限页静态原型（淡蓝设计体系 + 盾牌占位 + 所需权限码展示 + 返回工作台） |
| `docs/design/ui/system-permissions.html`（及 `system-roles.html`、`system-users.html`） | 新增 | 权限管理：权限列表按 9 模块分组（45 行）+ 角色×权限矩阵（40 行，admin 40 / operator 26 / user 11） |
| `docs/design/ui/css/*`、`js/*`、`preview/*.png` | 新增 | 共享设计系统、交互脚本与每页 2x 高清截图；HTML 不内联 CSS/JS |

> 不改 React 源码（`app/`）；原型仅作为视觉与交互基准。React 侧 `Permissions.tsx` 的模块色补齐归 `rbac-permission-plan.md` T5。

## Review Focus

1. **直接访问 URL**：`forbidden.html?perm=` 缺省、空值、非法值时回退默认 `agent:delete` 且「返回工作台」跳转仍可用，无 JS 异常。
2. **视觉一致性**：13 页共用 `css/main.css` / `pages.css` 设计体系，侧边栏、字号、间距、表格样式一致；PC 布局下不出现错位；全站不使用红色/粉红。
3. **矩阵数据准确**：mock 勾选态与 PRD §6.6 逐项一致——admin 全勾置灰（`*` 行 + 39 操作码 = 40 行）、operator 26 码、user 11 码；不得多勾（如给 operator 勾 `role:manage`、`user:assign`、`role:assign`）或少勾（如漏勾 operator 的 `model:delete`、`agent:delete`、`agent:test`、`model:test`）。
4. **预览开关副作用**：「以 operator 身份预览」只影响新增权限管理区块内的按钮状态，不得改写既有 6 张总览卡片、活跃告警表、最近操作记录。
5. **文案与权限码**：原型中的权限码与 `rbac-permission-plan.md` 权限码表逐字一致，无 `kb`、`:read` 等非规范前缀残留。
6. **既有页面不回归**：`docs/ui/` V1 旧原型保持不动；新原型新增于 `docs/design/ui/`，与旧原型互不依赖。

## 实施任务

- [x] **T1 通读 v1/v9 体系，记录基准**
  - 交付物：列出新设计体系的 CSS 变量清单（色板/圆角/字号/间距）、侧边栏/表格/分页结构，以及权限矩阵、角色、用户页的结构清单，作为 T2/T3 对照基准。
  - 验收：基准与 `docs/design/ui/css/main.css`、`pages.css` 实际内容一致。
- [x] **T2 新增 `forbidden.html`**
  - 按上文"1."规格；`?perm=` 参数解析与回退规则；mock 所需码三档（`agent:delete` / `model:delete` / `role:manage`）。
  - 验收：浏览器打开无 JS 报错；侧边栏、CSS 变量与全站一致；非法 `?perm=` 回退默认；侧栏按 F-C2 隐藏无码演示菜单并注明。
- [x] **T3 权限管理页面（`system-permissions.html`）**
  - 按上文"2."规格：权限管理区块（`#matrix`）；两个标签页；权限列表 9 模块分组（39 操作码 + 存量通配 5 + 全局 `*` 1 行 = 45 行）；角色×权限矩阵按 PRD §6.6 初始化（admin `*` 行 + 39 操作码全勾置灰、operator 26、user 11）。
  - 验收：矩阵行 40、勾选 40/26/11；preview 开关开启后本区块写按钮与矩阵 checkbox 置灰/禁用（tooltip 标注缺失码），关闭后恢复；顶栏切换到 operator/user 视角时矩阵同样只读。
- [x] **T4 一致性自查 + 提交**
  - 自查 13 页与设计体系的视觉一致性（无红/粉、HTML 不内联 CSS/JS、每页 2x PNG），逐项核对矩阵勾选数与权限码表；走 `/rongchuang-review-commit-push`，commit 消息按项目约定由用户指定。

## 风险与注意

1. 系统管理原型拆为 `system-users.html` / `system-roles.html` / `system-permissions.html` 三页并共用标签栏；矩阵只在 `system-permissions.html` 维护，其他页通过链接跳转，避免多页复制勾选态导致漂移。
2. 原型里的权限码必须与 `rbac-permission-plan.md` 权限码表逐字一致（执行期对照），文案错误比样式错误危害大。
3. "以 operator 身份预览"是 mock 开关，不要做成真实登录切换；其作用域仅限新增区块。
4. 现有 `Permissions.tsx` 的 `MODULE_COLORS` 缺 `user/role/permission/provider` 4 个模块色，原型按本文色表补齐，React 侧由 `rbac-permission-plan.md` T5 同步，避免两处色值不一致。
