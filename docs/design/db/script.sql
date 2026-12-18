-- ============================================================================
-- 辰光 Agent 平台 · 关系型数据库建表脚本（MySQL 8.0+）
-- 文件: docs/design/db/script.sql
-- 目标: 生产 / 预发环境 MySQL 8.0+（InnoDB, utf8mb4, utf8mb4_unicode_ci）
-- 说明:
--   1. 本脚本为 MySQL 方言正式 DDL；当前开发阶段使用 SQLite，请执行同目录
--      script_sqlite.sql（字段、约束、索引与 MySQL 版一一对应）。
--   2. 17 张表 = 15 张现有业务表 + 2 张 V2 预留表（conversation / conversation_message）。
--   3. 主键 BIGINT AUTO_INCREMENT；时间列 DEFAULT CURRENT_TIMESTAMP；updated_at 由
--      应用层（SQLAlchemy onupdate）维护，不依赖数据库触发器。
--   4. 外键：关联表 CASCADE；agents.model_id SET NULL；conversation / conversation_message
--      采用 RESTRICT（不级联，删除行为由二期业务决定）。
--   5. 初始化数据见同目录 init_data.sql（RBAC 45 权限 / 3 角色 / 82 绑定 + 业务演示数据）。
--   6. Redis 键空间（captcha:{uuid} / jwt:deny:{jti} 等）不属于 SQL 脚本，见设计报告 §7。
--   7. Alembic 版本表 alembic_version 由迁移工具自动管理，不在此脚本中创建。
--   8. 时间口径：所有 DATETIME 统一按 UTC 存取（不修改会话时区），与 SQLite
--      CURRENT_TIMESTAMP（UTC）及应用层 UTC naive 口径一致。
--   9. 危险操作警告：以下 DROP TABLE IF EXISTS 会清空同名表，仅允许在空库/可重建库执行！
-- ============================================================================

SET NAMES utf8mb4;

DROP TABLE IF EXISTS `conversation_message`;
DROP TABLE IF EXISTS `conversation`;
DROP TABLE IF EXISTS `segments`;
DROP TABLE IF EXISTS `documents`;
DROP TABLE IF EXISTS `knowledge_bases`;
DROP TABLE IF EXISTS `agent_versions`;
DROP TABLE IF EXISTS `agents`;
DROP TABLE IF EXISTS `prompt_versions`;
DROP TABLE IF EXISTS `prompts`;
DROP TABLE IF EXISTS `tools`;
DROP TABLE IF EXISTS `models`;
DROP TABLE IF EXISTS `model_providers`;
DROP TABLE IF EXISTS `role_permissions`;
DROP TABLE IF EXISTS `user_roles`;
DROP TABLE IF EXISTS `permissions`;
DROP TABLE IF EXISTS `roles`;
DROP TABLE IF EXISTS `users`;

