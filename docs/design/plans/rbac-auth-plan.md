# RBAC 认证模块实施计划书

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Spec**: [docs/prd/PROJECT_SPEC_V2.md](../../prd/PROJECT_SPEC_V2.md) §5（F-A1 ~ F-A5）；下文"PRD"均指该文档
> **交付形式**: 纯文档计划书，不含代码实现
>
> **Goal**: 让"登录"达到可验收规格——链路保持、失败锁定、登出吊销、错误码规范、密钥外置。
>
> **Architecture**: 前后端分离。认证链路不变：`GET /captcha` 取图 → `POST /auth/login`（username+password+captcha_key+captcha_code）→ 校验 → 签发 30 分钟 JWT（新增 `jti`）。新增能力用两处承载：数据库（`users.failed_attempts` / `locked_until` 两列，Alembic 迁移，**唯一权威锁定状态**）与 Redis 键空间（fakeredis 本地实现：`captcha:{uuid}` 既有验证码键；新增 `jwt:deny:{jti}` 登出黑名单）。
>
> **Tech Stack**: Python 3.13 + FastAPI + SQLAlchemy 2.0 async + Pydantic v2；JWT 30 分钟；Redis 用 fakeredis（接口与真实 Redis 一致）；前端 React 19（PC，无移动端）。

## Global Constraints

- 前后端分离，无单体；前端仅 PC（React 19），无鸿蒙/Android/iOS/微信小程序。
- 后端 Python 3.13 + FastAPI + SQLAlchemy + Pydantic；路由统一挂 `/api/v1`。
- 统一响应 `ResponseSchema`：`{"code":200,"message":"success","data":...}`；认证类业务异常（10001~10006）一律 HTTP 200 + 业务码（PRD F-A4）；仅 401/403 使用真实 HTTP 状态（PRD §6.4，由 `rbac-permission-plan.md` 文件结构中的 `src/core/exceptions.py` 统一映射，本模块的 `get_current_user` / 登出路径依赖该行为）。
- 密码 bcrypt 哈希；验证码 Redis 5 分钟；commit 单行中文摘要；交付走 `/rongchuang-review-commit-push`。
- **锁定状态唯一权威在数据库**（`users.failed_attempts` / `users.locked_until`），不另设 Redis 失败计数键，避免双轨不一致（见风险 1）。

## 模块定位与依赖

- 上游：captcha 模块（取/验码）、user 模块（查用户）、`jwt_utils`（签发/校验）。
- 下游：登出黑名单与 401 判定由 `deps.get_current_user` 消费（本模块产出的键空间契约）；`rbac-permission-plan.md` 的 `require_permission` 复用本模块的 `get_current_user`（**依赖方向：权限模块依赖认证模块，反向不依赖**）。
- 与 `rbac-permission-plan.md` 的边界：本模块只管"你是谁"（登录/登出/锁定），"你能做什么"（权限判定）归权限模块。

## 功能规格（验收口径）

| 编号 | 需求 | 验收标准 |
|------|------|----------|
| F-A1 | 登录链路保持 V1 | admin/123456 登录成功，token 可访问 `GET /api/v1/users/me` |
| F-A2 | 失败锁定：连续 5 次密码错误 → 锁定 15 分钟；锁定期间登录直接返回锁定提示，**不消耗验证码** | 第 5 次错密即写入 `locked_until`；第 6 次及以后（锁定期内）→ `code=10005` message 含"锁定"；锁定期内请求后 `captcha:{key}` 仍存在；15 分钟后可再次登录 |
| F-A3 | 登出：`POST /auth/logout` 将当前 token 的 `jti` 写入 `jwt:deny:{jti}`（TTL=token 剩余有效期） | 登出后携原 token 调任意受保护接口 → HTTP 401 + `code=401` |
| F-A4 | 错误码规范：10001 验证码不存在/过期；10002 验证码错误；10003 密码错误；10004 用户不存在；10005 账号禁用或锁定 | 各场景返回对应 code，HTTP 200 |
| F-A5 | JWT 密钥入 `Settings`（`.env` 提供值，`.env.example` 同步样例），`jwt_utils` 改读 `get_settings()` | 改 `JWT_SECRET` 重启后旧 token 全部 401 |

