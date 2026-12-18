# 数据库设计实施计划书（RBAC V2）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Spec**: [docs/prd/PROJECT_SPEC_V2.md](../../prd/PROJECT_SPEC_V2.md) §8 数据模型变更、§11 智能助手预留表；下文"PRD"均指该文档
> **交付形式**: 纯文档计划书，不含代码实现；核心交付物为**概念模型（类图）+ 物理模型（ER 图）**
>
> **Goal**: 给出 V2 全部数据变更的正式设计：认证加列、内置角色标记、权限码与角色矩阵种子目标态、智能助手预留表，一次 Alembic 迁移收口。
>
> **Architecture**: 本地开发用 SQLite（`sqlite+aiosqlite:///./chenguang.db`，MySQL 为可选 Docker 服务），故所有 DDL 必须 SQLite/MySQL 双兼容（不用数据库专有类型）。ORM 走 SQLAlchemy 2.0 声明式（`src/modules/*/model.py`），迁移走 Alembic 单一 revision。**迁移只做 DDL，种子数据统一由 `init_data.py` 幂等承载**（PRD §8）。
>
> **Tech Stack**: SQLAlchemy 2.0 async + Alembic；ORM 基类 `BaseModel`（自带 `id/created_at/updated_at`）。

## Global Constraints

- 本地 SQLite + 可选 MySQL（Docker）双兼容；fakeredis 内存缓存。
- **迁移只做 DDL，种子由 `init_data.py` 幂等承载**（PRD §8：`permissions` 种子"由 `init_data.py` 幂等更新"；迁移为"`users`/`roles` 加列 + 建 `conversation`/`conversation_message` 两张预留表；**权限种子不入迁移**"）：
  - **全新库**：`bootstrap_db.py` → `init_data.py`（`Base.metadata.create_all` 建全表 + 完整幂等种子）→ `alembic stamp head`。历史迁移含 `sa.text('now()')` 等 SQLite 不兼容方言，**空库直接 `alembic upgrade head` 不可行，也不是验收口径**。
  - **存量库**：`bootstrap_db.py` → `alembic upgrade head`（仅 DDL）→ **仅当 `alembic_version` 实际变化时**执行一次 `init_data.py`（幂等 ensure：补 32 个操作码、`*` 行、`user` 角色、`is_system` 回刷、角色矩阵补齐）；版本未变（日常启动）**不跑** `init_data.py`，避免把管理员在角色管理页主动取消的默认绑定每次启动都补回来。入口与用户命令不变（仍是 `bootstrap_db.py`），升级路径追加这一次种子以解决"存量库拿不到新权限码/新角色"。
  - **有数据但缺 `alembic_version` 表的库**：先 `alembic stamp <本迁移的 down_revision>` 再 `upgrade head`（版本发生变化 → 跑一次 `init_data.py`）；不再直接 `stamp head` 跳过新迁移。
- 新表/新列由**一次** Alembic revision 承载（仅 DDL，无 DML）；种子数据全部经 ORM 幂等 ensure（先按唯一键查存在，缺则插入，不删存量绑定）。
- 所有 ORM 模型继承 `BaseModel`；`M:N` 用复合主键关联表 + `lazy="selectin"`。**唯一例外**：`ConversationMessage` 消息不可变且 PRD §11 字段表无 `updated_at`，故继承 `Base` 并只声明 `id`/`created_at`（不继承 `TimestampMixin`）。
- commit 单行中文摘要；交付走 `/rongchuang-review-commit-push`。

## 模块定位与依赖

- 上游：`rbac-auth-plan.md`（users 加列）、`rbac-permission-plan.md`（roles 加列 + 权限种子矩阵）。
- 本模块职责：把两个模块的表变更**汇总成唯一一份数据库设计**（类图/ER 图/迁移顺序），避免两份计划各写各的迁移。
- 下游：`assistant-plan.md` 的预留表也落在本模块的迁移里。

## 变更清单（V2 全量，逐表）

