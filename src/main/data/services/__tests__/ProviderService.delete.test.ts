/**
 * Regression tests for ProviderService.delete — preset deletion + tombstone.
 *
 * Preset (seeded) providers are deletable in this fork; the deleted id is
 * tombstoned in app_state so a later seeding pass (batchUpsertTx) does not
 * re-insert it. User-created copies behave as before.
 */

import { setupTestDatabase } from '@test-helpers/db'
import { eq } from 'drizzle-orm'

import { agentSessionTable } from '@data/db/schemas/agentSession'
import { agentWorkspaceTable } from '@data/db/schemas/agentWorkspace'
import { appStateTable } from '@data/db/schemas/appState'
import { pinTable } from '@data/db/schemas/pin'
import { userModelTable } from '@data/db/schemas/userModel'
import { userProviderTable } from '@data/db/schemas/userProvider'
import { pinService } from '@data/services/PinService'
import { providerRegistryService } from '@data/services/ProviderRegistryService'
import { providerService } from '@data/services/ProviderService'
import { generateOrderKeyBetween, generateOrderKeySequence } from '@data/services/utils/orderKey'
import { ErrorCode } from '@shared/data/api/errors'
import { CHERRY_CLOUD_PROVIDER_ID, CHERRYAI_PROVIDER_ID } from '@shared/data/presets/cherryai'
import { createUniqueModelId } from '@shared/data/types/model'
import type { Pin } from '@shared/data/types/pin'

const { notifyDataApiDataChangeMock } = vi.hoisted(() => ({ notifyDataApiDataChangeMock: vi.fn() }))
vi.mock('@data/dataApiDataChange', () => ({ notifyDataApiDataChange: notifyDataApiDataChangeMock }))