> 说明：锁定与禁用共用 **10005**（与 F-A4 错误码表一致，10004 固定为"用户不存在"），二者通过 message 文案区分："账号已锁定，15 分钟后可重试" / "账号已被禁用，请联系管理员"。执行时以本表为准。
>
> 现存代码错误码偏差（执行期必须修正）：`src/modules/auth/service.py` 现对"用户不存在"抛 10002、对"账号禁用"抛 10004，均与 F-A4 冲突，须分别改为 **10004 / 10005**。

## 登录判定链（顺序固定，不可调换）

1. 按 username 查用户（查不到不立即报错，继续走验证码校验，避免绕过验证码枚举用户）。
2. 若用户存在且 `locked_until > now` → 抛 `10005 "账号已锁定，15 分钟后可重试"`。**此步先于验证码校验**，因此不删除/不消耗验证码键。
3. 若用户存在且 `locked_until <= now` → 视为锁定已过期，懒重置 `failed_attempts = 0`、`locked_until = NULL`。
4. 校验验证码：不存在/过期 → 10001；错误 → 10002（现 `verify_captcha` 仅在成功时删除 key，错误与锁定路径均不消耗）。
5. 用户不存在 → 10004 "用户不存在"。
6. `is_active == false` → 10005 "账号已被禁用，请联系管理员"。
7. 校验密码：
   - 失败 → 原子累加并判定锁定：`UPDATE users SET failed_attempts = failed_attempts + 1, locked_until = CASE WHEN failed_attempts + 1 >= 5 THEN :now_plus_15m ELSE locked_until END WHERE id = :uid`，随后读取 `failed_attempts` / `locked_until`；写操作同事务提交。
     - 第 1–4 次（`failed_attempts` 为 1–4）→ 抛 `10003 "密码错误，还可尝试 {5 - failed_attempts} 次"`；
     - 第 5 次（`failed_attempts = 5`，`locked_until` 已写入）→ 抛 `10003 "密码错误，账号已锁定，15 分钟后可重试"`；
     - 第 6 次起进入锁定期 → 由第 2 步返回 `10005`。
   - 成功 → 归零 `failed_attempts = 0`、`locked_until = NULL`，更新 `last_login`，签发含 `jti` 的 token。
8. 时间约定：数据库 `DATETIME` 列统一存 **UTC naive**（`datetime.now(timezone.utc).replace(tzinfo=None)`）；JWT `iat`/`exp` 使用 aware UTC；`locked_until` 比较与写入同一时基。

## UI 设计（静态原型层面）

认证不新增页面（`/login` 已存在且已对接真实后端）。本模块对 UI 的输入是**文案契约**，供 `ui-prototype-plan.md` 与前端实现引用：

| 场景 | 位置 | 文案规则 |
|------|------|----------|
| 验证码不存在/过期 | 登录页内联提示 | "验证码不存在或已过期" |
| 验证码错误 | 登录页内联提示 | "验证码错误" |
| 密码错误（未锁定） | 登录页内联提示 | "密码错误，还可尝试 N 次"（N=剩余次数） |
| 第 5 次密码错误（触发锁定） | 登录页内联提示 | "密码错误，账号已锁定，15 分钟后可重试" |
| 已锁定 | 登录页内联提示 | "账号已锁定，15 分钟后可重试" |
| 账号禁用 | 登录页内联提示 | "账号已被禁用，请联系管理员" |
| token 过期/被吊销（401） | 全局拦截 | 清 token 与权限缓存，自动跳 `/login`，不带入参 |

原型动作：`docs/ui/` 无需新增登录原型；登录交互文案以上表为准。

## 数据库设计（本模块范围）

