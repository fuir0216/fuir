-- ============================================================================
-- 辰光 Agent 平台 · 初始化数据脚本
-- 文件: docs/design/db/init_data.sql
-- 兼容: MySQL 8.0+ 与 SQLite 3 均可执行（标准 INSERT + SELECT 语法）
-- 内容:
--   A. RBAC 种子（必需）：45 个权限（39 操作级 + 5 存量通配 + 1 全局 *）
--      + 3 个内置角色（admin / operator / user）
--      + 82 条角色权限绑定（admin 45 / operator 26 / user 11）
--      + 默认管理员 admin / 123456（bcrypt 哈希，is_superuser=1）
--   B. 业务演示数据（与 init_data.py 初始种子一致）：5 供应商、10 模型、
--      4 Agent、4 Agent 版本、4 Prompt、4 Prompt 版本、3 知识库、
--      4 文档、8 分段、4 工具
-- 注意: 1) 仅在空库初始化时执行一次；重复执行会因主键/唯一键冲突报错。
--       2) 应用内幂等初始化（按唯一键 ensure）为 db-design-plan T2 目标态，
--          当前 init_data.py 仍为 V1 计数短路（仅 12 权限 / 2 角色），尚未改造。
--       3) 生产警告：admin 默认口令 admin/123456 仅用于开发演示，上线前必须重置；
--          B 段业务演示数据中的 api_key 为明文占位（sk-demo-*），生产环境勿执行 B 段，
--          真实密钥须由应用层加密后写入；生产仅执行 A 段 RBAC 种子（并替换管理员哈希）。
-- ============================================================================
-- MySQL 会话设置：关闭反斜杠转义，使含 JSON/换行/反斜杠的字符串在 MySQL 与 SQLite
-- 得到完全一致的字面量；SQLite 会把 /*!...*/ 视为注释忽略。
/*!50003 SET @OLD_SQL_MODE = @@SQL_MODE */;
/*!50003 SET SESSION sql_mode = CONCAT_WS(',', NULLIF(@@sql_mode, ''), 'NO_BACKSLASH_ESCAPES') */;

-- ---------- A1. 权限（45 行） ----------
INSERT INTO permissions (id, code, name, description) VALUES
  (1, 'user:list', '查看用户', '用户列表与详情查询'),
  (2, 'user:create', '创建用户', '新建用户账号'),
  (3, 'user:update', '修改用户', '修改用户信息（预留操作码，本期无后端端点）'),
  (4, 'user:delete', '删除用户', '删除用户账号'),
  (5, 'user:assign', '分配用户角色', '为用户分配角色'),
  (6, 'role:list', '查看角色', '角色列表与详情查询'),
  (7, 'role:assign', '分配角色', 'V1 存量码，本期无对应端点'),
  (8, 'role:manage', '管理角色', '角色增删改与分配权限'),
  (9, 'permission:list', '查看权限', '权限列表查询'),
  (10, 'permission:manage', '管理权限', '权限增删改'),
  (11, 'agent:list', '查看 Agent', 'Agent 列表与详情查询'),
  (12, 'agent:create', '创建 Agent', '新建 Agent'),
  (13, 'agent:update', '修改 Agent', '修改 Agent 配置'),
  (14, 'agent:delete', '删除 Agent', '删除 Agent'),
  (15, 'agent:publish', '发布 Agent', '启动/停止/发布/回滚 Agent'),
  (16, 'agent:test', '测试 Agent', '测试对话（预留操作码，本期无后端端点）'),
  (17, 'model:list', '查看模型', '模型列表与详情查询'),
  (18, 'model:create', '创建模型', '新建模型'),
  (19, 'model:update', '修改模型', '修改模型配置'),
  (20, 'model:delete', '删除模型', '删除模型'),
  (21, 'model:test', '测试模型', '模型连通性测试（预留操作码，本期无后端端点）'),
  (22, 'provider:list', '查看供应商', '供应商列表查询'),
  (23, 'provider:manage', '管理供应商', '供应商增删改与连接测试'),
  (24, 'prompt:list', '查看 Prompt', 'Prompt 列表与详情查询'),
  (25, 'prompt:create', '创建 Prompt', '新建 Prompt'),
  (26, 'prompt:update', '修改 Prompt', '修改 Prompt'),
  (27, 'prompt:delete', '删除 Prompt', '删除 Prompt'),
  (28, 'prompt:publish', '发布 Prompt', '发布/回滚 Prompt'),
  (29, 'knowledge:list', '查看知识库', '知识库列表与详情查询'),
  (30, 'knowledge:create', '创建知识库', '新建知识库'),
  (31, 'knowledge:update', '修改知识库', '修改知识库配置'),
  (32, 'knowledge:delete', '删除知识库', '删除知识库'),
  (33, 'knowledge:doc', '管理文档与分段', '文档上传/删除/重试与分段写操作'),
  (34, 'knowledge:search', '检索测试', '知识库检索测试'),
  (35, 'tool:list', '查看工具', '工具列表与详情查询'),
  (36, 'tool:create', '创建工具', '新建工具'),
  (37, 'tool:update', '修改工具', '修改工具、启用/停用'),
  (38, 'tool:delete', '删除工具', '删除工具'),
  (39, 'tool:test', '测试工具', '工具调用测试'),
  (40, 'agent:*', 'Agent 管理（存量通配）', 'V1 存量通配码，等价全部 agent:* 操作码'),
  (41, 'model:*', '模型管理（存量通配）', 'V1 存量通配码，等价全部 model:* 操作码'),
  (42, 'prompt:*', 'Prompt 管理（存量通配）', 'V1 存量通配码，等价全部 prompt:* 操作码'),
  (43, 'knowledge:*', '知识库管理（存量通配）', 'V1 存量通配码，等价全部 knowledge:* 操作码'),
  (44, 'tool:*', '工具管理（存量通配）', 'V1 存量通配码，等价全部 tool:* 操作码'),
  (45, '*', '全部权限', '全局通配，仅 admin 角色持有');

