import {
  type LucideIcon,
  Boxes,
  Download,
  MessageSquareText,
  RefreshCw,
  ScanText,
  Mic,
  Volume2,
  Trash2,
  X
} from 'lucide-react'
import type { FC, ReactNode } from 'react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge, Button, HelpTooltip, Label, Switch } from '@cherrystudio/ui'
import { usePreference } from '@data/hooks/usePreference'
import { loggerService } from '@logger'
import { SettingsPageHeader } from '@renderer/components/SettingsPrimitives'
import { useLocalModel } from '@renderer/hooks/useLocalModel'
import { ipcApi } from '@renderer/ipc'
import { popup } from '@renderer/services/popup'
import { cn } from '@renderer/utils/style'
import type {
  BuiltinLocalModelBundleId,
  LocalModelBundleId,
  LocalModelCapability,
  LocalModelStatus
} from '@shared/data/presets/localModel'
import type { OutputFor } from '@shared/ipc/types'
import { isHttpUrl } from '@shared/utils/url'

const logger = loggerService.withContext('LocalModelsSection')

const CARD_NOTICE_KEYS = {
  downloadFailed: 'settings.dependencies.localModels.notice.downloadFailed',
  incompleteCache: 'settings.dependencies.localModels.notice.incompleteCache',
  missingRuntime: 'settings.dependencies.localModels.notice.missingRuntime',
  removeFailed: 'settings.dependencies.localModels.notice.removeFailed',
  inUse: 'settings.dependencies.localModels.notice.inUse'
} as const

type CardNotice = keyof typeof CARD_NOTICE_KEYS

type ListedModel = OutputFor<'local_model.list'>['models'][number]
type ModelCardInfo = { icon: ReactNode; nameKey: string; sources: readonly string[] }

const CAPABILITY_ICONS = {
  embedding: Boxes,
  ocr: ScanText,
  asr: Mic,
  tts: Volume2,
  llm: MessageSquareText
} as const satisfies Record<LocalModelCapability, LucideIcon>

/** Display metadata belongs to the installed model, not its capability. */
const MODEL_CARDS: Partial<Record<LocalModelBundleId, ModelCardInfo>> = {
  'qwen3-asr-1.7b-8bit': {
    icon: <Mic className="size-5" />,
    nameKey: 'settings.voice.model.qwen3_asr',
    sources: ['Qwen/Qwen3-ASR-1.7B-hf']
  },
  'kokoro-multi-lang-v1.1': {
    icon: <Volume2 className="size-5" />,
    nameKey: 'settings.voice.model.kokoro_tts',
    sources: ['csukuangfj/kokoro-multi-lang-v1_1']
  },
  'qwen3-tts-0.6b-customvoice-8bit': {
    icon: <Volume2 className="size-5" />,
    nameKey: 'settings.voice.model.qwen3_tts',
    sources: ['Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice']
  },
  'funasr-nano-int8': {
    icon: <Mic className="size-5" />,
    nameKey: 'settings.voice.model.funasr',
    sources: ['csukuangfj/sherpa-onnx-funasr-nano-int8-2025-12-30']
  },
  'qwen3-embedding-0.6b': {
    icon: <Boxes className="size-5" />,
    nameKey: 'settings.dependencies.localModels.embedding.name',
    sources: ['onnx-community/Qwen3-Embedding-0.6B-ONNX']
  },
  'pp-ocrv6-medium': {
    icon: <ScanText className="size-5" />,
    nameKey: 'settings.dependencies.localModels.ocr.name',
    sources: ['PaddlePaddle/PP-OCRv6_medium_det_onnx', 'PaddlePaddle/PP-OCRv6_medium_rec_onnx']
  }
} as const satisfies Record<BuiltinLocalModelBundleId, ModelCardInfo>

function resolveLocalizedText(
  value: NonNullable<ListedModel['display']>['name'],
  language: string
): string | undefined {
  if (typeof value === 'string') return value
  if (!value) return undefined
  const lower = language.toLowerCase()
  const prefix = lower.split(/[-_]/)[0]
  const exact = Object.entries(value).find(([key]) => key.toLowerCase() === lower)?.[1]
  if (exact) return exact
  const prefixed = prefix ? Object.entries(value).find(([key]) => key.toLowerCase().startsWith(prefix))?.[1] : undefined
  return prefixed ?? value['zh-CN'] ?? value['en-US'] ?? Object.values(value)[0]
}

