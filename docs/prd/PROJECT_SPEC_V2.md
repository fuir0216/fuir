# 辰光Agent平台 — 项目说明书 V2（RBAC 需求规格）

> 本文档是 `docs/PROJECT_SPEC.md`（V1）的增补版。V1 继续有效，V2 仅覆盖与本文冲突处。
> **本期范围**：RBAC 模块（1.1 认证 + 1.2 授权）。智能助手仅定边界（§11），不实现。

---

## 一、版本记录

| 版本 | 日期 | 说明 |
|------|------|------|
| V1 | 2026-12-16 | RBAC 基础层：用户/角色/权限三张表、登录（验证码+bcrypt+JWT）、角色/用户管理页对接真实后端 |
| V2 | 2026-12-17 | **新增**：认证功能规格与加固（§5）、授权执行层（§6）、权限码细化（§6.1）、前端按权限收敛（§7）、数据模型变更（§8）；**预留**：智能助手（§11） |

### 现状基线（V2 的出发点）

| 能力 | V1 现状 | 证据位置 |
|------|---------|----------|
| 登录 | ✅ `POST /api/v1/auth/login`：验证码 → 查用户 → bcrypt 验密 → 30 分钟 JWT | `src/modules/auth/service.py` |
| 会话校验 | ✅ `deps.get_current_user()` 已实现，但**仅 2 个端点挂登录态**（`/users/me`、知识库文档上传），无权限级守卫 | `src/core/deps.py` |
| 角色/权限维护 | ✅ 三张表 + 分配接口 + 系统管理页面 | `src/modules/{role,permission,user}/` |
| 授权执行 | ❌ 无任何接口做资源级权限判断（本期核心交付） | — |
| 前端按权限收敛 | ❌ 菜单/按钮对所有登录用户全量可见 | `DashboardLayout.tsx` |
| 超级管理员直通 | ❌ `users.is_superuser` 字段存在，无绕过逻辑 | `src/modules/user/model.py` |
| 工作台数据 | ⚠️ `dashboard/*` 四个接口前端调用返回 404（本期不做，仅记录，见 §10） | `logs/` |

---

## 二、目标 / 非目标 / 反目标

**目标**：
1. **认证（1.1）**：登录功能达到可验收规格（§5），含账号锁定与登出吊销。
2. **授权（1.2）**：回答"某用户是否有操作某资源的权限"——后端每个受保护接口做操作级权限判定（§6），前端按权限收敛菜单与按钮（§7）。

**非目标（本期不做，仅预留）**：
- 智能助手（对话、RAG 调用编排）：数据模型与边界预留于 §11，功能实现排在 RBAC 之后。
- 工作台统计接口（`/dashboard/*`）：404 缺口记录于 §10，另行立项。
- 密码找回/重置、MFA、多租户。

**反目标（做出来就算失败）**：
- 授权判定依赖前端隐藏（前端只负责体验，**安全边界必须全部在后端**）；
- 权限码仍是模块级通配（`agent:*`）无法区分"能看但不能删"；
- 新增路由忘了挂权限守卫却无任何机制能发现。

---

## 三、角色定义

| 角色码 | 名称 | 定位 | 权限范围 |
|--------|------|------|----------|
| `admin` | 系统管理员 | 拥有全部权限 | `*`（另：`is_superuser=true` 用户直通，§6.4） |
| `operator` | 运营人员 | 日常业务操作 | 见 §6.6 权限矩阵 |
| `user` | 普通用户（新增） | 只读 | 各模块 `:list` + `user:list` |

> V1 的 `ROLE_DEFS` 只有 `admin`/`operator` 两个角色，V2 新增 `user`（只读）角色，`init_data.py` 种子数据同步扩充。

---

## 四、功能需求总览

| 编号 | 功能 | 类型 |
|------|------|------|
| F-A1~F-A5 | 认证加固（§5） | 后端 |
| F-B1~F-B5 | 授权执行层（§6） | 后端 |
| F-C1~F-C3 | 前端权限收敛（§7） | 前端 |
| F-D1~F-D3 | 数据模型变更（§8） | 数据库 |

---

## 五、认证功能规格（1.1 登录）