-- ---------- A2. 内置角色（3 行） ----------
INSERT INTO roles (id, code, name, description, is_system) VALUES
  (1, 'admin', '系统管理员', '系统管理员，拥有全部权限', 1),
  (2, 'operator', '运营人员', '日常业务操作人员', 1),
  (3, 'user', '普通用户', '只读与使用角色', 1);

-- ---------- A3. 角色-权限绑定（82 行） ----------
-- admin：全部 45 个权限行（含全局 *）
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.code = 'admin';

-- operator：26 个操作级权限码（9 个 :list + agent 5 + model 4 + prompt 3 + knowledge 3 + tool 2）
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.code = 'operator' AND p.code IN (
  'user:list', 'role:list', 'permission:list', 'agent:list', 'model:list', 'provider:list', 'prompt:list', 'knowledge:list', 'tool:list', 'agent:create', 'agent:update', 'agent:delete', 'agent:publish', 'agent:test', 'model:create', 'model:update', 'model:delete', 'model:test', 'prompt:create', 'prompt:update', 'prompt:publish', 'knowledge:create', 'knowledge:doc', 'knowledge:search', 'tool:create', 'tool:test');

-- user：11 个权限码（9 个 :list + knowledge:search + tool:test）
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.code = 'user' AND p.code IN (
  'user:list', 'role:list', 'permission:list', 'agent:list', 'model:list', 'provider:list', 'prompt:list', 'knowledge:list', 'tool:list', 'knowledge:search', 'tool:test');

-- ---------- A4. 默认管理员（admin / 123456） ----------
INSERT INTO users (id, username, email, hashed_password, is_active, is_superuser, last_login, failed_attempts, locked_until) VALUES
  (1, 'admin', 'admin@example.com', '$2b$12$WM1Tko0hp2yjHXwTAok6guXlNLLCoLh8qa0YjP0jc.FpT79Al/Gfi', 1, 1, NULL, 0, NULL);
INSERT INTO user_roles (user_id, role_id) VALUES (1, 1);

-- ============================================================================
-- B. 业务演示数据（来自 init_data.py 种子；按外键依赖顺序插入）
-- ============================================================================

