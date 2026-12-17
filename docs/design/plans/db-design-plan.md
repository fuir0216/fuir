# 数据库设计实施计划书（RBAC V2）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Spec**: [docs/prd/PROJECT_SPEC_V2.md](../../prd/PROJECT_SPEC_V2.md) §8 数据模型变更、§11 智能助手预留表；下文"PRD"均指该文档
> **交付形式**: 纯文档计划书，不含代码实现；核心交付物为**概念模型（类图）+ 物理模型（ER 图）**
>
> **Goal**: 给出 V2 全部数据变更的正式设计：认证加列、内置角色标记、权限码与角色矩阵种子目标态、智能助手预留表，一次 Alembic 迁移收口。
>
> **Architecture**: 本地开发用 SQLite（`sqlite+aiosqlite:///./chenguang.db`，MySQL 为可选 Docker 服务），故所有 DDL/DML 必须 SQLite/MySQL 双兼容（不用数据库专有类型与方言语法）。ORM 走 SQLAlchemy 2.0 声明式（`src/modules/*/model.py`），迁移走 Alembic 单一 revision。
>
> **Tech Stack**: SQLAlchemy 2.0 async + Alembic；ORM 基类 `BaseModel`（自带 `id/created_at/updated_at`）。

## Global Constraints

- 本地 SQLite + 可选 MySQL（Docker）双兼容；fakeredis 内存缓存。
- **两条建库路径**（`bootstrap_db.py` 既有逻辑）：
  - **全新库**：`bootstrap_db.py` → `init_data.py`（`Base.metadata.create_all` 建全表 + 幂等种子）→ `alembic stamp head`。历史迁移含 `sa.text('now()')` 等 SQLite 不兼容方言，**空库直接 `alembic upgrade head` 不可行，也不是验收口径**。
  - **存量库**：`bootstrap_db.py` → `alembic upgrade head`（从上一 revision 升到新 revision）。本 revision 同时承载结构 DDL 与种子 DML（对齐 PRD §8"一次 Alembic 迁移（三张表加列 + 权限种子）"），升级路径不依赖 `init_data.py`。
- 新表/新列由**一次** Alembic revision 承载；种子 DML 必须幂等（先按唯一键查存在，缺则插入，不删存量绑定）。
- 所有 ORM 模型继承 `BaseModel`；`M:N` 用复合主键关联表 + `lazy="selectin"`。**唯一例外**：`ConversationMessage` 消息不可变且 PRD §11 字段表无 `updated_at`，故继承 `Base` 并只声明 `id`/`created_at`（不继承 `TimestampMixin`）。
- commit 单行中文摘要；交付走 `/rongchuang-review-commit-push`。

## 模块定位与依赖

- 上游：`rbac-auth-plan.md`（users 加列）、`rbac-permission-plan.md`（roles 加列 + 权限种子矩阵）。
- 本模块职责：把两个模块的表变更**汇总成唯一一份数据库设计**（类图/ER 图/迁移顺序），避免两份计划各写各的迁移。
- 下游：`assistant-plan.md` 的预留表也落在本模块的迁移里。

## 变更清单（V2 全量，逐表）

| 表 | 变更 | 来源 |
|----|------|------|
| `users` | +`failed_attempts INT NOT NULL DEFAULT 0`；+`locked_until DATETIME NULL` | F-A2 登录锁定 |
| `roles` | +`is_system BOOLEAN NOT NULL DEFAULT false` | 内置角色禁删（code=10006） |
| `permissions`（数据） | 保留存量 5 个通配码（`agent:*` 等）；**新增 32 个操作级码**（`user:assign`、`role:manage`、`permission:manage` 各 1；agent×6、model×5、provider×2、prompt×5、knowledge×6、tool×5）；落库后 `permissions` 共 44 行（7 存量操作码 + 5 通配 + 32 新增；操作码合计 39，以 `rbac-permission-plan.md` 权限码体系表为准） | §6.1 |
| `roles`（数据） | 新增内置角色 `user`（`name='普通用户'`，`is_system=true`）；`admin`/`operator` 回刷 `is_system=true` | §3/§6.6 |
| `role_permissions`（数据） | 按 §6.6 目标态**补齐缺失绑定**（不删存量）：admin=全部权限行；operator=26 码（9 个 `:list` + agent:create/update/delete/publish/test + model:create/update/delete/test + prompt:create/update/publish + knowledge:create/doc/search + tool:create/test）；user=11 码（9 个 `:list` + knowledge:search + tool:test） | §6.6 |
| `conversation`（新表，预留） | `id, agent_id, user_id, status, title, created_at, updated_at` | §11 |
| `conversation_message`（新表，预留） | `id, conversation_id, role, content, token_count, cost, created_at`（无 `updated_at`） | §11 |

