import { MockUseDataApiUtils } from '@test-mocks/renderer/useDataApi'
import { MockUsePreferenceUtils } from '@test-mocks/renderer/usePreference'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@renderer/i18n/resolver'
import { ImagePreviewService } from '@renderer/services/ImagePreviewService'
import type { ArtifactEntity, ArtifactKind, ArtifactList } from '@shared/data/api/schemas/artifacts'
import type { Assistant } from '@shared/data/types/assistant'

import { AssistantProfilePane } from '../AssistantProfilePane'
import { renderInRightPane, serveQueries } from './profilePaneTestUtils'

// The settings' model pill wraps the real selector, which loads providers and models this test does not serve.
vi.mock('@renderer/components/ModelSelector', () => ({
  ModelSelector: ({ trigger }: { trigger: ReactNode }) => trigger
}))

// Wednesday, 11 November 2026, 12:00 local time; en-US weeks start on Sunday the 8th.
const NOW = new Date(2026, 10, 11, 12, 0)
const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute).toISOString()

const assistant = {
  id: 'assistant-1',
  name: 'Writing Assistant',
  emoji: '✍️',
  knowledgeBaseIds: [],
  settings: { enableBrowser: true }
} as unknown as Assistant

const output = (patch: Partial<ArtifactEntity> & Pick<ArtifactEntity, 'id' | 'title' | 'kind'>): ArtifactEntity => ({
  sourceId: 'session-1',
  sourceName: 'Daily review',
  reportedAt: at(11, 9, 41),
  ...patch
})

function serveOutputs(route: string, items: ArtifactEntity[]) {
  const counts = { all: items.length, page: 0, media: 0, file: 0 }
  for (const item of items) counts[item.kind] += 1
  serveQueries({
    '/assistants/:id': () => assistant,
    [route]: ({ query }): ArtifactList => {
      const kind = query?.kind as ArtifactKind | undefined
      return { items: kind ? items.filter((item) => item.kind === kind) : items, counts }
    }
  })
}

/** Answers IpcApi: the file metadata check reports the listed output ids as gone. */
function serveIpc({ missingIds = [] }: { missingIds?: string[] }, routes: Record<string, unknown> = {}) {
  vi.spyOn(window.api.ipcApi, 'request').mockImplementation(async (route, input) => {
    if (route in routes) return { ok: true, data: routes[route] }
    if (route !== 'file.batch_get_metadata') return { ok: true, data: undefined }
    const { items } = input as { items: { key: string }[] }
    const data = Object.fromEntries(items.map(({ key }) => [key, missingIds.includes(key) ? null : { kind: 'file' }]))
    return { ok: true, data }
  })
}

function openOutputsTab() {
  fireEvent.click(screen.getByRole('button', { name: 'Outputs' }))
}

describe('Profile Outputs tab', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    MockUseDataApiUtils.resetMocks()
    MockUsePreferenceUtils.resetMocks()
    await i18n.changeLanguage('en-US')
    serveIpc({})
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })
  // The list stops at the limit, so a larger total must not read as if every output were shown.
  // Reported descriptions run long and two drafts of one report read alike; the file name tells them apart.
  it('previews an image the Assistant generated', async () => {
    const image = output({
      id: 'img-1',
      title: 'cover.png',
      kind: 'media',
      fileEntryId: '019606a0-0000-7000-8000-000000000001',
      sourceId: 'topic-1',
      sourceName: 'Launch post'
    })
    serveOutputs('/assistants/:id/artifacts', [image])
    serveIpc({}, { 'file.batch_get_physical_paths': { [image.fileEntryId!]: '/data/files/cover.png' } })
    const show = vi.spyOn(ImagePreviewService, 'show').mockResolvedValue()
    renderInRightPane(<AssistantProfilePane assistantId={assistant.id} />)
    openOutputsTab()

    fireEvent.click(screen.getByRole('button', { name: /cover\.png/ }))

    await waitFor(() => expect(show).toHaveBeenCalledWith('file:///data/files/cover.png'))
  })
})