| 表 | 变更 | 来源 |
|----|------|------|
| `users` | +`failed_attempts INT NOT NULL DEFAULT 0`；+`locked_until DATETIME NULL`（DDL，迁移） | F-A2 登录锁定 |
| `roles` | +`is_system BOOLEAN NOT NULL DEFAULT false`（DDL，迁移） | 内置角色禁删（code=10006） |
| `permissions`（数据） | 保留存量 5 个通配码（`agent:*` 等）；**新增 32 个操作级码**（`user:assign`、`role:manage`、`permission:manage` 各 1；agent×6、model×5、provider×2、prompt×5、knowledge×6、tool×5）+ **1 个全局 `*` 行**（`code='*'`，`name='全部权限'`，admin 角色持有，V1 无此存量行）；落库后 `permissions` 共 **45 行**（7 存量操作码 + 5 通配 + 32 新增操作码 + 1 全局 `*`；操作码合计 39）。全部由 `init_data.py` 幂等 ensure，不入迁移 | §6.1 / §8 |
| `roles`（数据） | 新增内置角色 `user`（`name='普通用户'`）；`admin`（`name='系统管理员'`）/`operator`（`name='运营人员'`）/`user` 的 `is_system=true`（含对存量 admin/operator 的名字对齐与 `is_system` 回刷）。由 `init_data.py` 幂等 ensure | §3 / §6.6 |
| `role_permissions`（数据） | 按 §6.6 目标态**补齐缺失绑定**（不删存量）：admin=全部 45 个权限行（含 `*`）；operator=26 码（9 个 `:list` + agent:create/update/delete/publish/test + model:create/update/delete/test + prompt:create/update/publish + knowledge:create/doc/search + tool:create/test）；user=11 码（9 个 `:list` + knowledge:search + tool:test）。由 `init_data.py` 幂等 ensure | §6.6 |
| `conversation`（新表，预留） | `id, agent_id, user_id, status, title, created_at, updated_at`（DDL，迁移） | §11 |
| `conversation_message`（新表，预留） | `id, conversation_id, role, content, token_count, cost, created_at`（无 `updated_at`；DDL，迁移） | §11 |

> 预留表**只建表**：新增 ORM 模型仅用于迁移声明、`alembic/env.py` 与 `init_data.py` 导入（保证 autogenerate 与 `create_all` 都能建表），无服务/路由/前端引用（`assistant-plan.md`）。

## 概念模型（类图，V2 目标态）

```mermaid
classDiagram
    class User {
        +int id
        +str username
        +str email
        +str hashed_password
        +bool is_active
        +bool is_superuser
        +datetime last_login
        +int failed_attempts
        +datetime locked_until
    }
    class Role {
        +int id
        +str code
        +str name
        +str description
        +bool is_system
    }
    class Permission {
        +int id
        +str code
        +str name
        +str description
    }
    class Agent {
        +int id
        +str name
        +str created_by
    }
    class Conversation {
        +int id
        +int agent_id
        +int user_id
        +str status
        +str title
    }
    class ConversationMessage {
        +int id
        +int conversation_id
        +str role
        +str content
        +int token_count
        +Decimal cost
    }
    User "1" --> "0..*" Role : user_roles
    Role "1" --> "0..*" Permission : role_permissions
    User "1" --> "0..*" Agent : created_by 字符串弱关联，无 FK
    Agent "1" --> "0..*" Conversation : 预留（agent_id FK）
    Conversation "1" --> "0..*" ConversationMessage : 预留（conversation_id FK）
    User "1" --> "0..*" Conversation : 预留（user_id FK）
```

> 类图注记：`Agent` 为 V1 既有业务实体（此处只列主键与弱关联相关字段）；`Conversation` / `ConversationMessage` 为本期预留表（只有模型声明、无服务/路由引用）；`ConversationMessage` 不可变、无 `updated_at`，`cost` 在库中为 `DECIMAL(10,4)`。

## 物理模型（ER 图，V2 目标态）

