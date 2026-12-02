import { useMemo } from 'react'

import type { Model } from '@shared/data/types/model'
import { audioExts, documentExts, imageExts, textExts, videoExts } from '@shared/utils/file'
import { isAudioModel, isVideoModel } from '@shared/utils/model'

export interface ComposerFileCapabilities {
  canAddImageFile: boolean
  canAddTextFile: boolean
  supportedExts: string[]
}

interface ComposerFileCapabilitiesArgs {
  /** Mentioned models — audio/video support requires ALL of them to qualify. */
  models: Model[]
  /** Model used when no models are mentioned (the assistant model). */
  fallbackModel: Model | undefined
}

// audio/video are the only modalities the chat surface still gates on (images always work
// via the OCR fallback, documents/text always extract).
const MEDIA_INPUT_PREDICATES = {
  audio: isAudioModel,
  video: isVideoModel
} as const satisfies Record<string, (model: Model) => boolean>

/** Images and text can use extraction; audio/video require support from every active model. */
export function useComposerFileCapabilities({
  models,
  fallbackModel
}: ComposerFileCapabilitiesArgs): ComposerFileCapabilities {
  return useMemo(() => {
    const supports = (predicate: (model: Model) => boolean) =>
      models.length > 0 ? models.every(predicate) : fallbackModel ? predicate(fallbackModel) : false
    const audio = supports(MEDIA_INPUT_PREDICATES.audio)
    const video = supports(MEDIA_INPUT_PREDICATES.video)
    return {
      canAddImageFile: true,
      canAddTextFile: true,
      supportedExts: [
        ...imageExts,
        ...(audio ? audioExts : []),
        ...(video ? videoExts : []),
        ...documentExts,
        ...textExts
      ]
    }
  }, [models, fallbackModel])
}
