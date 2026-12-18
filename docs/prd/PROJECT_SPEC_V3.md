# 辰光Agent平台 — 项目说明书（全量版 V3）

> 本文档整合 `docs/PROJECT_SPEC.md`（V1 全量说明）与 `docs/prd/PROJECT_SPEC_V2.md`（RBAC 增量 PRD），是平台**当前唯一的完整规格说明**。
> 规则：V1 与 V2 冲突处以 V2 为准（V3 已合并完毕）；后续增补一律走"新 PRD 增量 + 再整合"流程。
> 范围说明：V3 = V1 全量 + RBAC V2（认证 1.1 + 授权 1.2 + 数据模型变更）；智能助手仅定边界（§十一），不实现。

---

## 一、项目概述

辰光Agent平台是一个**企业级 AI Agent 管理平台**，提供 Agent 全生命周期管理、知识库（RAG）管理、Prompt 工程、模型管理、工具编排、对话日志分析、统一认证与资源级权限控制等能力。

项目采用**前后端分离**架构：

| 层 | 技术 | 位置 |
|----|------|------|
| 后端 | Python 3.13 + FastAPI（异步）+ SQLAlchemy 2.0 异步 ORM + Pydantic v2 | 根目录 `src/` |
| 前端 | React 19 + TypeScript + Vite（纯 PC 端） | `app/` 目录 |
| 数据库 | 本地开发 SQLite（`aiosqlite`；当前 `config.py` 的 `DATABASE_URL` 硬编码返回 `sqlite+aiosqlite:///./chenguang.db`）；生产 MySQL（`asyncmy`）为可选目标，需改造配置 | `infra/database.py`、`core/config.py` |
| 缓存 | 本地开发 fakeredis（内存，接口与 Redis 一致）；当前 `redis_cache.py` 固定返回 fakeredis，切 Docker 真实 Redis 需改造该模块 | `infra/redis_cache.py` |
| 对象存储 | MinIO（知识库文件），本地开发免 Docker，桶创建失败仅告警 | `infra/` |
| 数据库迁移 | Alembic（SQLite/MySQL 双兼容） | `alembic/` |

### 1.1 当前开发状态（截至 V3 整合时）

| 层 | 状态 | 说明 |
|----|------|------|
| 后端 — RBAC 基础层（用户/角色/权限/认证/验证码） | ✅ 已实现 | `users`/`roles`/`permissions` + `user_roles`/`role_permissions`，登录（验证码+bcrypt+JWT） |
| 后端 — 业务模块（user/role/permission + agent/model/provider/prompt/knowledge/tool） | ✅ 已实现 | `src/modules/` 共 11 个模块目录（上述 9 个 + auth/captcha）；9 个业务 `api.py` 共 73 个端点，全部路由挂 `/api/v1`；对话日志/数据统计/系统扩展后端未立项（§十） |
| 后端 — RBAC V2 加固与授权执行层 | ⏳ 规格已定、待实施 | 本说明书 §3.5/§4/§5.5，实施计划书见 §十三 索引 |
| 前端 — 全部页面 UI + 真实 API 对接 | ✅ 已实现（RBAC 三页与 Agent/模型/Prompt/知识库/工具业务页） | 系统管理三页（用户/角色/权限）与 Agent/模型/Prompt/知识库/工具业务页均对接真实后端；对话日志/数据统计/系统扩展页为 V1 既有展示页（后端未立项，§十），Mock 保留可切换 |
| 前端 — RBAC V2 权限收敛 | ⏳ 规格已定、待实施 | 本说明书 §5.5，实施计划书见 §十三 索引 |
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
├── init_data.py                 # 演示与种子数据（现状按表跳过；V2 起逐条幂等 ensure，权限种子归此）
├── wait_ready.py                # 启动等待探针
├── .env.example / .env          # 后端环境变量（.env 不入库）
├── alembic.ini + alembic/      # 数据库迁移（env.py 复用 settings.DATABASE_URL）
├── docker/docker-compose.yaml   # 可选：MySQL / Redis / MinIO 真实服务
├── test/                        # 后端 pytest 用例（test_jwt 等；RBAC 端到端用例在 V2 补充）
├── requirements.txt
├── chenguang.db                 # 本地 SQLite（不入库）
├── src/                         # ===== 后端源码 =====
│   ├── main.py                  # 应用工厂：lifespan、CORS、路由注册、异常处理器、路由告警（V2 计划，§4.2 F-B5）
│   ├── core/                    # 配置 / 依赖注入(deps) / 异常 / 日志 / 基类(Model,Repository,Schema)
│   ├── infra/                   # 数据库、缓存(fakeredis/Redis)、MinIO 客户端
│   ├── middlewares/             # 请求日志中间件
│   ├── modules/                 # 业务模块（每个五件套：model/schema/repository/service/api）
│   │   ├── auth/ captcha/ user/ role/ permission/
│   │   └── agent/ model/ provider/ prompt/ knowledge/ tool/
│   └── utils/                   # jwt_utils、password_utils
├── app/                         # ===== 前端源码 =====
│   ├── docs/                    # 前端详细设计文档 00~10（§十三）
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
    ├── design/plans/            # 模块实施计划书（§十三 索引）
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
3. 注册全局异常处理器：当前 `BizException` 一律映射为 HTTP 200 + body 错误码；**V2 目标态**新增例外——`code ∈ {401, 403}` 映射为真实 HTTP 状态（§4.4），其余业务错误码维持 HTTP 200
4. 注册全部模块路由（统一 `/api/v1` 前缀）
5. RBAC V2 新增：路由注册后扫描业务端点未挂 `require_permission` 的，loguru WARNING 打印路径（§4.2 F-B5）

