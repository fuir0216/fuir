# 辰光Agent平台 — 项目说明书（全量版 V3）

> 本文档整合 `docs/PROJECT_SPEC.md`（V1 全量说明）与 `docs/prd/PROJECT_SPEC_V2.md`（RBAC 增量 PRD），是平台**当前唯一的完整规格说明**。
> 规则：V1 与 V2 冲突处以 V2 为准（V3 已合并完毕）；后续增补一律走"新 PRD 增量 + 再整合"流程。
> 范围说明：V3 = V1 全量 + RBAC V2（认证 1.1 + 授权 1.2 + 数据模型变更 F-D1~F-D3）；智能助手仅定边界（§十一），不实现。

---

## 一、项目概述

辰光Agent平台是一个**企业级 AI Agent 管理平台**，提供 Agent 全生命周期管理、知识库（RAG）管理、Prompt 工程、模型管理、工具编排、对话日志分析、统一认证与资源级权限控制等能力。

项目采用**前后端分离**架构：

| 层 | 技术 | 位置 |
|----|------|------|
| 后端 | Python 3.13 + FastAPI（异步）+ SQLAlchemy 2.0 异步 ORM + Pydantic v2 | 根目录 `src/` |
| 前端 | React 19 + TypeScript + Vite（纯 PC 端） | `app/` 目录 |
| 数据库 | 本地开发 SQLite（`aiosqlite`），生产 MySQL（`asyncmy`），经 `settings.DATABASE_URL` 切换 | `infra/database.py` |
| 缓存 | 本地开发 fakeredis（内存，接口与 Redis 一致），可选 Docker 真实 Redis | `infra/redis_cache.py` |
| 对象存储 | MinIO（知识库文件），本地开发免 Docker，桶创建失败仅告警 | `infra/` |
| 数据库迁移 | Alembic（SQLite/MySQL 双兼容） | `alembic/` |

### 1.1 当前开发状态（截至 V3 整合时）

| 层 | 状态 | 说明 |
|----|------|------|
| 后端 — RBAC 基础层（用户/角色/权限/认证/验证码） | ✅ 已实现 | `users`/`roles`/`permissions` + `user_roles`/`role_permissions`，登录（验证码+bcrypt+JWT） |
| 后端 — 业务八模块（agent/model/provider/prompt/knowledge/tool 及关联） | ✅ 已实现 | `src/modules/` 12 目录（auth/captcha/user/role/permission/agent/model/provider/prompt/knowledge/tool），全部路由挂 `/api/v1` |
| 后端 — RBAC V2 加固与授权执行层 | ⏳ 规格已定、待实施 | 本说明书 §3.5/§4/§5.5，实施计划书见 §13 索引 |
| 前端 — 全部页面 UI + 真实 API 对接 | ✅ 已实现 | 系统管理三页（用户/角色/权限）与业务页均对接真实后端；Mock 保留可切换 |
| 前端 — RBAC V2 权限收敛 | ⏳ 规格已定、待实施 | 本说明书 §5.5，实施计划书见 §13 索引 |
| 智能助手（对话/RAG 编排） | 📋 仅预留 | §十一，二期实现 |

### 1.2 范围 / 非目标 / 反目标（RBAC V2）

**目标**：
1. **认证（1.1）**：登录功能达到可验收规格（§3.5），含账号锁定与登出吊销。
2. **授权（1.2）**：回答"某用户是否有操作某资源的权限"——后端每个受保护接口做操作级权限判定（§4），前端按权限收敛菜单与按钮（§5.5）。

**非目标（本期不做，仅预留）**：
- 智能助手（对话、RAG 调用编排）：数据模型与边界预留于 §十一，功能实现排在 RBAC 之后。
- 工作台统计接口（`/api/v1/dashboard/*`）：404 缺口记录于 §十，另行立项。
- 密码找回/重置、MFA、多租户。