/**
 * Settings-specific notice state layered over the shared local-model lifecycle.
 */
function useLocalModelCard(id: LocalModelBundleId) {
  const localModel = useLocalModel(id)
  const [notice, setNotice] = useState<CardNotice | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const download = async () => {
    setNotice(null)
    try {
      await localModel.download()
    } catch {
      if (mountedRef.current) setNotice('downloadFailed')
    }
  }

  const remove = async () => {
    setNotice(null)
    try {
      const { removed } = await localModel.remove()
      if (!mountedRef.current) return
      if (!removed) setNotice('inUse')
    } catch {
      if (mountedRef.current) setNotice('removeFailed')
    }
  }

  return {
    ...localModel,
    notice:
      notice ??
      (localModel.status === 'error'
        ? localModel.errorCode === 'incomplete_cache'
          ? 'incompleteCache'
          : 'downloadFailed'
        : localModel.hintCode === 'missing_shared_runtime'
          ? 'missingRuntime'
          : null),
    download,
    remove
  }
}

interface ModelCardProps {
  id: LocalModelBundleId
  capability: LocalModelCapability
  display?: ListedModel['display']
  /** Lifted so the section can hide every card at once when the platform is unsupported. */
  onStatusChange: (id: LocalModelBundleId, status: LocalModelStatus) => void
}