```mermaid
erDiagram
    users {
        bigint id PK
        varchar50 username UK
        varchar100 email UK
        varchar255 hashed_password
        bool is_active "NOT NULL DEFAULT true"
        bool is_superuser "NOT NULL DEFAULT false"
        datetime last_login "NULL"
        datetime created_at "NOT NULL，server_default=now()"
        datetime updated_at "NOT NULL，server_default=now()"
        int failed_attempts "V2 新增，NOT NULL DEFAULT 0"
        datetime locked_until "V2 新增，NULL"
    }
    roles {
        bigint id PK
        varchar100 code UK
        varchar100 name
        varchar200 description "NULL"
        bool is_system "V2 新增，NOT NULL DEFAULT false"
        datetime created_at "NOT NULL"
        datetime updated_at "NOT NULL"
    }
    permissions {
        bigint id PK
        varchar100 code UK "资源:操作 | 资源:*（存量通配） | *（全局通配，admin 持有）"
        varchar100 name
        varchar200 description "NULL"
        datetime created_at "NOT NULL"
        datetime updated_at "NOT NULL"
    }
    user_roles {
        bigint user_id PK,FK "FK users.id ON DELETE CASCADE"
        bigint role_id PK,FK "FK roles.id ON DELETE CASCADE"
    }
    role_permissions {
        bigint role_id PK,FK "FK roles.id ON DELETE CASCADE"
        bigint permission_id PK,FK "FK permissions.id ON DELETE CASCADE"
    }
    agents {
        bigint id PK "既有表，仅列主键示意；完整字段见 V1 设计"
    }
    conversation {
        bigint id PK
        bigint agent_id FK "NOT NULL，FK agents.id"
        bigint user_id FK "NOT NULL，FK users.id"
        varchar20 status "NOT NULL DEFAULT 'inactive'，inactive|closed；PRD §11 未指定默认值，'inactive' 为计划自拟，待所有者确认"
        varchar200 title "NULL"
        datetime created_at "NOT NULL"
        datetime updated_at "NOT NULL"
    }
    conversation_message {
        bigint id PK
        bigint conversation_id FK "NOT NULL，FK conversation.id"
        varchar20 role "NOT NULL，user|assistant"
        text content "NOT NULL"
        int token_count "NOT NULL DEFAULT 0"
        decimal cost "DECIMAL(10,4)，NOT NULL DEFAULT 0.0000"
        datetime created_at "NOT NULL（无 updated_at）"
    }
    users ||--o{ user_roles : ""
    roles ||--o{ user_roles : ""
    roles ||--o{ role_permissions : ""
    permissions ||--o{ role_permissions : ""
    agents ||--o{ conversation : "agent_id"
    users ||--o{ conversation : "user_id"
    conversation ||--o{ conversation_message : ""
```

> 表名：沿用 PRD §11 命名 `conversation` / `conversation_message`（单数），与现有单数实体表风格一致；`conversation_message` 经 `conversation_id` 外键关联，且**不声明 `updated_at`**（`ConversationMessage` 继承 `Base` 而非 `BaseModel`，与 PRD §11 字段表一致）。`Agent.created_by` 实际为 `varchar` 字符串（设计存用户名；现有 `agent/api.py` 调 `create_agent(data)` 未传 `current_user`，写入值目前恒为 NULL，属 V1 既有现象，本期不改），`Agent` 与 `User` 之间**无外键约束**，类图/ER 中不得画成 FK 关系。
>
> **来源标注（PRD 原文 vs 计划设计）**：PRD §11 只给出表名、字段名与 `status(inactive/closed)`、`role(user/assistant)` 两组枚举；其余均为**本计划设计**、需所有者一并确认：`varchar20/200` 与 `TEXT`/`DECIMAL(10,4)` 类型、`NOT NULL`/`NULL` 约束、`status` 默认 `'inactive'`、`token_count` 默认 0、`cost` 默认 `0.0000`、`agent_id`/`user_id` 外键与不级联策略。
>
> **主键类型（迁移必写）**：`conversation` 与 `conversation_message` 的 `id` 必须沿用 `src/core/base_model.py` 的写法 `BigInteger().with_variant(Integer, "sqlite")` + `primary_key=True, autoincrement=True`（SQLite 仅 `INTEGER PRIMARY KEY` 自增）；若迁移里照旧写 `sa.BigInteger()`，SQLite 存量库 `upgrade head` 后新表主键不自增、插入必失败（T1 的"两表可插入"验收会挂在升级路径）。`ConversationMessage` 继承 `Base` 自行声明 `id` 时同样用该 variant。

## 文件结构

