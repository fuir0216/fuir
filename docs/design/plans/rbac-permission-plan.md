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
- 统一响应 `ResponseSchema`；本模块引入 401/403 真实 HTTP 状态（PRD §6.4）：`src/core/exceptions.py` 的 `BizException` 处理器按 `code ∈ {401, 403}` 映射为对应 HTTP 状态，其余业务码保持 HTTP 200。
- commit 单行中文摘要；交付走 `/rongchuang-review-commit-push`。

## 模块定位与依赖

- 上游：认证模块（`get_current_user`、`get_current_payload`、`jti` 黑名单）；user/role/permission 三模块（数据）。
- 下游：前端 `permissionStore`（§7）、`ui-prototype-plan.md` 的 403 页。
- 顺序约束：**认证模块先于（或并行于）本模块**——本模块的 `require_permission` 复用认证模块的 `get_current_user`，`GET /auth/permissions` 落在 `auth/api.py` 并依赖其登录态；认证的 T3 登出只依赖 `jwt_utils`/`deps`/Redis，**不依赖本模块**（单向依赖，无循环）。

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
| assistant | `assistant:chat`（**预留**：不入 §6.6 角色矩阵、不建端点；执行期在 `src/core/permissions.py` 顶部以常量注释占位，见 `assistant-plan.md` T2） |

**匹配规则**：
- 权限码命中按"全等 + 前缀通配"判定：持有 `agent:*` 等价持有 agent 全部 6 码（V1 存量通配码继续有效）；`"*"` 命中一切（superuser 直通与 `["*"]` 返回）。
- 展开规则 `expand(codes)`：集合含 `"*"` → 返回 `["*"]`；`<模块>:*` → 展开为该模块在 §6.1 的全部操作码；未知模块通配码原样保留（不匹配任何操作码）。
- 前端 `can(code)` 与后端判定同规则：`"*"` 命中；全等命中；`<模块>:*` 命中同模块码。
- `require_permission(*codes)` 为 OR 语义（任一命中即放行）；全部未命中时 `message = "无 {codes[0]} 权限"`（固定取入参第一个码）。
- 本期无对应后端端点的码（保留在种子与 operator 矩阵中，**不算漏挂**）：`user:update`（无 PUT /users/{id}）、`role:assign`（V1 存量，分配角色走 `user:assign`）、`agent:test`、`model:test`（后端 api.py 无 test 端点）。

## 功能规格

| 编号 | 需求 | 验收标准 |
|------|------|----------|
| F-B1 | 守卫工厂 `require_permission(*codes)`，四级校验链（token → 用户 → superuser 直通 → 码匹配） | 无权限调 `POST /api/v1/agents` → HTTP 403 + `{"code":403,"message":"无 agent:create 权限"}` |
| F-B2 | 全部业务路由按下方「路由→权限码映射表」挂守卫（读=`:list`，写=对应操作码） | OpenAPI 遍历：每个业务端点都要求 Bearer；`user` 角色（矩阵无 `model:delete`）调 `DELETE /api/v1/models/{id}` → HTTP 403（operator 持有该码，默认数据下应 200，见 §6.6） |
| F-B3 | `GET /auth/permissions` 返回当前用户展开后的权限码集合（superuser → `["*"]`） | operator 返回 26 个码（9 个 `:list` + agent 5 + model 4 + prompt 3 + knowledge 3 + tool 2）；admin（`is_superuser=true`）返回 `["*"]` |
| F-B4 | 端到端测试三态（200/401/403） | `pytest` 全绿 |
| F-B5 | 漏挂守卫启动告警：路由注册期扫描，业务端点无 `require_permission` → loguru WARNING 打印方法+路径 | 故意留裸端点，启动日志出现该路径 |
| F-C1 | 前端 `permissionStore`（登录后拉 `/auth/permissions` 缓存，退出清除） | 断点可见写入与清除 |
| F-C2 | `DashboardLayout` 侧边栏按码过滤菜单/分组（映射见下） | operator 无 `model:list` 时"模型管理"菜单项不渲染；admin 全量可见 |
| F-C3 | `usePermission` hook（`can("agent:create")`）控制按钮显隐；无权限页面直连 URL / 操作触达 403 → 统一 403 提示不白屏 | 手工调用隐藏按钮对应接口 → 页面 403 提示 |

## 路由 → 权限码映射表（执行期唯一对照，共 73 个业务端点）

> 所有路径前缀 `/api/v1`；下表每行对应 `src/modules/<模块>/api.py` 的一个端点（与现有代码逐一核对，共 9 个 `api.py`、73 个路由）。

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
| GET | `/captcha` | 无（白名单） |
| POST | `/auth/login` | 无（白名单） |
| POST | `/auth/logout` | 登录态（`get_current_payload`，无权限码） |
| GET | `/auth/permissions` | 登录态（`get_current_user`，无权限码） |

