---
description: Main-as-writer tool approval through ai.tool.respond_approval, approval-requested parts, and persistent MCP decisions
sources:
  - src/main/ai/AiService.ts
  - src/main/ipc/handlers/ai.ts
  - src/main/data/services/MessageService.ts
  - src/main/ai/tools/adapters/aiSdk/mcp/mcpTools.ts
  - src/main/ai/tools/adapters/aiSdk/meta/toolInvoke.ts
  - src/renderer/pages/home/hooks/useToolApprovalBridge.ts
  - src/renderer/components/chat/messages/tools/hooks/useToolApproval.ts
  - src/main/ai/mcp/McpRuntimeService.ts
  - src/main/ai/mcp/mcpRequestOptions.ts
  - src/main/ai/mcp/connections/ClientMcpConnection.ts
  - src/main/ai/mcp/connections/ExternalMcpConnection.ts
  - src/shared/ipc/schemas/ai.ts
---

# Tool Approval

## Model

Main is the single writer of approval state. An AI SDK tool that requires
approval produces an `approval-requested` tool part. The renderer displays the
part and sends the user's decision to Main. Main applies that decision to the
persisted message and resumes through the ordinary chat executor.

MCP tools listed in a server's `disabledAutoApproveTools` require approval.
Explicitly disabled tools remain unavailable. Approval-requiring tools stay
directly exposed so the SDK's approval gate can run; deferred invocation also
checks approval instead of bypassing it.

## End-to-end flow

1. The SDK emits a tool-approval request and the current pass pauses. The
   stream manager records the pending tool-call ID and publishes
   `awaiting-approval` through `topic.stream.statuses.<topicId>`.
2. `useToolApprovalBridge` sends `ai.tool.respond_approval` with `approvalId`,
   `approved`, `topicId`, `anchorId`, and optional `reason` or `updatedInput`.
3. `AiService.respondToolApproval` rejects missing anchor context and decisions
   received while that topic still has a live stream. This prevents a resumed
   tool turn from being swallowed by the live-chat injection path.
4. `MessageService.applyToolApprovalDecisions` applies decisions atomically to
   the stored anchor. Concurrent answers to different tools cannot overwrite
   one another. A deleted anchor is rejected; an already-settled decision
   returns successfully without starting another continuation.
5. If another tool on the row still needs approval, Main waits for its decision.
   Once all decisions are present, a managed caller window is required to
   dispatch `continue-conversation`. The dispatch lock also rejects a race with
   a newly started turn.
6. The continuation broadcasts `pending`, executes approved tools and resumes
   model generation. Denied tools retain their denied outcome. Approval does
   not guarantee successful execution.

The card can appear from the live overlay before terminal persistence finishes.
The renderer never PATCHes message parts to answer it. Rejected responses reset
its optimistic submitting state and surface an error, allowing another attempt.

## Persistent decisions

`useToolApproval` exposes `autoApprove` only when an MCP descriptor is present.
It approves the current call and removes that tool from the server's
`disabledAutoApproveTools` through DataApi. MCP settings show the saved change,
and later calls skip the approval card. A failure to save the preference is
logged separately from the current approval response.

## MCP execution and failures

`McpRuntimeService` returns MCP `isError` results and propagates thrown failures;
it does not add a tool-execution retry loop. This does not mean one approval
always causes exactly one protocol request. The MCP client can refresh tool
metadata and retry a `HeaderMismatch`, and its `input_required` handling can
continue the same call with server-requested input. Transport authentication
can also resend a request rejected before acceptance after credentials refresh.

Per-server timeout policy is read for each call. The default is 60 seconds;
a truthy `timeout` overrides it in seconds, so zero retains the default.
`longRunning` resets the timer on progress with a ten-minute total cap.
Connection establishment has its own timeout and retry gate. An approval
therefore authorizes the tool call through its normal protocol lifecycle,
including client-managed continuations, rather than a fixed number of HTTP
requests.

## Related references

- [Stream Manager](./stream-manager.md) — pause state, persistence ordering and continuation admission.
- [IPC Transport](./ipc-transport.md) — command and observation boundaries.
