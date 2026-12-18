-- ============================================================================
-- 辰光 Agent 平台 · 关系型数据库建表脚本（SQLite 3，开发期）
-- 文件: docs/design/db/script_sqlite.sql
-- 说明: 与 script.sql（MySQL 8）表结构一一对应；SQLite 仅 INTEGER PRIMARY KEY
--       支持自增，故主键写为 INTEGER PRIMARY KEY AUTOINCREMENT；JSON 存 TEXT，
--       布尔存 INTEGER 0/1；请先执行 PRAGMA foreign_keys = ON 再初始化数据。
-- 危险操作警告：以下 DROP TABLE IF EXISTS 会清空同名表，仅允许在空库/可重建库执行！
-- ============================================================================

PRAGMA foreign_keys = ON;

DROP TABLE IF EXISTS conversation_message;
DROP TABLE IF EXISTS conversation;
DROP TABLE IF EXISTS segments;
DROP TABLE IF EXISTS documents;
DROP TABLE IF EXISTS knowledge_bases;
DROP TABLE IF EXISTS agent_versions;
DROP TABLE IF EXISTS agents;
DROP TABLE IF EXISTS prompt_versions;
DROP TABLE IF EXISTS prompts;
DROP TABLE IF EXISTS tools;
DROP TABLE IF EXISTS models;
DROP TABLE IF EXISTS model_providers;
DROP TABLE IF EXISTS role_permissions;
DROP TABLE IF EXISTS user_roles;
DROP TABLE IF EXISTS permissions;
DROP TABLE IF EXISTS roles;
DROP TABLE IF EXISTS users;

-- 用户表
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username VARCHAR(50) NOT NULL,
  email VARCHAR(100) NOT NULL,
  hashed_password VARCHAR(255) NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  is_superuser INTEGER NOT NULL DEFAULT 0,
  last_login DATETIME,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX uk_users_username ON users (username);
CREATE UNIQUE INDEX uk_users_email ON users (email);

-- 角色表
CREATE TABLE roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code VARCHAR(100) NOT NULL,
  name VARCHAR(100) NOT NULL,
  description VARCHAR(200),
  is_system INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX uk_roles_code ON roles (code);

-- 权限表
CREATE TABLE permissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code VARCHAR(100) NOT NULL,
  name VARCHAR(100) NOT NULL,
  description VARCHAR(200),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX uk_permissions_code ON permissions (code);

-- 用户-角色关联表
CREATE TABLE user_roles (
  user_id INTEGER NOT NULL,
  role_id INTEGER NOT NULL,
  PRIMARY KEY (user_id, role_id),
  CONSTRAINT fk_user_roles_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT fk_user_roles_role FOREIGN KEY (role_id) REFERENCES roles (id) ON DELETE CASCADE ON UPDATE RESTRICT
);
CREATE INDEX idx_user_roles_role_id ON user_roles (role_id);

-- 角色-权限关联表
CREATE TABLE role_permissions (
  role_id INTEGER NOT NULL,
  permission_id INTEGER NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  CONSTRAINT fk_role_permissions_role FOREIGN KEY (role_id) REFERENCES roles (id) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT fk_role_permissions_permission FOREIGN KEY (permission_id) REFERENCES permissions (id) ON DELETE CASCADE ON UPDATE RESTRICT
);
CREATE INDEX idx_role_permissions_permission_id ON role_permissions (permission_id);

-- 模型供应商表
CREATE TABLE model_providers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name VARCHAR(100) NOT NULL,
  type VARCHAR(50) NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'disconnected',
  endpoint VARCHAR(500) NOT NULL,
  api_key TEXT,
  description VARCHAR(500),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_model_providers_status ON model_providers (status);

-- 大语言模型表
CREATE TABLE models (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name VARCHAR(100) NOT NULL,
  model_id VARCHAR(100) NOT NULL,
  provider_id INTEGER NOT NULL,
  capabilities VARCHAR(500),
  context_length INTEGER NOT NULL DEFAULT 4096,
  status VARCHAR(50) NOT NULL DEFAULT 'available',
  input_price NUMERIC(10,6) NOT NULL DEFAULT 0,
  output_price NUMERIC(10,6) NOT NULL DEFAULT 0,
  currency VARCHAR(10) NOT NULL DEFAULT 'USD',
  is_default INTEGER NOT NULL DEFAULT 0,
  description TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_models_provider FOREIGN KEY (provider_id) REFERENCES model_providers (id) ON DELETE CASCADE ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX uk_models_model_id ON models (model_id);
CREATE INDEX idx_models_provider_id ON models (provider_id);
CREATE INDEX idx_models_status ON models (status);

-- Agent 表
CREATE TABLE agents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name VARCHAR(200) NOT NULL,
  description TEXT,
  type VARCHAR(50) NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'draft',
  model_id INTEGER,
  config TEXT,
  success_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
  call_count_7d INTEGER NOT NULL DEFAULT 0,
  version VARCHAR(50) NOT NULL DEFAULT 'v0.1',
  created_by VARCHAR(100),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_agents_model FOREIGN KEY (model_id) REFERENCES models (id) ON DELETE SET NULL ON UPDATE RESTRICT
);
CREATE INDEX idx_agents_model_id ON agents (model_id);
CREATE INDEX idx_agents_status ON agents (status);