## 侧边栏菜单 → 权限码映射（F-C2）

| 菜单项 | 路径 | 过滤条件 |
|--------|------|----------|
| 工作台 | `/` | 无（V2 无对应后端模块，始终可见） |
| Agent管理 | `/agents` | `agent:list` |
| 模型管理 | `/models` | `model:list` |
| Prompt管理 | `/prompts` | `prompt:list` |
| 知识库 | `/knowledge` | `knowledge:list` |
| 工具管理 | `/tools` | `tool:list` |
| 对话日志 | `/conversations` | 无（V2 无对应后端模块，始终可见；待后端模块立项后补码） |
| 数据统计 | `/analytics` | 无（同上；PRD §10 已记缺口） |
| 系统管理（分组） | `/system/*` | `user:list`（无则整组隐藏） |
| ├ 用户管理 | `/system/users` | `user:list` |
| ├ 角色管理 | `/system/roles` | `role:list` |
| ├ 权限管理 | `/system/permissions` | `permission:list` |
| └ API密钥 / 审计日志 / 告警规则 / 系统配置 | `/system/*` | 无（跟随分组显隐，不单独过滤；后端端点未实现） |

> admin 用户 `is_superuser=true` 返回 `["*"]`，`can()` 对 `"*"` 恒真，故全量可见，满足 F-C2 验收。

## UI 设计（静态原型层面）

| 原型 | 位置 | 设计输入 |
|------|------|----------|
| 403 无权限页 | `docs/ui/v10_forbidden.html`（新增） | 与 v1 体系一致（侧边栏/字体/间距/CSS 变量），中央占位：盾牌图标 + "无权限访问" + 所需权限码说明（mock `agent:delete`）+ "返回工作台"按钮；纯静态 mock |
| 权限管理页增强 | `docs/ui/v9_system.html`（扩展） | 在现有系统管理总览页新增"权限管理"区块：按模块分组的权限列表 + 角色×权限勾选矩阵；无权限操作按钮置灰 |

风格约束：沿用 v1 CSS 变量/字号/间距，纯静态内嵌 mock，不引入框架；细节规格以 `ui-prototype-plan.md` 为准。

## 数据库设计（本模块范围）

**概念模型（类图）**：

```mermaid
classDiagram
    class User {
        +int id
        +bool is_superuser  "直通开关"
        +roles
    }
    class Role {
        +int id
        +str code
        +bool is_system      "V2 新增：内置角色禁删"
        +permissions
    }
    class Permission {
        +int id
        +str code           "资源:操作 或 资源:*"
        +str name
    }
    class PermissionSet {
        内存概念：expand(union(各角色.permissions.code))
        superuser 时固定为 ["*"]
    }
    User --> Role : user_roles
    Role --> Permission : role_permissions
    User --> PermissionSet : 展开+通配后
```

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
        varchar100 code UK "资源:操作 | 资源:*"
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
- 权限种子目标态（PRD §6.6）：admin=全量；operator=全部 `:list` + `agent:create/update/delete/publish/test`、`model:create/update/delete/test`、`prompt:create/update/publish`、`knowledge:create/doc/search`、`tool:create/test`（共 26 码）；user（名称"普通用户"）=全部 `:list` + `knowledge:search` + `tool:test`（共 11 码）。种子随迁移与 `init_data.py` 双路径落库，详见 `db-design-plan.md` T1/T2。

## 文件结构

