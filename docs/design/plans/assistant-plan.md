# 智能助手模块实施计划书（本期：边界与预留）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Spec**: [docs/prd/PROJECT_SPEC_V2.md](../../prd/PROJECT_SPEC_V2.md) §11；下文"PRD"均指该文档
> **交付形式**: 纯文档计划书，不含代码实现
>
> **Goal**: 把"智能助手"钉在本期**不做**的边界上，同时把它的启动成本压到最低：数据表建好、权限码占位、后续启动条件明确，RBAC 验收通过后可直接开工。
>
> **Architecture**: 智能助手 = 用户与指定 Agent 的多轮对话入口，Agent 侧编排 Prompt + RAG(knowledge) + 工具(tool)。本期只做"地基"：`conversation` / `conversation_message` 两张表随 `db-design-plan.md` 的迁移入库（空表无引用，仅附带 ORM 模型声明供迁移使用）；权限码 `assistant:chat` 在权限码体系中标注预留并以代码注释占位；服务/路由/前端全部推迟。
>
> **Tech Stack**: 复用后端既有栈（FastAPI + SQLAlchemy async）；对话编排将复用 agent/prompt/knowledge/tool 四模块，不引入新中间件。

## Global Constraints

- 本期**不实现**智能助手功能（PRD 明确的非目标），本计划书的价值在于让"二期开工"不需要重新设计。
- 预留表必须进本期迁移（`db-design-plan.md` T1），但不得有任何服务/路由/前端引用；ORM 模型只允许 `src/modules/assistant/model.py` 声明，并只允许 `alembic/env.py`（供 autogenerate 发现）与 `init_data.py`（供全新库 `create_all` 建表）导入。
- 权限码 `assistant:chat` 不进 §6.6 角色矩阵（二期才分配），不写入 `init_data.py` 种子与迁移（种子本就不入迁移，PRD §8）。
- commit 单行中文摘要；交付走 `/rongchuang-review-commit-push`。

## 模块定位与依赖

- 上游：RBAC 全模块（验收通过是本模块启动前置）、agent/model/knowledge/tool 四模块（对话编排的调用目标）。
- 下游：二期功能实现（另立 PRD 增补 + 新计划书）。
- 与 `db-design-plan.md` 的分工：表结构以 db-design 计划为准，本计划书只定"哪些表、为什么、二期怎么用"。
- 与既有前端页面的关系：现有 `app/src/pages/conversation/*` 与路由 `/conversations`（对话日志）是 V1 既有前端页面，后端对应模块未立项（PRD §10 仅记录 `/dashboard/*` 缺口；非 mock 模式下其 API 调用目前不可用），与 `conversation` 表**无任何读写关系**，本期保持不动；二期助手对话页另注册 `/agents/:id/chat`，不复用 `/conversations`。

## 预留资产清单（本期交付物核对表）

| 资产 | 位置 | 本期动作 | 二期动作 |
|------|------|----------|----------|
| `conversation` 表 + ORM 模型 | 数据库（随 db-design 迁移）+ `src/modules/assistant/model.py` | 建空表：`id, agent_id, user_id, status(inactive/closed), title, created_at, updated_at`；新增 ORM 模型（继承 `BaseModel`，仅迁移声明用） | 服务/路由/前端引用 |
| `conversation_message` 表 + ORM 模型 | 同上 | 建空表：`id, conversation_id, role(user/assistant), content, token_count, cost, created_at`（无 `updated_at`）；ORM 模型继承 `Base`（仅 `id`/`created_at`） | 服务/路由/前端引用 |
| 权限码 `assistant:chat` | `rbac-permission-plan.md` 权限码体系表 | 标注"预留：不入矩阵、不建端点"；执行期在 `src/core/permissions.py` 顶部以常量注释占位（不写入种子/迁移） | 入矩阵 + 端点挂守卫 |
| 前端路由占位 | `App.tsx` | 不注册（避免 404 假象） | 注册 `/agents/:id/chat` 对话页 |
| 启动条件检查清单 | 本计划书「二期启动条件」 | — | 逐条打勾后开工 |

## UI 设计（静态原型层面，本期）

本期**不做**助手对话页原型（避免与"不实现"承诺冲突）。仅约定二期视觉基线：对话页复用 `v2_agents.html` 的 Agent 详情框架，右侧加对话面板（消息气泡 + 流式输出占位 + 停止按钮）；届时由 `ui-prototype-plan.md` 增补条目。

## 数据库设计（本模块范围）

概念模型与物理 ER 已在 `db-design-plan.md` 交付（`Conversation` / `ConversationMessage` 两实体 + 外键关系），此处不重复。补充两条二期会用到、本期定死的设计决策：

1. `conversation.agent_id` 外键指向 Agent **实例**而非版本——二期若要"对话锁定 Agent 版本"，加 `agent_version` 列，本期不加（YAGNI，但命名上 `agent_id` 语义留给二期扩展）。
2. `conversation_message.content` 用 `TEXT`（SQLite/MySQL 双兼容）；`cost` 用 `DECIMAL(10,4) NOT NULL DEFAULT 0.0000` 存金额，与二期费用统计口径对齐（当前前端 `app/src/pages/analytics` 为 V1 既有展示页，后端统计模块未立项；PRD §10 只记录了 `/dashboard/*` 缺口）。
3. `ConversationMessage` 不继承 `BaseModel`：消息写入后不可变，PRD §11 字段表也无 `updated_at`，故仅声明 `id` / `created_at`；`Conversation` 继承 `BaseModel`（含 `created_at`/`updated_at`，与 PRD §11 一致）。
4. 可空/默认值：`conversation.agent_id`/`user_id` NOT NULL（FK）、`status` NOT NULL DEFAULT `'inactive'`、`title` NULL；`conversation_message.conversation_id`/`role`/`content` NOT NULL、`token_count` NOT NULL DEFAULT 0。**注：PRD §11 只列了 `status(inactive/closed)`，未指定默认值，`'inactive'` 为计划自拟，须向所有者确认。**

