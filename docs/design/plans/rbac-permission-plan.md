# RBAC 授权模块实施计划书

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Spec**: [docs/prd/PROJECT_SPEC_V2.md](../../prd/PROJECT_SPEC_V2.md) §6（F-B1~F-B5）、§7（F-C1~F-C3）、§3 角色矩阵；下文"PRD"均指该文档
> **交付形式**: 纯文档计划书，不含代码实现
>
> **Goal**: 回答"某用户是否有操作某资源的权限"——后端操作级权限判定 + 前端按权限收敛，`is_superuser` 直通。
>
> **Architecture**: 前后端分离。安全边界全部在后端：新增依赖工厂 `require_permission(*codes)` 挂到全部业务路由（token 有效 → 用户启用 → `is_superuser` 直通 → 权限码集合匹配，OR 语义，全等 + 前缀通配）；前端只负责体验层收敛（菜单/按钮按码过滤、403 统一提示），**不作为安全边界**。
>
> **Tech Stack**: FastAPI 依赖注入（`Depends`）；前端 React 19 + TypeScript 严格模式，权限缓存与 `tokenStorage` 同层（`app/src/services/api/`）。

## Global Constraints

- 前后端分离；前端仅 PC。
- 安全边界的权限判定只存在于 `require_permission` 内部；`is_superuser` 直通逻辑仅后端守卫内部，前端无感知（前端只消费 `/auth/permissions` 的展开结果做体验层收敛，F-C1~C3）。
- 统一响应 `ResponseSchema`；本模块引入 401/403 真实 HTTP 状态（PRD §6.4）：`src/core/exceptions.py` 的 `BizException` 处理器按 `code ∈ {401, 403}` 映射为对应 HTTP 状态（该映射归 `rbac-auth-plan.md` T3 落地，是本模块的共同前置，非本模块改动）；缺 Authorization 头同样返回统一体 `{"code":401,"message":"未登录或 token 已过期"}`（`oauth2_scheme` 设 `auto_error=False`，由守卫/`get_current_payload` 抛 `BizException(401)`），不是 FastAPI 默认的 `{"detail":...}`。
- commit 单行中文摘要；交付走 `/rongchuang-review-commit-push`。

## 模块定位与依赖

- 上游：认证模块（`get_current_user`、`get_current_payload`、`jti` 黑名单、`BizException` 的 401/403 HTTP 状态映射，均归 `rbac-auth-plan.md` T3）；user/role/permission 三模块（数据）。
- 下游：前端 `permissionStore`（§7）、`ui-prototype-plan.md` 的 403 页。
- 顺序约束：**认证模块先于（或并行于）本模块**——本模块的 `require_permission` 复用认证模块的 `get_current_user` 与 401/403 状态映射，`GET /auth/permissions` 落在 `auth/api.py` 并依赖其登录态；认证的 T3（登出、异常映射、`auto_error=False`）只依赖 `jwt_utils`/`deps`/`exceptions`/Redis，**不依赖本模块**（单向依赖，无循环）。

## 权限码体系（PRD §6.1 全表，操作级）

| 模块 | 权限码 |
|------|--------|
| user | `user:list` `user:create` `user:update` `user:delete` `user:assign`（新增） |
| role | `role:list` `role:assign` `role:manage`（新增） |
| permission | `permission:list` `permission:manage`（新增） |
| agent | `agent:list` `agent:create` `agent:update` `agent:delete` `agent:publish` `agent:test` |
| model | `model:list` `model:create` `model:update` `model:delete` `model:test` |
| provider | `provider:list` `provider:manage` |
| prompt | `prompt:list` `prompt:create` `prompt:update` `prompt:delete` `prompt:publish` |
| knowledge | `knowledge:list` `knowledge:create` `knowledge:update` `knowledge:delete` `knowledge:doc` `knowledge:search` |
| tool | `tool:list` `tool:create` `tool:update` `tool:delete` `tool:test` |
| 全局 | `*`（全通配行：`permissions.code='*'`、`name='全部权限'`，**admin 角色持有**；V1 无此存量行，V2 新增） |
| assistant | `assistant:chat`（**预留**：不入 §6.6 角色矩阵、不建端点；执行期在 `src/core/permissions.py` 顶部以常量注释占位，见 `assistant-plan.md` T2） |

> 权限行合计（PRD §8 目标态）：**45 行** = 39 个操作码（§6.1 全表）+ 5 个存量模块通配码（`agent:*` 等）+ 1 个全局 `*` 行；种子由 `init_data.py` 幂等 ensure，**不入迁移**。

**匹配规则**：
- 权限码命中按"全等 + 前缀通配"判定：持有 `agent:*` 等价持有 agent 全部 6 码（V1 存量通配码继续有效）；`"*"` 命中一切（superuser 直通、admin 角色的 `*` 行、`["*"]` 返回）。
- 展开规则 `expand(codes)`：集合含 `"*"` → 返回 `["*"]`；`<模块>:*` → 展开为该模块在 §6.1 的全部操作码；未知模块通配码原样保留（不匹配任何操作码）。
- 前端 `can(code)` 与后端判定同规则：`"*"` 命中；全等命中；`<模块>:*` 命中同模块码。
- `require_permission(*codes)` 为 OR 语义（任一命中即放行）；全部未命中时 `message = "无 {codes[0]} 权限"`（固定取入参第一个码）。
- 本期无对应后端端点的码（保留在种子中，**不算漏挂**）：`user:update`（无 PUT /users/{id}）、`role:assign`（V1 存量，分配角色走 `user:assign`）——仅 admin 持有（不在 operator/user 矩阵）；`agent:test`、`model:test`（后端 api.py 无 test 端点）——按 PRD §6.6 由 operator 持有。