**反目标（做出来就算失败）**：
- 授权判定依赖前端隐藏（前端只负责体验，**安全边界必须全部在后端**）；
- 权限码仍是模块级通配（`agent:*`）无法区分"能看但不能删"；
- 新增路由忘了挂权限守卫却无任何机制能发现。

### 1.3 角色定义

| 角色码 | 名称 | 定位 | 权限范围 |
|--------|------|------|----------|
| `admin` | 系统管理员 | 拥有全部权限 | `*`（另：`is_superuser=true` 用户直通，§4.3） |
| `operator` | 运营人员 | 日常业务操作 | 见 §4.6 权限矩阵 |
| `user` | 普通用户 | 只读 | 全部 `:list` + `knowledge:search` + `tool:test`（只读 + 使用），见 §4.6 |

> V1 的 `ROLE_DEFS` 只有 `admin`/`operator`，V2 新增 `user`（只读）角色，`init_data.py` 种子数据同步扩充。

---

## 二、目录结构

```
chenguang-agent-platform/
├── start.bat                     # 一键启动（GBK 编码 + CRLF，勿改编码）
├── bootstrap_db.py              # 建库/迁移/损坏备份重建
├── init_data.py                 # 演示与种子数据（幂等，逐条 ensure）
├── wait_ready.py                # 启动等待探针
├── .env.example / .env          # 后端环境变量（.env 不入库）
├── alembic.ini + alembic/      # 数据库迁移（env.py 复用 settings.DATABASE_URL）
├── docker/docker-compose.yaml   # 可选：MySQL / Redis / MinIO 真实服务
├── requirements.txt
├── chenguang.db                 # 本地 SQLite（不入库）
├── src/                         # ===== 后端源码 =====
│   ├── main.py                  # 应用工厂：lifespan、CORS、路由注册、异常处理器、路由告警（§4.2 F-B5）
│   ├── core/                    # 配置 / 依赖注入(deps) / 异常 / 日志 / 基类(Model,Repository,Schema)
│   ├── infra/                   # 数据库、缓存(fakeredis/Redis)、MinIO 客户端
│   ├── middlewares/             # 请求日志中间件
│   ├── modules/                 # 业务模块（每个五件套：model/schema/repository/service/api）
│   │   ├── auth/ captcha/ user/ role/ permission/
│   │   └── agent/ model/ provider/ prompt/ knowledge/ tool/
│   └── utils/                   # jwt_utils、password_utils
├── app/                         # ===== 前端源码 =====
│   └── src/
│       ├── main.tsx / App.tsx   # 入口与路由
│       ├── layouts/             # DashboardLayout（侧边栏+面包屑+内容区，§5.5 权限过滤点）
│       ├── pages/               # 页面组件（按模块分目录）
│       ├── components/ui/       # Shadcn/Radix 组件
│       ├── services/            # API 层（VITE_USE_MOCK 切换 mock/真实，§5.4）
│       └── hooks/
└── docs/
    ├── PROJECT_SPEC.md          # V1（历史）
    ├── prd/PROJECT_SPEC_V2.md   # V2 增量 PRD（历史）
    ├── prd/PROJECT_SPEC_V3.md   # 本文档（全量）
    ├── design/plans/            # 模块实施计划书（§13 索引）
    └── ui/                      # UI 静态原型 v1~v9（现状），v10（§九 待产）
```

---

## 三、后端架构

### 3.1 启动入口（`src/main.py`）

```bash
uvicorn src.main:app --port 8080 --reload
```

`create_app()` 中：
1. 创建 FastAPI 实例；`lifespan` 管理启动/关闭资源（含 MinIO 桶检查，失败仅 ERROR 告警不阻断）
2. 注册 `LoggingMiddleware`（请求耗时日志）、CORS
3. 注册全局异常处理器：`BizException` → 默认 HTTP 200 + body 错误码；**例外**：`code ∈ {401, 403}` 映射为真实 HTTP 状态（§4.4）
4. 注册全部模块路由（统一 `/api/v1` 前缀）
5. RBAC V2 新增：路由注册后扫描业务端点未挂 `require_permission` 的，loguru WARNING 打印路径（§4.2 F-B5）

