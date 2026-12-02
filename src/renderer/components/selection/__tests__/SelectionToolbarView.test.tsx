import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { SelectionAction } from '@shared/types/selection'

import SelectionToolbarView from '../SelectionToolbarView'

vi.mock('@renderer/assets/images/logo.png', () => ({ default: 'logo.png' }))

describe('SelectionToolbarView unavailable actions', () => {
  const ACTIONS: SelectionAction[] = [
    { id: 'translate', name: 'Translate', enabled: true, isBuiltIn: true },
    { id: 'summary', name: 'Summary', enabled: true, isBuiltIn: true }
  ]

  it.each([false, true])('ignores clicks and exposes the reason (compact: %s)', (isCompact) => {
    const handleAction = vi.fn()
    render(
      <SelectionToolbarView
        actionItems={ACTIONS}
        isCompact={isCompact}
        handleAction={handleAction}
        copyIconStatus="normal"
        copyIconAnimation="none"
        unavailableReasons={{ translate: 'No model set' }}
      />
    )

    const translate = screen.getByRole('button', { name: 'Translate' })
    expect(translate).toHaveAttribute('aria-disabled', 'true')
    expect(translate).toHaveAttribute('aria-description', 'No model set')
    fireEvent.click(translate)
    expect(handleAction).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Summary' }))
    expect(handleAction).toHaveBeenCalledWith(ACTIONS[1])
  })
})