describe('ProviderService.delete — preset protection boundary', () => {
  const dbh = setupTestDatabase()

  beforeEach(() => vi.stubEnv('CHERRY_EDITION', 'global'))

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('deletes a canonical preset provider and tombstones it against re-seeding', async () => {
    await dbh.db.insert(userProviderTable).values({
      providerId: 'openai',
      presetProviderId: 'openai',
      name: 'OpenAI',
      orderKey: generateOrderKeyBetween(null, null)
    })

    expect(providerService.delete('openai')).toBeUndefined()

    const rows = await dbh.db.select().from(userProviderTable).where(eq(userProviderTable.providerId, 'openai'))
    expect(rows).toHaveLength(0)

    // A later seeding pass must not resurrect the deleted preset.
    const inserted = dbh.db.transaction((tx) =>
      providerService.batchUpsertTx(tx, [{ providerId: 'openai', presetProviderId: 'openai', name: 'OpenAI' }])
    )
    expect(inserted).toBe(0)
    const reseeded = await dbh.db.select().from(userProviderTable).where(eq(userProviderTable.providerId, 'openai'))
    expect(reseeded).toHaveLength(0)

    const [state] = dbh.db.select().from(appStateTable).where(eq(appStateTable.key, 'providers:deletedPresetIds')).all()
    expect(state).toBeDefined()
    expect((state?.value as { ids: string[] } | undefined)?.ids).toContain('openai')
  })

  it('clears the tombstone when the user deliberately recreates the same provider id', () => {
    dbh.db
      .insert(userProviderTable)
      .values({
        providerId: 'openai',
        presetProviderId: 'openai',
        name: 'OpenAI',
        orderKey: generateOrderKeyBetween(null, null)
      })
      .run()
    providerService.delete('openai')

    const recreated = providerService.create({
      providerId: 'openai',
      presetProviderId: 'openai',
      name: 'OpenAI Restored'
    })

    expect(recreated.name).toBe('OpenAI Restored')
    const [state] = dbh.db.select().from(appStateTable).where(eq(appStateTable.key, 'providers:deletedPresetIds')).all()
    expect(state).toBeDefined()
    expect((state?.value as { ids: string[] } | undefined)?.ids).not.toContain('openai')
  })

  it('rejects deleting the managed Cherry Cloud provider', async () => {
    await dbh.db.insert(userProviderTable).values({
      providerId: CHERRY_CLOUD_PROVIDER_ID,
      presetProviderId: CHERRYAI_PROVIDER_ID,
      name: 'CherryAI',
      orderKey: generateOrderKeyBetween(null, null)
    })

    let error: unknown
    try {
      providerService.delete(CHERRY_CLOUD_PROVIDER_ID)
    } catch (caught) {
      error = caught
    }
    expect(error).toMatchObject({ code: ErrorCode.INVALID_OPERATION, status: 400 })

    const rows = await dbh.db
      .select()
      .from(userProviderTable)
      .where(eq(userProviderTable.providerId, CHERRY_CLOUD_PROVIDER_ID))
    expect(rows).toHaveLength(1)
  })

  it('should NOT throw when deleting a user-created provider that inherits from a preset', async () => {
    await dbh.db.insert(userProviderTable).values({
      providerId: 'openai-work',
      presetProviderId: 'openai',
      name: 'OpenAI Work',
      orderKey: generateOrderKeyBetween(null, null)
    })

    expect(providerService.delete('openai-work')).toBeUndefined()

    const rows = await dbh.db.select().from(userProviderTable).where(eq(userProviderTable.providerId, 'openai-work'))
    expect(rows).toHaveLength(0)
  })

  it('deletes a grouped canonical preset (zai → zhipu) and tombstones it', async () => {
    // zai is a registry row whose presetProviderId is 'zhipu' (grouping); the
    // registry check must classify it as seeded so the tombstone is written.
    vi.spyOn(providerRegistryService, 'isRegistryProvider').mockImplementation((id) => id === 'zai')

    await dbh.db.insert(userProviderTable).values({
      providerId: 'zai',
      presetProviderId: 'zhipu',
      name: 'Z.ai',
      orderKey: generateOrderKeyBetween(null, null)
    })

    expect(providerService.delete('zai')).toBeUndefined()
    const rows = await dbh.db.select().from(userProviderTable).where(eq(userProviderTable.providerId, 'zai'))
    expect(rows).toHaveLength(0)

    const [state] = dbh.db.select().from(appStateTable).where(eq(appStateTable.key, 'providers:deletedPresetIds')).all()
    expect(state).toBeDefined()
    expect((state?.value as { ids: string[] } | undefined)?.ids).toContain('zai')
  })

  it('should NOT throw when deleting a user clone whose presetProviderId points at a grouped preset', async () => {
    vi.spyOn(providerRegistryService, 'isRegistryProvider').mockImplementation((id) => id === 'zai')

    await dbh.db.insert(userProviderTable).values({
      providerId: 'zai-personal',
      presetProviderId: 'zhipu',
      name: 'Z.ai Personal',
      orderKey: generateOrderKeyBetween(null, null)
    })

    expect(providerService.delete('zai-personal')).toBeUndefined()
    const rows = await dbh.db.select().from(userProviderTable).where(eq(userProviderTable.providerId, 'zai-personal'))
    expect(rows).toHaveLength(0)
  })

  it('should NOT throw when a future registry entry collides with a fully custom provider id', async () => {
    vi.spyOn(providerRegistryService, 'isRegistryProvider').mockImplementation((id) => id === 'my-local-llm')

    await dbh.db.insert(userProviderTable).values({
      providerId: 'my-local-llm',
      presetProviderId: null,
      name: 'My Local LLM',
      orderKey: generateOrderKeyBetween(null, null)
    })

    expect(providerService.delete('my-local-llm')).toBeUndefined()

    const rows = await dbh.db.select().from(userProviderTable).where(eq(userProviderTable.providerId, 'my-local-llm'))
    expect(rows).toHaveLength(0)
  })

  it('should bulk purge pins for models owned by the deleted provider', async () => {
    const [openaiWorkOrderKey, anthropicWorkOrderKey, gpt4oOrderKey, o3OrderKey, claudeOrderKey] =
      generateOrderKeySequence(5)

    await dbh.db.insert(userProviderTable).values([
      {
        providerId: 'openai-work',
        presetProviderId: 'openai',
        name: 'OpenAI Work',
        orderKey: openaiWorkOrderKey
      },
      {
        providerId: 'anthropic-work',
        presetProviderId: 'anthropic',
        name: 'Anthropic Work',
        orderKey: anthropicWorkOrderKey
      }
    ])
    const targetModelIds = [createUniqueModelId('openai-work', 'gpt-4o'), createUniqueModelId('openai-work', 'o3')]
    const siblingModelId = createUniqueModelId('anthropic-work', 'claude-3')
    await dbh.db.insert(userModelTable).values([
      {
        id: targetModelIds[0],
        providerId: 'openai-work',
        modelId: 'gpt-4o',
        name: 'GPT-4o',
        capabilities: [],
        supportsStreaming: true,
        orderKey: gpt4oOrderKey
      },
      {
        id: targetModelIds[1],
        providerId: 'openai-work',
        modelId: 'o3',
        name: 'o3',
        capabilities: [],
        supportsStreaming: true,
        orderKey: o3OrderKey
      },
      {
        id: siblingModelId,
        providerId: 'anthropic-work',
        modelId: 'claude-3',
        name: 'Claude 3',
        capabilities: [],
        supportsStreaming: true,
        orderKey: claudeOrderKey
      }
    ])
    const targetPins: Pin[] = []
    for (const entityId of targetModelIds) {
      targetPins.push(pinService.pin({ entityType: 'model', entityId }))
    }
    const siblingPin = pinService.pin({ entityType: 'model', entityId: siblingModelId })
    notifyDataApiDataChangeMock.mockClear()

    providerService.delete('openai-work')

    const pins = await dbh.db.select().from(pinTable)
    for (const pin of targetPins) {
      expect(pins.find((row) => row.id === pin.id)).toBeUndefined()
    }
    expect(pins.find((row) => row.id === siblingPin.id)).toBeDefined()
    // Call 1 is the pin purge; call 2 announces the model membership removed by
    // the provider-row delete (user_model FK cascade) — no sessions exist here.
    expect(notifyDataApiDataChangeMock).toHaveBeenNthCalledWith(1, [{ endpoint: '/pins', kind: 'membership' }])
    expect(notifyDataApiDataChangeMock).toHaveBeenNthCalledWith(2, [
      { endpoint: '/models', kind: 'membership', entityIds: targetModelIds }
    ])
  })

  it('clears historical session model overrides when deleting their provider', async () => {
    const [openaiWorkOrderKey, providerOpenaiOrderKey, gpt4oOrderKey, siblingOrderKey, sessionWorkspaceOrderKey] =
      generateOrderKeySequence(5)
    await dbh.db.insert(userProviderTable).values([
      { providerId: 'openai-work', presetProviderId: 'openai', name: 'OpenAI Work', orderKey: openaiWorkOrderKey },
      { providerId: 'anthropic', presetProviderId: null, name: 'Anthropic', orderKey: providerOpenaiOrderKey }
    ])
    const targetModelId = createUniqueModelId('openai-work', 'gpt-4o')
    const siblingModelId = createUniqueModelId('anthropic', 'claude-3')
    await dbh.db.insert(userModelTable).values([
      {
        id: targetModelId,
        providerId: 'openai-work',
        modelId: 'gpt-4o',
        name: 'GPT-4o',
        capabilities: [],
        supportsStreaming: true,
        orderKey: gpt4oOrderKey
      },
      {
        id: siblingModelId,
        providerId: 'anthropic',
        modelId: 'claude-3',
        name: 'Claude 3',
        capabilities: [],
        supportsStreaming: true,
        orderKey: siblingOrderKey
      }
    ])
    await dbh.db
      .insert(agentWorkspaceTable)
      .values({ id: 'ws-provider-fx', name: 'W', path: '/tmp/ws-provider-fx', orderKey: sessionWorkspaceOrderKey })
    await dbh.db.insert(agentSessionTable).values([
      { id: 'session-provider-target', name: '', workspaceId: 'ws-provider-fx', model: targetModelId, orderKey: 'a0' },
      { id: 'session-provider-sibling', name: '', workspaceId: 'ws-provider-fx', model: siblingModelId, orderKey: 'a1' }
    ])
    notifyDataApiDataChangeMock.mockClear()

    providerService.delete('openai-work')

    expect(notifyDataApiDataChangeMock).toHaveBeenNthCalledWith(2, [
      { endpoint: '/models', kind: 'membership', entityIds: [targetModelId] }
    ])
    // The FK cascade cleared the override of the deleted provider's model...
    const [target] = await dbh.db
      .select()
      .from(agentSessionTable)
      .where(eq(agentSessionTable.id, 'session-provider-target'))
    expect(target.model).toBeNull()
    // ...while the sibling session's override on another provider is untouched.
    const [sibling] = await dbh.db
      .select()
      .from(agentSessionTable)
      .where(eq(agentSessionTable.id, 'session-provider-sibling'))
    expect(sibling.model).toBe(siblingModelId)
    expect(notifyDataApiDataChangeMock).toHaveBeenCalledWith([{ endpoint: '/pins', kind: 'membership' }])
  })

  it('purges pins for every model under the provider as part of the delete transaction', async () => {
    const gpt4 = createUniqueModelId('openai-work', 'gpt-4')
    const gpt35 = createUniqueModelId('openai-work', 'gpt-3.5')
    const claude = createUniqueModelId('anthropic', 'claude-3')
    const openaiWorkOrderKey = generateOrderKeyBetween(null, null)
    const anthropicOrderKey = generateOrderKeyBetween(openaiWorkOrderKey, null)
    const [gpt4OrderKey, gpt35OrderKey, claudeOrderKey] = generateOrderKeySequence(3)

    await dbh.db.insert(userProviderTable).values([
      {
        providerId: 'openai-work',
        presetProviderId: 'openai',
        name: 'OpenAI Work',
        orderKey: openaiWorkOrderKey
      },
      {
        providerId: 'anthropic',
        presetProviderId: null,
        name: 'Anthropic',
        orderKey: anthropicOrderKey
      }
    ])
    await dbh.db.insert(userModelTable).values([
      {
        id: gpt4,
        providerId: 'openai-work',
        modelId: 'gpt-4',
        name: 'GPT-4',
        capabilities: [],
        supportsStreaming: true,
        orderKey: gpt4OrderKey
      },
      {
        id: gpt35,
        providerId: 'openai-work',
        modelId: 'gpt-3.5',
        name: 'GPT-3.5',
        capabilities: [],
        supportsStreaming: true,
        orderKey: gpt35OrderKey
      },
      {
        id: claude,
        providerId: 'anthropic',
        modelId: 'claude-3',
        name: 'Claude 3',
        capabilities: [],
        supportsStreaming: true,
        orderKey: claudeOrderKey
      }
    ])
    await dbh.db.insert(pinTable).values([
      { entityType: 'model', entityId: gpt4, orderKey: 'a0' },
      { entityType: 'model', entityId: gpt35, orderKey: 'a1' },
      { entityType: 'model', entityId: claude, orderKey: 'a2' }
    ])

    providerService.delete('openai-work')

    // Pins for the deleted provider's models are gone.
    const deletedProviderPins = await dbh.db.select().from(pinTable).where(eq(pinTable.entityId, gpt4))
    expect(deletedProviderPins).toHaveLength(0)
    const gpt35Pins = await dbh.db.select().from(pinTable).where(eq(pinTable.entityId, gpt35))
    expect(gpt35Pins).toHaveLength(0)

    // Other providers' pins are untouched.
    const survivingPins = await dbh.db.select().from(pinTable).where(eq(pinTable.entityId, claude))
    expect(survivingPins).toHaveLength(1)
  })

  it('throws notFound when the provider row does not exist (no silent zero-row delete)', async () => {
    expect(() => providerService.delete('does-not-exist')).toThrow(/not found/i)
  })
})
