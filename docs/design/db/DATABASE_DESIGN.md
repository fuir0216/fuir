# 辰光 Agent 平台 · 数据库设计报告

> **版本**：v1.0（2026-12-18）
> **依据**：`docs/prd/PROJECT_SPEC_V3.md`、`docs/design/plans/db-design-plan.md`、`rbac-auth-plan.md`、`rbac-permission-plan.md`、`assistant-plan.md`、`ui-prototype-plan.md` 与现有后端 ORM（`src/modules/*/model.py`）
> **范围**：关系型数据库（MySQL 8.0+ 目标态 / SQLite 3 开发期）+ NoSQL 缓存（Redis 7；开发期 fakeredis）的概念模型、物理模型、建表脚本、初始化数据脚本与运维设计
> **交付物**（均位于 `docs/design/db/`）

| 文件 | 说明 |
|------|------|
| `script.sql` | MySQL 8.0+ 建表脚本（17 张表、163 个字段、14 个外键、26 个唯一键/索引） |
| `script_sqlite.sql` | SQLite 3 开发期等价建表脚本（与 MySQL 版结构一一对应） |
| `init_data.sql` | 双库兼容初始化数据脚本（RBAC 种子 45 权限 / 3 角色 / 82 绑定 / 管理员 + 业务演示数据） |
| `er_conceptual.mmd` / `er_conceptual.png` | 概念数据模型（类图，Mermaid 源码 + 2x 高清 PNG，4196×3888） |
| `er_physical.mmd` / `er_physical.png` | 物理数据模型（ER Diagram，Mermaid 源码 + 2x 高清 PNG，7878×6258） |
| `DATABASE_DESIGN.md` | 本报告 |

> **现状基线 vs V2 目标态（重要）**：本设计按 `PROJECT_SPEC_V3.md` 的 V2 目标态输出（含 `users.failed_attempts` / `locked_until`、`roles.is_system`、`conversation` / `conversation_message` 两张预留表、45 权限 / 3 角色 / 82 绑定种子）。截至本报告生成时，仓库代码仍处于 V1 基线：ORM 尚未包含上述新列与新表（无 `src/modules/assistant/model.py`）、`init_data.py` 仍为计数短路（12 权限 / 2 角色）、`JWT_SECRET` 仍硬编码于 `jwt_utils.py`、`model_providers.api_key` 为明文占位、`init_data.py` 幂等 ensure 属 `db-design-plan.md` T2 目标态。脚本与报告中的“目标态/目标要求”需按 `db-design-plan.md` T1/T2 落地代码后生效。

---

## 1. 概述

辰光 Agent 平台是一个前后端分离的 AI Agent 运营管理平台，包含用户与 RBAC 权限、模型与供应商、Agent 与版本、Prompt 与版本、知识库（文档/分段）、工具、对话日志与数据统计等业务域。V2（RBAC V2）在此基础上新增：登录失败锁定字段、内置角色标记、操作级权限码种子（45 行）与 3 个内置角色，以及智能助手二期预留的两张对话表。

数据库设计遵循三条原则：

1. **结构现状对齐**：表、字段、长度、默认值、外键删除策略以现有 SQLAlchemy 2.0 ORM 声明与计划书为准；仅补充数据库层的显式索引、`DEFAULT` 约束与注释，不改变业务语义。
2. **SQLite 开发、MySQL 上线双兼容**：开发期使用 SQLite（`sqlite+aiosqlite:///./chenguang.db`）与 fakeredis；上线切换 MySQL 8 + 真实 Redis。两套建表脚本字段、主键、外键、索引一一对应，仅方言不同。
3. **数据与结构分离**：`script*.sql` 只做 DDL；`init_data.sql` 只做种子与演示数据；Alembic 负责版本演进，权限种子由 `init_data.py`（应用内幂等 ensure，属 T2 目标态）或 `init_data.sql`（空库一次性初始化）承载。

### 1.1 数据库总体架构

```text
┌──────────────────────────┐      ┌─────────────────────────────┐      ┌──────────────────────┐
│  FastAPI + SQLAlchemy 2  │─────▶│ 关系型数据库（唯一权威存储） │      │ 对象存储 MinIO        │
│  async（asyncmy/aiosqlite）│      │ 开发: SQLite(chenguang.db)   │      │ 文档原始文件          │
│                          │      │ 上线: MySQL 8.0+ (chenguang) │      └──────────────────────┘
│                          │─────▶│ NoSQL: Redis / fakeredis     │
│                          │      │ captcha / jwt:deny / 缓存    │
└──────────────────────────┘      └─────────────────────────────┘
```

| 存储 | 选型 | 开发期 | 生产/预发 | 承载数据 |
|------|------|--------|-----------|----------|
| 关系型 | MySQL 8.0+（InnoDB，utf8mb4） | SQLite 3（aiosqlite，单文件） | MySQL 8.4（`docker/docker-compose.yaml` 镜像 `mysql:8.4`，库名 `chenguang`） | 17 张业务/关联表：账号、RBAC、模型、Agent、Prompt、知识库、工具、预留会话 |
| NoSQL | Redis 7+ | fakeredis（内存，接口与 Redis 一致） | `redis:latest`（`--requirepass`、`--appendonly yes`） | 验证码、JWT 登出黑名单，以及规划中的权限/热点缓存 |
| 对象存储 | MinIO | 本地路径/可选 MinIO | MinIO | 知识库文档原件（`documents.minio_path` 记录路径，不入库） |

> 关系型数据库是账户、权限、业务实体与计费统计的**唯一权威存储**；Redis 中仅存放可过期、可丢失的短生命周期数据（验证码 5 分钟、登出黑名单到 token 过期）。登录锁定状态（`users.failed_attempts` / `users.locked_until`）只存数据库，不另设 Redis 计数键，避免双轨不一致（见 `rbac-auth-plan.md` 风险 1）。

---

## 2. 设计规范

### 2.1 命名与结构规范