| 编号 | 需求 | 验收标准（可验证） |
|------|------|-------------------|
| F-A1 | 登录链路保持 V1：`GET /captcha` 取图 → `POST /auth/login`（username+password+captcha_key+captcha_code）→ 成功返回 `access_token` | admin/123456 登录成功，token 可访问 `/users/me` |
| F-A2 | 登录失败计数与锁定：连续 5 次密码错误，账号锁定 15 分钟；期间再登录直接返回锁定提示（不消耗验证码次数） | 第 6 次登录 → `code=10005`（message 含"锁定"，与 F-A4 错误码表对齐）；锁定 15 分钟后可再次登录 |
| F-A3 | 登出吊销：`POST /auth/logout` 将当前 access_token 的 `jti` 写入 Redis 黑名单（TTL = token 剩余有效期）；此后请求返回 401 | 登出后携原 token 调任意受保护接口 → 401 |
| F-A4 | 错误码规范：验证码不存在/过期 `10001`；验证码错误 `10002`；用户不存在 `10004`；密码错误 `10003`；账号禁用/锁定 `10005` | 各场景返回对应 code，HTTP 状态统一 200（`ResponseSchema` 约定） |
| F-A5 | JWT 密钥不再硬编码：`SECRET_KEY` 迁入 `Settings`（`.env` 提供默认值），`jwt_utils.py` 从 `get_settings()` 读取 | 改 `.env` 的 `JWT_SECRET` 重启后旧 token 全部失效（401） |

---

## 六、授权功能规格（1.2 资源级权限判断）

### 6.1 权限码体系：操作级（V2 核心变更）

V1 种子中业务模块为模块级通配码（`agent:*`），**V2 全部细化为操作级**。码格式：`<资源>:<操作>`。

| 模块 | 权限码 | 说明 |
|------|--------|------|
| user | `user:list` `user:create` `user:update` `user:delete` `user:assign` | 已有 4 个 + 新增 `user:assign`（分配角色） |
| role | `role:list` `role:assign` | 已有；角色/权限的增删改由 admin 专属（`role:manage`） |
| permission | `permission:list` `permission:manage` | 已有 list + 新增 manage |
| agent | `agent:list` `agent:create` `agent:update` `agent:delete` `agent:publish` `agent:test` | 6 项 |
| model | `model:list` `model:create` `model:update` `model:delete` `model:test` | 5 项（test=连接测试） |
| provider | `provider:list` `provider:manage` | 2 项 |
| prompt | `prompt:list` `prompt:create` `prompt:update` `prompt:delete` `prompt:publish` | 5 项 |
| knowledge | `knowledge:list` `knowledge:create` `knowledge:update` `knowledge:delete` `knowledge:doc` `knowledge:search` | 6 项（doc=文档上传/处理，search=检索测试；前缀对齐 V1 种子 `knowledge:*`） |
| tool | `tool:list` `tool:create` `tool:update` `tool:delete` `tool:test` | 5 项 |

**匹配规则**：
- 权限码命中集合按"全等 + 前缀通配"判定：持有 `agent:*` 等价持有 agent 全部 6 码（V1 存量通配码继续有效，实现平滑迁移）；
- `user:assign`、`role:assign` 等 `assign` 码对应"给资源绑定角色/权限"的写操作。

### 6.2 后端守卫

| 编号 | 需求 | 验收标准 |
|------|------|----------|
| F-B1 | 新增依赖工厂 `require_permission(*codes)`：`Depends(require_permission("agent:create"))`。校验链：token 有效 → 用户存在且启用 → `is_superuser` 直通 → 否则该用户的**全量权限码集合**（用户角色 ∪ 角色权限，经通配展开）与所需码匹配。所需码可传多个 = 任一命中即可（OR 语义） | 无权限调 `POST /agents` → `HTTP 403 + {"code":403,"message":"无 agent:create 权限"}` |
| F-B2 | **全部业务路由挂守卫**：agent / model / provider / prompt / knowledge / tool / user / role / permission 的 `api.py` 每个端点按 §6.1 对应码加 `Depends`（读端点 `:list`，写端点对应操作码；预置映射裁定见 rbac-permission-plan T2）。未登录 → 401；已登录无权限 → 403 | 遍历 OpenAPI 路径断言每个受保护端点均要求 Bearer；以 `user` 角色（无 `model:delete`）调 `DELETE /models/{id}` → 403（operator 持有该码，默认数据下应 200，见 §6.6） |
| F-B3 | 新增 `GET /auth/permissions`：返回当前用户权限码集合（已通配展开 + `is_superuser` 时为 `["*"]`） | operator 返回其矩阵对应的 26 个码（§6.6：9 个 `:list` + agent 5 + model 4 + prompt 3 + knowledge 3 + tool 2）；admin 返回 `["*"]` |
| F-B4 | 授权测试：`test/` 下新增 RBAC 端到端用例（登录取 token → 携带/不携带 → 断言 200/401/403 三类） | `pytest` 全绿 |
| F-B5 | **防遗漏机制**：注册路由时若端点声明了 `tags` 含业务模块但未挂 `require_permission`，启动期告警（loguru WARNING）并打印路径 | 故意留一个裸端点，启动日志出现该路径 WARNING |