### 3.2 已注册 API 路由（现状全量）

| 前缀 | 模块 | 状态 |
|------|------|------|
| `/api/v1/auth` | 认证：`POST /login`、`POST /logout`(V2)、`GET /permissions`(V2) | ✅ + V2 增 |
| `/api/v1/captcha` | 验证码：`GET /`、`POST /` | ✅ |
| `/api/v1/users` | 用户：CRUD、`GET /me`、`GET /search`、`PUT /{id}/roles` | ✅ |
| `/api/v1/roles` | 角色：CRUD、`GET /search`、`PUT /{id}/permissions` | ✅ |
| `/api/v1/permissions` | 权限：CRUD、`GET /search` | ✅ |
| `/api/v1/agents` | Agent：CRUD、版本、发布、测试、监控 | ✅ |
| `/api/v1/models`、`/api/v1/providers` | 模型/供应商 CRUD、连接测试 | ✅ |
| `/api/v1/prompts` | Prompt：CRUD、版本、发布 | ✅ |
| `/api/v1/knowledge-bases` | 知识库 CRUD、文档上传/处理/重试、分段、检索测试、配置 | ✅ |
| `/api/v1/tools` | 工具：CRUD、测试 | ✅ |
| `/api/v1/dashboard/*` | 工作台统计 5 端点（stats/trends/top-agents/recent-alerts/resource-usage） | ❌ 未实现（§十） |

RBAC V2 对**全部业务端点**（9 个业务 `api.py` 的全端点）补挂操作级权限守卫，完整"路由 → 权限码"映射表见实施计划书 `rbac-permission-plan.md` T2。

### 3.3 分层架构（每模块五件套）

```
modules/<module>/
├── api.py          # 路由层：请求 → Service → ResponseSchema 封装
├── service.py      # 业务层：逻辑 + 校验，ORM → Pydantic 转换
├── repository.py   # 数据层：继承 BaseRepository，定义 SEARCH_FIELDS
├── model.py        # ORM 模型：继承 BaseModel
└── schema.py       # Pydantic：XxxCreate / XxxUpdate / XxxRead
```

依赖注入链：`API ← Depends(get_xxx_service / get_current_user / require_permission(*codes)) ← Service ← Repository ← BaseRepository`。

**新增业务模块标准步骤**（在原 9 步基础上加 2 条）：
10. 每个受保护端点挂 `Depends(require_permission("<模块>:<操作>"))`（§4.2），读端点 `:list`，写端点对应操作码
11. 在 `init_data.py` 补对应权限种子（§4.1 码表），幂等 ensure

### 3.4 核心基类

- **BaseModel**（`src/core/base_model.py`）：`id`(BigInteger 自增)、`created_at`、`updated_at`
- **BaseRepository[T]**：`get_by_id / get_all / create / update / delete / get_page(offset, limit, keyword, search_fields)`
- **ResponseSchema / PageResult**：

```json
{ "code": 200, "message": "success", "data": { "items": [], "total": 0, "page": 1, "page_size": 20 } }
```

- **BizException(code, message)**：默认 HTTP 200 返回；`code ∈ {401, 403}` 例外映射为真实 HTTP 状态（§4.4）

### 3.5 认证机制（RBAC V2 加固后目标态）

登录链路：`GET /captcha` 取图 → `POST /auth/login`（username + password + captcha_key + captcha_code）→ 成功返回 `access_token`（30 分钟，HS256，payload 含 `jti`）。

