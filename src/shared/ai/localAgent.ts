export interface LocalAgentModelSelection {
  nativeModel?: string
  sourceModelId?: string
  sourceModelViaGateway?: boolean
}

export interface LocalAgentAccount {
  id?: string
  email?: string
  displayName?: string
  workspace?: { id: string; name: string }
}

export interface LocalAgentConfiguration extends LocalAgentModelSelection {
  presetId?: string
  executableOverride?: string
  args: string[]
  env: Record<string, string>
  browserControl?: string
}

export interface LocalAgentPlan {
  entries: Array<{
    content: string
    priority: 'high' | 'medium' | 'low'
    status: 'pending' | 'in_progress' | 'completed'
  }>
}
