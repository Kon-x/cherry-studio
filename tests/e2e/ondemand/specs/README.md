# Reviewed code scenarios

Prefer a temporary JSON plan for supported UI actions. Add `<safe-name>.ts` only when the scenario requires reviewed code, and export a default async function accepting `ScenarioContext` from `scripts/e2e/ondemand/steps.ts`.

Use `context.page` for the owned main window, `context.runSteps(steps, options?)` for recorded actions/assertions, `context.screenshot(name?)` for masked evidence, and `context.ensureChinese()` for language preparation. At least one recorded required step must complete. A scenario cannot return its own passing verdict. The controller owns attachment, final environment checks, reporting, and cleanup; do not launch a second application or close its browser connection.

The dispatch `plan` is not an argument to a code scenario: when supplied, it defines the entire temporary test. Code scenarios undergo normal repository review; the QA read-only identity does not need write access to dispatch temporary plans.

## Conversation performance

Select `spec=conversation-performance` with the on-demand controller on a
prepared desktop runner. The scenario runs Chat through 20 turns with 360 MCP
calls and 120 historical topics. Fixtures are local and require no model credentials.

It checks visible replies, persisted tool results, and scroll movement. The job
log records frame-interval P95, P99, maximum, and counts over 50 ms. Frame timings
are diagnostic because runner scheduling varies. Use the local controller entry
points in the [on-demand guide](../../../../scripts/e2e/ondemand/README.md).

### Message parts and interrupted conversations

Select `spec=conversation-interaction` with the same branch dispatch parameters. The Chat case loads 32 turns through the production message API. The [part fixtures](fixtures/conversationParts.ts) cover Markdown, reasoning, code, images, a file attachment, video, translations, errors, timeline markers, tool output and hidden metadata. The case verifies a decoded 6144 × 4096 image, reopened reasoning and tool results, a citations pill, a rendered Mermaid diagram, and the contents of an HTML artifact preview. Work-only actions such as opening a fork source are outside the Chat case.

AIMock streams the new replies through the live composer. The replies use separate payloads for the initial report, queued report with reasoning and previews, paused terminal output, interrupted checklist, and recovery JSON and diff. The case measures send-to-user-row, typing and Chinese IME composition during generation, queueing a follow-up, normal completion, manual pause, provider disconnect and retry recovery. It checks that queued input is sent once, that a disconnect preserves the draft and partial reply, and that retry status appears live and is absent from the saved message. Action durations include automation and polling. Frame intervals are recorded per phase.