## 功能规格

| 编号 | 需求 | 验收标准 |
|------|------|----------|
| F-B1 | 守卫工厂 `require_permission(*codes)`，四级校验链（token → 用户 → superuser 直通 → 码匹配） | 无权限调 `POST /api/v1/agents` → HTTP 403 + `{"code":403,"message":"无 agent:create 权限"}` |
| F-B2 | 全部业务路由按下方「路由→权限码映射表」挂守卫（读=`:list`，写=对应操作码） | OpenAPI 遍历：每个业务端点都要求 Bearer；`user` 角色（矩阵无 `model:delete`）调 `DELETE /api/v1/models/{id}` → HTTP 403（operator 持有该码，默认数据下应 200，见 §6.6） |
| F-B3 | `GET /auth/permissions` 返回当前用户展开后的权限码集合（superuser 或持有 `*` → `["*"]`） | operator 返回 26 个码（9 个 `:list` + agent 5 + model 4 + prompt 3 + knowledge 3 + tool 2）；admin 返回 `["*"]`（种子 admin 用户 `is_superuser=true`，且 admin 角色持有 `*` 行） |
| F-B4 | 端到端测试三态（200/401/403） | `pytest` 全绿 |
| F-B5 | 漏挂守卫启动告警：路由注册期扫描，业务端点无 `require_permission` → loguru WARNING 打印方法+路径 | 故意留裸端点，启动日志出现该路径 |
| F-C1 | 前端 `permissionStore`（登录后拉 `/auth/permissions` 缓存，退出清除） | 断点可见写入与清除 |
| F-C2 | `DashboardLayout` 侧边栏按码过滤菜单/分组（映射见下） | operator 无 `model:list` 时"模型管理"菜单项不渲染；admin 全量可见 |
| F-C3 | `usePermission` hook（`can("agent:create")`）控制按钮显隐；无权限页面直连 URL / 操作触达 403 → 统一 403 提示不白屏 | 手工调用隐藏按钮对应接口 → 页面 403 提示 |

## 路由 → 权限码映射表（执行期唯一对照，共 73 个业务端点）

> 所有路径前缀 `/api/v1`；下表每行对应 `src/modules/<模块>/api.py` 的一个端点（与现有代码逐一核对，共 9 个 `api.py`、73 个路由）。**其中 72 个端点挂 `require_permission` 权限守卫；`/users/me` 仅要求登录态（`get_current_user`，不挂权限码）**。F-B5 白名单按路径匹配（`/api/v1/captcha` 同时覆盖 GET/POST）。
>
> **本表即 PRD §6.2 F-B2 所引用的「预置映射裁定」**：读端点=`:list` 码、写端点=对应操作码；`start`/`stop`/`publish`/`rollback` 等生命周期动作归 `agent:publish` / `prompt:publish`；`enable`/`disable` 归 `tool:update`；`/auth/logout`、`/auth/permissions`、`/users/me` 为登录态端点，不挂权限码。

### user（`/users`，8）

| 方法 | 路径 | 权限码 |
|------|------|--------|
| POST | `/users` | `user:create` |
| GET | `/users/search` | `user:list` |
| GET | `/users/me` | 登录态（`get_current_user`，无权限码） |
| GET | `/users/{user_id}` | `user:list` |
| GET | `/users` | `user:list` |
| PUT | `/users/{user_id}/roles` | `user:assign` |
| GET | `/users/{user_id}/roles` | `user:list` |
| DELETE | `/users/{user_id}` | `user:delete` |

### role（`/roles`，7）

| 方法 | 路径 | 权限码 |
|------|------|--------|
| GET | `/roles/search` | `role:list` |
| POST | `/roles` | `role:manage` |
| GET | `/roles/{role_id}` | `role:list` |
| GET | `/roles/` | `role:list` |
| PUT | `/roles/{role_id}` | `role:manage` |
| DELETE | `/roles/{role_id}` | `role:manage` |
| PUT | `/roles/{role_id}/permissions` | `role:manage` |

### permission（`/permissions`，6）

| 方法 | 路径 | 权限码 |
|------|------|--------|
| GET | `/permissions/search` | `permission:list` |
| GET | `/permissions/{permission_id}` | `permission:list` |
| GET | `/permissions/` | `permission:list` |
| POST | `/permissions` | `permission:manage` |
| PUT | `/permissions/{permission_id}` | `permission:manage` |
| DELETE | `/permissions/{permission_id}` | `permission:manage` |

### agent（`/agents`，10）

| 方法 | 路径 | 权限码 |
|------|------|--------|
| POST | `/agents` | `agent:create` |
| GET | `/agents` | `agent:list` |
| GET | `/agents/{agent_id}` | `agent:list` |
| PUT | `/agents/{agent_id}` | `agent:update` |
| DELETE | `/agents/{agent_id}` | `agent:delete` |
| POST | `/agents/{agent_id}/start` | `agent:publish` |
| POST | `/agents/{agent_id}/stop` | `agent:publish` |
| POST | `/agents/{agent_id}/publish` | `agent:publish` |
| GET | `/agents/{agent_id}/versions` | `agent:list` |
| POST | `/agents/{agent_id}/rollback` | `agent:publish` |

### model（`/models`，5）

| 方法 | 路径 | 权限码 |
|------|------|--------|
| POST | `/models` | `model:create` |
| GET | `/models` | `model:list` |
| GET | `/models/{model_id}` | `model:list` |
| PUT | `/models/{model_id}` | `model:update` |
| DELETE | `/models/{model_id}` | `model:delete` |

### provider（`/providers`，6）