| 编号 | 规格 | 验收标准 |
|------|------|----------|
| F-A1 | 登录链路保持上述三步（admin / 123456 可登录） | token 可访问 `/users/me` |
| F-A2 | 失败锁定：连续 5 次密码错误 → 锁定 15 分钟（`users.failed_attempts` / `users.locked_until`）；锁定期间登录直接拒绝，不消耗验证码 | 第 6 次 → `code=10005`（message 含"锁定"）；15 分钟后可再登录 |
| F-A3 | 登出吊销：`POST /auth/logout` 将 token 的 `jti` 写入 Redis 黑名单 `jwt:deny:{jti}`（TTL = 剩余有效期） | 登出后携原 token 调任意受保护接口 → 401 |
| F-A4 | 错误码：验证码缺失/过期 `10001`；验证码错误 `10002`；密码错误 `10003`；用户不存在 `10004`；账号禁用/锁定 `10005`；内置角色删除 `10006` | 各场景返回对应 code |
| F-A5 | JWT 密钥外置：`SECRET_KEY` 迁入 `Settings`（`.env` 提供），`jwt_utils.py` 读 `get_settings()` | 改 `JWT_SECRET` 重启后旧 token 全部 401 |

### 3.6 数据库模型关系

```
Users ──M:N──> Roles ──M:N──> Permissions      # 现存（user_roles / role_permissions 关联表，复合主键）
Users ──1:N──> Conversations ──1:N──> ConversationMessages   # V2 预留表，本期建表不建服务（§十一）
```

### 3.7 配置与环境

- `.env` + `pydantic-settings`（`core/config.py:get_settings()` 单例）。本地开发免 Docker：`DATABASE_URL=sqlite+aiosqlite:///./chenguang.db`，缓存 fakeredis；`docker/docker-compose.yaml` 提供可选 MySQL/Redis/MinIO 真实服务
- `JWT_SECRET` 由 Settings 承载（F-A5，不再硬编码于 `jwt_utils.py`）
- 一键启动 `start.bat`（GBK + CRLF），演示账号 `admin` / `123456`

### 3.8 数据库迁移（Alembic）

```bash
alembic revision --autogenerate -m "描述"   # 生成
alembic upgrade head                        # 执行
alembic downgrade -1                        # 回滚
```

RBAC V2 一次迁移：`users` +`failed_attempts`/`locked_until`，`roles` +`is_system`，并建 `conversation`/`conversation_message` 两张预留表。**权限种子不入迁移，由 `init_data.py` 幂等承载**（与 V1 惯例一致）。

---

## 四、授权规格（RBAC V2 核心）

### 4.1 权限码体系：操作级

码格式 `<资源>:<操作>`。V1 存量模块通配码（如 `agent:*`）仅为存量兼容保留——命中时等价全量持有该资源全部操作码；**本期目标态全部细化为操作级，验收通过后不再新增通配码**。

| 模块 | 权限码 | 数量 |
|------|--------|------|
| user | `user:list` `user:create` `user:update` `user:delete` `user:assign` | 5 |
| role | `role:list` `role:assign` `role:manage` | 3 |
| permission | `permission:list` `permission:manage` | 2 |
| agent | `agent:list` `agent:create` `agent:update` `agent:delete` `agent:publish` `agent:test` | 6 |
| model | `model:list` `model:create` `model:update` `model:delete` `model:test` | 5 |
| provider | `provider:list` `provider:manage` | 2 |
| prompt | `prompt:list` `prompt:create` `prompt:update` `prompt:delete` `prompt:publish` | 5 |
| knowledge | `knowledge:list` `knowledge:create` `knowledge:update` `knowledge:delete` `knowledge:doc` `knowledge:search` | 6 |
| tool | `tool:list` `tool:create` `tool:update` `tool:delete` `tool:test` | 5 |

**码量口径**：以上合计 **32 个操作级码**（新增/细化，进种子）+ **1 个 `*` 全通配行**（admin 角色持有，V1 无此存量行，属新增）；另 `assistant:chat` 为二期预留（不进矩阵、不写种子）；V1 存量模块通配码保留兼容但不计入 32。

### 4.2 后端守卫