### 3.2 API 路由（现状全量 + V2 计划新增）

| 前缀 | 模块 | 状态 |
|------|------|------|
| `/api/v1/auth` | 认证：`POST /login`（现状）；`POST /logout`、`GET /permissions`（V2 计划新增，待实施） | ✅ / ⏳ V2 |
| `/api/v1/captcha` | 验证码：`GET /`、`POST /` | ✅ |
| `/api/v1/users` | 用户：创建/列表/详情/搜索/删除、`GET /me`、`GET /{id}/roles`、`PUT /{id}/roles` | ✅ |
| `/api/v1/roles` | 角色：CRUD、`GET /search`、`PUT /{id}/permissions` | ✅ |
| `/api/v1/permissions` | 权限：CRUD、`GET /search` | ✅ |
| `/api/v1/agents` | Agent：CRUD、`start`/`stop`、`publish`、`versions`、`rollback`（无 test/monitor 后端端点） | ✅ |
| `/api/v1/models`、`/api/v1/providers` | 模型 CRUD；供应商 CRUD、`POST /providers/{id}/test` 连接测试（`model:test` 无后端端点） | ✅ |
| `/api/v1/prompts` | Prompt：CRUD、`publish`、`versions`、`rollback` | ✅ |
| `/api/v1/knowledge-bases` | 知识库 CRUD/配置（`PUT /{id}/config`）、文档上传/查询/删除/重试、分段查询/编辑/删除、检索测试（`POST /{id}/retrieval-test`） | ✅ |
| `/api/v1/tools` | 工具：CRUD、`enable`/`disable`、`test` | ✅ |
| `/api/v1/dashboard/*` | 工作台统计 5 端点（stats/trends/top-agents/recent-alerts/resource-usage） | ❌ 未实现（§十） |

RBAC V2 对**业务端点**补挂操作级权限守卫：9 个业务 `api.py` 共 73 个端点，其中 72 个挂 `require_permission`，`/users/me` 仅要求登录态（§4.2 F-B2）；完整"路由 → 权限码"映射表见实施计划书 `rbac-permission-plan.md` T2。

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

**新增业务模块标准步骤（11 步）**：

1. 在 `src/modules/` 下创建模块目录
2. 创建 `model.py`（继承 `BaseModel`）
3. 创建 `schema.py`（Pydantic：`XxxCreate`、`XxxUpdate`、`XxxRead`）
4. 创建 `repository.py`（继承 `BaseRepository[Model]`，定义 `SEARCH_FIELDS`）
5. 创建 `service.py`（注入 Repository，实现业务逻辑）
6. 创建 `api.py`（定义路由，通过 `Depends` 注入 Service）
7. 在 `src/main.py` 注册路由：`app.include_router(router, prefix="/api/v1")`
8. 在 `alembic/env.py` 导入新模型（需建表的全新库同步在 `init_data.py` 导入，`create_all` 才会建表）
9. 执行 `alembic revision --autogenerate -m "xxx"` + `alembic upgrade head`
10. 每个受保护端点挂 `Depends(require_permission("<模块>:<操作>"))`（§4.2），读端点用 `:list` 码，写端点用对应操作码
11. 在 `init_data.py` 补对应权限种子（§4.1 码表），幂等 ensure

### 3.4 核心基类

- **BaseModel**（`src/core/base_model.py`）：`id`(BigInteger 自增)、`created_at`、`updated_at`
- **BaseRepository[T]**：`get_by_id / get_all / create / update / delete / get_page(offset, limit, keyword, search_fields)`
- **ResponseSchema / PageResult**：

```json
{ "code": 200, "message": "success", "data": { "items": [], "total": 0, "page": 1, "page_size": 20 } }
```

- **BizException(code, message)**：默认 HTTP 200 返回（现状）；V2 起 `code ∈ {401, 403}` 例外映射为真实 HTTP 状态（§4.4），其余业务错误码仍为 HTTP 200

### 3.5 认证机制（现状基线 + RBAC V2 加固后目标态）

