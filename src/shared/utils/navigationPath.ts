const RETIRED_ROUTE_PREFIXES = [
  '/app/agents',
  '/app/browser',
  '/settings/browser',
  '/settings/device-connections',
  '/app/mini-app',
  '/app/code',
  '/app/openclaw',
  '/app/library',
  '/settings/skills',
  '/settings/scheduled-tasks',
  '/settings/channels',
  '/settings/api-gateway',
  '/agents',
  '/apps',
  '/code',
  '/openclaw'
] as const

/** Includes query-bearing and nested URLs retained in old tabs and search history. */
export function isRetiredNavigationUrl(value: string): boolean {
  const pathname = value.split(/[?#]/, 1)[0].replace(/\/+$/, '')
  return RETIRED_ROUTE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
}

function getNavigationPathSegments(value: string): string[] | undefined {
  if (!value.startsWith('/') || value.includes('?') || value.includes('#') || value.includes('\\')) return undefined

  const segments = value.slice(1).split('/')
  if (segments.some((segment) => segment.length === 0 || segment === '.' || segment === '..')) return undefined
  return segments
}

export function isAllowedNavigationPath(path: string, allowedRoutes: readonly string[]): boolean {
  const pathSegments = getNavigationPathSegments(path)
  if (!pathSegments) return false

  return allowedRoutes.some((route) => {
    const routeSegments = getNavigationPathSegments(route)
    if (!routeSegments) return false

    for (let index = 0; index < routeSegments.length; index++) {
      const routeSegment = routeSegments[index]
      if (routeSegment === '$') {
        return index === routeSegments.length - 1 && pathSegments.length > index
      }
      if (routeSegment.startsWith('$')) {
        if (!pathSegments[index]) return false
        continue
      }
      if (pathSegments[index] !== routeSegment) return false
    }

    return pathSegments.length === routeSegments.length
  })
}

/**
 * Routes that assistant output may open inside Cherry Studio.  Keep this list
 * shared with markdown linkification so route-shaped paths remain navigable on
 * every host platform (Windows paths otherwise require a drive or UNC prefix).
 */
const KNOWN_NAVIGATION_ROUTES = [
  '/app/browser',
  '/app/file-preview',
  '/app/plugins/$pluginId/$pageId',
  '/app/release-notes',
  '/app/scheduled-tasks',
  '/app/chat',
  '/app/paintings',
  '/app/marketplace',
  '/app/marketplace/scan',
  '/app/marketplace/plugins',
  '/app/marketplace/plugins/$pluginId',
  '/app/marketplace/skills',
  '/app/marketplace/skills/$skillId',
  '/app/marketplace/mcp',
  '/app/marketplace/mcp/$serverId',
  '/app/marketplace/sources',
  '/app/translate',
  '/app/files',
  '/app/notes',
  '/app/knowledge',
  '/app/launchpad',
  '/settings/general',
  '/settings/provider',
  '/settings/model',
  '/settings/local-models',
  '/settings/local-agents',
  '/settings/appearance',
  '/settings/notifications',
  '/settings/data',
  '/settings/archive',
  '/settings/mcp',
  '/settings/websearch',
  '/settings/file-processing',
  '/settings/ocr',
  '/settings/shortcut',
  '/settings/quick-assistant',
  '/settings/selection-assistant',
  '/settings/labs',
  '/settings/about',
  '/settings/code-execution',
  '/settings/dependencies',
  '/settings/usage',
  '/settings/profile',
  '/settings/mcp/servers',
  '/settings/mcp/builtin',
  '/settings/mcp/marketplaces',
  '/settings/mcp/npx-search',
  '/settings/mcp/mcp-install',
  '/settings/mcp/settings',
  '/app/paintings/$',
  '/settings/mcp/$',
  '/settings/mcp/settings/$serverId'
] as const

export function isKnownNavigationPath(path: string): boolean {
  return isAllowedNavigationPath(path.split('?')[0], KNOWN_NAVIGATION_ROUTES)
}
