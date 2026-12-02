---
description: Shared topic message projections, bounded attachment recovery, and overlay handoff
sources:
  - src/shared/ai/messageProjection.ts
  - src/main/ai/messages/MessageProjection.ts
  - src/main/ai/messages/AcceptedToolResults.ts
  - src/main/ai/messages/ProjectionSubscriptions.ts
  - src/main/ai/streamManager/TopicMessageProjection.ts
  - src/renderer/services/aiTransport/MessageProjectionService.ts
  - src/renderer/hooks/useStreamCommands.ts
  - src/renderer/hooks/useHistoryReplies.ts
  - src/renderer/hooks/useTopicSpeech.ts
  - src/renderer/hooks/useTopicCompletion.ts
---

# Execution Overlay

## Ownership and message model

Main owns streamed replies. `pipeStreamLoop` accumulates AI SDK chunks through
`readUIMessageStream`; `TopicMessageProjection` publishes the accepted
`CherryUIMessage` snapshots and execution state to subscribed renderers.

```text
AI SDK chunks → pipeStreamLoop → TopicMessageProjection
                                         ↓
                    MessageProjection / ProjectionSubscriptions
                                         ↓ ai.projection.*
                             MessageProjectionService
                                         ↓
                                useStreamCommands
```

A topic baseline covers its current live overlay. Saved history is loaded
separately through DataApi. Each execution carries the provider/model identity,
attempt ID and message anchor, so parallel models and retries using the same
model and anchor remain distinct. Observing or detaching a view does not submit
input or stop generation.

## Publication

`MessageProjection` compares accepted views and publishes message replacements,
append-only text changes, tool-result invalidations and optional message order.
Updates coalesce over 80 ms while observed; a snapshot flushes pending updates.
Revisions count published batches. Unchanged messages and parts retain stable
references in the renderer.

`AcceptedToolResults` captures the latest accepted tool output and compact
renderer part. Subsequent text updates reuse that accepted value. A replacement
supersedes the previous result and publishes a `tool-result` invalidation.
Covered revisions do not invalidate twice. A revision gap requires reattachment
and topic-detail invalidation. See [IPC Transport](./ipc-transport.md#tool-result-reads)
for detail-read purposes and cache limits.

Terminal publication follows terminal persistence. The final view contains
accepted content and the terminal execution state in the same revision. A
successful write supplies the saved message ID. A failed write leaves an
`unresolved` execution with readable content and an error; it cannot signal a
successful handoff to history.

## Attachment and recovery

`ai.projection.attach` takes a topic target and a window-owned subscription ID.
Main resolves the owner, registers delivery and captures a baseline without an
asynchronous gap between registration and snapshot. A cancelled or replaced
attachment cannot install a listener. Window destruction releases its leases.

The renderer listens before attaching and buffers up to 100 early updates. It
installs the baseline, ignores covered revisions and applies consecutive
revisions. A gap, invalid patch or buffer overflow creates a new attachment
with a new subscription ID. Late responses and events from older subscriptions
are ignored. Recovery retrieves the current view rather than replaying a durable
event journal.

Consumers of the same topic in one window share a transport subscription. The
last consumer detaches it. A remount reads the current baseline; subscription
lifetime does not control Main's generation lifetime.

## Rendering and DB handoff

Home Chat, Quick Assistant and Selection read the topic projection through
`useStreamCommands`. Home derives live rows for the selected branch. Quick
Assistant retains completed replies in its temporary conversation; Selection
reads the latest assistant reply.

- Update routing preserves the execution attempt and anchor. A stale status
  cache cannot replace a newer attempt.
- Finish callbacks run once per observed attempt. An unresolved persistence
  failure settles recovery and reports the error while retaining readable
  content. Duplicate revisions do not repeat completion.
- After completion or attachment, Home reads the saved message and replaces
  its slot on the loaded branch page. A pending placeholder, outstanding
  approval, page miss or failed read keeps the overlay visible. Explicit
  exclusion from the selected branch hides the reply. A late read for an older
  selection cannot complete the handoff.
- Quick Assistant clears its local replies on reset and ignores late updates
  from cleared attempts.
- Topic status and approval indicators use the existing shared-cache status
  entries. Those entries carry no message body.

Speech subscribers receive their current baseline and subsequent text changes.
Changes carry the message, part, attempt and text position needed to avoid
speaking the same appended text twice when multiple consumers are mounted.

## Related references

- [IPC Transport](./ipc-transport.md) — command and observation routes.
- [Stream Manager](./stream-manager.md) — execution, SDK accumulation and terminal persistence.