| 方法 | 路径 | 权限码 |
|------|------|--------|
| POST | `/providers` | `provider:manage` |
| GET | `/providers` | `provider:list` |
| GET | `/providers/{provider_id}` | `provider:list` |
| PUT | `/providers/{provider_id}` | `provider:manage` |
| DELETE | `/providers/{provider_id}` | `provider:manage` |
| POST | `/providers/{provider_id}/test` | `provider:manage` |

### prompt（`/prompts`，8）

| 方法 | 路径 | 权限码 |
|------|------|--------|
| POST | `/prompts` | `prompt:create` |
| GET | `/prompts` | `prompt:list` |
| GET | `/prompts/{prompt_id}` | `prompt:list` |
| PUT | `/prompts/{prompt_id}` | `prompt:update` |
| DELETE | `/prompts/{prompt_id}` | `prompt:delete` |
| POST | `/prompts/{prompt_id}/publish` | `prompt:publish` |
| GET | `/prompts/{prompt_id}/versions` | `prompt:list` |
| POST | `/prompts/{prompt_id}/rollback` | `prompt:publish` |

### knowledge（`/knowledge-bases`，15）

| 方法 | 路径 | 权限码 |
|------|------|--------|
| POST | `/knowledge-bases` | `knowledge:create` |
| GET | `/knowledge-bases` | `knowledge:list` |
| GET | `/knowledge-bases/{kb_id}` | `knowledge:list` |
| PUT | `/knowledge-bases/{kb_id}` | `knowledge:update` |
| PUT | `/knowledge-bases/{kb_id}/config` | `knowledge:update` |
| DELETE | `/knowledge-bases/{kb_id}` | `knowledge:delete` |
| POST | `/knowledge-bases/{kb_id}/documents` | `knowledge:doc` |
| GET | `/knowledge-bases/{kb_id}/documents` | `knowledge:list` |
| DELETE | `/knowledge-bases/{kb_id}/documents/{doc_id}` | `knowledge:doc` |
| POST | `/knowledge-bases/{kb_id}/documents/{doc_id}/retry` | `knowledge:doc` |
| GET | `/knowledge-bases/{kb_id}/documents/{doc_id}/segments` | `knowledge:list` |
| GET | `/knowledge-bases/{kb_id}/segments` | `knowledge:list` |
| PUT | `/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:doc` |
| DELETE | `/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:doc` |
| POST | `/knowledge-bases/{kb_id}/retrieval-test` | `knowledge:search` |

### tool（`/tools`，8）

| 方法 | 路径 | 权限码 |
|------|------|--------|
| POST | `/tools` | `tool:create` |
| GET | `/tools` | `tool:list` |
| GET | `/tools/{tool_id}` | `tool:list` |
| PUT | `/tools/{tool_id}` | `tool:update` |
| DELETE | `/tools/{tool_id}` | `tool:delete` |
| POST | `/tools/{tool_id}/enable` | `tool:update` |
| POST | `/tools/{tool_id}/disable` | `tool:update` |
| POST | `/tools/{tool_id}/test` | `tool:test` |

### 非业务端点（不挂权限码，扫描白名单）

| 方法 | 路径 | 守卫 |
|------|------|------|
| GET | `/health` | 无（白名单） |
| GET | `/captcha` | 无（白名单，取验证码图片） |
| POST | `/captcha` | 无（白名单，校验验证码） |
| POST | `/auth/login` | 无（白名单） |
| POST | `/auth/logout` | 登录态（`get_current_payload`，无权限码） |
| GET | `/auth/permissions` | 登录态（`get_current_user`，无权限码） |

## 侧边栏菜单 → 权限码映射（F-C2）

> 按 PRD F-C2「**默认策略**：无码菜单项（ApiKeys/Audit/Alerts/Settings、conversations、analytics）一律不渲染，二期再赋码」执行。

| 菜单项 | 路径 | 过滤条件 |
|--------|------|----------|
| 工作台 | `/` | 首页入口（非业务模块，无对应权限码）：**始终可见**（唯一例外，不计入 F-C2 的"无码菜单项"） |
| Agent管理 | `/agents` | `agent:list` |
| 模型管理 | `/models` | `model:list` |
| Prompt管理 | `/prompts` | `prompt:list` |
| 知识库 | `/knowledge` | `knowledge:list` |
| 工具管理 | `/tools` | `tool:list` |
| 对话日志 | `/conversations` | 无码 → **不渲染**（PRD F-C2 默认策略；后端 conversations 模块未立项——PRD §10 仅记录 dashboard 缺口，二期赋码后开放） |
| 数据统计 | `/analytics` | 无码 → **不渲染**（同上；后端 analytics 模块同样未立项，PRD §10 仅记录 dashboard 缺口） |
| 系统管理（分组） | `/system/*` | `user:list`（无则不显示分组） |
| ├ 用户管理 | `/system/users` | `user:list` |
| ├ 角色管理 | `/system/roles` | `role:list` |
| ├ 权限管理 | `/system/permissions` | `permission:list` |
| └ API密钥 / 审计日志 / 告警规则 / 系统配置 | `/system/*` | 无码 → **不渲染**（PRD F-C2 默认策略；后端端点未实现，二期赋码后开放） |

> admin 用户 `is_superuser=true` 返回 `["*"]`（且 admin 角色持有 `*` 行），`can()` 对 `"*"` 恒真，故全部带码菜单项 + 工作台可见，满足 F-C2「admin 全量可见」（"全量"指全部带权限码菜单项；无码菜单项按 PRD F-C2 默认策略对所有人不渲染）。

## 前端按钮级收敛映射（F-C3）

