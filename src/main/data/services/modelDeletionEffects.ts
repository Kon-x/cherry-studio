import { notifyDataApiDataChange } from '@data/dataApiDataChange'

/** Refresh model membership after committed deletions in every window. */
export function notifyModelsDeleted(uniqueModelIds: readonly string[]): void {
  if (uniqueModelIds.length === 0) return
  notifyDataApiDataChange([{ endpoint: '/models', kind: 'membership', entityIds: [...uniqueModelIds] }])
}

/** Historical agent session rows are retained without live session overrides. */
export function clearSessionsUsingLocalModelsTx(_tx?: unknown, _ids?: readonly string[]): string[] {
  return []
}

/** Historical agent session rows are retained without live session overrides. */
export function selectSessionsUsingModelsTx(_tx?: unknown, _ids?: readonly string[]): string[] {
  return []
}
