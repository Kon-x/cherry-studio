import { registry, type ToolRegistry } from '../registry'
import { createFsReadToolEntry } from './FsReadTool'
import { createKbListToolEntry } from './KnowledgeListTool'
import { createKbManageToolEntry } from './KnowledgeManageTool'
import { createKbReadToolEntry } from './KnowledgeReadTool'
import { createKbSearchToolEntry } from './KnowledgeSearchTool'
import { createMcpResourceListToolEntry } from './McpResourceListTool'
import { createMcpResourceReadToolEntry } from './McpResourceReadTool'
import { createGenerateImageToolEntry } from './PaintingTool'
import { createReadFileToolEntry } from './ReadFileTool'
import { createWebFetchToolEntry } from './WebFetchTool'
import { createWebSearchToolEntry } from './WebSearchTool'

export function registerBuiltinTools(reg: ToolRegistry = registry): void {
  reg.register(createFsReadToolEntry())
  reg.register(createKbListToolEntry())
  reg.register(createKbSearchToolEntry())
  reg.register(createKbReadToolEntry())
  reg.register(createKbManageToolEntry())
  reg.register(createMcpResourceListToolEntry())
  reg.register(createMcpResourceReadToolEntry())
  reg.register(createReadFileToolEntry())
  reg.register(createGenerateImageToolEntry())
  reg.register(createWebFetchToolEntry())
  reg.register(createWebSearchToolEntry())
}