> 页面文件位于 `app/src/pages/`；按钮以 `usePermission().can(code)` 控制显隐（内置角色删除钮例外，按 `is_system` 置灰）。执行期以页面实际按钮对照本表，不得出现未列码的写操作按钮。

| 页面 | 按钮 | 权限码 |
|------|------|--------|
| `system/Users.tsx` | 添加用户 / 分配角色 / 删除用户 | `user:create` / `user:assign` / `user:delete`（`user:update` 本期页面无对应按钮、后端无对应端点，仅保留在种子中由 admin 持有） |
| `system/Roles.tsx` | 新建、编辑、删除角色，保存角色权限 | `role:manage`；内置角色（`is_system=true`）删除按钮置灰 + tooltip"内置角色不可删除" |
| `system/Permissions.tsx` | 新建、编辑、删除权限 | `permission:manage` |
| `agent/List.tsx`、`agent/Detail.tsx`、`agent/Create.tsx` | 新建 / 编辑 / 删除 / 发布、版本回滚 | `agent:create` / `agent:update` / `agent:delete` / `agent:publish` |
| `agent/Test.tsx` | 运行测试 | `agent:test` |
| `model/List.tsx`、`model/Create.tsx` | 新建 / 编辑 / 删除 | `model:create` / `model:update` / `model:delete` |
| `model/Test.tsx` | 测试调用 | `model:test` |
| `model/Providers.tsx` | 新建、编辑、删除供应商 | `provider:manage` |
| `prompt/List.tsx`、`prompt/Create.tsx` | 新建 / 编辑 / 删除 / 发布（含版本回滚） | `prompt:create` / `prompt:update` / `prompt:delete` / `prompt:publish` |
| `knowledge/List.tsx`、`knowledge/Create.tsx`、`knowledge/Detail.tsx`、`knowledge/Documents.tsx` | 新建 / 编辑 / 删除 / 上传与处理文档 | `knowledge:create` / `knowledge:update` / `knowledge:delete` / `knowledge:doc` |
| `knowledge/Test.tsx` | 检索测试 | `knowledge:search` |
| `knowledge/Segments.tsx` | 分段编辑（保存，调用 `PUT …/segments/{seg_id}`；页面当前无删除按钮，`DELETE` 端点见路由映射表） | `knowledge:doc`（与路由映射表一致；operator 持有该码） |
| `tool/List.tsx`、`tool/Create.tsx`、`tool/Detail.tsx` | 新建 / 编辑与启停 / 删除 / 测试 | `tool:create` / `tool:update` / `tool:delete` / `tool:test` |

> 列表页的"进入/查看"入口由路由守卫与菜单过滤保证（对应 `:list` 码）；`Settings.tsx` / `ApiKeys.tsx` / `Audit.tsx` / `Alerts.tsx` / `conversation/*` / `analytics/*` 按 F-C2 默认策略菜单不渲染，其按钮不做权限码改造（二期赋码）。

## UI 设计（静态原型层面）

| 原型 | 位置 | 设计输入 |
|------|------|----------|
| 403 无权限页 | `docs/design/ui/forbidden.html`（新增） | 与全站淡蓝设计体系一致（侧边栏/字体/间距/CSS 变量），中央占位：盾牌图标 + "无权限访问" + 所需权限码说明（mock `agent:delete`）+ "返回工作台"按钮；纯静态 mock |
| 权限管理页增强 | `docs/design/ui/system-permissions.html`（新增） | 权限管理区块：按模块分组的权限列表（45 行）+ 角色×权限勾选矩阵（40 行）；无权限操作按钮置灰 |

风格约束：沿用 v1 CSS 变量/字号/间距，纯静态内嵌 mock，不引入框架；细节规格以 `ui-prototype-plan.md` 为准。

## 数据库设计（本模块范围）

**概念模型（类图）**：

```mermaid
classDiagram
    class User {
        +int id
        +bool is_superuser
    }
    class Role {
        +int id
        +str code
        +bool is_system
    }
    class Permission {
        +int id
        +str code
        +str name
    }
    class PermissionSet {
        +Set codes
    }
    User --> Role : user_roles
    Role --> Permission : role_permissions
    User --> PermissionSet : 展开并应用通配后
```

> 概念说明：`PermissionSet` 是**内存概念（非数据表）**——`codes` = `expand(union(各角色.permissions.code))`，`is_superuser=true` 时固定为 `["*"]`。`Role.is_system` 为 V2 新增列：内置角色（admin/operator/user）为 `true`，删除时报 10006；`Permission.code` 形如 `资源:操作`、`资源:*` 或全局 `*`（admin 角色持有）。

**物理模型（ER，本模块相关表；`created_at`/`updated_at` 等全量字段以 `db-design-plan.md` 为准）**：

```mermaid
erDiagram
    users {
        bigint id PK
        bool is_superuser
    }
    roles {
        bigint id PK
        varchar100 code UK
        varchar100 name
        varchar200 description
        bool is_system "V2 新增，NOT NULL DEFAULT false；内置角色 true 时删除报 10006"
    }
    permissions {
        bigint id PK
        varchar100 code UK "资源:操作 | 资源:* | *（全局通配，admin 持有）"
        varchar100 name
        varchar200 description
    }
    user_roles {
        bigint user_id PK,FK
        bigint role_id PK,FK
    }
    role_permissions {
        bigint role_id PK,FK
        bigint permission_id PK,FK
    }
    users ||--o{ user_roles : ""
    roles ||--o{ user_roles : ""
    roles ||--o{ role_permissions : ""
    permissions ||--o{ role_permissions : ""
```