### 6.3 超级管理员直通

- `users.is_superuser = true` 的用户**跳过**权限判定（F-B1 校验链第三步），等价 `*`；
- 种子数据 `admin` 用户保持 `is_superuser=true`（现状不变）；
- 直通逻辑只存在于 `require_permission` 内部，前端无需感知。

### 6.4 错误码

| 场景 | HTTP | body.code | message |
|------|------|-----------|---------|
| 未登录/token 过期/被吊销 | 401 | 401 | "未登录或 token 已过期" |
| 无对应权限 | 403 | 403 | "无 {所需码} 权限" |

### 6.5 接口清单（V2 新增/变更）

| 方法 | 路径 | 说明 | 权限 |
|------|------|------|------|
| POST | `/api/v1/auth/logout` | 登出（jti 入 Redis 黑名单） | 登录态 |
| GET | `/api/v1/auth/permissions` | 当前用户权限码集合 | 登录态 |
| PUT | `/api/v1/users/{id}/roles` | 已有，V2 要求挂 `user:assign` | `user:assign` |
| PUT | `/api/v1/roles/{id}/permissions` | 已有，挂 `role:manage` | `role:manage` |
| * | 全部业务模块端点 | 已有，按 §6.1 补挂守卫 | 各操作码 |

### 6.6 角色—权限矩阵（种子数据目标态，`init_data.py` 同步更新）

| 角色 | 权限 |
|------|------|
| admin | `*`（全部，含 `role:manage`） |
| operator | 全部 `:list`；`agent:create/update/delete/publish/test`、`model:create/update/delete/test`、`prompt:create/update/publish`、`knowledge:create/doc/search`、`tool:create/test` |
| user（新增） | 全部 `:list` + `knowledge:search` + `tool:test`（只读 + 使用） |

---

## 七、前端权限收敛（体验层，非安全边界）

| 编号 | 需求 | 验收标准 |
|------|------|----------|
| F-C1 | 登录后并行调 `/auth/permissions` 并缓存（如 `permissionStore`，`tokenStorage` 同级工具）；退出时清除 | 断点可见缓存写入与清除 |
| F-C2 | `DashboardLayout.tsx` 侧边栏菜单按码过滤：无对应 `:list` 的模块菜单项不渲染；无 `user:list` 不显示"系统管理"分组。**默认策略**：无码菜单项（ApiKeys/Audit/Alerts/Settings、conversations、analytics）一律不渲染，二期再赋码 | operator 侧边栏无"模型管理"当其无 `model:list` 时；admin 全量可见 |
| F-C3 | 页面内按钮级控制：`can("agent:create")` 工具（`usePermission` hook）控制创建/删除/发布等按钮显隐；直连 URL 访问无权限页面 → 顶部提示"无权限"（403 统一处理，不白屏） | 隐藏按钮的接口手动构造调用 → 前端显示 403 提示而非空白 |

---

## 八、数据模型变更（V2）

| 对象 | 变更 | 说明 |
|------|------|------|
| `users` | +`failed_attempts: int = 0`、+`locked_until: datetime \| None` | 登录失败计数/锁定截止时间（F-A2） |
| `roles` | +`is_system: bool = False` | 内置角色（admin/operator/user）禁止删除，`role.is_system=true` 时 `DELETE /roles/{id}` 报 `10006 "内置角色不可删除"` |
| JWT | `payload +jti`（UUID），`SECRET` 入配置（F-A3/F-A5） | 登出黑名单键 `jwt:deny:{jti}` |
| `permissions` | 种子码按 §6.1 细化：新增 32 个操作级码 + 1 个 `*` 全通配行（admin 角色持有；V1 无此存量行，属新增），存量模块通配码保留 | `init_data.py` 幂等更新 |
| 迁移 | 一次 Alembic 迁移：`users`/`roles` 加列 + 建 `conversation`/`conversation_message` 两张预留表；**权限种子不入迁移，由 `init_data.py` 幂等承载**（与 V1 惯例一致） | 迁移文件随代码入库，`bootstrap_db.py` 流程不变 |