-- 用户表
CREATE TABLE `users` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键，自增',
  `username` VARCHAR(50) NOT NULL COMMENT '用户名（唯一）',
  `email` VARCHAR(100) NOT NULL COMMENT '邮箱（唯一）',
  `hashed_password` VARCHAR(255) NOT NULL COMMENT '密码哈希（bcrypt）',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否启用：1 启用 / 0 禁用',
  `is_superuser` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否超级管理员（直通全部权限）',
  `last_login` DATETIME NULL COMMENT '最后登录时间',
  `failed_attempts` INT NOT NULL DEFAULT 0 COMMENT '连续登录失败次数（V2）',
  `locked_until` DATETIME NULL COMMENT '账户锁定截止时间，NULL 表示未锁定（V2）',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间（应用层维护）',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_users_username` (`username`),
  UNIQUE KEY `uk_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户表';

-- 角色表
CREATE TABLE `roles` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键，自增',
  `code` VARCHAR(100) NOT NULL COMMENT '角色编码：admin / operator / user',
  `name` VARCHAR(100) NOT NULL COMMENT '角色名称',
  `description` VARCHAR(200) NULL COMMENT '角色描述',
  `is_system` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否内置角色：1 禁止删除（V2）',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间（应用层维护）',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_roles_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='角色表';

-- 权限表
CREATE TABLE `permissions` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键，自增',
  `code` VARCHAR(100) NOT NULL COMMENT '权限码：<资源>:<操作> / <资源>:* / *',
  `name` VARCHAR(100) NOT NULL COMMENT '权限名称',
  `description` VARCHAR(200) NULL COMMENT '权限描述',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间（应用层维护）',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_permissions_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='权限表';

-- 用户-角色关联表
CREATE TABLE `user_roles` (
  `user_id` BIGINT NOT NULL COMMENT '用户 ID',
  `role_id` BIGINT NOT NULL COMMENT '角色 ID',
  PRIMARY KEY (`user_id`, `role_id`),
  KEY `idx_user_roles_role_id` (`role_id`),
  CONSTRAINT `fk_user_roles_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_user_roles_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户-角色关联表';