- `roles.is_system`：admin/operator/user 三个内置角色置 `true`，`DELETE /roles/{id}` 对 `is_system=true` 报 `code=10006 "内置角色不可删除"`。
- 权限种子目标态（PRD §6.6）：`permissions` 共 45 行（39 操作码 + 5 存量模块通配 + 1 个全局 `*` 行）；admin=全部 45 行（含 `*`），operator=全部 `:list` + `agent:create/update/delete/publish/test`、`model:create/update/delete/test`、`prompt:create/update/publish`、`knowledge:create/doc/search`、`tool:create/test`（共 26 码），user（名称"普通用户"）=全部 `:list` + `knowledge:search` + `tool:test`（共 11 码；PRD §3 对该角色描述较简，以 §6.6 的 11 码为准）。种子全部由 `init_data.py` 幂等 ensure、**不入迁移**（PRD §8），详见 `db-design-plan.md` T1/T2。

## 文件结构

| 文件 | 动作 | 职责 |
|------|------|------|
| `src/core/permissions.py` | 新增 | `require_permission(*codes)` 守卫工厂（产物带 `_permission_codes` 标记供扫描）、`expand()` / `matches()` 权限码匹配（唯一权限判定实现）、`assistant:chat` 预留常量注释 |
| `src/core/deps.py` | 复用（不改） | 复用认证 T3 产出的 `get_current_user` / `get_current_payload`（token → 黑名单 → 用户启用）与 401/403 映射；本模块不改该文件 |
| `src/main.py` | 修改 | F-B5：启动时扫描业务路由是否漏挂 `require_permission` 并 WARNING |
| `src/modules/{agent,model,provider,prompt,knowledge,tool,user,role,permission}/api.py` | 修改 | 按「路由→权限码映射表」为端点挂 `Depends(require_permission(...))`（9 个文件、73 个端点 = 72 个挂权限守卫 + `/users/me` 仅登录态） |
| `src/modules/role/service.py` | 修改 | 承接 `is_system` 业务校验：`delete_role` 在删除前查角色，`is_system=true` → 抛 `BizException(10006, "内置角色不可删除")`（HTTP 200，位于 `role:manage` 守卫 403 之后）；`create_role` 新建角色 `is_system` 恒为 `false`，`update_role` 不修改 `is_system`（通过 service 显式写死，不信任入参） |
| `src/modules/role/schema.py` | 修改 | `RoleRead` 增加 `is_system: bool`（`from_attributes` 自动映射，供前端置灰删除钮与展示"内置"标记）；`RoleCreate`/`RoleUpdate` **不新增** `is_system` 字段（Pydantic 默认忽略多余字段，接口无法伪造内置角色） |
| `app/src/services/api/system.ts` | 修改 | `BackendRole` 接口增加 `is_system: boolean`（与后端 `RoleRead` 对齐，否则 `strict` 下 `Roles.tsx` 读 `r.is_system` 报 TS2339） |
| `app/src/pages/system/Roles.tsx` | 修改 | 读取 `RoleRead.is_system`：`RoleRow` 接口增加 `is_system` 字段并由 `toRow` 从 `BackendRole` 透传（mock 的 `toRowMock` 按内置角色 `admin/operator/user` 或 `isSystem` 字段给出）；列表/详情展示"内置"徽标；`is_system=true` 时删除按钮置灰 + tooltip"内置角色不可删除"，点击不发起请求；业务校验仍以后端 10006 为准（前端仅体验层） |
| `src/modules/auth/api.py` | 修改 | 新增 `GET /auth/permissions`（登录态；返回规则见 T3） |
| `app/src/services/api/tokenStorage.ts` | 新增 | 从 `client.ts` 拆出的 `tokenStorage`（get/set/remove），供 `client.ts`、`permissionStore.ts`、`auth.ts` 共用，从根上消除 `client ↔ permissionStore` 循环依赖 |
| `app/src/services/api/permissionStore.ts` | 新增 | 模块单例：状态 `codes: Set<string>` + `loaded` + `lastError`；`load()`（用 `fetch` + `tokenStorage` 调 `/auth/permissions`，不经 `apiClient`）：成功 → 写内存 Set + `loaded=true` + 通知；**401 → 清 token/user 缓存并跳 `/login`**（不置 `loaded`）；**非 200 业务码 / 网络异常 → 保持 `loaded=false` 并记录 `lastError`**（不写入空集合，由 AuthGuard 展示重试态）；另有 `clear()`、`can(code)`。不落 localStorage |
| `app/src/hooks/usePermission.ts` | 新增 | `usePermission()` hook（`can("agent:create")` 控制按钮显隐，订阅 store 变化） |
| `app/src/pages/Login.tsx` | 修改 | 登录成功后 `await permissionStore.load()` 再跳转 |
| `app/src/layouts/DashboardLayout.tsx` | 修改 | 侧边栏菜单/分组按「菜单→权限码映射表」过滤（无码菜单项一律不渲染）；退出登录改为 async 处理：`await authService.logout()` **完成后再** `navigate('/login')`（现码为 `.then(logout())` 不等待即跳转，登录页挂载时 token 仍在会被 AuthGuard 送回 `/`） |
| `app/src/services/api/auth.ts` | 修改 | 改用 `tokenStorage.ts`；`logout()` 改为 async：先尽力 `POST /auth/logout`（`try/catch` 忽略异常），无论成败随后清 token、清 `localStorage` 的 user 并 `permissionStore.clear()`（调用方须 `await` 后再跳登录页；服务端登出失败不影响本地登出） |
| `app/src/services/api/client.ts` | 修改 | 改用并 re-export `tokenStorage.ts`（兼容既有 import）；401：清 token + `permissionStore.clear()` + 跳 `/login`；403：解析 message（`无 {code} 权限` → 提取 `code`）→ 调全局 `forbiddenHandler(perm)` 跳 `/403?perm={code}`，并抛 `ForbiddenError`（不跳登录、不清 token、不白屏） |
| `app/src/pages/Forbidden.tsx` | 新增 | 403 页（视觉对齐 `docs/design/ui/forbidden.html`）：读 `?perm=` 展示所需权限码 + "返回工作台" |
| `app/src/App.tsx` | 修改 | 注册 `/403` 路由（`Forbidden.tsx`）；在 Router 内注册 `setForbiddenHandler((perm) => navigate('/403?perm=' + encodeURIComponent(perm)))` |
| `app/src/components/AuthGuard.tsx` | 修改 | 挂载时若存在 token 且 `!permissionStore.loaded` → `await permissionStore.load()`（F5 刷新后菜单不丢）；加载完成前不渲染受控内容（骨架/加载态）；`load()` 失败且非 401（网络/服务异常，`lastError` 有值）→ 展示错误态 + "重试"按钮（再次调 `load()`），**不得以空权限集渲染**也不得永久停在加载态 |
| `app/src/pages/system/Permissions.tsx` | 修改 | `MODULE_COLORS` / `getModuleTag` 补齐 `user` `role` `permission` `provider` 4 个模块（色值与 `ui-prototype-plan.md` 色表一致） |
| `app/src/pages/**`（各模块页） | 修改 | 创建/删除/发布等操作按钮挂 `can(...)` |
| `test/`（新增 RBAC 端到端测试） | 新增 | 200/401/403、权限码集合、通配码、superuser 直通、漏挂告警用例 |