**概念模型（类图）**：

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
        +int failed_attempts      [V2 新增]
        +datetime locked_until    [V2 新增]
    }
    class Captcha {
        内存概念：Redis 键 captcha:{uuid}
        TTL 300s
    }
    class JwtToken {
        内存概念：payload{sub, username, email, jti, iat, exp}
        exp = iat + 30min
    }
    class DenyList {
        内存概念：Redis 键 jwt:deny:{jti}
        TTL = 该 token 剩余有效期
    }
    class LockState {
        持久概念：users.failed_attempts / users.locked_until
        权威存储：数据库（非 Redis）
    }
    User --> LockState : 持有
    User --> Captcha : 登录前验证
    Captcha --> JwtToken : 校验通过后签发
    JwtToken --> DenyList : 登出写入
```

**物理模型（ER，与 `db-design-plan.md` 全量 ER 的 `users` 定义一致）**：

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
        datetime created_at "NOT NULL"
        datetime updated_at "NOT NULL"
        int failed_attempts "V2 新增，NOT NULL DEFAULT 0"
        datetime locked_until "V2 新增，NULL"
    }
```

- Redis 键空间（非表，随 fakeredis 重启即失，属可接受设计）：

| 键 | 值 | TTL | 写入方 |
|----|----|-----|--------|
| `captcha:{uuid}` | 4 位验证码 | 300s | 既有 captcha 模块，验证成功即删 |
| `jwt:deny:{jti}` | "1" | token 剩余有效期（`exp - now`，≤0 不写） | 登出时 |

## 文件结构

| 文件 | 动作 | 职责 |
|------|------|------|
| `src/modules/user/model.py` | 修改 | `users` 表新增 `failed_attempts`、`locked_until` 两列映射 |
| `src/modules/auth/service.py` | 修改 | 登录判定链（含先锁定判定后验证码、DB 原子计数与锁定）、错误码修正（10004/10005）、成功路径清零、登出写黑名单逻辑 |
| `src/modules/auth/api.py` | 修改 | 新增 `POST /auth/logout` 端点（需登录态）；登录接口契约不变 |
| `src/core/deps.py` | 修改 | 新增 `get_current_payload`（验签 + 黑名单校验 + 返回 payload 含 jti/exp）；`get_current_user` 复用其校验并加载用户；黑名单命中/用户禁用均抛 `code=401` |
| `src/utils/jwt_utils.py` | 修改 | 签发增加 `jti`（UUID4）；密钥与过期分钟数改读 `get_settings()`，删除硬编码 `SECRET_KEY` |
| `src/core/config.py` | 修改 | `Settings` 新增 `JWT_SECRET`、`JWT_EXPIRE_MINUTES: int = 30` |
| `.env.example` | 修改 | 同步 `JWT_SECRET=`（示例值）与 `JWT_EXPIRE_MINUTES=30`（`.env` 本机文件不入库） |
| `test/`（新增 RBAC 测试文件） | 新增 | 认证/锁定/登出端到端用例 |
| `alembic/versions/<rev>_rbac_v2.py` | 新增 | 一次迁移承载 users/roles 加列、两张预留表与权限种子数据（与 `db-design-plan.md` 共用） |

## Review Focus

1. **锁定先于验证码校验**：账号处于锁定时，即使验证码错误也先返回锁定（10005），且不消耗验证码（F-A2 验收点）。
2. **并发失败计数**：同一账号并发错密请求时，计数与锁定写入必须是**单条原子 SQL**（表达式自增 + `CASE` 写 `locked_until`），不能"先读后写"，避免计数丢失导致永不锁定。
3. **禁用/删除用户持旧 token**：签名合法但用户已禁用/不存在时必须 401，不能只验签放行。
4. **过期与黑名单边界**：token 已过期时不写黑名单（TTL≤0 跳过）；登出瞬间到 TTL 到期之间旧 token 必须立即 401；`jti` 缺失的旧 token（V1 签发，无 jti）按"无黑名单可比对"放行直至过期，不报错。
5. **时区一致**：`locked_until` 统一 UTC naive 存取与比较；JWT `exp` 为 aware UTC。

## 实施任务

