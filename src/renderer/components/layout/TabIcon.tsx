import { type FC, useState } from 'react'

import { EmojiIcon } from '@cherrystudio/ui'
import { cn } from '@renderer/utils/style'
import { TAB_ICON_EMOJI_PREFIX } from '@renderer/utils/tabIcons'

import type { Tab } from '../../hooks/tab'
import { getTabIcon } from './tabIcons'

/**
 * Renders a tab's icon: a per-entity emoji, a CLI avatar, a mini-app logo,
 * an image url, or — when no icon is set — the route's default glyph.
 * Shared by the main tab strip (AppShellTabBar) and the sub-window title bar.
 */
export const TabIcon: FC<{ tab: Tab; size: number; className?: string }> = ({ tab, size, className }) => {
  // Branching is decided synchronously from the ref; only the icon component
  // itself loads async (a size-stable placeholder covers that brief window).
  const [failedIcon, setFailedIcon] = useState<string>()
  const icon = tab.icon && tab.icon === failedIcon ? tab.iconFallback : tab.icon
  if (icon) {
    // Per-entity emoji (chat assistant / agent avatar), stored as `emoji:<glyph>`.
    if (icon.startsWith(TAB_ICON_EMOJI_PREFIX)) {
      return <EmojiIcon emoji={icon.slice(TAB_ICON_EMOJI_PREFIX.length)} size={size} className={className} />
    }
    return (
      <img
        src={icon}
        alt=""
        draggable={false}
        className={cn('rounded-[3px] object-cover select-none', className)}
        style={{ width: size, height: size }}
        onError={() => setFailedIcon(icon)}
      />
    )
  }
  const Icon = getTabIcon(tab)
  return <Icon size={size} strokeWidth={1.6} className={className} />
}