| 编号 | 规格 | 验收标准 |
|------|------|----------|
| F-B1 | 依赖工厂 `require_permission(*codes)`：`Depends(require_permission("agent:create"))`。四级校验链：token 有效（含黑名单）→ 用户存在且启用 → `is_superuser` 直通 → 全量权限码集合（用户角色 ∪ 角色权限，通配展开）与所需码匹配；多码 = 任一命中（OR 语义） | 无权限调 `POST /agents` → HTTP 403 + `{"code":403,"message":"无 agent:create 权限"}` |
| F-B2 | **全部业务路由挂守卫**：9 个业务 `api.py` 每个端点按 §4.1 对应码加 `Depends`（映射表见 `rbac-permission-plan.md` T2）。未登录 → 401；已登录无权限 → 403 | 遍历 OpenAPI 断言每个受保护端点要求 Bearer；`user` 角色（无 `model:delete`）调 `DELETE /models/{id}` → 403（operator 持有该码，默认数据下应 200，见 §4.6） |
| F-B3 | `GET /auth/permissions`：返回当前用户权限码集合（通配已展开；`is_superuser` 返回 `["*"]`） | operator 返回其矩阵对应的 26 个码（§4.6：9 个 `:list` + agent 5 + model 4 + prompt 3 + knowledge 3 + tool 2）；admin 返回 `["*"]` |
| F-B4 | 授权端到端测试：`test/` 新增用例（登录取 token → 携带/不携带 → 断言 200/401/403 三态） | `pytest` 全绿 |
| F-B5 | **防遗漏机制**：启动期扫描业务模块端点，声明业务 tag 但未挂 `require_permission` → loguru WARNING 打印路径 | 故意留一个裸端点，启动日志出现该路径 WARNING |

### 4.3 超级管理员直通

`users.is_superuser = true` 跳过权限判定（F-B1 第三步），等价 `*`；种子 `admin` 保持 `is_superuser=true`；直通逻辑只存在于 `require_permission` 内部，前端无感知。

### 4.4 错误码（授权侧）

| 场景 | HTTP | body.code | message |
|------|------|-----------|---------|
| 未登录 / token 过期 / 已吊销 | 401 | 401 | "未登录或 token 已过期" |
| 无对应权限 | 403 | 403 | "无 {所需码} 权限" |
| 删除内置角色 | 200 | 10006 | "内置角色不可删除" |

> 401/403 走真实 HTTP 状态（例外于 200 约定），其余业务错误码维持 HTTP 200。

### 4.5 V2 新增/变更接口

| 方法 | 路径 | 说明 | 权限 |
|------|------|------|------|
| POST | `/api/v1/auth/logout` | 登出（jti 入黑名单） | 登录态 |
| GET | `/api/v1/auth/permissions` | 当前用户权限码集合 | 登录态 |
| PUT | `/api/v1/users/{id}/roles` | 已有，挂守卫 | `user:assign` |
| PUT | `/api/v1/roles/{id}/permissions` | 已有，挂守卫 | `role:manage` |
| * | 全部业务端点 | 按 §4.1 补挂 | 各操作码 |

### 4.6 角色 — 权限矩阵（种子目标态，`init_data.py` 同步更新）

| 角色 | 权限 |
|------|------|
| admin | `*`（全部，含 `role:manage`） |
| operator | 全部 `:list`；`agent:create/update/delete/publish/test`、`model:create/update/delete/test`、`prompt:create/update/publish`、`knowledge:create/doc/search`、`tool:create/test`（共 26 码） |
| user | 全部 `:list` + `knowledge:search` + `tool:test`（只读 + 使用） |

---

## 五、前端架构

### 5.1 技术栈

React 19 + TS 5.9、Vite 7、React Router v7、Shadcn UI (Radix)、Tailwind v4、Lucide、原生 fetch 封装。纯 PC 端，无全局状态库（RBAC V2 引入 `permissionStore` 属工具级缓存，见 §5.5）。

### 5.2 路由结构（`App.tsx`，现状全量）