| 文件 | 动作 | 职责 |
|------|------|------|
| `src/core/exceptions.py` | 修改 | `BizException` 处理器：`code ∈ {401,403}` → 对应 HTTP 状态；其余业务码仍 HTTP 200 |
| `src/core/permissions.py` | 新增 | `require_permission(*codes)` 守卫工厂（产物带 `_permission_codes` 标记供扫描）、`expand()` / `matches()` 权限码匹配（唯一权限判定实现）、`assistant:chat` 预留常量注释 |
| `src/core/deps.py` | 修改 | 复用 `get_current_user`（认证模块产出：token → 黑名单 → 用户启用）；守卫内部直通判断与展开 |
| `src/main.py` | 修改 | F-B5：启动时扫描业务路由是否漏挂 `require_permission` 并 WARNING |
| `src/modules/{agent,model,provider,prompt,knowledge,tool,user,role,permission}/api.py` | 修改 | 按「路由→权限码映射表」为每个端点挂 `Depends(require_permission(...))`（9 个文件、73 个端点；`/users/me` 改用 `get_current_user`） |
| `src/modules/auth/api.py` | 修改 | 新增 `GET /auth/permissions`（登录态） |
| `app/src/services/api/permissionStore.ts` | 新增 | 模块单例：`load()` 调 `/auth/permissions` 写内存集合、`clear()`、`can(code)`、订阅通知（与 `client.ts` 同层） |
| `app/src/hooks/usePermission.ts` | 新增 | `usePermission()` hook（`can("agent:create")` 控制按钮显隐，订阅 store 变化） |
| `app/src/pages/Login.tsx` | 修改 | 登录成功后 `await permissionStore.load()` 再跳转 |
| `app/src/layouts/DashboardLayout.tsx` | 修改 | 侧边栏菜单/分组按「菜单→权限码映射表」过滤；退出登录调用 `authService.logout()`（触发服务端登出 + 清缓存） |
| `app/src/services/api/auth.ts` | 修改 | `logout()` 改为 async：先 `POST /auth/logout`（失败忽略），再清 token/user 并 `permissionStore.clear()` |
| `app/src/services/api/client.ts` | 修改 | 401：清 token + `permissionStore.clear()` + 跳 `/login`；403：解析 message 抛 `ForbiddenError`（不跳登录、不白屏，由 ErrorBoundary 渲染 403 页） |
| `app/src/App.tsx` | 修改 | 路由层 ErrorBoundary 捕获 `ForbiddenError` 渲染 403 提示页 |
| `app/src/pages/system/Permissions.tsx` | 修改 | `MODULE_COLORS` / `getModuleTag` 补齐 `user` `role` `permission` `provider` 4 个模块（色值与 `ui-prototype-plan.md` 色表一致） |
| `app/src/pages/**`（各模块页） | 修改 | 创建/删除/发布等操作按钮挂 `can(...)` |
| `test/`（新增 RBAC 端到端测试） | 新增 | 200/401/403、权限码集合、通配码、superuser 直通、漏挂告警用例 |

## Review Focus

1. **通配展开与全等冲突**：`agent:*` 与 `agent:create` 并存、重复码、空集合、未知码在展开/匹配中的结果必须确定（见"匹配规则"）。
2. **superuser 的边界**：`is_superuser=true` 但用户已禁用/不存在时仍须 401（`get_current_user` 先校验用户状态），不能跳过状态校验直通；`/auth/permissions` 仅对 `is_superuser=true` 返回 `["*"]`，仅有 admin 角色但非 superuser 的用户返回其实际展开集合。
3. **权限变更即时性**：角色/用户角色/角色权限修改后，后续 `/auth/permissions` 与业务请求须反映最新权限（权限集合每请求由 DB 预加载数据重新计算，不做跨请求缓存）。
4. **401/403 前端分流**：`client.ts` 现有 `if (res.status === 401)` 分支保留并扩展清缓存；403 必须走独立分支抛 `ForbiddenError`，不能被 `!res.ok` 吞成通用错误导致白屏或误跳登录。
5. **漏挂守卫扫描的误报**：白名单 `{"/health","/api/v1/captcha","/api/v1/auth/login"}` 与登录态白名单 `{"/api/v1/auth/logout","/api/v1/auth/permissions","/api/v1/users/me"}` 不告警；9 个业务 tags 下未挂 `require_permission` 且不在白名单的端点必须告警。

## 实施任务

- [ ] **T1 守卫工厂与异常状态映射**
  - `src/core/exceptions.py`：`BizException` 处理器 `status_code = exc.code if exc.code in (401, 403) else 200`，body 结构不变。
  - `src/core/permissions.py`：四级校验链（token → 用户存在且启用 → `is_superuser` 直通 → 权限码匹配）——Bearer 解析失败（`OAuth2PasswordBearer` 无头）即 401 → 用户不存在/禁用 → 401 → `is_superuser` 直通 → `expand(user.roles → permissions)` 与 `codes` 做 OR 匹配 → 命中放行，否则 `BizException(code=403, message=f"无 {codes[0]} 权限")`。守卫产物挂 `_permission_codes` 标记属性。
  - 性能约定：不额外发起权限查询——复用 `get_current_user` 已 `lazy="selectin"` 预加载的 `user.roles` 与 `roles.permissions`（selectin 对 `roles`、`permissions` 各发一条 SELECT IN，属既有查询，守卫内不再新增查询）。
  - 验收：F-B1 标准（403 且 message 为"无 agent:create 权限"）+ 日志可证请求内无新增权限 SQL。
- [ ] **T2 全路由挂守卫（按映射表逐端点落地）**
  - 按上文「路由 → 权限码映射表」为 9 个 `api.py` 的 73 个端点逐一挂 `Depends(require_permission(...))`；`/users/me` 保持仅登录态。
  - 验收：映射表逐行覆盖 OpenAPI 全部业务端点（73/73），无遗漏项；`PUT /users/{id}/roles` → `user:assign`，`PUT /roles/{id}/permissions` → `role:manage`。