-- Agent 版本表
CREATE TABLE agent_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent_id INTEGER NOT NULL,
  version VARCHAR(50) NOT NULL,
  config TEXT,
  changelog VARCHAR(500),
  is_current INTEGER NOT NULL DEFAULT 0,
  published_by VARCHAR(100),
  published_at DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_agent_versions_agent FOREIGN KEY (agent_id) REFERENCES agents (id) ON DELETE CASCADE ON UPDATE RESTRICT
);
CREATE INDEX idx_agent_versions_agent_current ON agent_versions (agent_id, is_current);

-- Prompt 模板表
CREATE TABLE prompts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name VARCHAR(200) NOT NULL,
  description VARCHAR(500),
  category VARCHAR(50) NOT NULL DEFAULT 'general',
  tags TEXT,
  content TEXT NOT NULL,
  variables TEXT,
  version VARCHAR(50) NOT NULL DEFAULT 'v0.1',
  status VARCHAR(50) NOT NULL DEFAULT 'draft',
  created_by VARCHAR(100),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_prompts_category ON prompts (category);
CREATE INDEX idx_prompts_status ON prompts (status);

-- Prompt 版本表
CREATE TABLE prompt_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  prompt_id INTEGER NOT NULL,
  version VARCHAR(50) NOT NULL,
  content TEXT NOT NULL,
  changelog VARCHAR(500),
  is_current INTEGER NOT NULL DEFAULT 0,
  published_by VARCHAR(100),
  published_at DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_prompt_versions_prompt FOREIGN KEY (prompt_id) REFERENCES prompts (id) ON DELETE CASCADE ON UPDATE RESTRICT
);
CREATE INDEX idx_prompt_versions_prompt_current ON prompt_versions (prompt_id, is_current);

-- 知识库表
CREATE TABLE knowledge_bases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name VARCHAR(200) NOT NULL,
  description VARCHAR(500),
  status VARCHAR(50) NOT NULL DEFAULT 'empty',
  document_count INTEGER NOT NULL DEFAULT 0,
  segment_count INTEGER NOT NULL DEFAULT 0,
  embedding_model VARCHAR(100) NOT NULL DEFAULT 'text-embedding-ada-002',
  chunk_method VARCHAR(20) NOT NULL DEFAULT 'fixed',
  chunk_size INTEGER NOT NULL DEFAULT 500,
  chunk_overlap INTEGER NOT NULL DEFAULT 50,
  retrieval_strategy VARCHAR(20) NOT NULL DEFAULT 'hybrid',
  top_k INTEGER NOT NULL DEFAULT 5,
  similarity_threshold REAL NOT NULL DEFAULT 0.7,
  created_by VARCHAR(100),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_knowledge_bases_status ON knowledge_bases (status);

-- 知识库文档表
CREATE TABLE documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  knowledge_base_id INTEGER NOT NULL,
  file_name VARCHAR(500) NOT NULL,
  file_type VARCHAR(50) NOT NULL,
  file_size VARCHAR(50),
  minio_path VARCHAR(1000),
  status VARCHAR(50) NOT NULL DEFAULT 'pending',
  segment_count INTEGER NOT NULL DEFAULT 0,
  word_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  uploaded_by VARCHAR(100),
  processed_at DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_documents_kb FOREIGN KEY (knowledge_base_id) REFERENCES knowledge_bases (id) ON DELETE CASCADE ON UPDATE RESTRICT
);
CREATE INDEX idx_documents_kb_status ON documents (knowledge_base_id, status);

-- 文档分段表
CREATE TABLE segments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  knowledge_base_id INTEGER NOT NULL,
  document_id INTEGER NOT NULL,
  position INTEGER NOT NULL,
  content TEXT NOT NULL,
  word_count INTEGER NOT NULL DEFAULT 0,
  token_count INTEGER NOT NULL DEFAULT 0,
  hit_count INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_segments_kb FOREIGN KEY (knowledge_base_id) REFERENCES knowledge_bases (id) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT fk_segments_document FOREIGN KEY (document_id) REFERENCES documents (id) ON DELETE CASCADE ON UPDATE RESTRICT
);
CREATE INDEX idx_segments_kb_id ON segments (knowledge_base_id);
CREATE INDEX idx_segments_doc_position ON segments (document_id, position);

-- 工具表
CREATE TABLE tools (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name VARCHAR(200) NOT NULL,
  description TEXT,
  type VARCHAR(50) NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'disabled',
  config TEXT,
  function_definition TEXT,
  call_count_7d INTEGER NOT NULL DEFAULT 0,
  success_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
  avg_latency INTEGER NOT NULL DEFAULT 0,
  created_by VARCHAR(100),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX uk_tools_name ON tools (name);
CREATE INDEX idx_tools_status ON tools (status);

-- 对话会话表（V2 预留，仅建表）
CREATE TABLE conversation (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'inactive',
  title VARCHAR(200),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_conversation_agent FOREIGN KEY (agent_id) REFERENCES agents (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_conversation_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX idx_conversation_agent_id ON conversation (agent_id);
CREATE INDEX idx_conversation_user_id ON conversation (user_id);
CREATE INDEX idx_conversation_status ON conversation (status);

-- 对话消息表（V2 预留，仅建表，无 updated_at）
CREATE TABLE conversation_message (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL,
  role VARCHAR(20) NOT NULL,
  content TEXT NOT NULL,
  token_count INTEGER NOT NULL DEFAULT 0,
  cost NUMERIC(10,4) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_conversation_message_conv FOREIGN KEY (conversation_id) REFERENCES conversation (id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX idx_conversation_message_conv_time ON conversation_message (conversation_id, created_at);