> 注：`src/core/exceptions.py` 的 401/403 HTTP 状态映射与 `oauth2_scheme(auto_error=False)` 归 `rbac-auth-plan.md` T3（本模块前置依赖，不在本表重复列出）。

## Review Focus

1. **通配展开与全等冲突**：`agent:*` 与 `agent:create` 并存、重复码、空集合、未知码在展开/匹配中的结果必须确定（见"匹配规则"）。
2. **superuser 的边界**：`is_superuser=true` 但用户已禁用/不存在时仍须 401（`get_current_user` 先校验用户状态），不能跳过状态校验直通。`/auth/permissions` 返回 `["*"]` 的条件：`is_superuser=true` **或**权限集合含 `*`（admin 角色持有 `*` 行）→ `["*"]`；其余用户返回展开后的操作码集合。
3. **权限变更即时性**：角色/用户角色/角色权限修改后，后续 `/auth/permissions` 与业务请求须反映最新权限（权限集合每请求由 DB 预加载数据重新计算，不做跨请求缓存）。
4. **401/403 前端分流**：`client.ts` 401 分支保留并扩展清缓存；403 必须走独立分支——解析 message 得到所需权限码、调 `forbiddenHandler` 跳 `/403?perm=`、抛 `ForbiddenError` 供调用方 catch，不得被 `!res.ok` 吞成通用错误导致白屏，也不得误跳登录。
5. **漏挂守卫扫描的误报**：白名单 `{"/health","/api/v1/captcha","/api/v1/auth/login"}` 与登录态白名单 `{"/api/v1/auth/logout","/api/v1/auth/permissions","/api/v1/users/me"}` 不告警；9 个业务 tags 下未挂 `require_permission` 且不在白名单的端点必须告警。

## 实施任务

- [ ] **T1 守卫工厂（401/403 状态映射与 `auto_error=False` 为认证 T3 前置产物）**
  - 前置依赖（归 `rbac-auth-plan.md` T3）：`src/core/exceptions.py` 将 `BizException` 的 `code ∈ (401, 403)` 映射为真实 HTTP 状态（其余仍 200）；`oauth2_scheme` 设 `auto_error=False`，缺 Authorization 头由守卫/`get_current_payload` 抛 `BizException(401, "未登录或 token 已过期")`，保证响应体是统一的 `{"code":401,"message":...}` 而非 FastAPI 默认 `{"detail":...}`。
  - `src/core/permissions.py`：四级校验链（token → 用户存在且启用 → `is_superuser` 直通 → 权限码匹配）——取 `Authorization: Bearer` token（缺失/无效/过期/黑名单 → 401）→ 用户不存在/禁用 → 401 → `is_superuser` 直通 → `expand(user.roles → permissions)` 与 `codes` 做 OR 匹配 → 命中放行，否则 `BizException(code=403, message=f"无 {codes[0]} 权限")`。守卫产物挂 `_permission_codes` 标记属性。
  - 性能约定：不额外发起权限查询——复用 `get_current_user` 已 `lazy="selectin"` 预加载的 `user.roles` 与 `roles.permissions`（selectin 对 `roles`、`permissions` 各发一条 SELECT IN，属既有查询，守卫内不再新增查询）。
  - 验收：F-B1 标准（403 且 message 为"无 agent:create 权限"）+ 日志可证请求内无新增权限 SQL。