-- model_providers（5 行）
INSERT INTO model_providers (id, name, type, status, endpoint, api_key, description, created_at, updated_at) VALUES
  (1, 'OpenAI', 'openai', 'connected', 'https://api.openai.com/v1', 'sk-demo-openai-key', 'OpenAI 官方 API，支持 GPT-4o 等模型', '2026-10-13 05:30:01', '2026-10-13 05:30:01'),
  (2, 'Anthropic', 'anthropic', 'connected', 'https://api.anthropic.com', 'sk-ant-demo-key', 'Anthropic Claude 系列模型', '2026-10-13 05:30:01', '2026-10-13 05:30:01'),
  (3, '阿里云通义千问', 'aliyun', 'connected', 'https://dashscope.aliyuncs.com/compatible-mode/v1', 'sk-demo-aliyun-key', '阿里云通义千问大模型服务', '2026-10-13 05:30:01', '2026-10-13 05:30:01'),
  (4, '智谱AI', 'custom', 'connected', 'https://open.bigmodel.cn/api/paas/v4', 'sk-demo-zhipu-key', '智谱 AI GLM 系列模型', '2026-10-13 05:30:01', '2026-10-13 05:30:01'),
  (5, 'DeepSeek', 'custom', 'connected', 'https://api.deepseek.com', 'sk-demo-deepseek-key', '深度求索 DeepSeek 大模型', '2026-10-13 05:30:01', '2026-10-13 05:30:01');

-- models（10 行）
INSERT INTO models (id, name, model_id, provider_id, capabilities, context_length, status, input_price, output_price, currency, is_default, description, created_at, updated_at) VALUES
  (1, 'GPT-4o', 'gpt-4o', 1, 'function_call,vision,streaming', 128000, 'available', 5, 15, 'USD', 1, 'OpenAI 旗舰多模态模型，支持视觉与工具调用', '2026-10-13 05:30:01', '2026-10-13 05:30:01'),
  (2, 'GPT-4o Mini', 'gpt-4o-mini', 1, 'function_call,streaming', 128000, 'available', 0.15, 0.6, 'USD', 0, '轻量高效，适合日常对话与简单任务', '2026-10-13 05:30:01', '2026-10-13 05:30:01'),
  (3, 'Claude 3.5 Sonnet', 'claude-3-5-sonnet-20241022', 2, 'function_call,streaming', 200000, 'available', 3, 15, 'USD', 0, 'Anthropic 新一代主力模型，长上下文表现优秀', '2026-10-13 05:30:01', '2026-10-13 05:30:01'),
  (4, 'Claude 3.5 Haiku', 'claude-3-5-haiku-20241022', 2, 'streaming', 200000, 'available', 0.8, 4, 'USD', 0, 'Anthropic 轻量快速模型', '2026-10-13 05:30:01', '2026-10-13 05:30:01'),
  (5, '通义千问 Qwen-Max', 'qwen-max', 3, 'function_call,streaming', 32000, 'available', 0.8, 2, 'USD', 0, '阿里云旗舰推理模型', '2026-10-13 05:30:01', '2026-10-13 05:30:01'),
  (6, '通义千问 Qwen-Plus', 'qwen-plus', 3, 'function_call,streaming', 128000, 'available', 0.28, 0.92, 'USD', 0, '通义千问高性价比模型', '2026-10-13 05:30:01', '2026-10-13 05:30:01'),
  (7, '智谱 GLM-4', 'glm-4', 4, 'function_call,streaming', 128000, 'available', 1, 1, 'USD', 0, '智谱 AI 通用大模型', '2026-10-13 05:30:01', '2026-10-13 05:30:01'),
  (8, '智谱 GLM-4-Flash', 'glm-4-flash', 4, 'streaming', 128000, 'available', 0.05, 0.05, 'USD', 0, '智谱免费轻量模型', '2026-10-13 05:30:01', '2026-10-13 05:30:01'),
  (9, 'DeepSeek Chat', 'deepseek-chat', 5, 'function_call,streaming', 64000, 'available', 0.05, 0.28, 'USD', 0, 'DeepSeek 通用对话模型', '2026-10-13 05:30:01', '2026-10-13 05:30:01'),
  (10, 'DeepSeek Coder', 'deepseek-coder', 5, 'function_call,streaming', 128000, 'available', 0.14, 0.28, 'USD', 0, 'DeepSeek 代码生成专用模型', '2026-10-13 05:30:01', '2026-10-13 05:30:01');