> 预留表**只建表**：新增 ORM 模型仅用于迁移声明与 `alembic/env.py` 导入，无服务/路由/前端引用（`assistant-plan.md`）。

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
        业务实体（V1 已有）
        created_by 为 varchar 字符串（用户名），非外键
    }
    class Conversation {
        +int id
        +int agent_id
        +int user_id
        +str status
        +str title
        预留：智能助手会话
    }
    class ConversationMessage {
        +int id
        +int conversation_id
        +str role
        +str content
        +int token_count
        +float cost
        预留：会话消息（无 updated_at）
    }
    User "1" --> "0..*" Role : user_roles
    Role "1" --> "0..*" Permission : role_permissions
    User "1" --> "0..*" Agent : created_by 按用户名字符串弱关联（无 FK 约束）
    Agent "1" --> "0..*" Conversation : 预留（agent_id FK）
    Conversation "1" --> "0..*" ConversationMessage : 预留（conversation_id FK）
    User "1" --> "0..*" Conversation : 预留（user_id FK）
```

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
        varchar100 code UK "资源:操作 | 资源:*"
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
        varchar20 status "NOT NULL DEFAULT 'inactive'，inactive|closed"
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

> 表名：沿用 PRD §11 命名 `conversation` / `conversation_message`（单数），与现有单数实体表风格一致；`conversation_message` 经 `conversation_id` 外键关联，且**不声明 `updated_at`**（`ConversationMessage` 继承 `Base` 而非 `BaseModel`，与 PRD §11 字段表一致）。`Agent.created_by` 实际为 `varchar` 字符串（存用户名），`Agent` 与 `User` 之间**无外键约束**，类图/ER 中不得画成 FK 关系。

## 文件结构

| 文件 | 动作 | 职责 |
|------|------|------|
| `alembic/versions/<rev>_rbac_v2.py` | 新增 | 唯一迁移：DDL（users/roles 加列、建 `conversation` / `conversation_message`）+ 幂等种子 DML（32 个操作码、`is_system` 回刷、`user` 角色、`role_permissions` 目标态补齐） |
| `src/modules/user/model.py` | 修改 | `failed_attempts`、`locked_until` 列映射 |
| `src/modules/role/model.py` | 修改 | `is_system` 列映射 |
| `src/modules/assistant/model.py` | 新增 | `Conversation`（继承 `BaseModel`）与 `ConversationMessage`（继承 `Base`，仅 `id`/`created_at`）的 ORM 声明（仅模型，无服务/路由引用） |
| `alembic/env.py` | 修改 | 导入 `src.modules.assistant.model`，保证 autogenerate 能发现两张新表 |
| `init_data.py` | 修改 | `ROLE_DEFS` 增 `user`（普通用户）；`PERM_DEFS` 增 32 个操作码；`seed_auth` 由"整体短路"改为**逐项幂等 ensure**（角色/权限按唯一键存在即跳过；`role_permissions` 按 §6.6 补齐；admin 用户不存在才创建） |
| `bootstrap_db.py` | 修改（仅注释） | 升级路径说明：新 revision 已含种子 DML，无需额外跑 `init_data.py`；全新库路径仍为 `init_data.py` → `stamp head` |

## Review Focus

1. **SQLite / MySQL 双兼容**：`ALTER TABLE` 加 `NOT NULL DEFAULT` 列、布尔默认值（`server_default=sa.false()`/`sa.true()`）、建表外键、索引名冲突在两种方言下均可执行；种子 DML 不得使用 `INSERT IGNORE` / `ON CONFLICT` 等方言语法，统一"先查后插"。
2. **存量数据升级**：已有 users/roles 行在新列下正确回填（`failed_attempts=0`、`locked_until=NULL`、`is_system` 对 admin/operator 回刷为 true）；存量库经 `alembic upgrade head` 后拿到 32 个新操作码、`user` 角色与 §6.6 矩阵（升级路径不依赖 `init_data.py`）。
3. **迁移与种子幂等**：全新库（`init_data.py` → `stamp head`）与存量库（`upgrade head`）得到同一目标态；`init_data.py` 重复执行、迁移异常重跑均不产生重复行；迁移 DML 不依赖种子数据预先存在。
4. **预留表漏建**：若 `alembic/env.py` 未导入预留模型，autogenerate 会漏表——T1 验收用「两张表存在且可写」断言兜底。
5. **外键级联**：`user_roles`/`role_permissions` 的 `ON DELETE CASCADE` 在 SQLite 需开启 `PRAGMA foreign_keys=ON`；`conversation`/`conversation_message` 外键删除策略在迁移中显式声明（默认不级联，删除行为由二期业务决定）。
6. **字段与 PRD §11 对齐**：`conversation_message` 无 `updated_at`（不继承 `BaseModel`）；`status` 默认 `'inactive'`；`token_count` 默认 0；`cost` 为 `DECIMAL(10,4)` 默认 `0.0000`。

## 实施任务

- [ ] **T1 迁移定稿（一次 revision 内的 op 顺序：DDL → 种子 DML）**
  - 顺序：① `users` 加两列 → ② `roles` 加 `is_system` → ③ 建 `conversation` → ④ 建 `conversation_message` → ⑤ 按 `code` 存在性补插 32 个操作级权限码 → ⑥ `roles.is_system` 回刷 admin/operator 为 true，缺 `user` 角色则插入（`name='普通用户'`、`is_system=true`） → ⑦ `role_permissions` 按 §6.6 补齐缺失绑定（admin=全部权限行，operator=26 码，user=11 码；只插不删）。
  - 验收（两条路径都要过）：
    - 全新库：`bootstrap_db.py`（`init_data.py` → `stamp head`）后 `PRAGMA table_info(users)` 含 `failed_attempts`/`locked_until`、`roles` 含 `is_system`、两张预留表存在且可插入、`permissions` 共 44 行、3 个角色（`user` 名为"普通用户"）、角色矩阵勾选数 operator=26 / user=11、admin 全量；
    - 存量库：构造 V1 库（`alembic_version` 停在上一 revision、`users` 非空）→ 运行 `bootstrap_db.py` → 上述断言语义同样成立（新列、44 行权限、3 角色、矩阵补齐）；
    - 幂等：`bootstrap_db.py`/`init_data.py` 重复执行不产生重复行。
  - 说明：**不以"空库直接 `alembic upgrade head`"为验收**——历史迁移使用 `sa.text('now()')` 等 SQLite 不兼容方言，全新库路径以 `init_data.py` 的 `create_all` + `stamp head` 为准。
- [ ] **T2 `init_data.py` 幂等更新规格**
  - `ROLE_DEFS`：admin（管理员）、operator（运营人员）、**user（普通用户，只读）**；`PERM_DEFS`：补全 §6.1 全部 39 个操作码（新角色/新码按唯一键 `code` 判存在）。
  - `seed_auth`：删除 `if _count(User): return` 整体短路，改为逐项 ensure——角色、权限、`role_permissions`（按 §6.6 补齐）、admin 用户（不存在才创建）各自判存在；重复执行幂等（跑两次数据不重复）。
  - 验收：全新库跑 `bootstrap_db.py`（内含 `init_data.py`）后 PRD §12 第 7 条断言成立（3 角色、细化权限码、两张预留表空表存在）。
- [ ] **T3 SQLite/MySQL 双兼容自查**
  - 逐列核对：`BOOL` 在 SQLite 存 0/1（ORM 层 `Mapped[bool]` 处理，两库均可）；`DATETIME NULL` 默认 None；无 `ENUM`、无 `JSON` 列、无数据库专有索引；DML 全部走 SQLAlchemy Core/`op.get_bind()` 参数化"先查后插"，无方言专有语法。
  - 验收：全新库（SQLite）与存量库升级（SQLite）均通过；有 Docker 时 MySQL 8 同样通过。
- [ ] **T4 提交**（走 `/rongchuang-review-commit-push`，commit 消息按项目约定由用户指定）

## 风险与注意

1. **种子随迁移落库（对齐 PRD §8）**：迁移同时含 DDL 与幂等种子 DML（先查后插），解决了"存量库升级拿不到新权限码/user 角色/is_system 回刷"的问题；`init_data.py` 保留为全新库路径与重复执行幂等路径。注意 `bootstrap_db.py` 的升级路径只跑 `alembic upgrade head`、**不跑 `init_data.py`**，因此种子漏进迁移会直接导致存量库缺权限码——T1 的存量库验收项即为兜底。
2. 历史迁移含 `sa.text('now()')`，SQLite 下空库直接 `alembic upgrade head` 会失败——全新库必须走 `bootstrap_db.py` 的 `init_data.py` + `stamp head` 路径，存量库从上一 revision 增量升级不受影响。
3. 预留表建了无引用：autogenerate 依赖 `alembic/env.py` 导入两张预留表模型，遗漏则迁移缺表——T1 验收含「两张表存在」断言兜底；表名沿用 PRD §11 单数命名。
4. `ConversationMessage` 不继承 `BaseModel`（无 `updated_at`），是刻意的与 PRD §11 字段表对齐；若执行期误用 `BaseModel`，需回改。