**现状基线（V1）**：`GET /api/v1/captcha` 生成 4 位随机字符验证码，写入 Redis（`captcha:{uuid}`，5 分钟过期），返回 base64 图片 + key；`POST /api/v1/auth/login` 依次校验验证码 → 用户名/密码（bcrypt）→ 签发 30 分钟 JWT（HS256，密钥硬编码于 `jwt_utils.py`）；`deps.get_current_user()` 从 `Authorization: Bearer` 解出 `user_id` 查库（角色 `lazy="selectin"` 加载），V1 仅 `/users/me` 与知识库文档上传两处挂登录态，无权限级守卫。

**V2 目标态**：登录链路保持三步——`GET /captcha` 取图 → `POST /auth/login`（username + password + captcha_key + captcha_code）→ 成功返回 `access_token`（30 分钟，HS256，payload 含 `jti`）。

| 编号 | 规格 | 验收标准 |
|------|------|----------|
| F-A1 | 登录链路保持上述三步（admin / 123456 可登录） | token 可访问 `/users/me` |
| F-A2 | 失败锁定：同一账号连续 5 次密码错误 → 锁定 15 分钟（`users.failed_attempts` / `users.locked_until`）；锁定期内登录直接拒绝（判定**先于验证码校验**，不消耗验证码）；登录成功或锁定到期后 `failed_attempts=0`、`locked_until=NULL`（判定链与文案细化见 `rbac-auth-plan.md`） | 第 1–4 次错密 → `10003`（message 含剩余次数）；第 5 次错密 → `10003`（message 含"锁定"，同事务写入 `locked_until`）；第 6 次起（锁定期内任意尝试，即使密码正确/验证码错误）→ `code=10005`（message 含"锁定"）；15 分钟后可再登录 |
| F-A3 | 登出吊销：`POST /auth/logout` 将 token 的 `jti` 写入 Redis 黑名单 `jwt:deny:{jti}`（TTL = 剩余有效期） | 登出后携原 token 调任意受保护接口 → 401 |
| F-A4 | 错误码：验证码缺失/过期 `10001`；验证码错误 `10002`；密码错误 `10003`；用户不存在 `10004`；账号禁用/锁定 `10005`（message 分别含"账号已被禁用"/"账号已锁定，15 分钟后可重试"）；内置角色删除 `10006`（见 §4.4）（判定细节见 `rbac-auth-plan.md`） | 各场景返回对应 code（HTTP 200）；禁用/删除用户持未过期旧 token 调受保护接口 → 401 |
| F-A5 | JWT 密钥外置：`JWT_SECRET` 迁入 `Settings`（`.env` 提供，`.env.example` 同步样例），`jwt_utils.py` 改读 `get_settings()` | 改 `.env` 的 `JWT_SECRET` 重启后旧 token 全部 401 |

### 3.6 数据库模型关系

```
users ──M:N──> roles ──M:N──> permissions      # 现存（user_roles / role_permissions 关联表，复合主键）
users ──1:N──> conversation ──1:N──> conversation_message   # V2 预留表，本期建表不建服务（§十一）
```

### 3.7 配置与环境

- `.env` + `pydantic-settings`（`core/config.py:get_settings()` 单例）。本地开发免 Docker：`DATABASE_URL` 当前由 `config.py` 硬编码返回 `sqlite+aiosqlite:///./chenguang.db`，缓存用 fakeredis（接口与 Redis 一致）；`docker/docker-compose.yaml` 提供可选 MySQL/Redis/MinIO 真实服务（生产切 MySQL 需改造 `DATABASE_URL` 取值、切真实 Redis 需改造 `redis_cache.py`，`.env` 中 `DB_*`/`REDIS_*` 暂仅保留兼容）
- `JWT_SECRET` 迁入 Settings（F-A5 目标态；现状 `jwt_utils.py` 硬编码 `SECRET_KEY`）
- 一键启动 `start.bat`（GBK + CRLF），演示账号 `admin` / `123456`

### 3.8 数据库迁移（Alembic）

```bash
alembic revision --autogenerate -m "描述"   # 生成
alembic upgrade head                        # 执行
alembic downgrade -1                        # 回滚
```

RBAC V2 一次迁移：`users` +`failed_attempts`/`locked_until`，`roles` +`is_system`，并建 `conversation`/`conversation_message` 两张预留表。**权限种子不入迁移，由 `init_data.py` 幂等承载**（与 V1 惯例一致）；迁移文件随代码入库，`bootstrap_db.py` 仍为建库/升级入口。

---

## 四、授权规格（RBAC V2 核心）

**功能需求总览**：

| 编号 | 功能 | 章节 |
|------|------|------|
| F-A1~F-A5 | 认证：登录链路、失败锁定、登出吊销、错误码、JWT 密钥外置 | §3.5 |
| F-B1~F-B5 | 授权执行层：守卫工厂、全路由挂守卫、权限码查询、端到端测试、防遗漏扫描 | §4.2（配套 §4.1、§4.3~§4.5） |
| F-C1~F-C3 | 前端权限收敛：权限缓存、菜单过滤、按钮控制与 403 处理 | §5.5 |
| 数据模型变更 | `users`/`roles` 加列、`permissions` 种子细化、两张预留表、JWT 载荷与黑名单 | §3.8、§6.1 |