> **数据库设计（概念类图 + 物理 ER 图）** 在计划书 `db-design-plan.md` 中交付（V2 范围：`User/Role/Permission + 两张关联表` 及 §11 预留表）。

---

## 九、UI 静态原型（HTML/CSS/JS，基于现有体系）

现有原型 `docs/ui/v1_dashboard.html ~ v9_system.html`（v1 侧边栏/表格/分页样式体系，最近一次提交已补全 v2/v3）。V2 需**新增**：

| 原型 | 文件名 | 内容 |
|------|--------|------|
| 权限管理页增强 | 扩展 `v9_system.html` | 权限树按模块分组展示 + 角色勾选矩阵 |
| 403 无权限页 | 新增 `v10_forbidden.html` | 与 v1 风格一致的"无权限"占位页（F-C3） |

风格约束：与 v1 现有 CSS 变量/字号/间距体系一致；纯静态（mock 数据内嵌 JS），不引入框架。

---

## 十、已知缺口（本期不实现，仅记录）

- 工作台统计：`/api/v1/dashboard/{stats,trends,top-agents,alerts}` 四个端点未实现，前端 Dashboard 页依赖 mock 或报 404（`logs/2026-12-*.log` 可见）。
- MinIO 桶创建失败告警（无 MinIO 时 lifespan ERROR，不影响 RBAC 验收）。

---

## 十一、智能助手（预留，本期不实现）

| 项 | 约定 |
|----|------|
| 定位 | 基于已建 Agent 模块的对话入口：用户与指定 Agent 多轮对话，Agent 侧编排 Prompt+RAG(knowledge)+工具(tool) |
| 数据模型预留 | `conversation` / `conversation_message` 两张表**本期建表并写 alembic 迁移**（字段见下），服务与路由**本期不写** |
| 预留字段（conversation） | `id, agent_id, user_id, status(inactive/closed), title, created_at, updated_at` |
| 预留字段（conversation_message） | `id, conversation_id, role(user/assistant), content, token_count, cost, created_at` |
| 权限码预留 | `assistant:chat`（本期不进 §6.6 矩阵，代码中占位注释） |
| 后续启动条件 | RBAC 验收通过 + 模型/知识库模块联调可用 |

---

## 十二、验收标准（V2 全量）

**后端**
1. `pytest` 全绿，含新增 RBAC 端到端用例（200/401/403 三态）。
2. 手工：admin 登录 → 全模块可操作；以 `user` 角色（矩阵无 `model:delete`）调 `DELETE /models/{id}` → 403 且 message 含 `model:delete`（operator 持有该码，默认数据下应 200）。
3. 连续 5 次错密 → 第 6 次提示锁定；登出后旧 token 立即 401。
4. 启动日志对每个漏挂守卫的业务端点有 WARNING（F-B5）。

**前端**
5. operator 登录：侧边栏无权限模块菜单项隐藏；隐藏按钮的接口手工构造调用 → 页面 403 提示（F-C3）。
6. `npm run lint` 无新增告警。

**数据**
7. 全新 `chenguang.db` 跑 `bootstrap_db.py` + `init_data.py` 后：3 角色、细化权限码、conversation/conversation_message 空表存在。

---

## 十三、交付物与文档索引

| 产物 | 位置 | 说明 |
|------|------|------|
| V2 PRD（本文） | `docs/prd/PROJECT_SPEC_V2.md` | 已审 |
| 模块计划书 | `docs/design/plans/` | 按 `[模块]-plan.md` 拆分：`rbac-auth` / `rbac-permission` / `ui-prototype` / `db-design` / `assistant` |
| 数据库设计 | 计划书内 | 概念类图（Mermaid classDiagram）+ 物理 ER 图（Mermaid erDiagram） |
| UI 原型 | `docs/ui/` | §9 两项 |

**交付流程**：所有产物执行 `/rongchuang-review-commit-push`（双审 → 用户指定 commit 消息 → 提交并推送远程）。