- [ ] **T2 全路由挂守卫（按映射表逐端点落地）**
  - 按上文「路由 → 权限码映射表」为 9 个 `api.py` 的 73 个端点逐一落地：72 个业务端点挂 `Depends(require_permission(...))`，`/users/me` 仅保持登录态（`get_current_user`）。
  - 角色内置保护（同任务落地，PRD §8 `is_system` / 10006）：`role/service.py` 的 `delete_role` 查得角色后若 `is_system=true` → 抛 `BizException(10006, "内置角色不可删除")`（在 `role:manage` 守卫放行之后，HTTP 200）；`create_role` 恒把 `is_system` 写为 `false`、`update_role` 不改写 `is_system`；`role/schema.py` 的 `RoleRead` 增加 `is_system: bool`（`RoleCreate`/`RoleUpdate` 不加入该字段）；`app/src/services/api/system.ts` 的 `BackendRole` 增加 `is_system: boolean`；`Roles.tsx` 的 `RoleRow`/`toRow` 透传 `is_system` 并按它置灰删除钮；注意 `role/schema.py` 的 `RoleRead` 被 `list_roles`/`search`/`get`/`create`/`update`/`assign_permissions` 复用，加字段后无需改 `api.py` 返回结构。
  - 验收：映射表逐行覆盖 OpenAPI 全部业务端点（73/73），无遗漏项；`PUT /users/{id}/roles` → `user:assign`，`PUT /roles/{id}/permissions` → `role:manage`；`DELETE /roles/{id}` 对 admin/operator/user 三角色均返回 HTTP 200 + 业务码 10006，对自建角色返回 200 并删除成功。
- [ ] **T3 `GET /auth/permissions` 端点规格**
  - 返回 `{"code":200,"message":"success","data":[...]}`；`is_superuser=true` 或有效权限集合含 `*`（admin 角色持有 `*` 行）→ `["*"]`；否则返回 `expand(...)` 后的操作码集合（去重、按字典序排序）；权限数据直接复用 `get_current_user` 预加载结果，不另建缓存。
  - 验收：F-B3（operator 26 码；admin `["*"]`）。
- [ ] **T4 漏挂守卫扫描（F-B5）**
  - 在 `create_app` 注册完全部路由后遍历 `app.routes`：对业务 tags（`User`/`角色`/`权限`/`Agent管理`/`模型管理`/`模型供应商`/`Prompt管理`/`知识库管理`/`工具管理`）的 `APIRoute`，若依赖树中不存在带 `_permission_codes` 标记的依赖且路径不在白名单 → `logger.warning(f"[RBAC] 端点 {method} {path} 未挂权限守卫")`。
  - 验收：故意留裸端点启动可见 WARNING；干净启动无 WARNING。
- [ ] **T5 前端权限收敛规格（F-C1~C3）**
  - `tokenStorage.ts`：从 `client.ts` 拆出 `tokenStorage`，`client.ts` re-export 兼容既有 import；`permissionStore.ts`、`auth.ts`、`client.ts` 统一从 `tokenStorage.ts` 引入，消除循环依赖。
  - `permissionStore.ts`（`app/src/services/api/`）：模块单例，状态含 `codes: Set<string>` + `loaded: boolean` + `lastError?: string`；`load()` 用 `fetch` + `tokenStorage` 调 `GET /auth/permissions`（不经 `apiClient`）：
    - 成功（HTTP 200 且 `code=200`）→ 写入内存集合、`loaded = true`、清 `lastError` 并通知订阅者（mock 模式 `USE_MOCK` 下直接置 `["*"]` 且 `loaded=true`）；
    - HTTP 401 → 清 token / `localStorage` 的 user、`clear()`，跳转 `/login`（与 `client.ts` 的 401 行为一致），不置 `loaded`；
    - 其他非 200 / 网络异常 / 响应解析失败 → **保持 `loaded = false`**、记录 `lastError`、通知订阅者，**不得把 `codes` 置为空集合**（否则菜单全丢且被误认为"无权限"）；由 AuthGuard 渲染错误态 + 重试按钮。
    - 另有 `clear()`（清 `codes`、`loaded=false`、`lastError` 并通知）与 `can(code)`（按 `"*"` / 全等 / `模块:*` 匹配）；不落 localStorage（避免陈旧权限）。
  - 登录与刷新：`Login.tsx` 登录成功后 `await permissionStore.load()` 再跳转（`load()` 的 401 分支在登录后几乎不会命中，若命中按上表处理）；`app/src/components/AuthGuard.tsx` 挂载时若存在 token 且 `!permissionStore.loaded` → `await load()`（**F5 刷新后菜单不丢**，加载完成前不渲染受控内容；`lastError` 非空时显示错误提示 + "重试"按钮调用 `load()`，不得以空权限渲染或永久卡在加载态）。退出（`DashboardLayout.tsx` 退出回调改为 async）：**必须先 `await authService.logout()` 完成，再 `navigate('/login')`**（现码 `import(...).then(({authService}) => authService.logout()); navigate('/login')` 不等待登出完成，Login 挂载时本地 token 尚在，会被 AuthGuard 立刻送回 `/`，表现为"点了退出又被弹回"）；`apiAuthService.logout()` 先尽力调用服务端 `POST /auth/logout`（`try/catch` 捕获异常并忽略，不阻断退出），无论成败随后清 token、清 `localStorage` 的 user、`permissionStore.clear()`（mock 版仅清本地）。
  - `DashboardLayout.tsx` 按「菜单→权限码映射表」过滤：无码菜单项（对话日志、数据统计、API密钥/审计/告警/系统配置）**一律不渲染**（PRD F-C2 默认策略）；系统管理分组 `user:list` 门控；工作台始终可见。
  - 403 统一处理（不白屏、不误跳登录）：`client.ts` 收到 403 → 解析 `message` 提取所需权限码（`无 {code} 权限`）→ 调 `forbiddenHandler(perm)`（`App.tsx` 的 Router 内注册：`navigate('/403?perm=' + perm)`）→ 抛 `ForbiddenError` 供调用方 catch 忽略；`app/src/pages/Forbidden.tsx` 为新 403 页（读 `?perm=` 展示所需码 + "返回工作台"，视觉对齐 `docs/design/ui/forbidden.html`）。不使用 ErrorBoundary 方案（它只捕获渲染期异常，捕获不到异步请求抛出的错误）。
  - `Permissions.tsx`：`MODULE_COLORS` / `getModuleTag` 补齐 `user` `role` `permission` `provider`；表单占位示例 `agent:read` 改为 `agent:create`；`*` 行（`split(':')[0]` 得 `*`）单独显示"全局"徽标而非裸 `*`。
  - 验收步骤（默认种子里三角色都持全部 9 个 `:list`，需先造差异）：由 admin 创建 operator / user 账号并分配角色；验证 operator、user 菜单与按钮收敛；再在角色管理页临时取消 operator 的 `model:list` → operator 重新登录 → "模型管理"菜单不再渲染（测完恢复；**测试期间不要依赖重启 `bootstrap_db.py` 回灌种子**——升级路径只在 alembic 版本实际变化时补跑一次种子，已是最新则跳过，不会复活被取消的绑定）；构造无权限接口调用 → 页面跳 `/403` 并显示所需权限码；`npm run lint` 无新增告警。