### 4.1 权限码体系：操作级

码格式 `<资源>:<操作>`。V1 存量模块通配码（如 `agent:*`）仅为存量兼容保留——命中时等价全量持有该资源全部操作码；**本期目标态全部细化为操作级**。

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

**码量口径**：上表共 **39 个操作级码** = V1 已有 7 个（`user:list/create/update/delete`、`role:list`、`role:assign`、`permission:list`）+ **V2 新增/细化 32 个**；再加 V1 存量 5 个模块通配码（`agent:*`、`model:*`、`prompt:*`、`knowledge:*`、`tool:*`，保留兼容）与 **1 个 `*` 全通配行**（admin 角色持有，V1 无此存量行，属新增），`permissions` 种子合计 **45 行**（V1 存量 12 行 + V2 新增 33 行）。另 `assistant:chat` 为二期预留（不进矩阵、不写种子）。

**匹配规则**：所需码与用户持有码按"全等 + 前缀通配"匹配——`agent:*` 命中 `agent:create` 等全部 `agent:` 前缀码，`*` 命中一切；`require_permission(*codes)` 传入多个码为 OR 语义（任一命中即放行）。

**语义速查**：读端点用 `:list`；写端点用对应操作码——`knowledge:doc` = 文档上传/删除/重试与分段写操作，`knowledge:search` = 检索测试，`role:manage` = 角色增删改与分配权限（`PUT /roles/{id}/permissions`），`permission:manage` = 权限增删改，`provider:manage` = 供应商增删改与连接测试（`POST /providers/{id}/test`），`user:assign` = 分配用户角色；`agent:start/stop/publish/rollback` 归 `agent:publish`，`prompt:publish/rollback` 归 `prompt:publish`，`tool:enable/disable` 归 `tool:update`。完整端点映射表见 `rbac-permission-plan.md` T2。

**无端点保留码**：`user:update`（无 `PUT /users/{id}`）、`role:assign`（V1 存量）、`agent:test`、`model:test` 本期无对应后端端点，仍保留在种子中（`user:update`、`role:assign` 仅 admin 持有；`agent:test`、`model:test` 按 §4.6 由 operator 持有），不得视为漏挂守卫。

### 4.2 后端守卫

| 编号 | 规格 | 验收标准 |
|------|------|----------|
| F-B1 | 依赖工厂 `require_permission(*codes)`：`Depends(require_permission("agent:create"))`。四级校验链：token 有效（含黑名单）→ 用户存在且启用 → `is_superuser` 直通 → 全量权限码集合（用户角色 ∪ 角色权限，通配展开）与所需码匹配；多码 = 任一命中（OR 语义） | 无权限调 `POST /agents` → HTTP 403 + `{"code":403,"message":"无 agent:create 权限"}` |
| F-B2 | **全部业务路由挂守卫**：9 个业务 `api.py` 每个端点按 §4.1 对应码加 `Depends`（映射表见 `rbac-permission-plan.md` T2）。**例外**：`/users/me` 仅要求登录态（`get_current_user`，不挂权限码），其余 72 个业务端点均挂 `require_permission`（73 端点 = 72 守卫 + 1 登录态）。未登录 → 401；已登录无权限 → 403 | 遍历 OpenAPI 断言每个受保护端点要求 Bearer；`user` 角色（无 `model:delete`）调 `DELETE /models/{id}` → 403（operator 持有该码，默认数据下应 200，见 §4.6） |
| F-B3 | `GET /auth/permissions`：返回当前用户权限码集合（`data: list[str]`；通配已展开；`is_superuser=true` **或**持有 `*` 行时返回 `["*"]`，细化见 `rbac-permission-plan.md`） | operator 返回其矩阵对应的 26 个码（§4.6：9 个 `:list` + agent 5 + model 4 + prompt 3 + knowledge 3 + tool 2）；admin 返回 `["*"]` |
| F-B4 | 授权端到端测试：`test/` 新增用例（登录取 token → 携带/不携带 → 断言 200/401/403 三态） | `pytest` 全绿 |
| F-B5 | **防遗漏机制**：启动期扫描 9 个业务标签路由，未挂 `require_permission` 且不在白名单（`/health`、`/api/v1/captcha`、`/api/v1/auth/login` 为公开端点；`/api/v1/auth/logout`、`/api/v1/auth/permissions`、`/api/v1/users/me` 为登录态端点；白名单细化见 `rbac-permission-plan.md`）→ loguru WARNING 打印方法与路径 | 故意留一个裸业务端点，启动日志出现该路径 WARNING；白名单端点不告警 |

### 4.3 超级管理员直通

