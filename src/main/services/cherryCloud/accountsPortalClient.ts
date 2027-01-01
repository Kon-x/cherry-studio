/** Local compatibility surface for Cherry Cloud sign-in packages unavailable in the fork. */
export type CherryAccount = any
export type RegionRegistration = { redirectUri: string; [key: string]: unknown }

export class AccountsPortalError extends Error {
  readonly code?: string
  readonly status?: number
  constructor(code?: string, status?: number) {
    super(code ?? 'accounts_portal_error')
    this.code = code
    this.status = status
  }
}

export function createCherryAccount(_options: Record<string, unknown>): CherryAccount {
  throw new AccountsPortalError('unavailable', 503)
}