```
/login                          独立页（无侧边栏）
/                               DashboardLayout 包裹
  ├── /                         Dashboard（工作台）
  ├── /profile、/settings       个人
  ├── /agents(+/create/:id/:id/edit/:id/test/:id/versions/:id/monitor)
  ├── /models(+/providers)
  ├── /prompts(+/create/:id/:id/versions)
  ├── /knowledge(+/create/:id/:id/documents/:id/segments/:id/test)
  ├── /tools(+/create/:id)
  ├── /conversations(+/:id)    对话日志（V1 既有展示页，后端模块未立项，见 §十）
  ├── /analytics(+/costs+/evaluation)
  └── /system/{users,roles,permissions,api-keys,audit,alerts,settings}
```

二期智能助手对话页将注册 `/agents/:id/chat`，**不复用** `/conversations`。

### 5.3 API 客户端与认证服务

- `services/api/client.ts`：fetch 封装，自动注入 `Authorization: Bearer <token>`，401 自动跳 `/login`，业务错误码抛错；RBAC V2 增加 **403 统一处理**（§5.5 F-C3）
- **响应契约**：后端统一 `{"code": 200, "message": "success", "data": {...}}`，`apiClient` 自动解包出 `data`（完整字段定义由 `app/docs/10-API接口规范.md` 承接，本文不重复）
- `services/auth.ts`：`getCaptcha / login / logout / isLoggedIn`；Mock 模式自生成验证码
- `tokenStorage` 统一管理 token 存取

### 5.4 数据服务层（Mock/API 无缝切换）

`services/<module>.ts` 导出 `USE_MOCK ? mockService : apiService`；`VITE_USE_MOCK` 显式为 `'false'` 才关闭 Mock；`VITE_API_BASE` 指向真实后端。

### 5.5 前端权限收敛（RBAC V2，体验层，非安全边界）

| 编号 | 规格 | 验收标准 |
|------|------|----------|
| F-C1 | 登录后并行调 `/auth/permissions` 并缓存（`permissionStore`，与 `tokenStorage` 同级）；退出时清除 | 断点可见缓存写入与清除 |
| F-C2 | `DashboardLayout.tsx` 侧边栏按码过滤：无对应 `:list` 的模块菜单不渲染；无 `user:list` 不显示"系统管理"分组。**默认策略**：无码菜单项（ApiKeys/Audit/Alerts/Settings、conversations、analytics）一律不渲染，二期再赋码 | operator 无 `model:list` 时侧边栏无"模型管理"；admin 全量可见 |
| F-C3 | 按钮级控制：`usePermission` 的 `can("<code>")` 控制创建/删除/发布等按钮显隐；直连 URL 访问无权限页 → 顶部"无权限"提示（403 统一处理，不白屏） | 隐藏按钮的接口手工构造调用 → 前端显示 403 提示而非空白 |

---

## 六、数据模型（对应 V2 功能编号 F-D1~F-D3）

### 6.1 表清单（现状 + V2 变更）

| 表 | 模型 | 关键字段 | V2 变更 |
|----|------|---------|---------|
| `users` | `User` | username, email, hashed_password, is_active, is_superuser, last_login, roles(M:N) | +`failed_attempts: int = 0`、+`locked_until: datetime \| None`（§3.5 F-A2） |
| `roles` | `Role` | code, name, description, permissions(M:N) | +`is_system: bool = False`（内置角色禁删，`10006`） |
| `permissions` | `Permission` | code, name, description | 种子按 §4.1 细化：**新增 32 个操作级码 + 1 个 `*` 全通配行**（均为新增，admin 持有 `*`；V1 无 `*` 存量行）；存量模块通配码保留 |
| `user_roles` / `role_permissions` | 关联表 | 复合主键 | 不变 |
| `conversation`（预留） | `Conversation` | id, agent_id, user_id, status, title, created_at, updated_at | 本期建表（§3.8 迁移），无服务/路由引用 |
| `conversation_message`（预留） | `ConversationMessage` | id, conversation_id, role, content, token_count, cost DECIMAL(10,4), created_at | 同上 |

### 6.2 前端类型定义（完整，镜像后端）