- [ ] **T3 `GET /auth/permissions` 端点规格**
  - 返回 `{"code":200,"message":"success","data":[...]}`；`is_superuser=true` → `["*"]`；否则返回 `expand(...)` 后的操作码集合（去重、按字典序排序）；权限数据直接复用 `get_current_user` 预加载结果，不另建缓存。
  - 验收：F-B3（operator 26 码；admin `["*"]`）。
- [ ] **T4 漏挂守卫扫描（F-B5）**
  - 在 `create_app` 注册完全部路由后遍历 `app.routes`：对业务 tags（`User`/`角色`/`权限`/`Agent管理`/`模型管理`/`模型供应商`/`Prompt管理`/`知识库管理`/`工具管理`）的 `APIRoute`，若依赖树中不存在带 `_permission_codes` 标记的依赖且路径不在白名单 → `logger.warning(f"[RBAC] 端点 {method} {path} 未挂权限守卫")`。
  - 验收：故意留裸端点启动可见 WARNING；干净启动无 WARNING。
- [ ] **T5 前端权限收敛规格（F-C1~C3）**
  - `permissionStore.ts`（`app/src/services/api/`）：`load()` 调 `GET /auth/permissions` 写入内存 Set 并通知订阅者（mock 模式 `USE_MOCK` 下直接置 `["*"]` 保持既有体验）；`clear()`；`can(code)` 按 `"*"` / 全等 / `模块:*` 规则匹配；不落 localStorage（避免陈旧权限）。为避免 `client.ts ↔ permissionStore.ts` 循环依赖，`load()` 直接用 `fetch` + `tokenStorage`（同层）发请求，不经 `apiClient`。
  - 登录成功（`Login.tsx`）`await permissionStore.load()`；`apiAuthService.logout()` 改为 async：`try { await apiClient.post('/auth/logout') } finally { tokenStorage.remove(); localStorage.removeItem('user'); permissionStore.clear() }`（mock 版仅清本地）。
  - `DashboardLayout.tsx` 按「菜单→权限码映射表」过滤（含工作台/对话日志/数据统计的始终可见规则与系统管理分组 `user:list` 门控）。
  - `client.ts`：401 清 token + 清 permissionStore + 跳 `/login`；403 解析 message 抛 `ForbiddenError`；`App.tsx` ErrorBoundary 捕获后渲染 403 提示页（不白屏）。
  - `Permissions.tsx`：`MODULE_COLORS` / `getModuleTag` 补齐 `user` `role` `permission` `provider`。
  - 验收：F-C2/C3 场景 + `npm run lint` 无新增告警。
- [ ] **T6 端到端测试规格**
  - 用例：admin 登录全通（200）；无 token → HTTP 401 + `code=401`；`user` 角色（矩阵无 `model:delete`）调 `DELETE /models/{id}` → HTTP 403 + message 含 `model:delete`；operator 持有 `model:delete` 调同端点 → 200（矩阵正例）；`is_superuser` 用户无任何角色仍全通；通配码 `agent:*` 持有者 6 项 agent 操作全通；operator `/auth/permissions` 恰为 26 码；admin `/auth/permissions` 为 `["*"]`；禁用用户持有效 token 调任意业务接口 → 401；`is_system=true` 角色调 `DELETE /roles/{id}` → 业务码 10006 内置角色不可删除；业务端点 200/401/403 的 HTTP 状态码断言（非 HTTP 200 包裹）；F-B5 漏挂告警启动用例。
  - 验收：`pytest` 全绿。
- [ ] **T7 提交**（走 `/rongchuang-review-commit-push`，commit 消息按项目约定由用户指定）

## 风险与注意

1. **403 语义与 `ResponseSchema` 惯例冲突**：PRD §6.4 已定"401/403 用 HTTP 状态"，`src/core/exceptions.py` 必须同步改造；`api/client.ts` 必须区分 401（跳登录）/403（抛 `ForbiddenError` 渲染 403 页），否则前端会吞掉 403 或白屏。
2. 通配展开只在守卫与 `/auth/permissions` 内做，前端拿到的码是"可直接比对"的形态（operators 拿到展开后的操作码），避免前端各自实现通配；但 `can()` 仍需兼容 `"*"`（admin 返回 `["*"]`）。
3. `roles.is_system` 删除保护（10006）与 `role:manage` 守卫叠加：先鉴权（403）后业务校验（10006），顺序不可颠倒。
4. 本期无端点的 4 个码（`user:update`、`role:assign`、`agent:test`、`model:test`）保留在种子与 operator 矩阵中（PRD §6.6 已列），扫描器与测试不得将其视为"漏挂端点"。