`users.is_superuser = true` 跳过权限判定（F-B1 第三步），等价 `*`；种子 `admin` 保持 `is_superuser=true`；直通逻辑只存在于 `require_permission` 内部，前端无感知。

### 4.4 错误码（认证 / 授权 / 角色）

| 场景 | HTTP | body.code | message |
|------|------|-----------|---------|
| 未登录 / token 过期 / 已吊销 / 用户已禁用或不存在（持旧 token） | 401 | 401 | "未登录或 token 已过期" |
| 无对应权限 | 403 | 403 | "无 {所需码} 权限" |
| 删除内置角色 | 200 | 10006 | "内置角色不可删除" |

> 401/403 走真实 HTTP 状态（例外于 200 约定），其余业务错误码维持 HTTP 200；认证类错误码 `10001~10005` 见 §3.5 F-A4（HTTP 200）。

### 4.5 V2 新增/变更接口

| 方法 | 路径 | 说明 | 权限 |
|------|------|------|------|
| POST | `/api/v1/auth/logout` | 登出（jti 入黑名单） | 登录态 |
| GET | `/api/v1/auth/permissions` | 当前用户权限码集合 | 登录态 |
| PUT | `/api/v1/users/{id}/roles` | 已有，挂守卫 | `user:assign` |
| PUT | `/api/v1/roles/{id}/permissions` | 已有，挂守卫 | `role:manage` |
| * | 全部业务端点 | 按 §4.1 补挂（73 端点 = 72 挂守卫 + `/users/me` 仅登录态） | 各操作码 |

> `/auth/logout`、`/auth/permissions` 为登录态端点不挂权限码；完整 73 端点映射见 `rbac-permission-plan.md` T2。

### 4.6 角色 — 权限矩阵（种子目标态，`init_data.py` 同步更新）

| 角色 | 权限 |
|------|------|
| admin | `*`（admin 角色绑定全部 45 行含 `*` 行；`is_superuser=true` 用户直通） |
| operator | 全部 `:list`；`agent:create/update/delete/publish/test`、`model:create/update/delete/test`、`prompt:create/update/publish`、`knowledge:create/doc/search`、`tool:create/test`（共 26 码） |
| user | 全部 `:list` + `knowledge:search` + `tool:test`（只读 + 使用，共 11 码） |

> 内置角色（admin / operator / user）`roles.is_system=true`；删除内置角色由后端在 `role:manage` 放行后校验 `is_system` 并返回 `10006`（前端置灰仅为体验层）。种子默认仅创建 `admin` 账号（`is_superuser=true`）；以 `operator`/`user` 角色验收前，须先由 admin 新建用户并绑定对应角色。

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
  ├── /agents(+ /create, /:id, /:id/edit, /:id/test, /:id/versions, /:id/monitor)
  ├── /models(+ /create, /:id/edit, /:id/test, /providers)
  ├── /prompts(+ /create, /:id/edit, /:id/versions)
  ├── /knowledge(+ /create, /:id, /:id/documents, /:id/segments, /:id/test)
  ├── /tools(+ /create, /:id)
  ├── /conversations(+ /:id)    对话日志（V1 既有展示页，后端模块未立项，见 §十）
  ├── /analytics(+ /costs, /evaluation)
  └── /system/{users,roles,permissions,api-keys,audit,alerts,settings}
```

二期智能助手对话页规划注册 `/agents/:id/chat`（细化见 `assistant-plan.md`），**不复用** `/conversations`。

### 5.3 API 客户端与认证服务

- `services/api/client.ts`：fetch 封装，自动注入 `Authorization: Bearer <token>`，401 自动跳 `/login`，业务错误码抛错；RBAC V2 增加 **403 统一处理**（§5.5 F-C3）
- **响应契约**：后端统一 `{"code": 200, "message": "success", "data": {...}}`，`apiClient` 自动解包出 `data`（完整字段定义由 `app/docs/10-API接口规范.md` 承接，本文不重复）
- `services/auth.ts`：`getCaptcha / login / logout / isLoggedIn`；Mock 模式自生成验证码；退出登录须先调用 `POST /auth/logout`（吊销 `jti`，失败也继续）再清本地 token、user 与权限缓存
- `tokenStorage` 统一管理 token 存取

### 5.4 数据服务层（Mock/API 无缝切换）

```
app/src/services/
├── config.ts            # USE_MOCK = VITE_USE_MOCK !== 'false'；API_BASE = VITE_API_BASE || 'http://localhost:8080/api'（缺省未含 /v1，实际以 .env.local 显式配置为准）
├── <module>.ts          # 出口：export const agentService = USE_MOCK ? mockAgentService : apiAgentService
├── types/<module>.ts    # TypeScript 类型定义（V1 旧类型；dashboard/analytics/conversation/system 页引用，Agent/Model/Prompt/KnowledgeBase/Tool 等仅 mock/data 夹具引用）
├── mock/<module>.ts     # Mock 实现（内存数据 + 模拟延迟）
└── api/<module>.ts      # 真实后端实现（调用 apiClient）
```

`VITE_USE_MOCK` 显式为 `'false'` 才关闭 Mock；`VITE_API_BASE` 指向真实后端（`app/.env.local` 当前设 `VITE_USE_MOCK=false`、`VITE_API_BASE=http://localhost:8080/api/v1`）。已对接后端的模块页面直接引用 `api/<module>.ts` 导出的 snake_case 类型（`XxxRead` 等）。