- [ ] **T6 端到端测试规格**
  - 用例：**测试准备——新建 operator / user 测试用户并分别绑定 operator / user 角色（种子默认只有 admin 账号）**；admin 登录全通（200）；无 token / 缺 Authorization 头 → HTTP 401 + body `code=401` + message 统一体（非 FastAPI 默认 `detail`）；`user` 角色（矩阵无 `model:delete`）调 `DELETE /models/{id}` → HTTP 403 + message 含 `model:delete`；operator 持有 `model:delete` 调同端点 → 200（矩阵正例）；operator 无 `role:manage` 调 `POST /roles` → 403；`is_superuser` 用户无任何角色仍全通；通配码 `agent:*` 持有者调用 agent 模块全部 10 个端点均 200（命中 5 个有端点的 agent 操作码：list/create/update/delete/publish；`agent:test` 无后端端点），且 `/auth/permissions` 展开恰含 6 个 agent 码；operator `/auth/permissions` 恰为 26 码；admin `/auth/permissions` 为 `["*"]`；禁用用户持有效 token 调任意业务接口 → 401；`DELETE /roles/{id}` 对 `is_system=true` 角色 → HTTP 200 + 业务码 10006「内置角色不可删除」；业务端点 200/401/403 的 HTTP 状态码断言（非 HTTP 200 包裹）；F-B5 漏挂告警启动用例。
  - 验收：`pytest` 全绿。
- [ ] **T7 提交**（走 `/rongchuang-review-commit-push`，commit 消息按项目约定由用户指定）

## 风险与注意

1. **403 语义与 `ResponseSchema` 惯例冲突**：PRD §6.4 已定"401/403 用 HTTP 状态"，`src/core/exceptions.py` 必须同步改造（归认证 T3）；`api/client.ts` 必须区分 401（跳登录）/403（解析码并跳 `/403?perm=`），否则前端会吞掉 403 或白屏。
2. 通配展开只在守卫与 `/auth/permissions` 内做，前端拿到的码是"可直接比对"的形态（operator 拿到展开后的操作码），避免前端各自实现通配；`can()` 仍需兼容 `"*"`（admin 角色持有 `*` 行 / superuser 返回 `["*"]`）。
3. `roles.is_system` 删除保护（10006）与 `role:manage` 守卫叠加：先鉴权（403）后业务校验（10006，HTTP 200），顺序不可颠倒。
4. 本期无端点的 4 个码保留在种子中但归属不同：`user:update`、`role:assign` 仅 admin 持有（不在 operator/user 矩阵）；`agent:test`、`model:test` 按 PRD §6.6 由 operator 持有。扫描器与测试不得将其视为"漏挂端点"。
5. PRD §3 对 `user` 角色权限范围的表述较简（"各模块 `:list` + `user:list`"），与 §6.6 的 11 码不完全一致；本计划按 §6.6 执行（11 码），验收以 §6.6 为准（已登记于 `db-design-plan.md` 附录「待所有者确认事项清单」）。
6. PRD §6.1 说明栏写"角色/权限的增删改由 admin 专属（`role:manage`）"，但同一张表已列 `permission:manage`；本计划按语义拆分：**角色增删改/分配权限=`role:manage`，权限增删改=`permission:manage`**；`role:assign` 为 V1 存量码、本期无端点（其语义由 `user:assign` 与 `role:manage` 承接），已呈报所有者确认（该清单同见 `db-design-plan.md` 附录）。
7. **PRD F-C2 默认策略与验收栏"admin 全量可见"的字面张力**：按 F-C2 默认策略，无码菜单项（对话日志、数据统计、API密钥/审计/告警/系统配置）对**含 admin 在内的所有人**都不渲染；验收栏"admin 全量可见"本计划解释为"全部带码菜单项 + 工作台可见"。二者若按字面取"admin 应看到全部菜单"，则需给这些菜单项补码或对 `*` 特例放行并回改侧边栏映射表——已列入 `db-design-plan.md` 附录「待所有者确认事项清单」（与风险 5、6 及"工作台始终可见"解读并列）。
8. `permissionStore.load()` 的失败分支必须区分 401 与其他失败：401 走清态跳登录；其他失败保持 `loaded=false` + `lastError`（AuthGuard 错误态 + 重试），不得以空集合冒充"无权限"渲染——否则权限服务抖动时全站菜单与按钮"集体消失"，体验与排障都极差。
9. 前端 `can()` 只做体验层收敛，不是安全边界：`Roles.tsx` 删除钮置灰同样只是体验层，真正的 10006 校验在 `role/service.py`（且必须晚于 `role:manage` 的 403 鉴权，顺序为 403 → 10006）。