const ModelCard: FC<ModelCardProps> = ({ id, capability, display, onStatusChange }) => {
  const { t, i18n } = useTranslation()
  const { status, percent, notice, download, cancel, remove } = useLocalModelCard(id)
  const card = Object.hasOwn(MODEL_CARDS, id) ? MODEL_CARDS[id] : undefined
  const CapabilityIcon = CAPABILITY_ICONS[capability]
  const name = card ? t(card.nameKey) : (resolveLocalizedText(display?.name, i18n?.language ?? 'en-US') ?? id)
  const sources = card
    ? card.sources.map((source) => ({ label: source, url: `https://huggingface.co/${source}` }))
    : (display?.repoLinks ?? []).filter(isHttpUrl).map((url) => ({ label: url, url }))

  useEffect(() => {
    onStatusChange(id, status)
  }, [id, status, onStatusChange])
  if (status === 'unsupported') return null
  const ready = status === 'ready'
  const downloading = status === 'downloading'
  const retrying = status === 'error'

  return (
    <div
      id={id === 'funasr-nano-int8' ? 'voice-resources' : id}
      role="listitem"
      aria-label={name}
      className="flex flex-col rounded-xl border border-border p-4 transition-colors duration-200 ease-in-out hover:border-border-strong"
      style={{ backgroundColor: 'var(--settings-group-background, var(--card))' }}>
      <div className="flex items-start gap-3">
        <div
          className={cn(
            'flex size-10 shrink-0 items-center justify-center rounded-xl',
            ready ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'
          )}>
          {card?.icon ?? <CapabilityIcon className="size-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-foreground text-sm font-medium">{name}</span>
            {ready && (
              <Badge variant="secondary" className="px-1.5 py-0 text-[11px] leading-4">
                {t('settings.dependencies.localModels.status.ready')}
              </Badge>
            )}
          </div>
          {!card && name !== id && (
            <p className="mt-1 truncate text-muted-foreground text-xs" title={id}>
              {id}
            </p>
          )}
          <div className="mt-1 flex flex-col text-[11px] leading-4">
            {sources.map(({ label, url }) => (
              <a
                key={url}
                href={url}
                target="_blank"
                rel="noreferrer"
                className="truncate text-muted-foreground hover:text-link hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
                title={label}>
                {label}
              </a>
            ))}
          </div>
        </div>
        {ready && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={async () => {
              if (
                capability === 'asr' &&
                !(await popup.confirm({
                  title: t('settings.voice.resources.remove_title'),
                  content: t('settings.voice.resources.remove_description'),
                  okText: t('settings.dependencies.localModels.remove'),
                  cancelText: t('common.cancel')
                }))
              )
                return
              await remove()
            }}
            aria-label={t('settings.dependencies.localModels.remove')}
            className="text-muted-foreground">
            <Trash2 className="size-3.5" />
          </Button>
        )}
      </div>
      {notice && (
        <p className={cn('mt-2 text-xs leading-4', notice === 'inUse' ? 'text-muted-foreground' : 'text-destructive')}>
          {t(CARD_NOTICE_KEYS[notice])}
        </p>
      )}

      {downloading && (
        <div className="mt-3 space-y-1.5">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${percent}%` }} />
          </div>
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>{t('settings.dependencies.localModels.status.downloading')}</span>
            <span>{percent}%</span>
          </div>
        </div>
      )}

      {!ready && (
        <div className="mt-auto pt-3">
          <div className="pt-3">
            {downloading ? (
              <Button variant="outline" size="sm" className="h-7 w-full gap-1 text-xs" onClick={() => void cancel()}>
                <X className="size-3.5" />
                {t('settings.dependencies.localModels.cancel')}
              </Button>
            ) : (
              <Button variant="outline" size="sm" className="h-7 w-full gap-1 text-xs" onClick={() => void download()}>
                {retrying ? <RefreshCw className="size-3.5" /> : <Download className="size-3.5" />}
                {t(retrying ? 'common.retry' : 'settings.dependencies.localModels.download')}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Local model download cards, one per installable bundle as reported by the registry.
 * Each is wired to its own download backend over IpcApi.
 */
const LocalModelsSection: FC = () => {
  const accelerationId = useId()
  const { t } = useTranslation()
  const [hardwareAccelerationEnabled, setHardwareAccelerationEnabled] = usePreference(
    'feature.local_model.hardware_acceleration.enabled'
  )
  const [accelerationSupported, setAccelerationSupported] = useState(false)
  const [models, setModels] = useState<ListedModel[]>([])
  const [statuses, setStatuses] = useState<Partial<Record<LocalModelBundleId, LocalModelStatus>>>({})

  const handleStatusChange = useCallback((id: LocalModelBundleId, status: LocalModelStatus) => {
    setStatuses((previous) => (previous[id] === status ? previous : { ...previous, [id]: status }))
  }, [])

  useEffect(() => {
    let mounted = true
    void ipcApi
      .request('local_model.get_acceleration_capability')
      .then(({ supported }) => {
        if (mounted) setAccelerationSupported(supported)
      })
      .catch((error) => logger.warn('Failed to detect local inference hardware acceleration', error as Error))
    void ipcApi
      .request('local_model.list')
      .then((result) => {
        if (mounted) setModels(result.models)
      })
      .catch((error) => logger.warn('Failed to list local models', error as Error))
    return () => {
      mounted = false
    }
  }, [])

  const unsupported = models.length > 0 && models.every((model) => statuses[model.id] === 'unsupported')

  return (
    <div className="min-w-0">
      <SettingsPageHeader
        title={t('settings.dependencies.localModels.title')}
        help={t('settings.dependencies.localModels.description')}
        action={
          accelerationSupported && !unsupported ? (
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <Label htmlFor={accelerationId} className="text-xs font-normal text-muted-foreground">
                  {t('settings.dependencies.localModels.acceleration.label')}
                </Label>
                <HelpTooltip content={t('settings.dependencies.localModels.acceleration.description')} />
              </div>
              <Switch
                id={accelerationId}
                size="sm"
                checked={hardwareAccelerationEnabled}
                onCheckedChange={(enabled) => void setHardwareAccelerationEnabled(enabled)}
              />
            </div>
          ) : null
        }
      />
      {unsupported ? (
        <div
          role="status"
          className="rounded-xl border border-border border-dashed px-4 py-6 text-center text-muted-foreground text-xs leading-5"
          style={{
            backgroundColor: 'var(--settings-group-background, color-mix(in srgb, var(--card) 50%, transparent))'
          }}>
          {t('settings.dependencies.localModels.unsupported')}
        </div>
      ) : (
        <div role="list" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {models.map((model) => (
            <ModelCard
              key={model.id}
              id={model.id}
              capability={model.task}
              display={model.display}
              onStatusChange={handleStatusChange}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export default LocalModelsSection