### 5.5 前端权限收敛（RBAC V2，体验层，非安全边界）

| 编号 | 规格 | 验收标准 |
|------|------|----------|
| F-C1 | 登录后并行调 `/auth/permissions` 并缓存（`permissionStore`，与 `tokenStorage` 同级）；退出时先调 `POST /auth/logout` 再清除缓存 | 断点可见缓存写入与清除；登出后权限缓存为空 |
| F-C2 | `DashboardLayout.tsx` 侧边栏按码过滤：无对应 `:list` 的模块菜单不渲染；无 `user:list` 不显示"系统管理"分组；持有 `*` 视为命中全部。**默认策略**：无码菜单项（API密钥/审计日志/告警规则/系统配置、对话日志、数据统计）一律不渲染，二期再赋码；工作台 `/` 始终可见、`/profile`/`/settings` 不在侧边栏过滤范围（"工作台始终可见"及与"admin 全量可见"的协调口径为计划书解释，待所有者确认：见 `rbac-permission-plan.md` 风险 7 / `db-design-plan.md` 附录） | 以不含 `model:list` 的角色登录（默认种子 operator 持有全部 `:list`，验收需自建角色或临时调整，并准备对应测试账号）→ 侧边栏无"模型管理"；admin 可见全部带码菜单项 + 工作台（无码项按默认策略不渲染） |
| F-C3 | 按钮级控制：`usePermission` 的 `can("<code>")` 控制创建/删除/发布等按钮显隐；直连 URL 访问无权限页 → 403 统一处理，展示"无权限"占位（`/403?perm=<code>`，原型 `docs/design/ui/forbidden.html`；不白屏；路由与参数细化见 `rbac-permission-plan.md` / `ui-prototype-plan.md`） | 隐藏按钮的接口手工构造调用 → 前端显示 403"无权限"提示而非空白 |

---

## 六、数据模型（V2 变更）

### 6.1 表清单（现状 + V2 变更）

| 表 | 模型 | 关键字段 | V2 变更 |
|----|------|---------|---------|
| `users` | `User` | username, email, hashed_password, is_active, is_superuser, last_login, roles(M:N) | +`failed_attempts: int = 0`、+`locked_until: datetime \| None`（§3.5 F-A2） |
| `roles` | `Role` | code, name, description, permissions(M:N) | +`is_system: bool = False`（内置角色禁删，`10006`） |
| `permissions` | `Permission` | code, name, description | 种子按 §4.1 细化：**相对 V1 新增 32 个操作级码 + 1 个 `*` 全通配行**（admin 持有 `*`；V1 无 `*` 存量行），连同 V1 存量 12 行共 **45 行**；存量模块通配码保留 |
| `user_roles` / `role_permissions` | 关联表 | 复合主键 | 不变 |
| `conversation`（预留） | `Conversation` | id, agent_id, user_id, status(inactive/closed), title, created_at, updated_at | 本期建表（§3.8 迁移），无服务/路由引用 |
| `conversation_message`（预留） | `ConversationMessage` | id, conversation_id, role(user/assistant), content, token_count, cost, created_at | 同上 |

> 预留表字段名与取值（`status` inactive/closed、`role` user/assistant）以 V2 §11 为准；字段物理类型、默认值、索引（如 `cost` 的数值类型）与约束见 `db-design-plan.md`（待所有者确认事项登记于该计划书附录）。
> **JWT（非表）**：payload 新增 `jti`（UUID），`JWT_SECRET` 迁入 `Settings`（F-A3/F-A5）；登出黑名单键 `jwt:deny:{jti}`，TTL = token 剩余有效期（Redis）。

### 6.2 前端类型定义（概览）

前端类型分两套：① 已对接后端模块的 API 类型由 `services/api/<module>.ts` 导出（`XxxRead`/`PageResult` 等响应类型，写接口入参为内联对象类型；与后端 Pydantic Schema 对齐，字段 snake_case，如 `model_id`、`call_count_7d`、`success_rate`）；② V1 初期 `app/src/services/types/*.ts` 的 camelCase 结构：dashboard、analytics、conversation、system 四组被页面引用（`system/Users`、`system/Roles` 仅 Mock 分支引用），Agent/Model/Prompt/KnowledgeBase/Tool 其余旧类型仅被 `services/mock/data/*.ts` 夹具引用（部分夹具未被引用）。

---

## 七、开发约定