- [ ] **T1 数据库迁移：users 表加两列**
  - 变更：`users.failed_attempts int NOT NULL DEFAULT 0`、`users.locked_until datetime NULL`；随 `db-design-plan.md` T1 的一次 revision 落地，`bootstrap_db.py` 流程不变（全新库经 `init_data.py` 的 create_all 自动含新列；存量库经 `alembic upgrade head` 加列）。
  - 验收：全新 `chenguang.db` 建库后 `PRAGMA table_info(users)` 含两列；存量库升级后同样含两列。
- [ ] **T2 登录锁定逻辑与错误码规格化**
  - 变更点：按上文「登录判定链」重写 `AuthService.login`：先查用户并做锁定判定（先于验证码）、过期懒重置、验证码校验、用户存在性/启用校验、DB 原子失败计数与锁定写入、成功清零；同步修正 10002→10004（用户不存在）、10004→10005（禁用）、新增 10005（锁定）分支。
  - 注意：**锁定判定先于验证码校验**（锁定期间不消耗验证码，F-A2 验收点）；锁定期内任何尝试（含正确密码、错误验证码）均由第 2 步返回 10005。
  - 验收：连续 5 次错密后第 6 次得到 10005 锁定提示；锁定期内验证码键未被删除。
- [ ] **T3 登出 + jti 黑名单**
  - 变更点：`jwt_utils.encode_jwt` 增加 `jti`（`str(uuid.uuid4())`）；`deps.py` 新增 `get_current_payload`（`verify_jwt` → 取 `jti` → 查 `jwt:deny:{jti}` 命中抛 401 → 返回 payload），`get_current_user` 改用它并继续校验用户存在/启用；新增 `POST /auth/logout`（依赖 `get_current_payload`，写 `jwt:deny:{jti}` TTL=`exp - now`，≤0 不写，返回 `ResponseSchema()`）。
  - 验收：登出后旧 token 调 `/users/me` → HTTP 401 + `code=401`；新登录 token 不受影响；重复登出幂等成功。
- [ ] **T4 JWT 密钥外置**
  - 变更点：`Settings` 增 `JWT_SECRET`（开发默认值）与 `JWT_EXPIRE_MINUTES=30`；`jwt_utils` 改从 `get_settings()` 读取，删除文件内硬编码常量；`.env.example` 同步追加两项。
  - 验收：改 `JWT_SECRET` 重启（清 `get_settings` 缓存）后旧 token 401。
- [ ] **T5 端到端测试用例规格**（写在 `test/`，本计划仅定义用例）
  - 用例清单：①正常登录 200 拿 token → `/users/me` 200；②验证码不存在/过期 10001；③验证码错误 10002（且 key 未被删）；④用户不存在 10004；⑤禁用用户 10005（文案"账号已被禁用，请联系管理员"）；⑥错密 1–4 次 10003 且 message 含剩余次数，第 5 次 10003 文案含"锁定"，第 6 次及以后 10005 且文案含"锁定"，锁定期内用正确密码/错误验证码仍 10005 且 `captcha:{key}` 仍存在（不消耗）；⑦锁定到期后正确密码可登录且 `failed_attempts=0`、`locked_until=NULL`；⑧登出后旧 token 401（jti 命中黑名单）；⑨篡改签名/无效 token 401；⑩禁用用户持未过期旧 token 401；⑪改 `JWT_SECRET` 后旧 token 401。
  - 验收：`pytest` 全绿。
- [ ] **T6 提交**（走 `/rongchuang-review-commit-push`，commit 消息按项目约定由用户指定）

## 风险与注意

1. **锁定状态单轨**：`failed_attempts`（DB 列）是唯一权威，不设 `login:fail:*` Redis 计数；fakeredis 重启只丢验证码与登出黑名单（已登出 token 在过期前可能恢复可用，属已知可接受降级，生产切真实 Redis 后由 Redis 持久化策略兜底）。
2. 锁定判定必须先于验证码校验，否则"锁定期内正确密码同样 10005"与"不消耗验证码"两条验收都做不到。
3. 时间统一：DB 用 UTC naive，JWT 用 aware UTC；禁止用本地时间 `datetime.now()` 写 `locked_until`。
4. 失败计数与锁定写入放在同一事务提交，不能在抛出 `10003` 前丢失更新。
