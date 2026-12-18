/* ============================================================
   权限码与角色数据（对齐 PROJECT_SPEC_V3 §4.1 / §4.6 与
   rbac-permission-plan.md：39 操作码 + 5 存量通配 + 1 全局 * = 45）
   ============================================================ */
(function () {
  "use strict";

  var modules = [
    {
      key: "user", label: "用户", roleCode: "user",
      codes: [
        { code: "user:list", name: "查看用户", desc: "分页查询与搜索用户列表" },
        { code: "user:create", name: "创建用户", desc: "新增平台账号并设置初始信息" },
        { code: "user:update", name: "编辑用户", desc: "预留操作码，本期无后端端点" },
        { code: "user:delete", name: "删除用户", desc: "删除非内置的普通账号" },
        { code: "user:assign", name: "分配角色", desc: "调整指定用户的角色绑定" }
      ]
    },
    {
      key: "role", label: "角色", roleCode: "role",
      codes: [
        { code: "role:list", name: "查看角色", desc: "查询角色列表与详情" },
        { code: "role:assign", name: "角色分配（存量）", desc: "V1 存量码，本期无对应端点" },
        { code: "role:manage", name: "管理角色", desc: "新增、编辑、删除角色及配置角色权限" }
      ]
    },
    {
      key: "permission", label: "权限", roleCode: "permission",
      codes: [
        { code: "permission:list", name: "查看权限", desc: "查询权限码列表与详情" },
        { code: "permission:manage", name: "管理权限", desc: "新增、编辑、删除权限码" }
      ]
    },
    {
      key: "agent", label: "Agent", roleCode: "agent",
      codes: [
        { code: "agent:list", name: "查看 Agent", desc: "查询 Agent 列表、版本与监控" },
        { code: "agent:create", name: "创建 Agent", desc: "创建 Agent 配置与草稿" },
        { code: "agent:update", name: "编辑 Agent", desc: "修改 Agent 配置与基础信息" },
        { code: "agent:delete", name: "删除 Agent", desc: "删除 Agent 及其关联草稿" },
        { code: "agent:publish", name: "发布与启停", desc: "发布、启停、版本回滚" },
        { code: "agent:test", name: "测试 Agent", desc: "预留操作码，本期无后端端点" }
      ]
    },
    {
      key: "model", label: "模型", roleCode: "model",
      codes: [
        { code: "model:list", name: "查看模型", desc: "查询模型列表与配置" },
        { code: "model:create", name: "接入模型", desc: "新增模型接入配置" },
        { code: "model:update", name: "编辑模型", desc: "修改模型参数与路由配置" },
        { code: "model:delete", name: "删除模型", desc: "删除已接入的模型" },
        { code: "model:test", name: "测试模型", desc: "预留操作码，本期无后端端点" }
      ]
    },
    {
      key: "provider", label: "供应商", roleCode: "provider",
      codes: [
        { code: "provider:list", name: "查看供应商", desc: "查询模型供应商与连接状态" },
        { code: "provider:manage", name: "管理供应商", desc: "增删改供应商与连接测试" }
      ]
    },
    {
      key: "prompt", label: "Prompt", roleCode: "prompt",
      codes: [
        { code: "prompt:list", name: "查看 Prompt", desc: "查询 Prompt 模板与版本" },
        { code: "prompt:create", name: "创建 Prompt", desc: "新建 Prompt 模板" },
        { code: "prompt:update", name: "编辑 Prompt", desc: "修改模板内容与变量定义" },
        { code: "prompt:delete", name: "删除 Prompt", desc: "删除 Prompt 模板" },
        { code: "prompt:publish", name: "发布 Prompt", desc: "发布模板与版本回滚" }
      ]
    },
    {
      key: "knowledge", label: "知识库", roleCode: "knowledge",
      codes: [
        { code: "knowledge:list", name: "查看知识库", desc: "查询知识库、文档与分段" },
        { code: "knowledge:create", name: "创建知识库", desc: "新建知识库并初始化配置" },
        { code: "knowledge:update", name: "编辑知识库", desc: "修改知识库配置与检索参数" },
        { code: "knowledge:delete", name: "删除知识库", desc: "删除知识库及其文档" },
        { code: "knowledge:doc", name: "管理文档与分段", desc: "文档上传、删除、重试与分段写操作" },
        { code: "knowledge:search", name: "检索测试", desc: "执行检索测试并查看召回结果" }
      ]
    },
    {
      key: "tool", label: "工具", roleCode: "tool",
      codes: [
        { code: "tool:list", name: "查看工具", desc: "查询工具列表与调用记录" },
        { code: "tool:create", name: "注册工具", desc: "注册 HTTP API 或函数工具" },
        { code: "tool:update", name: "编辑与启停工具", desc: "修改工具配置、启用或停用" },
        { code: "tool:delete", name: "删除工具", desc: "删除已注册的工具" },
        { code: "tool:test", name: "测试工具", desc: "执行工具连接与调用测试" }
      ]
    }
  ];

  var legacy = [
    { code: "agent:*", name: "Agent 模块通配（存量）", desc: "V1 存量通配码，保留兼容；命中 Agent 全部操作码" },
    { code: "model:*", name: "模型模块通配（存量）", desc: "V1 存量通配码，保留兼容；命中模型全部操作码" },
    { code: "prompt:*", name: "Prompt 模块通配（存量）", desc: "V1 存量通配码，保留兼容；命中 Prompt 全部操作码" },
    { code: "knowledge:*", name: "知识库模块通配（存量）", desc: "V1 存量通配码，保留兼容；命中知识库全部操作码" },
    { code: "tool:*", name: "工具模块通配（存量）", desc: "V1 存量通配码，保留兼容；命中工具全部操作码" }
  ];

  var globalPerm = { code: "*", name: "全部权限", desc: "全局通配，仅 admin 角色持有；命中一切权限码" };

  var roles = {
    admin: {
      name: "系统管理员",
      code: "admin",
      desc: "内置角色，拥有全部权限（*）。种子绑定 45 行，包含 5 个存量通配码与全局 *。",
      isSystem: true,
      codes: ["*"],
      bindingCount: 45,
      matrixCount: 40
    },
    operator: {
      name: "运营人员",
      code: "operator",
      desc: "内置角色，覆盖 9 个模块只读与日常写操作（26 个操作级码），不含角色与权限配置。",
      isSystem: true,
      bindingCount: 26,
      matrixCount: 26,
      codes: [
        "user:list", "role:list", "permission:list",
        "agent:list", "agent:create", "agent:update", "agent:delete", "agent:publish", "agent:test",
        "model:list", "model:create", "model:update", "model:delete", "model:test",
        "provider:list", "prompt:list", "prompt:create", "prompt:update", "prompt:publish",
        "knowledge:list", "knowledge:create", "knowledge:doc", "knowledge:search",
        "tool:list", "tool:create", "tool:test"
      ]
    },
    user: {
      name: "普通用户",
      code: "user",
      desc: "内置角色，只读加使用：全部 9 个 :list 码 + knowledge:search + tool:test（共 11 码）。",
      isSystem: true,
      bindingCount: 11,
      matrixCount: 11,
      codes: [
        "user:list", "role:list", "permission:list",
        "agent:list", "model:list", "provider:list", "prompt:list",
        "knowledge:list", "knowledge:search", "tool:list", "tool:test"
      ]
    }
  };

  var roleOrder = ["admin", "operator", "user"];

  /* 扁平化权限码全表：39 + 5 + 1 = 45 */
  var allOperationCodes = [];
  modules.forEach(function (m) {
    m.codes.forEach(function (c) {
      allOperationCodes.push({ code: c.code, name: c.name, desc: c.desc, module: m.key, moduleLabel: m.label, type: "operation" });
    });
  });
  var legacyCodes = legacy.map(function (c) {
    return { code: c.code, name: c.name, desc: c.desc, module: "legacy", moduleLabel: "存量兼容", type: "legacy" };
  });
  var globalCodes = [{
    code: globalPerm.code, name: globalPerm.name, desc: globalPerm.desc,
    module: "global", moduleLabel: "全局", type: "global"
  }];
  var allCodes = globalCodes.concat(allOperationCodes, legacyCodes);

  window.CC_DATA = {
    modules: modules,
    legacy: legacy,
    globalPerm: globalPerm,
    roles: roles,
    roleOrder: roleOrder,
    allOperationCodes: allOperationCodes,
    legacyCodes: legacyCodes,
    globalCodes: globalCodes,
    allCodes: allCodes
  };
})();
