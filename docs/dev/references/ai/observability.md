---
description: OTel tracing for chat calls — Cherry roots, AI SDK spans, local projection, and sinks
sources:
  - src/main/ai/observability
---

# Observability

The `src/main/ai/observability/` subsystem: OTel tracing, the local span
projection, and the sink registry. "Trace / telemetry" is the
user-facing surface; this doc covers the whole subsystem.

## What's instrumented

When developer mode is enabled and a topic trace context exists, an AI SDK call
run through Cherry produces an OpenTelemetry span tree:

```
chat.turn                                      (root, created by context provider)
├── ai.streamText                              (AI SDK auto)
│   ├── ai.streamText.doStream                 (AI SDK auto)
│   ├── ai.toolCall (per tool invocation)      (AI SDK auto)
│   └── ai.streamText.<step>                   (AI SDK auto)
└── attributes: topicId, modelName, …          (set by AiTurnTrace / AdapterTracer)
```

AI SDK's `experimental_telemetry` produces the inner spans; Cherry owns
the root span through `AiTurnTrace` so it lands in the same observability
path without going through the AI SDK adapter.

The main-process observability boundary is `src/main/ai/observability`:

- `core/` creates Cherry-owned turn roots and common `cs.*` attributes.
- `adapters/aiSdk/` interprets AI SDK child spans.
- `storage/` keeps the in-memory span projection and JSONL-compatible history.
- `sinks/` defines the extension point for local and future external export.

## Local history flush

The container `traceId` is persisted on the topic row (one trace
tree per container), but the span tree is first collected in the main-process
`TraceStorageService` memory store.
The durable history file is written by the stream terminal path:

- `PersistentChatContextProvider` attaches a `TraceFlushListener` to normal
  chat turns.
- On the topic-level terminal event (`done`, `paused`, or `error`),
  `TraceFlushListener` calls `TraceStorageService.saveSpans(topicId)`.
- Flush errors are logged as warnings and do not affect message completion.

Collection and persistence are main-process only. Spans live in
`TraceStorageService`'s in-memory store and are flushed to the JSONL history file
on the terminal event. The renderer trace viewer (`TracePage`) reads the persisted
spans on demand through the `trace.getData` IPC — it never collects spans itself.

Trace history is stored under `{userData}/Runtime/trace/<topicId>/<traceId>`.
The previous `~/.cherrystudio/trace` location is no longer written; it remains a
cleanup-only target of the `normal_cache` (App cache) option.

## AdapterTracer

`src/main/ai/observability/adapters/aiSdk/adapterTracer.ts` wraps the OTel `Tracer` returned
by the global provider. On every `startSpan` / `startActiveSpan` it:

1. Patches `span.end()` to also call `AiSdkSpanAdapter.convertToSpanEntity(...)`
   and hand the result to the observability sink registry.
2. Stamps `trace.topicId` and `trace.modelName` so the main-side
   `TraceStorageService` can key spans per topic.

`AdapterTracer` is intentionally only for AI SDK child spans:

- `buildTelemetry` (`runtime/aiSdk/params/buildTelemetry.ts`) — passed to AI
  SDK as `experimental_telemetry.tracer`. Captures every AI SDK auto-span.
  Returns `undefined` (no telemetry, no tracer) when there is no `topicId`
  or developer mode is off — see below. Full SDK input/output recording is disabled before
  serialization; bounded HTTP trace bodies and turn attributes supply diagnostic content.

The in-memory projection enforces a 50,000-span and conservative 64 MiB serialized-size budget,
including active traces. It first removes completed traces, then completed spans within active
traces, then the oldest active diagnostic span if necessary. Viewer cursors reset after eviction;
a later terminal export can restore an evicted span. Full-span and incremental event accounting use
the same size estimator. Metadata for traces without retained spans is limited to the most recent
1,000 traces, while metadata for retained spans stays available. These limits govern diagnostic retention,
not runtime execution or conversation history.

Bounded HTTP bodies and turn-text attributes own independent string storage. A preview cannot
keep a full serialized request or answer alive through a V8 string slice. Capture preserves
UTF-16 code units, including a surrogate pair split by the existing character limit. Background
response capture keeps the abort signal without retaining the already-sent request body.

## AiSdkSpanAdapter

`src/main/ai/observability/adapters/aiSdk/aiSdkSpanAdapter.ts` converts an OTel span into the
`SpanEntity` shape `TraceStorageService` stores and persists:

- Reads span name, attributes, events, status, links.
- Recovers AI SDK's hierarchical attribute conventions:
  `ai.xxx` is a level, `ai.xxx.yyy` is a sub-level under it.
- Normalises usage attributes across the base and LLM spans, preferring AI SDK v6 keys with legacy
  and semantic-convention fallbacks: input from
  `ai.usage.inputTokens` / `ai.usage.promptTokens` / `gen_ai.usage.input_tokens` (and the single
  `ai.usage.tokens` embeddings shape), output from
  `ai.usage.outputTokens` / `ai.usage.completionTokens` / `gen_ai.usage.output_tokens`, plus
  `ai.usage.totalTokens`, `ai.usage.cachedInputTokens`, and `ai.usage.reasoningTokens` (emitted as
  `completion_tokens_details.reasoning_tokens`).

## Developer-mode gating

Dev mode only. The span projection (`TraceStorageService`) is built and persisted
in the main process; the renderer trace viewer (`TracePage`) reads it on demand via
the `trace.getData` IPC. Outside developer mode `buildTelemetry` returns `undefined`,
so **no tracer is attached at all** and the AI SDK emits no spans — there is nothing
to project, and the viewer shows an empty trace.

## Where to read more

- Code: `src/main/ai/observability/`
- Span projection: `src/main/ai/observability/storage/TraceStorageService.ts`
- AI SDK telemetry docs: https://ai-sdk.dev/docs/reference/ai-sdk-core/telemetry
