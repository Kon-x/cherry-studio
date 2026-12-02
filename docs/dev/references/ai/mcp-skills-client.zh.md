---
description: Fork 中的 MCP Skills 元数据发现与服务器设置
sources:
  - src/main/ai/mcp/mcpSkillContent.ts
  - src/main/ai/mcp/connections/ClientMcpConnection.ts
  - src/renderer/hooks/useMcpSkills.ts
  - src/shared/types/mcpSkills.ts
  - src/renderer/pages/settings/McpSettings/McpSkill.tsx
---

# MCP Skills 客户端

[English](mcp-skills-client.md) | 中文

MCP 服务器设置可以显示已连接服务器公布的 [MCP Skills](https://skills.extensions.modelcontextprotocol.io/specification/stable/skills)。服务器必须使用现代协议公布 `io.modelcontextprotocol/skills` 和资源能力。旧版服务器及未公布此能力的服务器返回空列表。

## 发现与设置

打开服务器的 Skills 区域时，通过 `useMcpSkills` 和 `mcp.server.list_skills` 请求元数据。每个条目由服务器 ID 和完整 Skill URI 共同标识。发现过程分别保留各服务器的错误，并在使用方关闭时取消未完成的请求。

服务器设置按完整 URI 保存**启用**和**自动批准**偏好。禁用的条目仍显示在这里，以便重新启用。发现过程不会安装文件、激活 Skill 或授予额外的工具权限。

## 客户端校验

`ClientMcpConnection` 使用官方 SDK 扩展，并通过 `mcpSkillContent` 校验元数据。分页拒绝重复游标和重复 URI。静态清单校验名称、根路径、路径包含关系和资源唯一性，并限制最多 512 个文件、总计 16 MiB。

底层客户端还支持直接查询元数据。此 fork 不包含 Agent 输入框，也不包含仅供 Agent 使用的 `list_mcp_skills`、`load_mcp_skill` 和 `read_mcp_skill_file` 工具服务器。普通助手的 MCP 工具选择与审批独立于此元数据浏览功能。

## 验证

`ClientMcpConnection` 和 `McpSkillsWire` 测试覆盖能力检测、分页、元数据校验与旧版兼容性。渲染进程测试覆盖限定范围的发现与取消。这些检查不代表此 fork 提供 Agent Skill 执行链路。
