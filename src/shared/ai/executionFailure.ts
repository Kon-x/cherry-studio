import * as z from 'zod'

import type { SerializedError } from '../types/error'
import { classifyErrorCategory, extractHttpStatus, isErrorCategory, type ErrorCategory } from '../utils/errorCategory'
import { getSafeProviderErrorMessage } from './providerError'

export const aiFailureReasonSchema = z.enum([
  'auth',
  'permission',
  'region',
  'model_not_found',
  'quota',
  'rate_limit',
  'context_length',
  'payload_too_large',
  'network',
  'proxy_tls',
  'stream_interrupted',
  'content_filter',
  'provider_unavailable',
  'timeout',
  'invalid_input',
  'tool_limit',
  'tool_failed',
  'mcp',
  'parse',
  'internal',
  'unknown'
])
export type AiFailureReason = z.infer<typeof aiFailureReasonSchema>

export const aiFailureSnapshotSchema = z.strictObject({
  version: z.literal(1),
  reasonCode: aiFailureReasonSchema,
  source: z.strictObject({
    layer: z.enum(['provider', 'runtime', 'host', 'tool']),
    name: z.string().max(256).optional(),
    code: z.string().max(128).optional()
  }),
  context: z
    .strictObject({
      statusCode: z.number().int().min(100).max(599).optional(),
      providerId: z.string().max(256).optional(),
      modelId: z.string().max(256).optional(),
      finishReason: z.string().max(256).optional(),
      responseBody: z.string().max(4000).optional()
    })
    .optional()
})
export type AiFailureSnapshot = z.infer<typeof aiFailureSnapshotSchema>

export const executionFailureSchema = z
  .strictObject({
    message: z.string().max(1024),
    retryable: z.boolean(),
    failure: aiFailureSnapshotSchema
  })
  .refine((value) => new TextEncoder().encode(JSON.stringify(value)).length <= 4096, 'Failure exceeds byte budget')
export type ExecutionFailure = z.infer<typeof executionFailureSchema>

const reasons: Partial<Record<ErrorCategory, AiFailureReason>> = {
  auth: 'auth',
  permission: 'permission',
  region: 'region',
  model: 'model_not_found',
  quota: 'quota',
  rate_limit: 'rate_limit',
  context_length: 'context_length',
  payload: 'payload_too_large',
  network: 'network',
  proxy: 'proxy_tls',
  stream: 'stream_interrupted',
  content: 'content_filter',
  server: 'provider_unavailable',
  mcp: 'mcp',
  parse: 'parse',
  unknown: 'unknown'
}

function safeText(value: unknown, limit: number): string | undefined {
  const text = getSafeProviderErrorMessage({ message: value }).replace(
    /(?:\/(?:Users|home|private|tmp|var|Volumes)\/|[A-Za-z]:\\)[^\s"']+/g,
    '<path>'
  )
  return text ? Array.from(text).slice(0, limit).join('') : undefined
}

export function toExecutionFailure(
  error: SerializedError,
  modelId?: string,
  layer?: ExecutionFailure['failure']['source']['layer']
): ExecutionFailure {
  const stored = executionFailureSchema.safeParse(error.executionFailure)
  if (stored.success && !layer) return stored.data
  const raw = typeof error.message === 'string' ? error.message : ''
  const status = typeof error.statusCode === 'number' ? error.statusCode : extractHttpStatus(raw)
  const category = isErrorCategory(error.providerErrorCategory)
    ? error.providerErrorCategory
    : isErrorCategory(error.claudeCodeExitCategory)
      ? error.claudeCodeExitCategory
      : classifyErrorCategory({
          text: raw,
          status,
          finishReason: typeof error.finishReason === 'string' ? error.finishReason : undefined
        })
  const message =
    safeText(
      getSafeProviderErrorMessage({
        message: raw,
        responseBody: error.responseBody ?? raw.replace(/^\s*\d{3}:\s*/, ''),
        data: error.data
      }),
      500
    ) ?? 'Execution failed'
  const reasonCode = layer === 'host' ? 'internal' : (reasons[category] ?? 'unknown')
  const executionProviderId = modelId?.split('::')[0]
  const errorProviderId = typeof error.providerId === 'string' && error.providerId ? error.providerId : undefined
  const errorModelId = typeof error.modelId === 'string' && error.modelId ? error.modelId : undefined
  const providerMatchesExecution = !errorProviderId || !executionProviderId || errorProviderId === executionProviderId
  const providerId = safeText(errorProviderId ?? executionProviderId, 128)
  const model = safeText(errorModelId ?? (providerMatchesExecution ? modelId : undefined), 128)
  const value: ExecutionFailure = {
    message,
    retryable: error.isRetryable === true && !['auth', 'permission', 'quota', 'internal'].includes(reasonCode),
    failure: {
      version: 1,
      reasonCode,
      source: { layer: layer ?? (status || error.providerErrorCategory ? 'provider' : 'runtime') },
      context: {
        ...(status && status >= 100 && status <= 599 ? { statusCode: status } : {}),
        ...(providerId ? { providerId } : {}),
        ...(model ? { modelId: model } : {})
      }
    }
  }
  while (new TextEncoder().encode(JSON.stringify(value)).length > 4096)
    value.message = Array.from(value.message)
      .slice(0, Math.floor(Array.from(value.message).length / 2))
      .join('')
  return value
}