1. 代码风格：PEP 8/257 + 全类型提示；前端 ESLint 扁平配置 + TS 严格模式，组件 PascalCase、服务单例导出
2. 新增模块：§3.3 十一条（原 9 步 + 挂权限守卫、补权限种子 2 条）
3. 文件命名与别名：页面组件 PascalCase（`AgentList.tsx`）；服务/类型文件 camelCase（`agent.ts`）；路径别名 `@/` → `app/src/`
4. 新增页面：`pages/<module>/` 建组件 → `index.ts` 导出 → `App.tsx` 加路由 → `DashboardLayout.tsx` 加菜单（**并按 F-C2 挂权限码**）
5. 新增服务接口：`api/<module>.ts`（类型 + 实现）与 `mock/<module>.ts` → 模块切换导出；仅 Mock/旧页面专用类型放 `types/`
6. 测试：pytest + pytest-asyncio（`test/`，异步用例 `@pytest.mark.asyncio`）；前端暂无测试运行器
7. 提交：单行中文摘要；分支 `Feat_xxx`；产物走 `/rongchuang-review-commit-push`
8. **禁止入库**：`chenguang.db`、`.env`、密钥类文件；`start.bat` 必须保持 GBK + CRLF

---

## 八、环境与快速上手

```bash
# Python 3.13 环境（conda 或 venv，任选其一）
conda create -n chenguang python=3.13 && conda activate chenguang
pip install -r requirements.txt

start.bat                 # 一键：建库/迁移/种子/后端/前端（本地 SQLite + fakeredis，免 Docker）
uvicorn src.main:app --port 8080 --reload    # 仅后端
cd app && npm install && npm run dev     # 仅前端（当前 .env.local 直连真实后端；Mock 需设 VITE_USE_MOCK=true）
alembic revision --autogenerate -m "msg" && alembic upgrade head
pytest
```

可选真实基础设施：`docker compose -f docker/docker-compose.yaml up -d`（MySQL/Redis/MinIO）。

健康检查：`GET http://localhost:8080/health`（后端存活探针，`wait_ready.py` 亦以该端点为准）；前端访问 `http://localhost:5173`。

### 8.1 关键依赖（摘要）

- 后端（`requirements.txt`）：FastAPI、uvicorn、SQLAlchemy 2.0（异步）、aiosqlite / asyncmy、Alembic、Pydantic v2 / pydantic-settings、fakeredis / redis、PyJWT、bcrypt、captcha + Pillow、loguru、pytest + pytest-asyncio
- 前端（`app/package.json`）：React 19、react-dom 19、react-router-dom 7、Vite 7、TypeScript 5.9、Tailwind CSS 4、Radix UI / shadcn（含 lucide-react、class-variance-authority、clsx、tailwind-merge）

---

## 九、UI 静态原型

现行 UI 原型为 `docs/design/ui/` 下 13 页「Daylight Control Room」淡蓝商用科技方案（HTML + CSS + JS 分离 + `preview/*.png` 2x 高清截图，纯静态 mock）：

| 原型页面 | 文件 | 内容 |
|----------|------|------|
| 权限矩阵 | `docs/design/ui/system-permissions.html` | 权限列表（45 行）+ 角色×权限矩阵（40 行，admin 40 / operator 26 / user 11）+ preview 开关 |
| 角色 / 用户管理 | `docs/design/ui/system-roles.html`、`system-users.html` | 3 个内置角色（合计绑定 82）、用户列表与账号安全策略 |
| 403 无权限页 | `docs/design/ui/forbidden.html` | `?perm=<code>` 缺省/非法回退 `agent:delete` 的统一无权限占位页（F-C3） |
| 其余业务页 | `docs/design/ui/*.html` | 登录、工作台、Agent、模型、Prompt、知识库、工具、对话日志、数据统计（演示数据） |

风格约束：商用科技主题，淡蓝色系（`--canvas #f1f6fc`、`--navy-950 #07192e`、`--brand #1d6fe8`、`--cyan #0d9eb9`），不使用红色/粉红；CSS（`css/main.css`、`css/pages.css`）与 JS（`js/*.js`）独立成文件，不内联到 HTML；`docs/ui/` 下 V1 旧原型保留作历史参考。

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
| 后续启动条件 | RBAC 验收通过 + 模型/知识库模块联调可用；二期对话页路由 `/agents/:id/chat`、`cost` 口径对齐二期费用统计（细化见 `assistant-plan.md`） |

---

## 十二、验收标准（RBAC V2 全量）

> **验收前置**：种子默认仅创建 `admin` 账号（`is_superuser=true`）；凡以 `operator`/`user` 角色验收的步骤，须先由 admin 新建测试用户并绑定对应角色（自建角色同理）。