`Agent/AgentConfig/AgentVersion`、`Model/ModelProvider`、`Prompt/PromptVariable`、`KnowledgeBase/Document/Segment/RetrievalResult`、`Tool/HttpApiConfig/FunctionDefinition`、`Conversation/ConversationTurn/TurnTrace`、`User/Role/Permission/ApiKey/AuditLog/AlertRule`——位于 `app/src/services/types/` 与各模块 API 服务导出。字段 snake_case（`model_id`、`call_count_7d`、`success_rate`）。

---

## 七、开发约定

1. 代码风格：PEP 8/257 + 全类型提示；前端 ESLint 扁平配置 + TS 严格模式，组件 PascalCase、服务单例导出
2. 新增模块：§3.3 十一条（原 9 步 + 挂权限守卫、补权限种子 2 条）
3. 新增页面：`pages/<module>/` 建组件 → `index.ts` 导出 → `App.tsx` 加路由 → `DashboardLayout.tsx` 加菜单（**并按 F-C2 挂权限码**）
4. 新增服务接口：`types/` → `mock/` → `api/` → 模块切换导出，四步
5. 测试：pytest + pytest-asyncio（`test/`，异步用例 `@pytest.mark.asyncio`）；前端暂无测试运行器
6. 提交：单行中文摘要；分支 `Feat_xxx`；产物走 `/rongchuang-review-commit-push`
7. **禁止入库**：`chenguang.db`、`.env`、密钥类文件；`start.bat` 必须保持 GBK + CRLF

---

## 八、环境与快速上手

```bash
# Python 3.13 环境（conda 或 venv，任选其一）
conda create -n chenguang python=3.13 && conda activate chenguang
pip install -r requirements.txt

start.bat                 # 一键：建库/迁移/种子/后端/前端（本地 SQLite + fakeredis，免 Docker）
uvicorn src.main:app --port 8080 --reload    # 仅后端
cd app && npm run dev     # 仅前端（Mock 模式）
alembic revision --autogenerate -m "msg" && alembic upgrade head
pytest
```

可选真实基础设施：`docker compose -f docker/docker-compose.yaml up -d`（MySQL/Redis/MinIO）。

健康检查：`GET http://localhost:8080/health`（后端存活探针，`wait_ready.py` 亦以该端点为准）；前端访问 `http://localhost:5173`。

---

## 九、UI 静态原型

现有原型 `docs/ui/v1_dashboard.html ~ v9_system.html`（v1 侧边栏/表格/分页 CSS 变量体系，纯静态 mock）。RBAC V2 需：

| 原型 | 文件名 | 内容 |
|------|--------|------|
| 权限管理页增强 | 扩展 `v9_system.html` | 权限树按模块分组 + 角色勾选矩阵 |
| 403 无权限页 | 新增 `v10_forbidden.html` | 与 v1 风格一致的"无权限"占位页（F-C3） |

风格约束：复用 v1 同名 CSS 变量/字号/间距，不引入新样式体系；纯静态（mock 数据内嵌 JS），不引入框架。

---

## 十、已知缺口（本期不实现，仅记录）

- 工作台统计：`/api/v1/dashboard/{stats,trends,top-agents,recent-alerts,resource-usage}` 5 端点未实现（前端 `apiDashboardService` 已按此 5 路径调用），前端 Dashboard 依赖 mock 或 404（`logs/` 可见）；API Keys/审计/告警/系统配置后端同样未立项（`conversations`、`analytics` 前端页同属此类）
- 前端待办（V1 遗留，未启动）：表单校验集成 React Hook Form + Zod；图表集成 Recharts 展示趋势图
- MinIO 桶创建失败告警（无 MinIO 时 lifespan ERROR，不影响 RBAC 验收）

---

## 十一、智能助手（预留，本期不实现）

