import { describe, expect, it, vi } from 'vitest'

import type * as WebSearchModule from '@main/services/webSearch'

const { searchKeywords, fetchUrls } = vi.hoisted(() => ({ searchKeywords: vi.fn(), fetchUrls: vi.fn() }))

vi.mock('@main/services/webSearch', async (importOriginal) => ({
  ...(await importOriginal<typeof WebSearchModule>()),
  webSearchService: { searchKeywords, fetchUrls }
}))

vi.mock('@application', () => ({
  application: { get: () => ({ search: () => [] }) }
}))

import {
  KB_MANAGE_TOOL_NAME,
  READ_FILE_TOOL_NAME,
  WEB_FETCH_TOOL_NAME,
  WEB_SEARCH_TOOL_NAME
} from '@shared/ai/builtinTools'

import { ToolRegistry } from '../../registry'
import { registerBuiltinTools } from '../registerBuiltinTools'

describe('registerBuiltinTools', () => {
  it.each([
    {
      name: WEB_SEARCH_TOOL_NAME,
      input: { query: 'Cherry Studio' },
      service: searchKeywords,
      payload: { keywords: ['Cherry Studio'] }
    },
    {
      name: WEB_FETCH_TOOL_NAME,
      input: { urls: ['https://example.com/guide'] },
      service: fetchUrls,
      payload: { urls: ['https://example.com/guide'] }
    }
  ])('executes the registered $name tool for a client web request', async ({ name, input, service, payload }) => {
    const reg = new ToolRegistry()
    registerBuiltinTools(reg)
    const entry = reg
      .selectActive({
        mcpToolIds: new Set(),
        webToolRoutes: { webSearch: 'client', webFetch: 'client' }
      })
      .find((tool) => tool.name === name)
    expect(entry).toBeDefined()
    service.mockResolvedValue({
      providerId: 'tavily',
      capability: name === WEB_SEARCH_TOOL_NAME ? 'searchKeywords' : 'fetchUrls',
      inputs: Object.values(payload)[0],
      results: [
        {
          title: 'Guide',
          url: 'https://example.com/guide',
          content: 'Cherry Studio guide',
          sourceInput: Object.values(payload)[0][0]
        }
      ]
    })
    const abortSignal = new AbortController().signal
    const output = await entry!.tool.execute!(input, {
      toolCallId: 'web-call',
      messages: [],
      experimental_context: { requestId: 'web-request', abortSignal }
    })
    expect(service).toHaveBeenCalledWith(payload, { signal: abortSignal })
    expect(output).toMatchObject([{ title: 'Guide', url: 'https://example.com/guide', content: 'Cherry Studio guide' }])
  })

  it('keeps in-scope knowledge writes inline and approval-gated', () => {
    const reg = new ToolRegistry()
    registerBuiltinTools(reg)
    const entry = reg
      .selectActive({
        mcpToolIds: new Set(),
        hasAnyKnowledgeBase: true,
        knowledgeBaseIds: ['kb-1']
      })
      .find((tool) => tool.name === KB_MANAGE_TOOL_NAME)
    expect(entry).toMatchObject({ defer: 'never', tool: { needsApproval: true } })
  })

  it('gates read_file on file attachments', () => {
    const reg = new ToolRegistry()
    registerBuiltinTools(reg)
    const readFile = reg.getByName(READ_FILE_TOOL_NAME)
    expect(readFile?.applies?.({ mcpToolIds: new Set(), hasFileAttachments: false })).toBe(false)
    expect(readFile?.applies?.({ mcpToolIds: new Set(), hasFileAttachments: true })).toBe(true)
  })

  it(
    'never defers an approval-gated entry (would strip it from the inline set with no way back — ' +
      'see mcp/mcpTools.ts and toolInvoke.ts for the same rule on MCP force-prompt tools)',
    () => {
      const reg = new ToolRegistry()
      registerBuiltinTools(reg)
      for (const entry of reg.getAll()) {
        if (entry.tool.needsApproval) {
          expect(entry.defer).toBe('never')
        }
      }
      // Sanity: this loop is only meaningful while at least one builtin entry is approval-gated.
      expect(reg.getAll().some((e) => e.tool.needsApproval)).toBe(true)
    }
  )
})
