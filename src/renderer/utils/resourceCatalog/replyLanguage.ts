import { AgentLanguageSchema } from '@shared/data/types/agentLanguage'

export const REPLY_LANGUAGE_MAX_LENGTH = 50
export const REPLY_LANGUAGE_PRESETS: readonly string[] = [
  'English',
  '中文',
  '日本語',
  '한국어',
  'ไทย',
  'Français',
  'Deutsch',
  'Español',
  'Português',
  'Čeština',
  'Русский'
]

export type ReplyLanguageMode = 'inherit' | 'off' | 'custom'

export function normalizeReplyLanguageInput(raw: unknown): string | null {
  const result = AgentLanguageSchema.safeParse(raw)
  return result.success ? result.data : null
}