| 文件 | 动作 | 职责 |
|------|------|------|
| `alembic/versions/<rev>_rbac_v2.py` | 新增 | 唯一迁移（**仅 DDL**）：`users` 加两列 → `roles` 加 `is_system` → 建 `conversation` / `conversation_message` 两张预留表；不含任何种子 DML |
| `src/modules/user/model.py` | 修改 | `failed_attempts`、`locked_until` 列映射 |
| `src/modules/role/model.py` | 修改 | `is_system` 列映射 |
| `src/modules/assistant/model.py` | 新增 | `Conversation`（继承 `BaseModel`）与 `ConversationMessage`（继承 `Base`，仅 `id`/`created_at`）的 ORM 声明（仅模型，无服务/路由引用） |
| `alembic/env.py` | 修改 | 导入 `src.modules.assistant.model`，保证 autogenerate 能发现两张新表 |
| `init_data.py` | 修改 | ① 导入 `src.modules.assistant.model`（`Base.metadata.create_all` 才会建两张预留表）；② `ROLE_DEFS`：admin=系统管理员、operator=运营人员、**user=普通用户（新增）**；`PERM_DEFS` 增 32 个操作码 + 1 个 `*` 行（`全部权限`）；③ `seed_auth` 由"users 非空即整体短路"改为**逐项幂等 ensure**：角色/权限按唯一键 `code` 判存在（缺则插入，并回刷 admin/operator 的 `name` 与三角色 `is_system=true`）、`role_permissions` 按 §6.6 补齐（缺则插入，不删存量绑定）、admin 用户不存在才创建 |
| `bootstrap_db.py` | 修改 | ① 情况 3（升级路径）：`upgrade head` 前先读 `alembic_version` 当前值，`upgrade head` 后**仅当版本值变化**才执行一次 `init_data.py`（版本未变则跳过、只打日志，避免每次启动复活被管理员取消的默认绑定）；② 情况 2（有数据但缺 `alembic_version`）：由直接 `stamp head` 改为 `stamp <本迁移的 down_revision>` → `upgrade head` → `init_data.py`（版本已变化，跑一次）；无数据仍走 `build_fresh`（`init_data.py` → `stamp head`）；③ 注释写明三条路径顺序与"种子只在版本变化时补跑"的原因 |

## Review Focus

1. **SQLite / MySQL 双兼容（DDL）**：`ALTER TABLE` 加 `NOT NULL DEFAULT` 列、布尔默认值（`server_default=sa.false()`）、建表外键与索引在两种方言下均可执行；迁移内不出现 `INSERT`/`UPDATE` 等 DML。两张预留表的 `id` 必须写 `sa.BigInteger().with_variant(sa.Integer, "sqlite")`（与 `src/core/base_model.py` 一致），否则 SQLite 升级路径建出的表主键不能用、插入报错。
2. **存量数据升级**：已有 users/roles 行在新列下正确回填（`failed_attempts=0`、`locked_until=NULL`、`is_system` 默认 false）；随后 `init_data.py` 幂等 ensure 把 `is_system` 回刷为 true、补齐 32 个新操作码、`*` 行、`user` 角色与 §6.6 矩阵——升级路径不依赖手工操作。
3. **迁移与种子顺序/幂等**：全新库（`init_data.py` → `stamp head`）与存量库（`upgrade head` → `init_data.py`）得到同一目标态；`init_data.py` 重复执行、迁移重复执行均不产生重复行；迁移不依赖种子数据存在，种子在加列之后执行。**日常启动（版本未变）不得再跑 `init_data.py`**：`start.bat` 每次启动都调 `bootstrap_db.py`，若每次启动都 ensure 角色矩阵，会把管理员在角色管理页主动取消的默认绑定自动补回（因此升级路径只在 `alembic_version` 变化时补跑一次）。
4. **预留表漏建**：若 `alembic/env.py` 或 `init_data.py` 未导入 `src.modules.assistant.model`，autogenerate / `create_all` 会漏表——T1 验收用「两张表存在且可写」断言兜底（两条路径都验）。
5. **外键级联**：`user_roles`/`role_permissions` 的 `ON DELETE CASCADE` 在 SQLite 需开启 `PRAGMA foreign_keys=ON`；`conversation`/`conversation_message` 外键删除策略在迁移中显式声明（默认不级联，删除行为由二期业务决定）。
6. **字段与 PRD §11 对齐**：`conversation_message` 无 `updated_at`（不继承 `BaseModel`）；`token_count` 默认 0；`cost` 为 `DECIMAL(10,4)` 默认 `0.0000`；`status` 仅可枚举 `inactive|closed`，其默认值 `'inactive'` 为计划自拟（PRD §11 未指定），须向所有者确认后定稿。

## 实施任务