| 项 | 约定 |
|----|------|
| 定位 | 基于 Agent 模块的对话入口：用户与指定 Agent 多轮对话，Agent 侧编排 Prompt + RAG(knowledge) + 工具(tool) |
| 数据模型预留 | `conversation` / `conversation_message` 两表本期建表并写迁移（§6.1），服务与路由本期不写 |
| 权限码预留 | `assistant:chat`（本期不进 §4.6 矩阵，不写入种子，代码中占位注释） |
| 后续启动条件 | RBAC 验收通过 + 模型/知识库模块联调可用；二期对话页注册 `/agents/:id/chat`，`cost` 口径对齐二期费用统计 |

---

## 十二、验收标准（RBAC V2 全量）

**后端**
1. `pytest` 全绿，含 RBAC 端到端用例（200/401/403 三态 + 10006 内置角色）
2. admin 登录全模块可操作；`user` 角色（矩阵无 `model:delete`）调 `DELETE /models/{id}` → 403 且 message 含 `model:delete`（operator 持有该码，默认数据下应 200）
3. 连续 5 次错密 → 第 6 次提示锁定；登出后旧 token 立即 401
4. 启动日志对每个漏挂守卫的业务端点有 WARNING（F-B5）

**前端**
5. operator 登录：无权限模块菜单项隐藏；隐藏按钮的接口手工构造调用 → 页面 403 提示（F-C3）
6. `npm run lint` 无新增告警

**数据**
7. 全新 `chenguang.db` 跑 `bootstrap_db.py` + `init_data.py`：3 角色（admin/operator/user）、细化权限码、`conversation`/`conversation_message` 空表存在

---

## 十三、文档索引

| 产物 | 位置 |
|------|------|
| V1 全量说明（历史基线） | `docs/PROJECT_SPEC.md` |
| V2 增量 PRD（历史） | `docs/prd/PROJECT_SPEC_V2.md` |
| **V3 全量说明书（本文）** | `docs/prd/PROJECT_SPEC_V3.md` |
| 模块实施计划书 | `docs/design/plans/`：`rbac-auth-plan.md` / `rbac-permission-plan.md` / `ui-prototype-plan.md` / `db-design-plan.md` / `assistant-plan.md` |
| 前端详细设计 | `app/docs/00-架构总览 ~ 10-API接口规范.md` |
| UI 静态原型 | `docs/ui/v1~v9`（现状）；`v10_forbidden.html` 为 §九 计划产物（待实施） |

**交付流程**：所有产物执行 `/rongchuang-review-commit-push`（双审 → 用户指定 commit 消息 → 提交并推送远程）。

---

## 十四、变更记录

### V3（2026-12-17）— 全量整合

- 整合 `PROJECT_SPEC.md`(V1) 与 `PROJECT_SPEC_V2.md`：V1 的项目概述/目录/前后端架构/数据模型/开发约定/环境/依赖并入本文；V1 中"业务模块待实现"清单已过时（八模块后端均已实现），状态表按 §1.1 重写
- V2 的认证（§3.5）、授权（§四）、前端收敛（§5.5）、数据模型变更（§6.1）全量并入
- 冲突裁定：V1 §3.5 的"仅 `get_current_user` 挂 2 端点"被 V2 守卫模型取代；V1 模块级通配码被 §4.1 操作级码取代（存量通配码仅为兼容保留）
- 整合取舍：V1 §十"前端 API 接口规范"由 `app/docs/10-API接口规范.md` 承接（§5.3 仅保留摘要条目）；V1 §八"依赖清单"未并入（现状以 `requirements.txt` / `app/package.json` 为准）；V1 §九 前端两条待办（表单校验、图表）移入 §十 已知缺口
- 修正：工作台统计端点按前端实际调用修正为 5 个（stats/trends/top-agents/recent-alerts/resource-usage，`app/src/services/api/dashboard.ts`）
- 智能助手边界（§十一）、已知缺口（§十）维持 V2 原约定

### V2（2026-12-17）

认证功能规格与加固、授权执行层、权限码细化（32 操作级码）、前端按权限收敛、数据模型变更；预留智能助手。

### V1 历史条目（摘要）

2026-03 前后端对接、权限管理页、知识库 MinIO 全流程等，详见 `docs/PROJECT_SPEC.md` §十二原文。