-- 角色-权限关联表
CREATE TABLE `role_permissions` (
  `role_id` BIGINT NOT NULL COMMENT '角色 ID',
  `permission_id` BIGINT NOT NULL COMMENT '权限 ID',
  PRIMARY KEY (`role_id`, `permission_id`),
  KEY `idx_role_permissions_permission_id` (`permission_id`),
  CONSTRAINT `fk_role_permissions_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_role_permissions_permission` FOREIGN KEY (`permission_id`) REFERENCES `permissions` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='角色-权限关联表';

-- 模型供应商表
CREATE TABLE `model_providers` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键，自增',
  `name` VARCHAR(100) NOT NULL COMMENT '供应商名称',
  `type` VARCHAR(50) NOT NULL COMMENT '供应商类型：openai/anthropic/aliyun/azure/local/custom',
  `status` VARCHAR(50) NOT NULL DEFAULT 'disconnected' COMMENT '连接状态：connected/disconnected/error',
  `endpoint` VARCHAR(500) NOT NULL COMMENT 'API 端点地址',
  `api_key` TEXT NULL COMMENT 'API 密钥（应用层加密后存储）',
  `description` VARCHAR(500) NULL COMMENT '供应商描述',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间（应用层维护）',
  PRIMARY KEY (`id`),
  KEY `idx_model_providers_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='模型供应商表';

-- 大语言模型表
CREATE TABLE `models` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键，自增',
  `name` VARCHAR(100) NOT NULL COMMENT '模型显示名称',
  `model_id` VARCHAR(100) NOT NULL COMMENT '模型标识符，如 gpt-4o（唯一）',
  `provider_id` BIGINT NOT NULL COMMENT '所属供应商 ID',
  `capabilities` VARCHAR(500) NULL COMMENT '能力标签，逗号分隔：function_call,vision,streaming',
  `context_length` INT NOT NULL DEFAULT 4096 COMMENT '上下文窗口大小（tokens）',
  `status` VARCHAR(50) NOT NULL DEFAULT 'available' COMMENT '状态：available/unavailable/rate_limited',
  `input_price` DECIMAL(10,6) NOT NULL DEFAULT 0 COMMENT '输入价格（每 1K tokens）',
  `output_price` DECIMAL(10,6) NOT NULL DEFAULT 0 COMMENT '输出价格（每 1K tokens）',
  `currency` VARCHAR(10) NOT NULL DEFAULT 'USD' COMMENT '货币单位',
  `is_default` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否为默认模型',
  `description` TEXT NULL COMMENT '模型描述',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间（应用层维护）',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_models_model_id` (`model_id`),
  KEY `idx_models_provider_id` (`provider_id`),
  KEY `idx_models_status` (`status`),
  CONSTRAINT `fk_models_provider` FOREIGN KEY (`provider_id`) REFERENCES `model_providers` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='大语言模型表';

-- Agent 表
CREATE TABLE `agents` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键，自增',
  `name` VARCHAR(200) NOT NULL COMMENT 'Agent 名称',
  `description` TEXT NULL COMMENT '描述',
  `type` VARCHAR(50) NOT NULL COMMENT '类型：conversation/tool/analysis/creative/workflow',
  `status` VARCHAR(50) NOT NULL DEFAULT 'draft' COMMENT '状态：active/inactive/error/draft',
  `model_id` BIGINT NULL COMMENT '关联模型 ID（模型删除时置空）',
  `config` JSON NULL COMMENT 'Agent 完整配置（system_prompt/temperature 等）',
  `success_rate` DECIMAL(5,2) NOT NULL DEFAULT 0 COMMENT '成功率（%）',
  `call_count_7d` INT NOT NULL DEFAULT 0 COMMENT '近 7 天调用次数',
  `version` VARCHAR(50) NOT NULL DEFAULT 'v0.1' COMMENT '当前版本号',
  `created_by` VARCHAR(100) NULL COMMENT '创建者用户名（弱关联 users.username，无外键）',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间（应用层维护）',
  PRIMARY KEY (`id`),
  KEY `idx_agents_model_id` (`model_id`),
  KEY `idx_agents_status` (`status`),
  CONSTRAINT `fk_agents_model` FOREIGN KEY (`model_id`) REFERENCES `models` (`id`) ON DELETE SET NULL ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Agent 表';

-- Agent 版本表
CREATE TABLE `agent_versions` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键，自增',
  `agent_id` BIGINT NOT NULL COMMENT '所属 Agent ID',
  `version` VARCHAR(50) NOT NULL COMMENT '版本号',
  `config` JSON NULL COMMENT '该版本的配置快照',
  `changelog` VARCHAR(500) NULL COMMENT '变更说明',
  `is_current` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否为当前版本',
  `published_by` VARCHAR(100) NULL COMMENT '发布者用户名',
  `published_at` DATETIME NULL COMMENT '发布时间',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间（应用层维护）',
  PRIMARY KEY (`id`),
  KEY `idx_agent_versions_agent_current` (`agent_id`, `is_current`),
  CONSTRAINT `fk_agent_versions_agent` FOREIGN KEY (`agent_id`) REFERENCES `agents` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Agent 版本表';

-- Prompt 模板表
CREATE TABLE `prompts` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键，自增',
  `name` VARCHAR(200) NOT NULL COMMENT 'Prompt 名称',
  `description` VARCHAR(500) NULL COMMENT '描述',
  `category` VARCHAR(50) NOT NULL DEFAULT 'general' COMMENT '分类',
  `tags` JSON NULL COMMENT '标签列表（JSON 数组）',
  `content` TEXT NOT NULL COMMENT 'Prompt 正文内容',
  `variables` JSON NULL COMMENT '变量定义（JSON 数组）',
  `version` VARCHAR(50) NOT NULL DEFAULT 'v0.1' COMMENT '当前版本号',
  `status` VARCHAR(50) NOT NULL DEFAULT 'draft' COMMENT '状态：draft/published',
  `created_by` VARCHAR(100) NULL COMMENT '创建者用户名',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间（应用层维护）',
  PRIMARY KEY (`id`),
  KEY `idx_prompts_category` (`category`),
  KEY `idx_prompts_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Prompt 模板表';

-- Prompt 版本表
CREATE TABLE `prompt_versions` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键，自增',
  `prompt_id` BIGINT NOT NULL COMMENT '所属 Prompt ID',
  `version` VARCHAR(50) NOT NULL COMMENT '版本号',
  `content` TEXT NOT NULL COMMENT '该版本的内容快照',
  `changelog` VARCHAR(500) NULL COMMENT '变更说明',
  `is_current` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否为当前版本',
  `published_by` VARCHAR(100) NULL COMMENT '发布者用户名',
  `published_at` DATETIME NULL COMMENT '发布时间',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间（应用层维护）',
  PRIMARY KEY (`id`),
  KEY `idx_prompt_versions_prompt_current` (`prompt_id`, `is_current`),
  CONSTRAINT `fk_prompt_versions_prompt` FOREIGN KEY (`prompt_id`) REFERENCES `prompts` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Prompt 版本表';

-- 知识库表
CREATE TABLE `knowledge_bases` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键，自增',
  `name` VARCHAR(200) NOT NULL COMMENT '知识库名称',
  `description` VARCHAR(500) NULL COMMENT '描述',
  `status` VARCHAR(50) NOT NULL DEFAULT 'empty' COMMENT '状态：ready/indexing/error/empty',
  `document_count` INT NOT NULL DEFAULT 0 COMMENT '文档数量（冗余统计）',
  `segment_count` INT NOT NULL DEFAULT 0 COMMENT '分段数量（冗余统计）',
  `embedding_model` VARCHAR(100) NOT NULL DEFAULT 'text-embedding-ada-002' COMMENT '向量化模型',
  `chunk_method` VARCHAR(20) NOT NULL DEFAULT 'fixed' COMMENT '分段方式：fixed/sentence/paragraph',
  `chunk_size` INT NOT NULL DEFAULT 500 COMMENT '分段大小（tokens）',
  `chunk_overlap` INT NOT NULL DEFAULT 50 COMMENT '重叠大小（tokens）',
  `retrieval_strategy` VARCHAR(20) NOT NULL DEFAULT 'hybrid' COMMENT '检索策略：vector/fulltext/hybrid',
  `top_k` INT NOT NULL DEFAULT 5 COMMENT '返回结果数',
  `similarity_threshold` FLOAT NOT NULL DEFAULT 0.7 COMMENT '相似度阈值',
  `created_by` VARCHAR(100) NULL COMMENT '创建者用户名',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间（应用层维护）',
  PRIMARY KEY (`id`),
  KEY `idx_knowledge_bases_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='知识库表';

-- 知识库文档表
CREATE TABLE `documents` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键，自增',
  `knowledge_base_id` BIGINT NOT NULL COMMENT '所属知识库 ID',
  `file_name` VARCHAR(500) NOT NULL COMMENT '文件名',
  `file_type` VARCHAR(50) NOT NULL COMMENT '文件类型：pdf/docx/md/txt/html/csv',
  `file_size` VARCHAR(50) NULL COMMENT '文件大小（展示用，如 4.2 KB）',
  `minio_path` VARCHAR(1000) NULL COMMENT 'MinIO 对象存储路径',
  `status` VARCHAR(50) NOT NULL DEFAULT 'pending' COMMENT '处理状态：pending/processing/completed/failed',
  `segment_count` INT NOT NULL DEFAULT 0 COMMENT '分段数量',
  `word_count` INT NOT NULL DEFAULT 0 COMMENT '字数',
  `error_message` TEXT NULL COMMENT '处理失败时的错误信息',
  `uploaded_by` VARCHAR(100) NULL COMMENT '上传者用户名',
  `processed_at` DATETIME NULL COMMENT '处理完成时间',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间（应用层维护）',
  PRIMARY KEY (`id`),
  KEY `idx_documents_kb_status` (`knowledge_base_id`, `status`),
  CONSTRAINT `fk_documents_kb` FOREIGN KEY (`knowledge_base_id`) REFERENCES `knowledge_bases` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='知识库文档表';

-- 文档分段表
CREATE TABLE `segments` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键，自增',
  `knowledge_base_id` BIGINT NOT NULL COMMENT '所属知识库 ID',
  `document_id` BIGINT NOT NULL COMMENT '所属文档 ID',
  `position` INT NOT NULL COMMENT '在文档中的位置序号（从 1 开始）',
  `content` TEXT NOT NULL COMMENT '分段内容',
  `word_count` INT NOT NULL DEFAULT 0 COMMENT '字数',
  `token_count` INT NOT NULL DEFAULT 0 COMMENT 'Token 数',
  `hit_count` INT NOT NULL DEFAULT 0 COMMENT '检索命中次数',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间（应用层维护）',
  PRIMARY KEY (`id`),
  KEY `idx_segments_kb_id` (`knowledge_base_id`),
  KEY `idx_segments_doc_position` (`document_id`, `position`),
  CONSTRAINT `fk_segments_kb` FOREIGN KEY (`knowledge_base_id`) REFERENCES `knowledge_bases` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_segments_document` FOREIGN KEY (`document_id`) REFERENCES `documents` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='文档分段表';

-- 工具表
CREATE TABLE `tools` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键，自增',
  `name` VARCHAR(200) NOT NULL COMMENT '工具名称（唯一）',
  `description` TEXT NULL COMMENT '工具描述',
  `type` VARCHAR(50) NOT NULL COMMENT '工具类型：builtin/http_api/custom_function',
  `status` VARCHAR(50) NOT NULL DEFAULT 'disabled' COMMENT '状态：enabled/disabled/error',
  `config` JSON NULL COMMENT '工具配置（因类型而异）',
  `function_definition` JSON NULL COMMENT 'Function Calling 定义（OpenAI 格式）',
  `call_count_7d` INT NOT NULL DEFAULT 0 COMMENT '近 7 天调用次数',
  `success_rate` DECIMAL(5,2) NOT NULL DEFAULT 0 COMMENT '成功率（%）',
  `avg_latency` INT NOT NULL DEFAULT 0 COMMENT '平均延迟（ms）',
  `created_by` VARCHAR(100) NULL COMMENT '创建者用户名',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间（应用层维护）',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tools_name` (`name`),
  KEY `idx_tools_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='工具表';

-- 对话会话表（V2 预留，仅建表）
CREATE TABLE `conversation` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键，自增',
  `agent_id` BIGINT NOT NULL COMMENT '关联 Agent ID',
  `user_id` BIGINT NOT NULL COMMENT '发起对话的用户 ID',
  `status` VARCHAR(20) NOT NULL DEFAULT 'inactive' COMMENT '会话状态：inactive/closed（V2 预留，默认值待确认）',
  `title` VARCHAR(200) NULL COMMENT '会话标题',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '更新时间（应用层维护）',
  PRIMARY KEY (`id`),
  KEY `idx_conversation_agent_id` (`agent_id`),
  KEY `idx_conversation_user_id` (`user_id`),
  KEY `idx_conversation_status` (`status`),
  CONSTRAINT `fk_conversation_agent` FOREIGN KEY (`agent_id`) REFERENCES `agents` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_conversation_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='对话会话表（V2 预留，仅建表）';

-- 对话消息表（V2 预留，仅建表，无 updated_at）
CREATE TABLE `conversation_message` (
  `id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键，自增',
  `conversation_id` BIGINT NOT NULL COMMENT '所属会话 ID',
  `role` VARCHAR(20) NOT NULL COMMENT '消息角色：user/assistant',
  `content` TEXT NOT NULL COMMENT '消息内容',
  `token_count` INT NOT NULL DEFAULT 0 COMMENT 'Token 数',
  `cost` DECIMAL(10,4) NOT NULL DEFAULT 0 COMMENT '本条消息费用（DECIMAL(10,4)）',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间（消息不可变，无 updated_at）',
  PRIMARY KEY (`id`),
  KEY `idx_conversation_message_conv_time` (`conversation_id`, `created_at`),
  CONSTRAINT `fk_conversation_message_conv` FOREIGN KEY (`conversation_id`) REFERENCES `conversation` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='对话消息表（V2 预留，仅建表，无 updated_at）';

