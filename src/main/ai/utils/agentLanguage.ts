import { AgentLanguageSchema } from '@shared/data/types/agentLanguage'
import type { Assistant } from '@shared/data/types/assistant'

/** Custom reply languages constrain the model; other modes follow the conversation. */
export function getEffectiveAssistantLanguage(assistant: Pick<Assistant, 'settings'>): string | null {
  const replyLanguage = assistant.settings.replyLanguage
  if (replyLanguage?.mode !== 'custom') return null
  const parsed = AgentLanguageSchema.safeParse(replyLanguage.language)
  return parsed.success ? parsed.data : null
}
