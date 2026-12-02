import { notifyDataApiDataChange } from '@data/dataApiDataChange'

/** Refresh model membership after committed deletions in every window. */
export function notifyModelsDeleted(uniqueModelIds: readonly string[]): void {
  if (uniqueModelIds.length === 0) return
  notifyDataApiDataChange([{ endpoint: '/models', kind: 'membership', entityIds: [...uniqueModelIds] }])
}