- [ ] **T1 迁移定稿（一次 revision，仅 DDL）**
  - op 顺序：① `users` 加 `failed_attempts`/`locked_until` → ② `roles` 加 `is_system` → ③ 建 `conversation` → ④ 建 `conversation_message`。迁移内**不写任何种子 DML**（种子归 `init_data.py`，PRD §8）。两张新表的 `id` 列写 `sa.BigInteger().with_variant(sa.Integer, "sqlite")`，`primary_key=True, autoincrement=True`，与 `src/core/base_model.py` 一致；`conversation_message` 不建 `updated_at` 列。
  - 验收（三条路径都要过）：
    - 全新库：`bootstrap_db.py`（`init_data.py` → `stamp head`）后 `PRAGMA table_info(users)` 含 `failed_attempts`/`locked_until`、`roles` 含 `is_system`、两张预留表存在**且各插入 1 行成功（验证 SQLite 主键自增）**、`permissions` 共 45 行（含 `*` 行）、3 个角色（admin=系统管理员 / operator=运营人员 / user=普通用户，`is_system` 均 true）、角色矩阵绑定数 admin=45 行（含 `*`）、operator=26、user=11；
    - 存量库：构造 V1 库（`alembic_version` 停在上一 revision、`users` 非空）→ 运行 `bootstrap_db.py` → 上述断言语义同样成立（新列、45 行权限、3 角色、矩阵补齐、**预留表在升级路径下也可插入**）；
    - 缺版本表的老库：有数据、无 `alembic_version` → `bootstrap_db.py` → 走 `stamp <down_revision>` + `upgrade head` + `init_data.py` → 同样断言成立；
    - 幂等：`bootstrap_db.py` / `init_data.py` 重复执行不产生重复行；**版本未变时重复运行 `bootstrap_db.py` 不再执行 `init_data.py`**（删掉某条默认 `role_permissions` 绑定后再次启动，该绑定保持被删除状态、不复活）。
  - 说明：**不以"空库直接 `alembic upgrade head`"为验收**——历史迁移使用 `sa.text('now()')` 等 SQLite 不兼容方言，全新库路径以 `init_data.py` 的 `create_all` + `stamp head` 为准。
- [ ] **T2 `init_data.py` 幂等更新规格**
  - `ROLE_DEFS`：admin（系统管理员）、operator（运营人员）、**user（普通用户，只读）**。
  - `PERM_DEFS`：存量 12 行（7 操作码 + 5 通配）+ 新增 32 个操作码 + `*` 行（`code='*'`、`name='全部权限'`）= 45 行。
  - `seed_auth`：删除 `if _count(User): return` 整体短路，改为逐项 ensure——角色按 `code` 存在则补刷 `name`/`is_system`；权限按 `code` 缺失才插入；`role_permissions` 按 §6.6 补齐缺失绑定（admin=全部 45 行含 `*`、operator=26 码、user=11 码）；admin 用户不存在才创建。
  - 顶部导入 `src.modules.assistant.model`（确保 `create_all` 建两张预留表）。
  - 执行时机（与 `bootstrap_db.py` 联动）：全新库 `build_fresh` 必跑；存量库升级路径仅当 `alembic_version` 实际变化时触发一次；日常启动版本未变**不跑**（见 Review Focus 3）。
  - 验收：全新库跑 `bootstrap_db.py`（内含 `init_data.py`）后满足 PRD §12 第 7 条断言（3 角色、细化权限码、两张预留表空表存在）；重复执行两次数据不重复。
- [ ] **T3 SQLite/MySQL 双兼容自查**
  - 逐列核对：`BOOL` 在 SQLite 存 0/1（ORM 层 `Mapped[bool]` 处理，两库均可）；`DATETIME NULL` 默认 None；无 `ENUM`、无 `JSON` 列、无数据库专有索引；种子 DML 走 ORM 会话，不使用方言专有语法。
  - 验收：全新库（SQLite）与存量库升级（SQLite）均通过；有 Docker 时 MySQL 8 同样通过。
- [ ] **T4 提交**（走 `/rongchuang-review-commit-push`，commit 消息按项目约定由用户指定）

## 风险与注意

