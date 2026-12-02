---
description: MCP Skills metadata discovery and server settings in the fork
sources:
  - src/main/ai/mcp/mcpSkillContent.ts
  - src/main/ai/mcp/connections/ClientMcpConnection.ts
  - src/renderer/hooks/useMcpSkills.ts
  - src/shared/types/mcpSkills.ts
  - src/renderer/pages/settings/McpSettings/McpSkill.tsx
---

# MCP Skills Client

English | [中文](mcp-skills-client.zh.md)

MCP Server settings can display the [MCP Skills](https://skills.extensions.modelcontextprotocol.io/specification/stable/skills) advertised by a connected server. The server must advertise `io.modelcontextprotocol/skills` and resources using the modern protocol. Legacy and non-advertising servers return no entries.

## Discovery and settings

Opening the server's Skills section requests metadata through `useMcpSkills` and `mcp.server.list_skills`. Each entry is identified by its server ID and exact Skill URI. Discovery preserves separate errors for each server and cancels outstanding requests when the consumer closes.

The server settings store **Enabled** and **Auto Approve** preferences by exact URI. Disabled entries remain visible there so they can be enabled again. Discovery does not install files, activate a Skill, or grant additional tool permissions.

## Client validation

`ClientMcpConnection` uses the official SDK extension and validates metadata through `mcpSkillContent`. Pagination rejects repeated cursors and duplicate URIs. Static manifests validate names, roots, path containment, unique resources, at most 512 files, and a total of 16 MiB.

The lower-level client also supports direct metadata lookup. The fork does not include the Agent composer or the Agent-only `list_mcp_skills`, `load_mcp_skill`, and `read_mcp_skill_file` tool server. Ordinary Assistant MCP tool selection and approval remain independent of this metadata browser.

## Verification

`ClientMcpConnection` and `McpSkillsWire` tests cover capability detection, pagination, metadata validation and legacy compatibility. Renderer tests cover scoped discovery and cancellation. These checks do not establish an Agent Skill execution path in this fork.
