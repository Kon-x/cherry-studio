import * as os from 'node:os'
import * as path from 'node:path'

import { describe, expect, it } from 'vitest'

import { getToolCacheInfo, getToolTargets } from '../release/prepare-tools'
import { getReleaseTargets } from '../release/targets'

describe('release tool preparation', () => {
  it('prepares all six declared targets while preserving Windows architecture order', () => {
    expect(getToolTargets('windows', 'all')).toEqual([
      { platform: 'win32', arch: 'x64' },
      { platform: 'win32', arch: 'arm64' }
    ])
    const targets = getReleaseTargets('all').flatMap(({ platform, arch }) => getToolTargets(platform, arch))
    expect(targets.map((target) => `${target.platform}-${target.arch}`).sort()).toEqual([
      'darwin-arm64',
      'darwin-x64',
      'linux-arm64',
      'linux-x64',
      'win32-arm64',
      'win32-x64'
    ])
  })

  it('separates target caches and excludes partial transfer data from the saved path', () => {
    const root = path.join(os.tmpdir(), 'runner tools with spaces')
    const info = getToolCacheInfo('windows', 'all', root)
    expect(path.relative(root, info.path)).not.toMatch(/^\.\./)
    expect(path.relative(info.root, info.path)).toBe('complete')
    const targets = getReleaseTargets('all').map(({ platform, arch }) => getToolCacheInfo(platform, arch, root))
    expect(new Set(targets.map((target) => target.key)).size).toBe(5)
    expect(new Set(targets.map((target) => target.path)).size).toBe(5)
  })

  it.each([
    ['linux', 'all'],
    ['other', 'x64']
  ])('rejects unsupported %s-%s targets', (platform, arch) => {
    expect(() => getToolTargets(platform, arch)).toThrow('Unsupported tool target')
  })
})