1. **种子不入迁移 → 存量库靠升级路径补跑 `init_data.py`**：PRD §8 定"迁移只加列建表、权限种子由 `init_data.py` 幂等承载"。若 `bootstrap_db.py` 升级路径不跑 `init_data.py`，老库就永远拿不到 32 个新操作码、`*` 行、`user` 角色与 `is_system` 回刷（第一轮审查的高严重度问题）。因此本计划把"升级路径追加一次幂等 `init_data.py`（仅 `alembic_version` 变化时触发）"作为硬要求；入口仍是 `bootstrap_db.py`，用户命令不变，日常启动不重复跑种子（见 Review Focus 3）。
2. 历史迁移含 `sa.text('now()')`，SQLite 下空库直接 `alembic upgrade head` 会失败——全新库必须走 `bootstrap_db.py` 的 `init_data.py` + `stamp head` 路径，存量库从上一 revision 增量升级不受影响。
3. 预留表建了无引用：autogenerate 依赖 `alembic/env.py` 导入、全新库 `create_all` 依赖 `init_data.py` 导入，两处漏一个就会缺表——T1 验收三条路径都含「两张表存在」断言兜底；表名沿用 PRD §11 单数命名。
4. `ConversationMessage` 不继承 `BaseModel`（无 `updated_at`），是刻意的与 PRD §11 字段表对齐；若执行期误用 `BaseModel`，需回改。
5. **被管理员取消的默认绑定会在下次版本升级时被补回**：`init_data.py` 的 ensure 无法区分"从未授予"与"被管理员主动移除"。只在 `alembic_version` 变化时补跑可保证日常启动不复活；但下一次带新迁移的版本升级仍会按 §6.6 补齐缺失绑定（一次性）。若所有者要求"管理员移除即永久生效"，执行期需把 ensure 收紧为"仅对本次新增的权限码/角色补绑定"；本计划先按 PRD §6.6 目标态 ensure。
6. **PRD §8 "`bootstrap_db.py` 流程不变"的口径**：本计划把"流程不变"理解为**用户入口命令不变**（仍由 `start.bat` 调 `bootstrap_db.py`），但其内部情况 2/3 必须追加种子补跑，否则存量库永远拿不到 32 个新操作码、`*` 行、`user` 角色与 `is_system` 回刷。若所有者坚持脚本内部逻辑一字不改，则存量库需手工执行一次 `init_data.py`——列为待确认项（见文末附录）。

## 附：待所有者确认事项清单（跨 5 份计划统一汇总）

> 以下为计划自拟或对 PRD 的解释口径，**不是 PRD 原文**；均不阻塞计划书交付，执行期按所有者裁决同步回改对应文档。

| # | 事项 | 计划默认口径 | PRD 依据 / 冲突点 | 涉及文件 |
|---|------|--------------|-------------------|----------|
| 1 | `conversation.status` 默认值 | `'inactive'` | PRD §11 仅列 `status(inactive/closed)`，未给默认值 | db-design（ER、Review Focus 6）、assistant |
| 2 | 预留表类型/长度/可空/默认值 | `varchar20/200`、`TEXT`、`DECIMAL(10,4)`、`NOT NULL`、`token_count=0`、`cost=0.0000`、`agent_id/user_id` 外键 | PRD §11 仅给字段名与 `status`/`role` 枚举 | db-design（ER 注）、assistant（Review Focus 1） |
| 3 | `bootstrap_db.py` 内部改造 | 情况 2/3 追加一次性 `init_data.py`（仅 `alembic_version` 变化时） | PRD §8 写"`bootstrap_db.py` 流程不变"——本计划理解为入口命令不变 | db-design（Review Focus 3、风险 6） |
| 4 | 升级补跑种子与管理员手动改绑定的冲突 | 仅在版本变化时补齐缺失绑定（可能一次性补回此前被管理员取消的默认绑定） | PRD 未规定 | db-design（风险 5） |
| 5 | `user` 角色权限范围 | 按 §6.6 的 11 码 | PRD §3 表述较简（"各模块 `:list` + `user:list`"） | permission（风险 5） |
| 6 | `role:manage` 与 `permission:manage` 语义 | 角色增删改/分配权限=`role:manage`，权限增删改=`permission:manage`；`role:assign` 存量码无端点 | PRD §6.1 说明栏只写 `role:manage` | permission（风险 6） |
| 7 | F-C2 无码菜单与"admin 全量可见" | 无码菜单对含 admin 在内所有人不渲染；"全量"= 全部带码菜单项 + 工作台 | PRD F-C2 默认策略与验收栏字面存在张力 | permission（风险 7、菜单映射） |
| 8 | 工作台"始终可见" | 唯一无码仍显示的菜单项 | PRD F-C2 未明说工作台无码仍可见 | permission（菜单映射）、ui（v10 侧边栏说明） |
| 9 | 重复登出语义 | 同一 token 第二次登出返回 401（黑名单命中），不幂等 200 | PRD 未规定 | auth（T3 验收、Review Focus 4） |
