import type { McpToolResponse, NormalToolResponse } from '@renderer/types/mcpTool'

import MessageMcpTool from './mcp/MessageMcpTool'
import MessageTool, { canRenderMessageToolResponse } from './MessageTool'

interface Props {
  toolResponse: McpToolResponse | NormalToolResponse
}

export default function MessageTools({ toolResponse }: Props) {
  if (toolResponse.tool.type !== 'mcp' && canRenderMessageToolResponse(toolResponse as NormalToolResponse)) {
    return <MessageTool toolResponse={toolResponse as NormalToolResponse} />
  }
  return <MessageMcpTool toolResponse={toolResponse} />
}