## 文件结构

| 文件 | 动作 | 职责 |
|------|------|------|
| `src/modules/assistant/model.py` | 新增 | `Conversation`（继承 `BaseModel`）/ `ConversationMessage`（继承 `Base`，仅 `id`/`created_at`）的 ORM 声明（仅供迁移声明与预留建表，无服务/路由引用） |
| `alembic/env.py` | 修改（归 db-design） | 导入 `src.modules.assistant.model`，保证 autogenerate 发现两张预留表 |
| `init_data.py` | 修改（归 db-design） | 导入 `src.modules.assistant.model`，保证全新库 `Base.metadata.create_all` 能建出两张预留表 |
| `alembic/versions/<rev>_rbac_v2.py` | 修改（归 db-design） | 建 `conversation` / `conversation_message` 两张空表（由 db-design T1 承载） |
| `rbac-permission-plan.md` | 文档占位 | 权限码体系表标注 `assistant:chat` 预留（不入角色矩阵）；`src/core/permissions.py` 执行期常量注释占位 |

> 本期不新增任何 `service.py` / `api.py` / 前端页面/路由；`src/main.py` 不注册助手路由。

## Review Focus

1. **预留表字段与 PRD §11 一致**：字段名与枚举（`status`: inactive|closed、`role`: user|assistant）严格照 PRD §11；字段类型/长度/可空性/默认值（`varchar20/200`、`NOT NULL`、`status='inactive'`〔自拟待确认〕、`token_count=0`、`cost=0.0000`）为计划设计（`db-design-plan.md` 已单列来源说明）、一并待所有者确认；`conversation_message` 无 `updated_at` 不得与 PRD 偏差（空表即可写）；两张表 `id` 用 `BigInteger().with_variant(Integer, "sqlite")`（与 `base_model.py` 一致）。
2. **`assistant:chat` 不泄漏进矩阵**：不得写入 `init_data.py` 种子、迁移文件或角色权限绑定，`operator`/`user` 不应拿到一个无端点可用的权限码。
3. **无引用约束**：后端代码检索范围 = `src/`、`alembic/` 与根目录 `init_data.py`（前端 `app/` 不在范围）；其中 `Conversation` / `ConversationMessage` 仅允许命中 `src/modules/assistant/model.py` 的模型声明、`alembic/env.py` 与 `init_data.py` 的导入（以及本计划书）；不存在 service/api/前端引用（前端既有同名 TS 类型如 `app/src/services/types/conversation.ts` 不算）。
4. **模型导入**：`alembic/env.py` 与 `init_data.py` 导入预留模型但 `src/main.py` 不注册其路由，避免启动期引入未完成模块。
5. **二期启动门槛**：未满足「二期启动条件」清单前，禁止提前实现对话编排或注册前端路由。

## 实施任务（本期）

- [ ] **T1 预留表随迁移入库**
  - 由 `db-design-plan.md` T1 承载；本任务只负责核对：全新库（`init_data.py` 的 `create_all`）与存量库（`alembic upgrade head`）后 `conversation`/`conversation_message` 均存在、可插入、仅模型声明无服务/路由引用。
  - 验收：`select` 两表为空；后端代码（检索范围 `src/` + `alembic/` + 根目录 `init_data.py`，前端 `app/` 不在范围）检索 `Conversation`/`ConversationMessage` 仅命中 `src/modules/assistant/model.py`、`alembic/env.py` 与 `init_data.py`（无 service/api 命中；前端同名 TS 类型不算）；`src/main.py` 未导入助手路由。
- [ ] **T2 权限码占位**
  - 核对 `rbac-permission-plan.md` 权限码体系表已含 `assistant:chat` 预留行（标注"预留：不入角色矩阵、不建端点、`src/core/permissions.py` 常量注释占位"）。
  - 验收：占位行存在且矩阵（PRD §6.6）无该码；`init_data.py` 种子与迁移均不含 `assistant:chat`。
- [ ] **T3 提交**（与 PRD/计划书同批走 `/rongchuang-review-commit-push`，commit 消息按项目约定由用户指定）

## 二期启动条件（全部满足才开工）

1. RBAC V2 验收通过（PRD §12 全绿）；
2. 模型模块可真实调用 LLM（provider 连接测试通过，非 demo key）；
3. 知识库模块文档处理链路可用（MinIO 或降级方案定案）；
4. 前端对话页原型评审通过（`ui-prototype-plan.md` 增补条目）。

## 风险与注意

1. 预留表长期无引用是刻意的：执行期若发现 ORM `metadata` 未导入这两张表模型，迁移 autogenerate 会漏建——由 `db-design-plan.md` T1 验收兜底。
2. `assistant:chat` 若提前进角色矩阵，operator 会拿到一个无端点可用的权限码（体验 bug）——占位不入矩阵是本计划书的硬约束。