**后端**
1. `pytest` 全绿，含 RBAC 端到端用例（200/401/403 三态 + 10006 内置角色）
2. admin 登录全模块可操作；`user` 角色（矩阵无 `model:delete`）调 `DELETE /models/{id}` → 403 且 message 含 `model:delete`（operator 持有该码，默认数据下应 200）
3. 连续 5 次错密 → 第 6 次提示锁定；登出后旧 token 立即 401
4. 启动日志对每个漏挂守卫的业务端点有 WARNING（F-B5）

**前端**
5. 侧边栏权限收敛：以不含某模块 `:list` 的角色（自建角色，或临时移出 operator 的 `model:list`）登录 → 该模块菜单项隐藏；默认种子 operator 持有全部 9 个 `:list`，带码菜单均可见、仅无码项按默认策略隐藏；隐藏按钮的接口手工构造调用 → 页面 403 提示（F-C3）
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
| 数据库设计（概念类图 + 物理 ER 图） | `docs/design/plans/db-design-plan.md` |
| 前端详细设计 | `app/docs/00-架构总览 ~ 10-API接口规范.md` |
| UI 静态原型 | `docs/design/ui/`（13 页淡蓝商用科技原型 + `preview/*.png` 高清整页截图）；`docs/ui/v1~v9` 为 V1 历史原型 |

**交付流程**：所有产物执行 `/rongchuang-review-commit-push`（双审 → 用户指定 commit 消息 → 提交并推送 GitHub 远程，规则见 CLAUDE.md）。

---

## 十四、变更记录

### V3（2026-12-18）— 全量整合

- 整合 `PROJECT_SPEC.md`(V1) 与 `PROJECT_SPEC_V2.md`：V1 的项目概述/目录/前后端架构/数据模型/开发约定/环境/依赖并入本文；V1 中"业务模块待实现"清单已过时（业务模块后端均已实现，见 §1.1），状态表按 §1.1 重写
- V2 的认证（§3.5）、授权（§四）、前端收敛（§5.5）、数据模型变更（§6.1）全量并入
- 现状基线与目标态分工：V2 §一 现状基线的"仅 2 个端点挂登录态"是 V1 现状描述，V2 守卫模型（F-B2：72 挂守卫 + `/users/me` 登录态）是目标态，二者非冲突；V1 模块级通配码被 §4.1 操作级码取代（存量通配码仅为兼容保留）；V1 的 MySQL/Redis 旧描述按当前基线改为本地 SQLite + fakeredis（生产 MySQL/Redis 为可选目标，需改造配置/缓存模块）
- 整合取舍：V1 §十"前端 API 接口规范"由 `app/docs/10-API接口规范.md` 承接（§5.3 仅保留摘要条目）；V1 §八 依赖明细表以 `requirements.txt` / `app/package.json` 为准，本文 §8.1 仅留摘要；V1 §九 前端两条待办（表单校验、图表）移入 §十 已知缺口
- 修正：工作台统计端点按前端实际调用修正为 5 个（stats/trends/top-agents/recent-alerts/resource-usage，`app/src/services/api/dashboard.ts`）
- 校对修订（2026-12-18）：按仓库源码核对并校正 §1.1/§3.2 现状与目标态标注、§3.2 路由明细；补全 §3.3 十一条流程、§3.5 现状基线及 F-A2/F-A4 判定细节；校正 §3.7 配置现状（SQLite 硬编码、`JWT_SECRET` 目标态）；§4.1 补码量口径（39 操作码 = 7 存量 + 32 新增；种子 45 行）、匹配规则、语义速查、无端点保留码；§4.2 补 72+1 例外与 F-B5 白名单；§4.4/§4.6 补错误码与内置角色口径；§5.2 路由明细、§5.4/§8.1/§七 补前端事实与约定；§6.1 预留表字段/类型口径按 V2 原文收敛
- 计划书细化口径标注来源：`/403?perm=<code>`、`/agents/:id/chat`、二期 `cost` 口径、F-A2/F-A4 判定细节与文案、F-B3 `*` 返回规则、F-B5 白名单、F-C2 工作台/无码项口径（待确认）、73 端点映射等计划书补充内容均已在正文标注所引计划书文件（非 V2 原文，执行细节以对应计划书为准）
- 智能助手边界（§十一）、已知缺口（§十）主体沿用 V2；§十 工作台端点按前端实际调用修正为 5 个（见上），§十一 细化路由见 `assistant-plan.md`
- UI 原型落地（2026-12-18）：在 `docs/design/ui/` 重建 13 页淡蓝商用科技静态原型（HTML/CSS/JS 分离、每页 2x 高清 PNG、模拟数据与页面互链），并同步 §5.5 F-C3 与 §九/§十三 的原型路径口径；`docs/ui/` V1 旧原型保留

### V2（2026-12-17）

认证功能规格与加固、授权执行层、权限码细化（32 操作级码）、前端按权限收敛、数据模型变更；预留智能助手。

### V1 历史条目（摘要）

2026-03 前后端对接、权限管理页、知识库 MinIO 全流程等，详见 `docs/PROJECT_SPEC.md` §十二原文。