| 项 | 规范 |
|----|------|
| 表名 | 小写单数蛇形（`users`、`roles`、`agent_versions`、`conversation_message`）；业务实体单数、关联表 `A_B`；与 ORM `__tablename__` 一致 |
| 字段名 | 小写蛇形；主键统一 `id`；外键 `<实体>_id`；时间统一 `created_at` / `updated_at`；布尔 `is_*` |
| 主键 | 单表 `id BIGINT AUTO_INCREMENT`（SQLite 为 `INTEGER PRIMARY KEY AUTOINCREMENT`）；关联表使用复合主键（天然去重） |
| 约束命名 | 主键 `PRIMARY KEY`；唯一 `uk_<表>_<列>`；普通索引 `idx_<表>_<语义>`（如 `idx_documents_kb_status`）；外键 `fk_<表>_<引用>` |
| 字符集 | MySQL：`utf8mb4` + `utf8mb4_unicode_ci`（emoji、多语言、中文排序兼容） |
| 时间字段 | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP`，统一按 **UTC** 存取（脚本不修改会话时区，与 SQLite `CURRENT_TIMESTAMP` 及应用层 UTC naive 口径一致）；`updated_at` 由 ORM `onupdate=func.now()` 在应用层维护，DDL 不写 `ON UPDATE CURRENT_TIMESTAMP`（保持 SQLite 等价） |
| 审计/公共列 | 除 `user_roles`、`role_permissions`（纯关联）与 `conversation_message`（消息不可变、PRD §11 无 `updated_at`）外，每表均继承 `BaseModel` 的 `id / created_at / updated_at` |
| 枚举值 | 使用 `VARCHAR` 存业务枚举（不建 MySQL `ENUM`，便于扩展与 SQLite 兼容），合法取值在字段说明中列明；应用层 Pydantic 校验 |
| 半结构化数据 | `config / tags / variables / function_definition` 等使用 `JSON`（MySQL 原生 JSON；SQLite 存 TEXT，由 SQLAlchemy 序列化） |
| 密码与密钥 | 密码只存 bcrypt 哈希（60 字符，`VARCHAR(255)`）；`model_providers.api_key` 由应用层加密后写入，禁止明文落库（演示数据中的 `sk-demo-*` 为占位） |
| 删除语义 | 不设 `deleted_at` 软删除；对业务主数据使用物理删除 + 外键策略（关联表 CASCADE、Agent 的 `model_id` SET NULL、预留会话 RESTRICT） |

### 2.2 外键与删除策略

| 关系 | 外键 | ON DELETE | 说明 |
|------|------|-----------|------|
| `user_roles.user_id → users.id` | `fk_user_roles_user` | CASCADE | 删除用户同时清理角色绑定 |
| `user_roles.role_id → roles.id` | `fk_user_roles_role` | CASCADE | 删除角色同时清理用户绑定 |
| `role_permissions.role_id → roles.id` | `fk_role_permissions_role` | CASCADE | 删除角色同时清理权限绑定 |
| `role_permissions.permission_id → permissions.id` | `fk_role_permissions_permission` | CASCADE | 删除权限同时清理绑定 |
| `models.provider_id → model_providers.id` | `fk_models_provider` | CASCADE | 供应商删除其下模型一并删除 |
| `agents.model_id → models.id` | `fk_agents_model` | SET NULL | 模型被删除时 Agent 保留、`model_id` 置空 |
| `agent_versions.agent_id → agents.id` | `fk_agent_versions_agent` | CASCADE | 版本随 Agent 删除 |
| `prompt_versions.prompt_id → prompts.id` | `fk_prompt_versions_prompt` | CASCADE | 版本随 Prompt 删除 |
| `documents.knowledge_base_id → knowledge_bases.id` | `fk_documents_kb` | CASCADE | 文档随知识库删除 |
| `segments.knowledge_base_id → knowledge_bases.id` | `fk_segments_kb` | CASCADE | 分段随知识库删除 |
| `segments.document_id → documents.id` | `fk_segments_document` | CASCADE | 分段随文档删除 |
| `conversation.agent_id → agents.id` | `fk_conversation_agent` | RESTRICT | 预留表，不级联；删除行为由二期业务决定 |
| `conversation.user_id → users.id` | `fk_conversation_user` | RESTRICT | 同上 |
| `conversation_message.conversation_id → conversation.id` | `fk_conversation_message_conv` | RESTRICT | 同上 |

> 弱关联（**无外键**）：`agents.created_by`、`prompts.created_by`、`tools.created_by`、`knowledge_bases.created_by`、`agent_versions.published_by`、`prompt_versions.published_by`、`documents.uploaded_by` 均为 `VARCHAR(100)` 存用户名，不建 FK（与现有 ORM 一致，避免用户改名/删除级联影响历史记录）。`agents.created_by` 当前调用链未传 `current_user`，写入值可为 NULL，属 V1 既有现象。

### 2.3 索引策略

- 所有外键列均有索引（避免 InnoDB 外键隐式索引不可控，同时加速关联查询）；复合索引的列顺序遵循「等值 > 范围 > 排序」。
- 业务高频过滤列加索引：`models.status`、`agents.status`、`prompts.status/category`、`knowledge_bases.status`、`documents(knowledge_base_id, status)`、`tools.status`、`conversation.status`。
- 版本表加 `(parent_id, is_current)` 复合索引，支撑「取当前版本」查询。
- 会话消息加 `(conversation_id, created_at)` 复合索引，支撑按会话时间正序分页（二期）。
- 唯一约束：用户名、邮箱、角色编码、权限码、模型标识符、工具名称，均在数据库层兜底防重。

---

## 3. 概念数据模型

概念模型以 15 个核心业务实体 + 2 张 M:N 关联表描述 V3 目标态（含 V2 预留会话实体），按业务域划分：

| 业务域 | 实体 | 关联表 | 核心关系 |
|--------|------|--------|----------|
| 身份与权限（RBAC V2） | `User`、`Role`、`Permission` | `user_roles`、`role_permissions` | User M:N Role M:N Permission；User 具 `is_superuser` 直通、`failed_attempts`/`locked_until` 锁定状态；Role 具 `is_system` 内置禁删 |
| 模型供给 | `ModelProvider`、`LLMModel` | — | 一个供应商提供多个模型（1:N，CASCADE） |
| Agent 编排 | `Agent`、`AgentVersion`；预留 `Conversation`、`ConversationMessage` | — | Agent 1:N AgentVersion（版本快照）；Agent 被多个 Conversation 引用；Conversation 1:N ConversationMessage（预留，仅建表） |
| Prompt 资产 | `Prompt`、`PromptVersion` | — | Prompt 1:N PromptVersion（内容快照） |
| 知识库 | `KnowledgeBase`、`Document`、`Segment` | — | 知识库 1:N 文档；文档 1:N 分段；分段同时记录 `knowledge_base_id` 冗余归属 |
| 工具 | `Tool` | — | V1 独立实体；二期 Agent 工具编排拟通过扩展关联表/配置引用，当前无外键 |

**图 3-1 概念数据模型（类图）**：`er_conceptual.png`（源码 `er_conceptual.mmd`，Mermaid `classDiagram`）

![辰光 Agent 平台概念数据模型](er_conceptual.png)

> 读图说明：
> - 实线箭头为概念关联，基数标注在两端；`User → Agent` 标为「创建（弱关联，无 FK）」；`Agent ..> Tool` 为虚线依赖（规划中，无 FK）。
> - 黄色便签标出 V2 变更（User 锁定字段）与 Tool 独立实体现状。
> - `user_roles` / `role_permissions` 在类图中表现为 M:N 关联，在物理模型中落地为复合主键关联表。
> - `Conversation` / `ConversationMessage` 为二期预留实体，仅建表，当前无服务/路由引用。

### 3.1 核心业务规则（实体约束）

1. **内置角色禁删**：`roles.is_system = 1` 的 admin / operator / user 不可删除，后端在 `role:manage` 放行后校验并返回业务码 `10006`；数据库层以 `is_system` 标记，不建触发器。
2. **超级管理员直通**：`users.is_superuser = 1` 跳过权限判定，等价持有 `*`；`permissions.code = '*'` 行仅 admin 角色绑定（种子）。
3. **权限码形态**：`<资源>:<操作>`（39 个操作级码）+ `<资源>:*`（5 个 V1 存量通配）+ `*`（全局通配）= 45 行；权限匹配在应用层按「全等 + 前缀通配」展开，数据库只存编码与描述。
4. **登录锁定**：`failed_attempts` 与 `locked_until` 是锁定状态的唯一权威；达到阈值写入 `locked_until`，成功登录清零，禁用用户由 `is_active = 0` 拦截。
5. **版本快照**：Agent / Prompt 的当前版本号存主表 `version`，历史版本存 `*_versions` 并以 `is_current = 1` 标识当前；同一父实体的当前版本在业务事务内保证唯一（数据库不加部分唯一索引，兼容 SQLite）。
6. **会话消息不可变**：`conversation_message` 仅有 `created_at`，无 `updated_at`（不继承 `BaseModel`）。

---

## 4. 物理数据模型

### 4.1 表清单

| 表名 | 中文 | 来源 | 字段数 | 主键 | 外键数 | 唯一/索引 |
|------|------|------|--------|------|--------|-----------|
| `users` | 用户表 | V1（V2 加列） | 11 | `id` | 0 | 2 |
| `roles` | 角色表 | V1（V2 加列） | 7 | `id` | 0 | 1 |
| `permissions` | 权限表 | V1 | 6 | `id` | 0 | 1 |
| `user_roles` | 用户-角色关联表 | V1 | 2 | `user_id`, `role_id` | 2 | 1 |
| `role_permissions` | 角色-权限关联表 | V1 | 2 | `role_id`, `permission_id` | 2 | 1 |
| `model_providers` | 模型供应商表 | V1 | 9 | `id` | 0 | 1 |
| `models` | 大语言模型表 | V1 | 14 | `id` | 1 | 3 |
| `agents` | Agent 表 | V1 | 13 | `id` | 1 | 2 |
| `agent_versions` | Agent 版本表 | V1 | 10 | `id` | 1 | 1 |
| `prompts` | Prompt 模板表 | V1 | 12 | `id` | 0 | 2 |
| `prompt_versions` | Prompt 版本表 | V1 | 10 | `id` | 1 | 1 |
| `knowledge_bases` | 知识库表 | V1 | 16 | `id` | 0 | 1 |
| `documents` | 知识库文档表 | V1 | 14 | `id` | 1 | 1 |
| `segments` | 文档分段表 | V1 | 10 | `id` | 2 | 2 |
| `tools` | 工具表 | V1 | 13 | `id` | 0 | 2 |
| `conversation` | 对话会话表（V2 预留，仅建表） | V2 预留 | 7 | `id` | 2 | 3 |
| `conversation_message` | 对话消息表（V2 预留，仅建表，无 updated_at） | V2 预留 | 7 | `id` | 1 | 1 |

> 17 张表 = 15 张现有表（9 个 ORM 模块声明）+ 2 张 V2 预留表（`conversation`、`conversation_message`）。`alembic_version` 由 Alembic 自动维护，不计入业务表。

### 4.2 物理 ER 图

**图 4-1 物理数据模型（ER Diagram）**：`er_physical.png`（源码 `er_physical.mmd`，Mermaid `erDiagram`；2x 高清、居中渲染，7878×6258）

![辰光 Agent 平台物理数据模型](er_physical.png)

> 图例：`PK` 主键、`FK` 外键、`UK` 唯一键；字段注释标注默认值、可空性与 V2 新增；实线为标识关系，虚线 `USERS ||..o{ AGENTS` 为无外键的弱关联。

### 4.3 V2 变更摘要

| 对象 | 变更 | 来源 |
|------|------|------|
| `users` | 新增 `failed_attempts INT NOT NULL DEFAULT 0`、`locked_until DATETIME NULL` | F-A2 登录失败锁定 |
| `roles` | 新增 `is_system TINYINT(1) NOT NULL DEFAULT 0` | 内置角色禁删（10006） |
| `permissions`（数据） | 种子 45 行：39 操作级 + 5 存量通配 + 1 全局 `*`（V1 存量 12 行 → V2 新增 33 行） | PRD §4.1 / §6.1 |
| `roles`（数据） | 3 个内置角色 admin / operator / user，均 `is_system = 1` | PRD §4.6 / §6.6 |
| `role_permissions`（数据） | 82 条绑定：admin 45、operator 26、user 11 | PRD §4.6 |
| `conversation` | 新建（预留）：`id, agent_id, user_id, status, title, created_at, updated_at` | PRD §十一 |
| `conversation_message` | 新建（预留）：`id, conversation_id, role, content, token_count, cost, created_at`（无 `updated_at`） | PRD §十一 |

---

## 5. 数据字典

> 以下按表列出全部字段。MySQL 类型为目标类型；SQLite 类型映射见 §9.1（`BIGINT→INTEGER`、`TINYINT(1)→INTEGER`、`JSON→TEXT`、`DECIMAL→NUMERIC`、`FLOAT→REAL`）。「空」列「是」表示允许 NULL。「默认」为数据库层默认值，`-` 表示无默认值（应用必填）。时间列的 `CURRENT_TIMESTAMP` 在 MySQL/SQLite 均由数据库在插入时填充。

### 5.1 `users` · 用户表

- **主键**：`id`
- **外键**：无
- **唯一键**：`uk_users_username` (`username`)、`uk_users_email` (`email`)
- **普通索引**：无

| 字段 | MySQL 类型 | 可空 | 默认值 | 键 / 引用 | 说明 |
|------|-----------|------|--------|-----------|------|
| `id` | `BIGINT` | 否 | 自增 | PK | 主键，自增 |
| `username` | `VARCHAR(50)` | 否 | - | UK | 用户名（唯一） |
| `email` | `VARCHAR(100)` | 否 | - | UK | 邮箱（唯一） |
| `hashed_password` | `VARCHAR(255)` | 否 | - | — | 密码哈希（bcrypt） |
| `is_active` | `TINYINT(1)` | 否 | `1` | — | 是否启用：1 启用 / 0 禁用 |
| `is_superuser` | `TINYINT(1)` | 否 | `0` | — | 是否超级管理员（直通全部权限） |
| `last_login` | `DATETIME` | 是 | - | — | 最后登录时间 |
| `failed_attempts` | `INT` | 否 | `0` | — | 连续登录失败次数（V2） |
| `locked_until` | `DATETIME` | 是 | - | — | 账户锁定截止时间，NULL 表示未锁定（V2） |
| `created_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 创建时间 |
| `updated_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 更新时间（应用层维护） |

### 5.2 `roles` · 角色表

- **主键**：`id`
- **外键**：无
- **唯一键**：`uk_roles_code` (`code`)
- **普通索引**：无

| 字段 | MySQL 类型 | 可空 | 默认值 | 键 / 引用 | 说明 |
|------|-----------|------|--------|-----------|------|
| `id` | `BIGINT` | 否 | 自增 | PK | 主键，自增 |
| `code` | `VARCHAR(100)` | 否 | - | UK | 角色编码：admin / operator / user |
| `name` | `VARCHAR(100)` | 否 | - | — | 角色名称 |
| `description` | `VARCHAR(200)` | 是 | - | — | 角色描述 |
| `is_system` | `TINYINT(1)` | 否 | `0` | — | 是否内置角色：1 禁止删除（V2） |
| `created_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 创建时间 |
| `updated_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 更新时间（应用层维护） |

### 5.3 `permissions` · 权限表

- **主键**：`id`
- **外键**：无
- **唯一键**：`uk_permissions_code` (`code`)
- **普通索引**：无

| 字段 | MySQL 类型 | 可空 | 默认值 | 键 / 引用 | 说明 |
|------|-----------|------|--------|-----------|------|
| `id` | `BIGINT` | 否 | 自增 | PK | 主键，自增 |
| `code` | `VARCHAR(100)` | 否 | - | UK | 权限码：<资源>:<操作> / <资源>:* / * |
| `name` | `VARCHAR(100)` | 否 | - | — | 权限名称 |
| `description` | `VARCHAR(200)` | 是 | - | — | 权限描述 |
| `created_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 创建时间 |
| `updated_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 更新时间（应用层维护） |

### 5.4 `user_roles` · 用户-角色关联表

- **主键**：`user_id`, `role_id`
- **外键**：`user_id` → `users.id`（ON DELETE CASCADE）、`role_id` → `roles.id`（ON DELETE CASCADE）
- **唯一键**：无
- **普通索引**：`idx_user_roles_role_id` (`role_id`)

| 字段 | MySQL 类型 | 可空 | 默认值 | 键 / 引用 | 说明 |
|------|-----------|------|--------|-----------|------|
| `user_id` | `BIGINT` | 否 | - | PK / FK → `users.id` | 用户 ID |
| `role_id` | `BIGINT` | 否 | - | PK / FK → `roles.id` | 角色 ID |

### 5.5 `role_permissions` · 角色-权限关联表

- **主键**：`role_id`, `permission_id`
- **外键**：`role_id` → `roles.id`（ON DELETE CASCADE）、`permission_id` → `permissions.id`（ON DELETE CASCADE）
- **唯一键**：无
- **普通索引**：`idx_role_permissions_permission_id` (`permission_id`)

| 字段 | MySQL 类型 | 可空 | 默认值 | 键 / 引用 | 说明 |
|------|-----------|------|--------|-----------|------|
| `role_id` | `BIGINT` | 否 | - | PK / FK → `roles.id` | 角色 ID |
| `permission_id` | `BIGINT` | 否 | - | PK / FK → `permissions.id` | 权限 ID |

### 5.6 `model_providers` · 模型供应商表

- **主键**：`id`
- **外键**：无
- **唯一键**：无
- **普通索引**：`idx_model_providers_status` (`status`)

| 字段 | MySQL 类型 | 可空 | 默认值 | 键 / 引用 | 说明 |
|------|-----------|------|--------|-----------|------|
| `id` | `BIGINT` | 否 | 自增 | PK | 主键，自增 |
| `name` | `VARCHAR(100)` | 否 | - | — | 供应商名称 |
| `type` | `VARCHAR(50)` | 否 | - | — | 供应商类型：openai/anthropic/aliyun/azure/local/custom |
| `status` | `VARCHAR(50)` | 否 | `'disconnected'` | — | 连接状态：connected/disconnected/error |
| `endpoint` | `VARCHAR(500)` | 否 | - | — | API 端点地址 |
| `api_key` | `TEXT` | 是 | - | — | API 密钥（应用层加密后存储） |
| `description` | `VARCHAR(500)` | 是 | - | — | 供应商描述 |
| `created_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 创建时间 |
| `updated_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 更新时间（应用层维护） |

### 5.7 `models` · 大语言模型表

- **主键**：`id`
- **外键**：`provider_id` → `model_providers.id`（ON DELETE CASCADE）
- **唯一键**：`uk_models_model_id` (`model_id`)
- **普通索引**：`idx_models_provider_id` (`provider_id`)、`idx_models_status` (`status`)

| 字段 | MySQL 类型 | 可空 | 默认值 | 键 / 引用 | 说明 |
|------|-----------|------|--------|-----------|------|
| `id` | `BIGINT` | 否 | 自增 | PK | 主键，自增 |
| `name` | `VARCHAR(100)` | 否 | - | — | 模型显示名称 |
| `model_id` | `VARCHAR(100)` | 否 | - | UK | 模型标识符，如 gpt-4o（唯一） |
| `provider_id` | `BIGINT` | 否 | - | FK → `model_providers.id` | 所属供应商 ID |
| `capabilities` | `VARCHAR(500)` | 是 | - | — | 能力标签，逗号分隔：function_call,vision,streaming |
| `context_length` | `INT` | 否 | `4096` | — | 上下文窗口大小（tokens） |
| `status` | `VARCHAR(50)` | 否 | `'available'` | — | 状态：available/unavailable/rate_limited |
| `input_price` | `DECIMAL(10,6)` | 否 | `0` | — | 输入价格（每 1K tokens） |
| `output_price` | `DECIMAL(10,6)` | 否 | `0` | — | 输出价格（每 1K tokens） |
| `currency` | `VARCHAR(10)` | 否 | `'USD'` | — | 货币单位 |
| `is_default` | `TINYINT(1)` | 否 | `0` | — | 是否为默认模型 |
| `description` | `TEXT` | 是 | - | — | 模型描述 |
| `created_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 创建时间 |
| `updated_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 更新时间（应用层维护） |

### 5.8 `agents` · Agent 表

- **主键**：`id`
- **外键**：`model_id` → `models.id`（ON DELETE SET NULL）
- **唯一键**：无
- **普通索引**：`idx_agents_model_id` (`model_id`)、`idx_agents_status` (`status`)

| 字段 | MySQL 类型 | 可空 | 默认值 | 键 / 引用 | 说明 |
|------|-----------|------|--------|-----------|------|
| `id` | `BIGINT` | 否 | 自增 | PK | 主键，自增 |
| `name` | `VARCHAR(200)` | 否 | - | — | Agent 名称 |
| `description` | `TEXT` | 是 | - | — | 描述 |
| `type` | `VARCHAR(50)` | 否 | - | — | 类型：conversation/tool/analysis/creative/workflow |
| `status` | `VARCHAR(50)` | 否 | `'draft'` | — | 状态：active/inactive/error/draft |
| `model_id` | `BIGINT` | 是 | - | FK → `models.id` | 关联模型 ID（模型删除时置空） |
| `config` | `JSON` | 是 | - | — | Agent 完整配置（system_prompt/temperature 等） |
| `success_rate` | `DECIMAL(5,2)` | 否 | `0` | — | 成功率（%） |
| `call_count_7d` | `INT` | 否 | `0` | — | 近 7 天调用次数 |
| `version` | `VARCHAR(50)` | 否 | `'v0.1'` | — | 当前版本号 |
| `created_by` | `VARCHAR(100)` | 是 | - | — | 创建者用户名（弱关联 users.username，无外键） |
| `created_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 创建时间 |
| `updated_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 更新时间（应用层维护） |

### 5.9 `agent_versions` · Agent 版本表

- **主键**：`id`
- **外键**：`agent_id` → `agents.id`（ON DELETE CASCADE）
- **唯一键**：无
- **普通索引**：`idx_agent_versions_agent_current` (`agent_id`, `is_current`)

| 字段 | MySQL 类型 | 可空 | 默认值 | 键 / 引用 | 说明 |
|------|-----------|------|--------|-----------|------|
| `id` | `BIGINT` | 否 | 自增 | PK | 主键，自增 |
| `agent_id` | `BIGINT` | 否 | - | FK → `agents.id` | 所属 Agent ID |
| `version` | `VARCHAR(50)` | 否 | - | — | 版本号 |
| `config` | `JSON` | 是 | - | — | 该版本的配置快照 |
| `changelog` | `VARCHAR(500)` | 是 | - | — | 变更说明 |
| `is_current` | `TINYINT(1)` | 否 | `0` | — | 是否为当前版本 |
| `published_by` | `VARCHAR(100)` | 是 | - | — | 发布者用户名 |
| `published_at` | `DATETIME` | 是 | - | — | 发布时间 |
| `created_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 创建时间 |
| `updated_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 更新时间（应用层维护） |

### 5.10 `prompts` · Prompt 模板表

- **主键**：`id`
- **外键**：无
- **唯一键**：无
- **普通索引**：`idx_prompts_category` (`category`)、`idx_prompts_status` (`status`)

| 字段 | MySQL 类型 | 可空 | 默认值 | 键 / 引用 | 说明 |
|------|-----------|------|--------|-----------|------|
| `id` | `BIGINT` | 否 | 自增 | PK | 主键，自增 |
| `name` | `VARCHAR(200)` | 否 | - | — | Prompt 名称 |
| `description` | `VARCHAR(500)` | 是 | - | — | 描述 |
| `category` | `VARCHAR(50)` | 否 | `'general'` | — | 分类 |
| `tags` | `JSON` | 是 | - | — | 标签列表（JSON 数组） |
| `content` | `TEXT` | 否 | - | — | Prompt 正文内容 |
| `variables` | `JSON` | 是 | - | — | 变量定义（JSON 数组） |
| `version` | `VARCHAR(50)` | 否 | `'v0.1'` | — | 当前版本号 |
| `status` | `VARCHAR(50)` | 否 | `'draft'` | — | 状态：draft/published |
| `created_by` | `VARCHAR(100)` | 是 | - | — | 创建者用户名 |
| `created_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 创建时间 |
| `updated_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 更新时间（应用层维护） |

### 5.11 `prompt_versions` · Prompt 版本表

- **主键**：`id`
- **外键**：`prompt_id` → `prompts.id`（ON DELETE CASCADE）
- **唯一键**：无
- **普通索引**：`idx_prompt_versions_prompt_current` (`prompt_id`, `is_current`)

| 字段 | MySQL 类型 | 可空 | 默认值 | 键 / 引用 | 说明 |
|------|-----------|------|--------|-----------|------|
| `id` | `BIGINT` | 否 | 自增 | PK | 主键，自增 |
| `prompt_id` | `BIGINT` | 否 | - | FK → `prompts.id` | 所属 Prompt ID |
| `version` | `VARCHAR(50)` | 否 | - | — | 版本号 |
| `content` | `TEXT` | 否 | - | — | 该版本的内容快照 |
| `changelog` | `VARCHAR(500)` | 是 | - | — | 变更说明 |
| `is_current` | `TINYINT(1)` | 否 | `0` | — | 是否为当前版本 |
| `published_by` | `VARCHAR(100)` | 是 | - | — | 发布者用户名 |
| `published_at` | `DATETIME` | 是 | - | — | 发布时间 |
| `created_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 创建时间 |
| `updated_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 更新时间（应用层维护） |

### 5.12 `knowledge_bases` · 知识库表

- **主键**：`id`
- **外键**：无
- **唯一键**：无
- **普通索引**：`idx_knowledge_bases_status` (`status`)

| 字段 | MySQL 类型 | 可空 | 默认值 | 键 / 引用 | 说明 |
|------|-----------|------|--------|-----------|------|
| `id` | `BIGINT` | 否 | 自增 | PK | 主键，自增 |
| `name` | `VARCHAR(200)` | 否 | - | — | 知识库名称 |
| `description` | `VARCHAR(500)` | 是 | - | — | 描述 |
| `status` | `VARCHAR(50)` | 否 | `'empty'` | — | 状态：ready/indexing/error/empty |
| `document_count` | `INT` | 否 | `0` | — | 文档数量（冗余统计） |
| `segment_count` | `INT` | 否 | `0` | — | 分段数量（冗余统计） |
| `embedding_model` | `VARCHAR(100)` | 否 | `'text-embedding-ada-002'` | — | 向量化模型 |
| `chunk_method` | `VARCHAR(20)` | 否 | `'fixed'` | — | 分段方式：fixed/sentence/paragraph |
| `chunk_size` | `INT` | 否 | `500` | — | 分段大小（tokens） |
| `chunk_overlap` | `INT` | 否 | `50` | — | 重叠大小（tokens） |
| `retrieval_strategy` | `VARCHAR(20)` | 否 | `'hybrid'` | — | 检索策略：vector/fulltext/hybrid |
| `top_k` | `INT` | 否 | `5` | — | 返回结果数 |
| `similarity_threshold` | `FLOAT` | 否 | `0.7` | — | 相似度阈值 |
| `created_by` | `VARCHAR(100)` | 是 | - | — | 创建者用户名 |
| `created_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 创建时间 |
| `updated_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 更新时间（应用层维护） |

### 5.13 `documents` · 知识库文档表

- **主键**：`id`
- **外键**：`knowledge_base_id` → `knowledge_bases.id`（ON DELETE CASCADE）
- **唯一键**：无
- **普通索引**：`idx_documents_kb_status` (`knowledge_base_id`, `status`)

| 字段 | MySQL 类型 | 可空 | 默认值 | 键 / 引用 | 说明 |
|------|-----------|------|--------|-----------|------|
| `id` | `BIGINT` | 否 | 自增 | PK | 主键，自增 |
| `knowledge_base_id` | `BIGINT` | 否 | - | FK → `knowledge_bases.id` | 所属知识库 ID |
| `file_name` | `VARCHAR(500)` | 否 | - | — | 文件名 |
| `file_type` | `VARCHAR(50)` | 否 | - | — | 文件类型：pdf/docx/md/txt/html/csv |
| `file_size` | `VARCHAR(50)` | 是 | - | — | 文件大小（展示用，如 4.2 KB） |
| `minio_path` | `VARCHAR(1000)` | 是 | - | — | MinIO 对象存储路径 |
| `status` | `VARCHAR(50)` | 否 | `'pending'` | — | 处理状态：pending/processing/completed/failed |
| `segment_count` | `INT` | 否 | `0` | — | 分段数量 |
| `word_count` | `INT` | 否 | `0` | — | 字数 |
| `error_message` | `TEXT` | 是 | - | — | 处理失败时的错误信息 |
| `uploaded_by` | `VARCHAR(100)` | 是 | - | — | 上传者用户名 |
| `processed_at` | `DATETIME` | 是 | - | — | 处理完成时间 |
| `created_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 创建时间 |
| `updated_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 更新时间（应用层维护） |

### 5.14 `segments` · 文档分段表

- **主键**：`id`
- **外键**：`knowledge_base_id` → `knowledge_bases.id`（ON DELETE CASCADE）、`document_id` → `documents.id`（ON DELETE CASCADE）
- **唯一键**：无
- **普通索引**：`idx_segments_kb_id` (`knowledge_base_id`)、`idx_segments_doc_position` (`document_id`, `position`)

| 字段 | MySQL 类型 | 可空 | 默认值 | 键 / 引用 | 说明 |
|------|-----------|------|--------|-----------|------|
| `id` | `BIGINT` | 否 | 自增 | PK | 主键，自增 |
| `knowledge_base_id` | `BIGINT` | 否 | - | FK → `knowledge_bases.id` | 所属知识库 ID |
| `document_id` | `BIGINT` | 否 | - | FK → `documents.id` | 所属文档 ID |
| `position` | `INT` | 否 | - | — | 在文档中的位置序号（从 1 开始） |
| `content` | `TEXT` | 否 | - | — | 分段内容 |
| `word_count` | `INT` | 否 | `0` | — | 字数 |
| `token_count` | `INT` | 否 | `0` | — | Token 数 |
| `hit_count` | `INT` | 否 | `0` | — | 检索命中次数 |
| `created_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 创建时间 |
| `updated_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 更新时间（应用层维护） |

### 5.15 `tools` · 工具表

- **主键**：`id`
- **外键**：无
- **唯一键**：`uk_tools_name` (`name`)
- **普通索引**：`idx_tools_status` (`status`)

| 字段 | MySQL 类型 | 可空 | 默认值 | 键 / 引用 | 说明 |
|------|-----------|------|--------|-----------|------|
| `id` | `BIGINT` | 否 | 自增 | PK | 主键，自增 |
| `name` | `VARCHAR(200)` | 否 | - | UK | 工具名称（唯一） |
| `description` | `TEXT` | 是 | - | — | 工具描述 |
| `type` | `VARCHAR(50)` | 否 | - | — | 工具类型：builtin/http_api/custom_function |
| `status` | `VARCHAR(50)` | 否 | `'disabled'` | — | 状态：enabled/disabled/error |
| `config` | `JSON` | 是 | - | — | 工具配置（因类型而异） |
| `function_definition` | `JSON` | 是 | - | — | Function Calling 定义（OpenAI 格式） |
| `call_count_7d` | `INT` | 否 | `0` | — | 近 7 天调用次数 |
| `success_rate` | `DECIMAL(5,2)` | 否 | `0` | — | 成功率（%） |
| `avg_latency` | `INT` | 否 | `0` | — | 平均延迟（ms） |
| `created_by` | `VARCHAR(100)` | 是 | - | — | 创建者用户名 |
| `created_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 创建时间 |
| `updated_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 更新时间（应用层维护） |

### 5.16 `conversation` · 对话会话表（V2 预留，仅建表）

- **主键**：`id`
- **外键**：`agent_id` → `agents.id`（ON DELETE RESTRICT）、`user_id` → `users.id`（ON DELETE RESTRICT）
- **唯一键**：无
- **普通索引**：`idx_conversation_agent_id` (`agent_id`)、`idx_conversation_user_id` (`user_id`)、`idx_conversation_status` (`status`)

| 字段 | MySQL 类型 | 可空 | 默认值 | 键 / 引用 | 说明 |
|------|-----------|------|--------|-----------|------|
| `id` | `BIGINT` | 否 | 自增 | PK | 主键，自增 |
| `agent_id` | `BIGINT` | 否 | - | FK → `agents.id` | 关联 Agent ID |
| `user_id` | `BIGINT` | 否 | - | FK → `users.id` | 发起对话的用户 ID |
| `status` | `VARCHAR(20)` | 否 | `'inactive'` | — | 会话状态：inactive/closed（V2 预留，默认值待确认） |
| `title` | `VARCHAR(200)` | 是 | - | — | 会话标题 |
| `created_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 创建时间 |
| `updated_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 更新时间（应用层维护） |

### 5.17 `conversation_message` · 对话消息表（V2 预留，仅建表，无 updated_at）

- **主键**：`id`
- **外键**：`conversation_id` → `conversation.id`（ON DELETE RESTRICT）
- **唯一键**：无
- **普通索引**：`idx_conversation_message_conv_time` (`conversation_id`, `created_at`)

| 字段 | MySQL 类型 | 可空 | 默认值 | 键 / 引用 | 说明 |
|------|-----------|------|--------|-----------|------|
| `id` | `BIGINT` | 否 | 自增 | PK | 主键，自增 |
| `conversation_id` | `BIGINT` | 否 | - | FK → `conversation.id` | 所属会话 ID |
| `role` | `VARCHAR(20)` | 否 | - | — | 消息角色：user/assistant |
| `content` | `TEXT` | 否 | - | — | 消息内容 |
| `token_count` | `INT` | 否 | `0` | — | Token 数 |
| `cost` | `DECIMAL(10,4)` | 否 | `0` | — | 本条消息费用（DECIMAL(10,4)） |
| `created_at` | `DATETIME` | 否 | `CURRENT_TIMESTAMP` | — | 创建时间（消息不可变，无 updated_at） |


---

## 6. 初始化数据设计

`init_data.sql` 分两部分，均为双库（MySQL 8 / SQLite 3）可执行的标准 SQL：

### 6.1 RBAC 必需种子

**（1）权限 45 行**（39 操作级 + 5 存量通配 + 1 全局 `*`）

| 模块 | 码数 | 权限码 |
|------|------|--------|
| user | 5 | `user:list`、`user:create`、`user:update`、`user:delete`、`user:assign` |
| role | 3 | `role:list`、`role:assign`、`role:manage` |
| permission | 2 | `permission:list`、`permission:manage` |
| agent | 6 | `agent:list`、`agent:create`、`agent:update`、`agent:delete`、`agent:publish`、`agent:test` |
| model | 5 | `model:list`、`model:create`、`model:update`、`model:delete`、`model:test` |
| provider | 2 | `provider:list`、`provider:manage` |
| prompt | 5 | `prompt:list`、`prompt:create`、`prompt:update`、`prompt:delete`、`prompt:publish` |
| knowledge | 6 | `knowledge:list`、`knowledge:create`、`knowledge:update`、`knowledge:delete`、`knowledge:doc`、`knowledge:search` |
| tool | 5 | `tool:list`、`tool:create`、`tool:update`、`tool:delete`、`tool:test` |
| 存量通配（V1 兼容） | 5 | `agent:*`、`model:*`、`prompt:*`、`knowledge:*`、`tool:*` |
| 全局通配 | 1 | `*`（全部权限，仅 admin 持有） |
| **合计** | **45** | 39 个操作级码 + 5 个存量通配码 + 1 个全局 `*` |

**（2）内置角色 3 行**

| id | code | name | description | is_system |
|----|------|------|-------------|-----------|
| 1 | `admin` | 系统管理员 | 系统管理员，拥有全部权限 | 1 |
| 2 | `operator` | 运营人员 | 日常业务操作人员 | 1 |
| 3 | `user` | 普通用户 | 只读与使用角色 | 1 |

**（3）角色-权限绑定 82 行**

| 角色 | 绑定数 | 组成 |
|------|--------|------|
| `admin` | 45 | 全部 45 个权限行（39 操作级 + 5 存量通配 + 全局 `*`）；UI 矩阵展示 40 行（`*` + 39 操作级）全勾且只读 |
| `operator` | 26 | 9 个 `:list` + `agent:create/update/delete/publish/test` + `model:create/update/delete/test` + `prompt:create/update/publish` + `knowledge:create/doc/search` + `tool:create/test` |
| `user` | 11 | 9 个 `:list` + `knowledge:search` + `tool:test` |
| **合计** | **82** | 45 + 26 + 11 |

**（4）默认管理员**：`users` 1 行（`admin` / `admin@example.com` / `admin` 角色，`is_active=1`、`is_superuser=1`），密码明文 `123456` 的 bcrypt 哈希（cost 12，`$2b$12$…`）；`user_roles` 1 行（`user_id=1, role_id=1`）。
> 生产部署前必须重置默认密码，禁止沿用 `123456`；`init_data.sql` 不含明文密码。当前尚无改密端点，需由运维通过脚本/数据库更新 bcrypt 哈希（二期补齐改密接口）。

### 6.2 业务演示数据

与 `init_data.py` 初始种子保持一致，便于原型演示与联调：

| 表 | 行数 | 内容 |
|----|------|------|
| `model_providers` | 5 | OpenAI、Anthropic、阿里云通义千问、智谱 AI、DeepSeek |
| `models` | 10 | GPT-4o / GPT-4o Mini / Claude 3.5 Sonnet / Haiku / Qwen-Max / Qwen-Plus / GLM-4 / GLM-4-Flash / DeepSeek Chat / Coder |
| `agents` / `agent_versions` | 4 / 4 | 智能客服助手、代码审查助手、营销文案生成器、数据分析助手（各 1 个初始版本） |
| `prompts` / `prompt_versions` | 4 / 4 | 智能客服助手、代码审查专家、文案润色助手、多语言翻译（各 1 个初始版本） |
| `knowledge_bases` | 3 | 产品帮助中心、公司规章制度、技术知识库 |
| `documents` / `segments` | 4 / 8 | 示例文档及分段 |
| `tools` | 4 | 天气查询、网络搜索、计算器、代码执行器 |
| `conversation` / `conversation_message` | 0 / 0 | V2 预留表，无种子数据 |

> 二选一执行（V2 落地后两条路径等价）：**SQL 路径**（`script*.sql` → `init_data.sql`，面向空库一次性初始化；A 段 RBAC 为 V2 目标态，B 段业务演示数据与现状 `init_data.py` 一致）或 **OR 应用路径**（`init_data.py` 当前仍为 V1 计数短路，仅 12 权限 / 2 角色；需按 `db-design-plan.md` T2 改造为按唯一键幂等 ensure 后才与 SQL 路径等价）。两条路径不要在同一库混用，避免主键/唯一键冲突。
> `init_data.sql` 顶部通过 MySQL 条件注释设置 `NO_BACKSLASH_ESCAPES`（SQLite 视为注释忽略），确保含 JSON 转义、换行与反斜杠的字符串在 MySQL 与 SQLite 得到完全一致的字面量；脚本末尾恢复原 `sql_mode`。

---

## 7. Redis（NoSQL）设计

Redis 不存业务主数据，仅承载三类能力：**验证码**、**JWT 登出黑名单**（均已立项/V2 目标态）以及**读多写少数据缓存**（规划建议，未立项，不在本期代码范围）。

### 7.1 键空间规范

统一前缀 `业务域:对象:{标识}`，全部键必须设置 TTL（禁止永久键），值用 UTF-8 字符串（JSON 序列化）。

| 键模式 | 类型 | 值 | TTL | 写入方 | 读取方 | 状态 |
|--------|------|----|-----|--------|--------|------|
| `captcha:{uuid}` | String | 4 位验证码（大写字母+数字，已剔除 `0/1/5` 混淆字符） | 300s（`CAPTCHA_EXPIRE = 60*5`） | `CaptchaService.create_captcha()` | `CaptchaService.verify_captcha()`，校验成功立即 `DEL` | 现有已实现 |
| `jwt:deny:{jti}` | String | `"1"` | token 剩余有效期 `exp - now`（≤0 不写） | `POST /auth/logout`（V2） | `get_current_payload` 校验黑名单（命中返回 401） | V2 目标态（`rbac-auth-plan.md`） |
| `perm:user:{user_id}` | String(JSON 数组) | 用户展开后的权限码集合 | 建议 300s | `GET /auth/permissions` 或权限查询服务 | 权限守卫/权限查询（可选优化） | 规划建议（未实施） |
| `agent:cfg:{agent_id}` | String(JSON) | Agent 最新配置/版本快照 | 建议 300s，发布/更新时删除 | Agent 发布/更新服务 | Agent 执行引擎（可选优化） | 规划建议（未实施） |

> 不设置 `login:fail:{username}` 失败计数键：登录锁定以 `users.failed_attempts` / `users.locked_until` 为唯一权威（`rbac-auth-plan.md` 风险 1）。`rate:captcha:{ip}` 等限流键如后续需要，由网关/中间件独立设计，不进入业务键空间。
> 缓存失效策略：写操作成功后主动 `DEL` 对应键（Cache-Aside）；权限/角色/用户角色变更需删除 `perm:user:{user_id}`；缓存不得作为授权依据的最终来源，未命中回源数据库。

### 7.2 持久化、内存与安全

| 项 | 开发期（fakeredis） | 生产（Redis 7 / 容器） |
|----|---------------------|------------------------|
| 部署 | 进程内内存实现，接口与 `redis.asyncio` 一致 | `docker/docker-compose.yaml` 的 `redis` 服务（端口 6379，`--requirepass 123456`，`--appendonly yes`） |
| 持久化 | 无 | AOF（`appendonly yes`），可叠加 RDB 快照；验证码/黑名单可容忍丢失但建议保留 |
| 内存策略 | 随进程重启清空 | 建议 `maxmemory 512mb` + `maxmemory-policy volatile-lru`（业务键全部带 TTL，优先淘汰最久未用键，避免 noeviction 写失败） |
| 安全 | 仅本机回环 | 绑定内网/VPC，不暴露公网；强密码（上线前替换默认 `123456`）；开启 ACL 按业务分配 `+get +set +del` 最小权限 |
| 命令规范 | — | 禁止 `KEYS *`（用 `SCAN`）；禁用 `FLUSHALL`/`FLUSHDB`（配置 rename-command 或 ACL）；批量操作使用 pipeline |
| 可观测性 | 日志 | 慢查询（`slowlog-log-slower-than`）、内存使用（`INFO memory`）、命中率（`INFO stats`） |
| 降级影响 | fakeredis 重启后验证码与黑名单丢失：已登出 token 在过期前可能重新可用，属已知可接受降级（`rbac-auth-plan.md`） | 真实 Redis 开启 AOF 后风险大幅收敛；Redis 不可用时登录（验证码无法校验）应返回可观测错误，不得绕过校验 |

---

## 8. 脚本执行与验收

### 8.1 MySQL 8.0+（上线/预发）

```bash
# 1) 建库（若未创建）
mysql -h127.0.0.1 -P3306 -uroot -p -e "CREATE DATABASE IF NOT EXISTS chenguang DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"

# 2) 建表（仅空库执行；脚本内含 DROP TABLE IF EXISTS，会清空同名表！）
mysql -h127.0.0.1 -P3306 -uroot -p --default-character-set=utf8mb4 chenguang < docs/design/db/script.sql

# 3) 初始化数据（仅执行一次）
mysql -h127.0.0.1 -P3306 -uroot -p --default-character-set=utf8mb4 chenguang < docs/design/db/init_data.sql

# 4) 不要在此处执行 alembic stamp head（见下方说明）
```

> **关于 Alembic（重要）**：当前 `alembic/env.py` 使用的 `core/config.py` 仍硬编码 SQLite URL，且当前 head（`d858feccac09`）尚未包含 V2 新列与预留表。在 `DATABASE_URL` 支持 MySQL 配置、V2 迁移 revision 落地之前：① 对 MySQL 执行 `alembic stamp head` 不会作用到 MySQL；② 若 MySQL 已按 `script.sql` 建好 V2 结构而 Alembic 版本停在旧 head，后续 V2 `upgrade head` 会重复建列/建表。因此 SQL 脚本路径用于独立验证/初始化 MySQL；ORM 路径应待 V2 revision 生成后，在已切换到 MySQL 的前提下按 `alembic upgrade head` 演进（或确认结构完全一致后再 stamp 到对应 V2 revision）。

### 8.2 SQLite 3（开发期）

```bash
# 方式 A：命令行（仅用于新建空库；会覆盖已有 chenguang.db 的同名表！）
sqlite3 chenguang.db < docs/design/db/script_sqlite.sql
sqlite3 chenguang.db < docs/design/db/init_data.sql

# 方式 B：在空库中通过应用脚本建表 + 幂等种子（现有启动链路，推荐）
python bootstrap_db.py     # 现有启动链路；注意 init_data.py 当前为 V1 计数短路，幂等 ensure 属 T2 目标态
```

> 现有开发库 `chenguang.db` 已含业务数据，请勿直接执行含 `DROP TABLE` 的脚本；日常开发以 `bootstrap_db.py` / `init_data.py` / `alembic upgrade head` 为准。`script_sqlite.sql` 与 `init_data.sql` 用于验收、CI 临时库或重建干净环境。

### 8.3 验收标准与实测结果

| 验收项 | 期望 | 结果 |
|--------|------|------|
| 表数量 | 17 张业务表（+ `alembic_version`） | PASS（SQLite 实跑 17 张 + `sqlite_sequence`） |
| 字段/索引/外键 | 163 字段 / 26 唯一与普通索引 / 14 外键 | PASS（脚本生成统计；复合索引已覆盖单列外键索引，无冗余） |
| `permissions` 行数 | 45（39 操作级 + 5 通配 + 1 全局 `*`） | PASS |
| `roles` 行数 | 3（admin / operator / user，`is_system=1`） | PASS |
| `role_permissions` 行数 | 82 = admin 45 + operator 26 + user 11 | PASS |
| 默认管理员 | 1 行，`admin` / bcrypt 哈希 / `is_superuser=1` | PASS |
| 业务演示数据 | 供应商 5 / 模型 10 / Agent 4 / Agent 版本 4 / Prompt 4 / Prompt 版本 4 / 知识库 3 / 文档 4 / 分段 8 / 工具 4 | PASS |
| 外键完整性 | `PRAGMA foreign_key_check` 无异常 | PASS |
| JSON 合法性 | `agents.config`、`prompts.tags`、`prompts.variables`、`tools.config`、`tools.function_definition` 均可解析 | PASS |
| 初始化数据双库兼容 | MySQL 与 SQLite 均使用标准 INSERT/SELECT | 设计保证（语法交集 + MySQL 条件注释处理反斜杠）；**本地无 MySQL/Docker，MySQL 未实跑**，仅静态核对，SQLite 实跑 PASS |
| ER 图 | 概念/物理各 1 张 PNG，2x 高清、居中、字段完整 | PASS（4196×3888 / 7878×6258） |

**核对 SQL（MySQL / SQLite 通用部分 + 各自方言）**：

```sql
-- 以下 3 条 MySQL / SQLite 通用
SELECT COUNT(*) FROM permissions;                                                           -- 45
SELECT r.code, COUNT(rp.permission_id) AS cnt
  FROM roles r LEFT JOIN role_permissions rp ON rp.role_id = r.id
 GROUP BY r.code ORDER BY r.id;                                                             -- admin 45 / operator 26 / user 11
SELECT COUNT(*) FROM users WHERE is_superuser = 1;                                         -- 1

-- MySQL：表数量（17 业务表 + alembic_version = 18）与引擎/字符集
SELECT COUNT(*) AS tables_cnt FROM information_schema.tables WHERE table_schema = DATABASE();
SELECT DEFAULT_CHARACTER_SET_NAME, DEFAULT_COLLATION_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = DATABASE();

-- SQLite：表数量（17 + sqlite_sequence）与外键完整性（空结果）
SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%';
PRAGMA foreign_key_check;
```

---

## 9. SQLite ↔ MySQL 兼容性与上线切换

### 9.1 类型与语法映射

| 逻辑类型 | MySQL 8（`script.sql`） | SQLite 3（`script_sqlite.sql`） | 说明 |
|----------|--------------------------|----------------------------------|------|
| 主键自增 | `BIGINT NOT NULL AUTO_INCREMENT` + `PRIMARY KEY (id)` | `INTEGER PRIMARY KEY AUTOINCREMENT` | ORM 用 `BigInteger().with_variant(Integer, "sqlite")`，两库自增均可用 |
| 布尔 | `TINYINT(1) NOT NULL DEFAULT 0/1` | `INTEGER NOT NULL DEFAULT 0/1` | SQLAlchemy `Boolean` 两库均映射 0/1 |
| 长文本 | `TEXT` | `TEXT` | `file_size` 等短展示字段仍用 `VARCHAR` |
| 字符串 | `VARCHAR(n)` | `VARCHAR(n)` | SQLite 不强制长度，由应用/Pydantic 约束 |
| JSON | `JSON` | `TEXT` | ORM `JSON` 在两库自动序列化/反序列化 |
| 定点数 | `DECIMAL(p,s)` | `NUMERIC(p,s)` | 金额/价格/成功率；SQLite 以数值亲和存储 |
| 浮点 | `FLOAT` | `REAL` | `similarity_threshold` |
| 日期时间 | `DATETIME` | `DATETIME`（NUMERIC 亲和，实际以文本存取） | ORM 负责 Python `datetime` 转换；不使用 `ON UPDATE CURRENT_TIMESTAMP`；MySQL `DATETIME(0)` 秒精度，SQLite 可保留微秒，跨库迁移时截断到秒（UTC） |
| 引擎/字符集/注释 | `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='…'` | 不支持，脚本省略 | 注释以 SQL `--` 形式保留在脚本中 |
| 二级索引 | 表内 `KEY idx_x (col)` | `CREATE INDEX idx_x ON t (col)` | 唯一索引同理（`UNIQUE KEY` ↔ `CREATE UNIQUE INDEX`） |
| 外键 | 表内 `CONSTRAINT fk_x FOREIGN KEY … ON DELETE …` | 同左 | SQLite 每个连接需 `PRAGMA foreign_keys = ON`（脚本首行已写） |
| 字符串模式（初始化） | `SET SESSION sql_mode`（条件注释 `/*!50003 … */`） | 忽略条件注释 | 统一关闭反斜杠转义，保证 JSON/换行字面量一致 |

### 9.2 ORM 与迁移兼容注意

- `script.sql` 是目标结构基线；日常演进仍走 Alembic（`alembic revision --autogenerate` / `upgrade head`）。SQLite 对 `ALTER TABLE` 支持有限，涉及加列/改约束的迁移建议使用 `batch_alter_table`；V2 迁移仅「加列 + 建两张表」，SQLite 与 MySQL 均可直接执行。
- SQLite 连接需开启外键：在 engine 连接事件执行 `PRAGMA foreign_keys=ON`，否则 `ON DELETE CASCADE` 不生效。
- 所有 ORM 模型继承 `BaseModel`（`id / created_at / updated_at`）；唯一例外 `ConversationMessage` 不继承（无 `updated_at`），`user_roles` / `role_permissions` 为 `Table` 对象，无时间列。
- 应用层 `init_data.py` 的幂等 ensure 按唯一键补齐（T2 目标态；当前为 V1 计数短路），重复执行不产生重复行；`init_data.sql` 是一次性脚本，重复执行会因主键冲突报错（符合预期）。
- 约束命名与 ORM 自动命名（如 `users` 的 `ix_users_username`）可能不同，以本脚本基线为准或同步调整 Alembic 命名约定，避免 autogenerate 产生噪音 diff。

### 9.3 上线切换步骤（SQLite → MySQL，fakeredis → Redis）

1. **建库建表**：MySQL 8.4 实例创建 `chenguang`（`utf8mb4` / `utf8mb4_unicode_ci`），执行 `script.sql`；若由 ORM 管理，须待 V2 迁移 revision 落地且 `DATABASE_URL` 已切到 MySQL 后执行 `alembic upgrade head`（当前 head `d858feccac09` 不含 V2 结构，切勿提前 `stamp head`）。
2. **数据迁移**：从 SQLite 导出业务数据（`providers/models/agents/...` 与 `users/roles/permissions/...`），按依赖顺序导入 MySQL；或运行 `init_data.sql` 重新初始化（演示/验收环境）。导入后执行行数核对、`CHECK` 外键与唯一键，重设 `AUTO_INCREMENT` 起点（显式插入 id 后 MySQL 会自动推进，必要时 `ALTER TABLE … AUTO_INCREMENT = …`）。
3. **切换连接**：配置 `DATABASE_URL=mysql+asyncmy://user:pass@host:3306/chenguang?charset=utf8mb4`（`src/core/config.py` 当前硬编码 SQLite，需按上线计划改造取值）；将 `redis_cache.py` 从 fakeredis 改为真实 `redis.asyncio.from_url("redis://:password@host:6379/0")`。
4. **切换缓存**：生产 Redis 启用 AOF、`requirepass`、内网绑定与内存策略；清空迁移窗口内的旧 `captcha:*` 键（自然过期即可）。
5. **回归验证**：登录/验证码/权限矩阵（45/26/11）、Agent 发布、知识库上传/检索、外键级联（删除模型置空 Agent、删除知识库级联文档与分段）、中文与 emoji 存取、慢查询与连接池压测。
6. **回滚预案**：切换前对 SQLite 文件与 MySQL 做冷备；应用配置保留可回退开关；迁移窗口内停止写入。

---

## 10. 安全、性能与容量规划

### 10.1 安全

- **账号与凭据**：密码仅存 bcrypt 哈希；JWT 密钥目标态通过 `Settings`（`.env`）注入（F-A5；当前仍硬编码于 `jwt_utils.py`，需按计划改造），不入库、不入日志；`jwt:deny:{jti}` 实现登出即失效。
- **敏感字段**：`model_providers.api_key` 目标要求应用层加密（如 Fernet/AES-GCM）后存储；当前演示种子为占位明文（`sk-demo-*`），不构成生产凭据；当前 `ProviderRead` 未返回该字段，后续如开放返回须脱敏（仅展示尾号）。
- **数据库账号**：应用使用最小权限账号（仅 `SELECT/INSERT/UPDATE/DELETE`），DDL 迁移使用独立账号；禁止应用使用 root；生产关闭远程 root、限制来源网段。
- **注入与 XSS**：ORM 参数化查询；前端渲染文本避免 `dangerouslySetInnerHTML`。
- **备份**：MySQL 每日全量 `mysqldump --single-transaction` + binlog 增量；SQLite 开发库不入 Git（已在 `.gitignore`，提交时严禁包含 `chenguang.db`）。
- **审计**：当前无独立操作日志表（V1 既有展示页为演示数据）；如需审计，二期新增 `audit_logs` 表并记录 `actor_id / action / resource / result / created_at`，不在本期范围内。

### 10.2 性能

- **连接与事务**：SQLAlchemy async 连接池（MySQL 建议 `pool_size=10, max_overflow=20, pool_recycle=1800`）；事务保持短小，外部模型调用/文件处理不放在数据库事务内。
- **N+1 控制**：角色/权限关系使用 `lazy="selectin"`；列表接口按需 `selectinload`，避免逐行查询。
- **大字段**：`config`、`content`、`variables` 等大文本避免在列表查询中全量返回（只取摘要列）；`segments.content` 分页读取。
- **慢查询**：关注 `documents(knowledge_base_id, status)`、`agents(status)`、`permissions(code)`、`conversation_message(conversation_id, created_at)`；开启 MySQL 慢查询日志（`long_query_time=0.5s`）。

### 10.3 容量预估与演进

| 表 | 初期（演示/试点） | 1–3 年预估 | 演进建议 |
|----|--------------------|-------------|----------|
| `users` / `roles` / `permissions` | 1 / 3 / 45 | 10^3–10^4 / <100 / <200 | 静态小表，可常驻缓存 |
| `model_providers` / `models` | 5 / 10 | <100 / <1,000 | 无压力 |
| `agents` / `agent_versions` | 4 / 4 | 10^3–10^4 / 10^5 | 版本表按 `agent_id` 索引，历史版本可归档 |
| `prompts` / `prompt_versions` | 4 / 4 | 10^4 / 10^5 | 同上 |
| `knowledge_bases` / `documents` / `segments` | 3 / 4 / 8 | 10^2–10^3 / 10^4–10^5 / 10^6–10^7 | 分段为大表，按知识库归档；**向量检索**需另评估 embedding 存储（当前表无向量列） |
| `tools` | 4 | <500 | 无压力 |
| `conversation` / `conversation_message` | 0 / 0 | 10^5–10^6 / 10^7–10^9 | 二期上线前按 `created_at` 月度分区 + 冷数据归档（对象存储/数仓），消息表 `TEXT` 与费用统计分离 |

> 当前 schema 中 `documents` 仅存 `minio_path` 与处理状态，`segments` 仅存文本；RAG 的向量/索引存储未在 V3 表结构中定义，若二期落地需新增向量列（或外部向量库）并评审，不在本轮擅自扩表。

### 10.4 待确认事项（继承计划书，需所有者裁决）

| # | 事项 | 当前设计口径 | 影响 |
|---|------|--------------|------|
| 1 | `conversation.status` 默认值 | `'inactive'`（PRD §11 仅给枚举 `inactive/closed`，未指定默认） | 预留表 DDL / 二期业务 |
| 2 | 预留表物理类型与默认值 | `VARCHAR(20/200)`、`TEXT`、`DECIMAL(10,4)`、`NOT NULL`、`token_count=0`、`cost=0.0000` | `conversation` / `conversation_message` |
| 3 | 预留表外键删除策略 | RESTRICT（不级联），删除行为由二期业务决定 | 会话清理/用户注销流程 |
| 4 | `api_key` 加密方案 | 应用层加密后入库（当前演示为占位明文） | 安全合规 |
| 5 | 向量存储方案 | 当前无向量列；二期单独设计 | 知识库检索性能 |
| 6 | 初始化路径 | SQL 一次性脚本 vs `init_data.py` 幂等 ensure（T2 目标态），二选一 | 部署 SOP |
| 7 | 规划中的 Redis 缓存键 | `perm:user:{id}`、`agent:cfg:{id}` 仅为建议，未立项 | 不进入本期代码与验收 |
| 8 | 现状代码与 V2 目标态差异 | ORM 缺 V2 列/预留表、`init_data.py` 未幂等、`JWT_SECRET` 硬编码、`api_key` 未加密 | 需按计划书 T1/T2 与 F-A5 落地后方可上线 |

---

## 11. 变更记录

| 版本 | 日期 | 说明 |
|------|------|------|
| v1.0 | 2026-12-18 | 首版数据库设计：17 表 / 163 字段 / 14 外键 / 26 索引；MySQL 8 与 SQLite 双脚本 + 双库兼容初始化数据 + Redis 键空间设计 + 概念/物理 ER 高清 PNG |
