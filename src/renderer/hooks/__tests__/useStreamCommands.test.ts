import { projectionIpc } from '@test-mocks/renderer/ProjectionIpc'
import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { useStreamCommands } from '../useStreamCommands'

afterEach(() => vi.restoreAllMocks())

it('preserves requested web grounding across IPC without enabling it for other turns', async () => {
  const ipc = projectionIpc()
  const fallback = ipc.request.getMockImplementation()!
  const requests: unknown[] = []
  ipc.request.mockImplementation(async (route, input) => {
    if (route === 'ai.stream.open') {
      requests.push(input)
      return { ok: true, data: { mode: 'started' } }
    }
    return fallback(route, input)
  })
  const hook = renderHook(() => useStreamCommands('selection-explanation'))

  await act(async () => {
    await hook.result.current.sendMessage({ text: 'Explain this' }, { body: { enableWebSearch: true } })
    await hook.result.current.sendMessage({ text: 'Summarize this' })
  })

  expect(requests).toEqual([
    expect.objectContaining({
      trigger: 'submit-message',
      topicId: 'selection-explanation',
      userMessageParts: [{ type: 'text', text: 'Explain this' }],
      enableWebSearch: true
    }),
    expect.not.objectContaining({ enableWebSearch: true })
  ])
  hook.unmount()
})