-- agents（4 行）
INSERT INTO agents (id, name, description, type, status, model_id, config, success_rate, call_count_7d, version, created_by, created_at, updated_at) VALUES
  (1, '智能客服助手', '基于知识库的智能客服，回答产品使用问题', 'conversation', 'active', 1, '{"system_prompt": "\u4f60\u662f\u8fb0\u5149Agent\u5e73\u53f0\u7684\u667a\u80fd\u5ba2\u670d\u52a9\u624b\uff0c\u8bf7\u57fa\u4e8e\u77e5\u8bc6\u5e93\u56de\u7b54\u7528\u6237\u95ee\u9898\u3002", "temperature": 0.7, "max_tokens": 2048, "knowledge_base": "\u4ea7\u54c1\u5e2e\u52a9\u4e2d\u5fc3"}', 96.8, 1240, 'v1.2', 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (2, '代码审查助手', '自动审查代码质量并给出改进建议', 'analysis', 'active', 9, '{"system_prompt": "\u4f60\u662f\u8d44\u6df1\u4ee3\u7801\u5ba1\u67e5\u4e13\u5bb6\uff0c\u4ece\u6b63\u786e\u6027\u3001\u6027\u80fd\u3001\u5b89\u5168\u3001\u53ef\u8bfb\u6027\u7ef4\u5ea6\u5ba1\u67e5\u4ee3\u7801\u3002", "temperature": 0.3, "max_tokens": 4096}', 92.3, 568, 'v1.0', 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (3, '营销文案生成器', '根据产品信息生成营销推广文案', 'creative', 'active', 6, '{"system_prompt": "\u4f60\u662f\u8d44\u6df1\u8425\u9500\u6587\u6848\u7f16\u8f91\uff0c\u64c5\u957f\u64b0\u5199\u5438\u5f15\u4eba\u7684\u4ea7\u54c1\u63a8\u5e7f\u6587\u6848\u3002", "temperature": 0.9, "max_tokens": 1500}', 88.5, 320, 'v1.1', 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (4, '数据分析助手', '帮助分析数据并生成可视化报告建议', 'analysis', 'draft', 3, '{"system_prompt": "\u4f60\u662f\u6570\u636e\u5206\u6790\u4e13\u5bb6\uff0c\u80fd\u591f\u89e3\u8bfb\u6570\u636e\u5e76\u7ed9\u51fa\u4e1a\u52a1\u6d1e\u5bdf\u3002", "temperature": 0.5, "max_tokens": 3000}', 0, 0, 'v0.1', 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02');

-- agent_versions（4 行）
INSERT INTO agent_versions (id, agent_id, version, config, changelog, is_current, published_by, published_at, created_at, updated_at) VALUES
  (1, 1, 'v1.2', '{"system_prompt": "\u4f60\u662f\u8fb0\u5149Agent\u5e73\u53f0\u7684\u667a\u80fd\u5ba2\u670d\u52a9\u624b\uff0c\u8bf7\u57fa\u4e8e\u77e5\u8bc6\u5e93\u56de\u7b54\u7528\u6237\u95ee\u9898\u3002", "temperature": 0.7, "max_tokens": 2048, "knowledge_base": "\u4ea7\u54c1\u5e2e\u52a9\u4e2d\u5fc3"}', '初始发布版本', 1, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (2, 2, 'v1.0', '{"system_prompt": "\u4f60\u662f\u8d44\u6df1\u4ee3\u7801\u5ba1\u67e5\u4e13\u5bb6\uff0c\u4ece\u6b63\u786e\u6027\u3001\u6027\u80fd\u3001\u5b89\u5168\u3001\u53ef\u8bfb\u6027\u7ef4\u5ea6\u5ba1\u67e5\u4ee3\u7801\u3002", "temperature": 0.3, "max_tokens": 4096}', '初始发布版本', 1, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (3, 3, 'v1.1', '{"system_prompt": "\u4f60\u662f\u8d44\u6df1\u8425\u9500\u6587\u6848\u7f16\u8f91\uff0c\u64c5\u957f\u64b0\u5199\u5438\u5f15\u4eba\u7684\u4ea7\u54c1\u63a8\u5e7f\u6587\u6848\u3002", "temperature": 0.9, "max_tokens": 1500}', '初始发布版本', 1, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (4, 4, 'v0.1', '{"system_prompt": "\u4f60\u662f\u6570\u636e\u5206\u6790\u4e13\u5bb6\uff0c\u80fd\u591f\u89e3\u8bfb\u6570\u636e\u5e76\u7ed9\u51fa\u4e1a\u52a1\u6d1e\u5bdf\u3002", "temperature": 0.5, "max_tokens": 3000}', '初始发布版本', 1, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02', '2026-10-13 05:30:02');

-- prompts（4 行）
INSERT INTO prompts (id, name, description, category, tags, content, variables, version, status, created_by, created_at, updated_at) VALUES
  (1, '智能客服助手', '通用智能客服系统提示词', 'customer_service', '["\u5ba2\u670d", "\u95ee\u7b54", "\u901a\u7528"]', '你是一位专业、耐心的智能客服助手。
请遵循以下原则：
1. 始终使用礼貌、友好的语气回复用户。
2. 当不确定答案时，诚实告知并建议联系人工客服。
3. 优先使用知识库中的信息回答，不要编造事实。
4. 回复简洁明了，避免长篇大论。

用户问题：{{question}}', '[{"name": "question", "description": "\u7528\u6237\u63d0\u51fa\u7684\u95ee\u9898", "type": "string"}]', 'v1.0', 'published', 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (2, '代码审查专家', '对代码进行专业审查并给出改进建议', 'development', '["\u4ee3\u7801", "\u5ba1\u67e5", "\u5f00\u53d1"]', '你是一位资深代码审查专家。请对以下代码进行审查：

代码：
```{{language}}
{{code}}
```

请从以下维度分析：
1. 正确性：是否存在逻辑错误或边界问题
2. 性能：是否有可优化的空间
3. 安全性：是否存在潜在安全隐患
4. 可读性：命名、结构是否清晰
5. 给出具体改进建议', '[{"name": "language", "description": "\u7f16\u7a0b\u8bed\u8a00", "type": "string"}, {"name": "code", "description": "\u5f85\u5ba1\u67e5\u7684\u4ee3\u7801", "type": "text"}]', 'v1.0', 'published', 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (3, '文案润色助手', '润色和优化中文文案', 'writing', '["\u6587\u6848", "\u6da6\u8272", "\u4e2d\u6587"]', '你是一位资深中文文案编辑。请对以下文案进行润色优化：

原文：
{{text}}

要求：
- 保持原意不变
- 语言更流畅、专业
- 突出核心卖点
- 控制在 {{max_length}} 字以内', '[{"name": "text", "description": "\u539f\u59cb\u6587\u6848", "type": "text"}, {"name": "max_length", "description": "\u6700\u5927\u5b57\u6570", "type": "number"}]', 'v1.0', 'published', 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (4, '多语言翻译', '将文本翻译为指定语言', 'translation', '["\u7ffb\u8bd1", "\u591a\u8bed\u8a00"]', '你是一位专业翻译。请将以下文本翻译为 {{target_language}}。
要求：
- 准确传达原意
- 符合目标语言表达习惯
- 保留专业术语

原文：
{{text}}', '[{"name": "target_language", "description": "\u76ee\u6807\u8bed\u8a00", "type": "string"}, {"name": "text", "description": "\u5f85\u7ffb\u8bd1\u6587\u672c", "type": "text"}]', 'v1.0', 'draft', 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02');

-- prompt_versions（4 行）
INSERT INTO prompt_versions (id, prompt_id, version, content, changelog, is_current, published_by, published_at, created_at, updated_at) VALUES
  (1, 1, 'v1.0', '你是一位专业、耐心的智能客服助手。
请遵循以下原则：
1. 始终使用礼貌、友好的语气回复用户。
2. 当不确定答案时，诚实告知并建议联系人工客服。
3. 优先使用知识库中的信息回答，不要编造事实。
4. 回复简洁明了，避免长篇大论。

用户问题：{{question}}', '初始版本', 1, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (2, 2, 'v1.0', '你是一位资深代码审查专家。请对以下代码进行审查：

代码：
```{{language}}
{{code}}
```

请从以下维度分析：
1. 正确性：是否存在逻辑错误或边界问题
2. 性能：是否有可优化的空间
3. 安全性：是否存在潜在安全隐患
4. 可读性：命名、结构是否清晰
5. 给出具体改进建议', '初始版本', 1, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (3, 3, 'v1.0', '你是一位资深中文文案编辑。请对以下文案进行润色优化：

原文：
{{text}}

要求：
- 保持原意不变
- 语言更流畅、专业
- 突出核心卖点
- 控制在 {{max_length}} 字以内', '初始版本', 1, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (4, 4, 'v1.0', '你是一位专业翻译。请将以下文本翻译为 {{target_language}}。
要求：
- 准确传达原意
- 符合目标语言表达习惯
- 保留专业术语

原文：
{{text}}', '初始版本', 1, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02', '2026-10-13 05:30:02');

-- knowledge_bases（3 行）
INSERT INTO knowledge_bases (id, name, description, status, document_count, segment_count, embedding_model, chunk_method, chunk_size, chunk_overlap, retrieval_strategy, top_k, similarity_threshold, created_by, created_at, updated_at) VALUES
  (1, '产品帮助中心', '产品使用文档、常见问题与操作指南', 'ready', 2, 4, 'text-embedding-ada-002', 'paragraph', 500, 50, 'hybrid', 5, 0.7, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (2, '公司规章制度', '公司内部制度、考勤、报销等规范文档', 'ready', 1, 2, 'text-embedding-ada-002', 'fixed', 500, 50, 'vector', 3, 0.75, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (3, '技术知识库', '研发团队技术文档、架构设计与最佳实践', 'indexing', 1, 2, 'text-embedding-ada-002', 'sentence', 300, 30, 'hybrid', 5, 0.7, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02');

-- documents（4 行）
INSERT INTO documents (id, knowledge_base_id, file_name, file_type, file_size, minio_path, status, segment_count, word_count, error_message, uploaded_by, processed_at, created_at, updated_at) VALUES
  (1, 1, '快速入门指南.md', 'md', '4.2 KB', '1/快速入门指南.md', 'completed', 2, 320, NULL, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (2, 1, '常见问题FAQ.md', 'md', '2.8 KB', '1/常见问题FAQ.md', 'completed', 2, 280, NULL, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (3, 2, '员工考勤制度.pdf', 'pdf', '156 KB', '2/员工考勤制度.pdf', 'completed', 2, 410, NULL, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (4, 3, '后端架构设计.md', 'md', '6.5 KB', '3/后端架构设计.md', 'completed', 2, 580, NULL, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02', '2026-10-13 05:30:02');

-- segments（8 行）
INSERT INTO segments (id, knowledge_base_id, document_id, position, content, word_count, token_count, hit_count, created_at, updated_at) VALUES
  (1, 1, 1, 1, '辰光Agent平台是一个一站式 AI Agent 管理平台，支持模型管理、Prompt 编排、知识库 RAG、工具调用和 Agent 版本发布。登录后，管理员可在左侧导航栏进入各模块。', 92, 46, 7, '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (2, 1, 1, 2, '快速创建第一个 Agent：进入「Agent 管理」点击「新建」，填写名称、选择绑定模型和知识库，配置系统提示词后保存即可。发布版本后可在对话测试中体验效果。', 79, 39, 4, '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (3, 1, 2, 1, '如何重置密码？管理员可在「用户管理」中对指定用户执行重置密码操作，重置后密码为 123456，建议用户首次登录后修改。', 59, 29, 7, '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (4, 1, 2, 2, '知识库支持哪些文件格式？目前支持 TXT、Markdown、PDF、DOCX、HTML、CSV 六种格式，单个文件建议不超过 10MB。', 68, 34, 4, '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (5, 2, 3, 1, '公司实行标准工时制，工作日为周一至周五，上午 9:00 至下午 18:00，午休 12:00-13:30。迟到 30 分钟以内扣半天年假，超过 30 分钟计旷工半天。', 83, 41, 7, '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (6, 2, 3, 2, '报销流程：员工在 OA 系统提交报销单，附发票原件照片，经部门主管审批后转交财务复核，一般 5 个工作日内到账。单次报销超过 5000 元需总监加签。', 75, 37, 4, '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (7, 3, 4, 1, '后端采用 FastAPI + SQLAlchemy 2.0 异步架构，按模块划分 model/schema/repository/service/api 五层结构。数据库支持 MySQL 8.4，缓存使用 Redis，对象存储使用 MinIO。', 122, 61, 7, '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (8, 3, 4, 2, '认证采用 JWT Bearer Token，登录态与验证码存储于 Redis。接口统一返回 ResponseSchema 结构 {code, message, data}，业务异常通过 BizException 抛出。', 109, 54, 4, '2026-10-13 05:30:02', '2026-10-13 05:30:02');

-- tools（4 行）
INSERT INTO tools (id, name, description, type, status, config, function_definition, call_count_7d, success_rate, avg_latency, created_by, created_at, updated_at) VALUES
  (1, '天气查询', '查询指定城市的实时天气信息', 'http_api', 'enabled', '{"method": "GET", "url": "https://api.weather.example.com/current", "headers": {"X-API-Key": "demo-key"}}', '{"name": "get_weather", "description": "\u67e5\u8be2\u6307\u5b9a\u57ce\u5e02\u7684\u5929\u6c14", "parameters": {"type": "object", "properties": {"city": {"type": "string", "description": "\u57ce\u5e02\u540d\u79f0\uff0c\u5982 \u5317\u4eac"}}, "required": ["city"]}}', 128, 98.5, 230, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (2, '网络搜索', '调用搜索引擎获取最新信息', 'http_api', 'enabled', '{"method": "POST", "url": "https://api.search.example.com/v1/search"}', '{"name": "web_search", "description": "\u641c\u7d22\u4e92\u8054\u7f51\u4fe1\u606f", "parameters": {"type": "object", "properties": {"query": {"type": "string", "description": "\u641c\u7d22\u5173\u952e\u8bcd"}, "num": {"type": "integer", "description": "\u8fd4\u56de\u7ed3\u679c\u6570", "default": 5}}, "required": ["query"]}}', 356, 95.2, 480, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (3, '计算器', '执行数学表达式计算', 'builtin', 'enabled', '{"precision": 10}', '{"name": "calculator", "description": "\u8ba1\u7b97\u6570\u5b66\u8868\u8fbe\u5f0f", "parameters": {"type": "object", "properties": {"expression": {"type": "string", "description": "\u6570\u5b66\u8868\u8fbe\u5f0f\uff0c\u5982 2+3*4"}}, "required": ["expression"]}}', 89, 99.8, 12, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02'),
  (4, '代码执行器', '在沙箱环境中执行 Python 代码并返回结果', 'builtin', 'disabled', '{"timeout": 30, "memory_limit": "512M"}', '{"name": "run_code", "description": "\u6267\u884c Python \u4ee3\u7801", "parameters": {"type": "object", "properties": {"code": {"type": "string", "description": "Python \u4ee3\u7801"}}, "required": ["code"]}}', 0, 0, 0, 'admin', '2026-10-13 05:30:02', '2026-10-13 05:30:02');

-- ============================================================================
-- 初始化完成。校验查询：
--   SELECT COUNT(*) FROM permissions;                       -- 45
--   SELECT r.code, COUNT(rp.permission_id) FROM roles r
--     LEFT JOIN role_permissions rp ON rp.role_id = r.id GROUP BY r.code;
--     -- admin 45 / operator 26 / user 11，合计 82
--   SELECT COUNT(*) FROM users WHERE is_superuser = 1;       -- 1
-- ============================================================================
/*!50003 SET SESSION sql_mode = @OLD_SQL_MODE */;
