import { type Disposable, Injectable, Phase, ServicePhase } from '@main/core/lifecycle'
import { BaseService } from '@main/core/lifecycle'

/** Fork: MCP event subscriptions for agent channels are retired; keep lifecycle hooks for backup quiescence. */
@Injectable('McpEventSubscriptionService')
@ServicePhase(Phase.WhenReady)
export class McpEventSubscriptionService extends BaseService {
  public pause(_reason?: string): Disposable {
    return { dispose: () => {} }
  }

  public async drainInFlight(_opts: { timeoutMs: number }): Promise<{ settled: boolean }> {
    return { settled: true }
  }

  public async listCatalog(_serverId?: string): Promise<any[]> {
    return []
  }

  public async pauseSubscription(_subscriptionId: string): Promise<boolean> {
    return true
  }

  public async resumeSubscription(_subscriptionId: string): Promise<boolean> {
    return true
  }

  public async deleteSubscription(_subscriptionId: string): Promise<boolean> {
    return true
  }

  public async killAll(): Promise<number> {
    return 0
  }
}
