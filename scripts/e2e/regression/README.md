# Regression controller

This directory owns the CI controller for the [Playwright regression scenarios](../../../tests/e2e/regression/README.md).
It controls only the application recorded in its isolated run directory; it never discovers or stops a developer's Electron instance.

The separate [on-demand QA controller](../ondemand/README.md) reuses the ref, installation, and lifecycle functions for one temporary test on one selected platform. Its reports and task selection remain independent from regression runs.

## Responsibilities

| Module | Responsibility |
| --- | --- |
| `cases.ts` | Case IDs, titles, task tags, phases, required capabilities, and selection |
| `cli.ts`, `phases.ts` | CLI entry points and one Playwright invocation per selected phase |
| `installation.ts`, `artifacts.ts` | Release installation, asset selection, and hashing |
| `installationEvidence.ts` | Artifact identity record written by both run modes, plus its archive assertion |
| `macRuntime.ts` | Isolated Developer ID signing for macOS development notification tests |
| `windowsNotificationShortcut.ts` | Register the SDK shortcut with the Windows shell and remove the unchanged owned copy |
| `lifecycle.ts` | Start, reuse, restart, and stop the owned application |
| `mockProvider.ts`, `mockWorker.ts` | Start, verify and stop the run-owned aiMock service |
| `process.ts` | OS process identity, ancestry, ports, and termination |
| `debugBridge.ts`, `cdpClient.ts` | Explicit main-process debug operations and HTTP callback delivery |
| `systemAutomation.ts` | Native dialogs and notifications, external text selection, and keyboard input |
| `macPermissionObserver.jxa` | Scoped OS permission prerequisites on disposable hosted macOS runners |
| `RegressionReporter.ts` | Playwright result adapter and run-state updates |
| `RedactionReporter.ts` | Redact configured credentials before other Playwright reporters serialize steps and errors |
| `state.ts`, `report.ts` | Run state, platform/aggregate verdicts, and human-readable reports |
| `fixtureFiles.ts`, `paths.ts`, `config.ts` | Input fixtures, run-owned paths, and configuration |

Dependencies flow from CLI and E2E fixtures into these modules. The controller does not import E2E scenarios or production services.
The debug bridge may inspect the owned main process; it must never manufacture a successful product result.
Native save helpers are asynchronous so fixture HTTP servers keep serving while the application prepares an export.
The macOS save driver scopes accessibility controls to the owned PID, waits for folder navigation and filename
readback, then presses Save. Panel inspection skips file lists and web content. Native Swift scratch files
stay under the private run directory. Keyboard input requires that same application to own the foreground.
macOS notification lookups treat disappearing accessibility objects as absent; other automation errors still fail the case.
Scenario cleanup cancels only owned Windows file dialogs, preventing a failed export from intercepting the next case's save.
External-resource cleanup rechecks target ownership before closing windows or terminating processes. A recorded
window that gains unrelated content is preserved, and its ledger entry remains available for a later cleanup retry.
Process ownership requires a newly observed matching window; a new windowless process alone is not evidence.
Once verified, that process identity remains eligible for cleanup after its windows close.
macOS inspection retries disappearing accessibility objects and transient ambiguous window identities at most twice; persistent ambiguity, permission and ownership failures still surface.
Process-group shutdown retains each verified member's PID, command and start time for bounded escalation after
the runner exits. A reused PID or an unknown orphan cannot inherit that proof.
After a normal development-app exit, cleanup allows its process group to finish naturally before
rechecking ownership. A surviving unknown process still blocks termination.
Before each new CDP connection, including scenario reconnections, the controller prepares Windows targets by closing non-main windows. Both branch and installer launches enable the main-process inspector for this compatibility step.
Pre-main restart dialogs can use that verified inspector owner before CDP is ready; command and
runner ancestry checks still apply. Electron termination continues to require CDP ownership.
After verified Windows processes exit, the controller waits up to 60 seconds for the CDP listener to disappear. If it remains, the error reports the listener PID.
Windows native dialogs can expose their controls as UIA panes. The adapters match
native classes and control IDs inside owned windows, and verify address-bar focus
with Win32 `GetGUIThreadInfo` before sending the directory-navigation key.
Native dialog fixtures request normal Electron shutdown through their owned stdin
pipe before falling back to verified process-tree termination.
macOS multi-file selection uses the same version-aware panel driver as single-file
selection. It accepts only the complete contents of one isolated fixture directory,
so Select All cannot import an unrequested file. Native fixtures verify the returned paths.
Both supported macOS panel layouts use bounded stage checks and one Enter to commit
the path; the adapter waits for the sheet to close before accepting the panel.
Once Open is enabled, the adapter verifies foreground ownership and sends Return once
to activate the default button, then requires the panel window count to decrease.

Windows development notification checks keep `APPDATA` isolated. The controller prepares
the required shell directories and copies the SDK-generated shortcut into the real Start Menu
with an exclusive run-specific name. A persisted checksum protects unrelated or modified files;
the case and controller cleanup both remove the unchanged copy.

## Execution contract

Everything MCP uses `@modelcontextprotocol/server-everything@1.0.0`. The workflow
prepares it in the same run-owned npm cache used by the application. For a local
`all`, `mcp-skills` or `everything-mcp` run, prepare that cache before launch:

```sh
npm_config_cache=/absolute/run-directory/private/npm-cache \
  npm exec --yes --package=@modelcontextprotocol/server-everything@1.0.0 -- node --version
```

Manual runs accept any branch in the current repository or a `v*` release tag as
the `ref` input. The resolver pins it to an exact commit before either platform
checks out the application; fork references and raw commit SHAs are not inputs.
Ambiguous branch/tag names require `refs/heads/...` or `refs/tags/...`.

The fork runs its release validation through **Build Windows x64**. Use this controller's CLI for isolated regression tasks; the upstream regression workflow is not installed.

Branch runs prepare `download:binaries`, `rebuild:electron`, and `build:utility-process` once after installing
application dependencies, then build the application once with
`pnpm exec dotenv -v CHERRY_EDITION=global -- electron-vite build`. The controller uses
`electron-vite preview --skipBuild` for every launch and restart, so dependency optimization
cannot reload a renderer during a case. Local controller runs must perform the same
preparation in the target checkout before `launch`; release installers
do not need it. Restarting preserves the owned application's profile. On Windows,
`RegressionApp.stop()` and restart of a live instance request `app.quit()` through its verified main-process inspector and wait
for normal shutdown so persistence tests do not simulate a forced crash. A shutdown
timeout fails the stop or restart; it does not force termination and launch a replacement.
An already-exited launch is cleaned up with the same ownership checks before its replacement starts.
On macOS, unidentified shutdown helpers receive up to 30 seconds to exit naturally;
the controller never signals an unverified process to make cleanup pass.
Branch launches invoke the checkout's dotenv and electron-vite entry points through Node,
so package-manager subprocesses cannot escape the owned process group. Each profile sets
`CS_DEV_PROFILE_ROOT` inside the run directory to isolate boot configuration, migration
state, user data, and logs from developer instances. Launches disable occluded-window
backgrounding so Playwright actionability checks keep receiving animation frames.
Profile-root startup also explicitly sets Electron's temporary directory before freezing
the path registry, because setting `TMPDIR` alone does not isolate that API on macOS.
Both branch and installer launches give the child a profile-owned home, Claude config
directory, Codex home, and temporary directory. Windows AppData directories are created there too.
The isolated profile keeps test configuration separate from developer settings. Before each UI connection,
the controller verifies the owned process's home, temporary and CLI configuration paths
and Windows AppData path. It rejects an older running instance whose paths escape the profile.

`cases.ts` is the execution manifest for retained fork features. Run phases sequentially through the CLI; the fork CI release gate remains the Windows smoke suite.

`run.json` schema version 2 records both cases and phases. The parent marks a phase running before starting Playwright; the reporter records test results and executor errors; a nonzero child exit also fails the phase.
A phase left pending/running becomes blocked during finalization. Passing cases cannot hide a failed or unfinished phase. Missing platform reports block the aggregate gate.
Only one phase writes a platform's run state at a time; keep `workers: 1` and sequential CLI invocations.
Each platform keeps its own isolated run directory.
Test names and generated report text use English. External errors and captured application content remain unchanged. Keep `RedactionReporter.ts` first when selecting custom reporters so configured credentials are removed before serialization.

Capability requirements belong to cases. Missing required capabilities skip execution with an explicit reason and are recorded as blocked, never passed.
Capability probes are preflight checks, not evidence that a product interaction succeeded.

## Combined report

Mock runs
call `mock-start --run-dir ...` before preflight and launch. The controller uses the
exact aiMock version in `package.json` and `pnpm-lock.yaml`, binds a free loopback
port, and records PID, token, port and version in `mock.json`. It verifies the worker
command, listener and authenticated identity before reuse. `mock-stop` and `cleanup`
stop only the recorded worker, including when application cleanup fails. Always invoke cleanup when the controller run finishes.

JSON, Markdown and JUnit reports retain the mock provider provenance and version.
Mock verdicts use `mock_*`, including tag runs; they are not release acceptance.
Aggregation blocks missing mock provider provenance or service versions. Older reports
without this provenance must be rerun. Cases using their own fixtures record `data-source` annotations, retained in
JSON and platform Markdown.

The `aggregate` command combines platform results and writes JSON and Markdown reports.
The JSON aggregate verdict remains authoritative, including missing or interrupted phases.

## Verification

Media fixtures are checked in under `fixtures/media` and copied into each isolated run by `createFixtures`.
The MP4 is a generated five-second H.264 clip (320 × 180, 24 fps); the WAV is a one-second 440 Hz PCM tone
(mono, 16 kHz, 16-bit). They contain no third-party content. Desktop scenarios copy these files under
case-owned names instead of depending on a runner-installed media encoder.

- `pnpm exec vitest run --project scripts scripts/e2e/regression`
- `pnpm typecheck:e2e`
- `CHERRY_TEST_RUN_DIR=/tmp/cherry-regression-list pnpm test:e2e:regression --list`
- `pnpm lint` and `pnpm docs:check`

Enumeration does not launch Electron or require an initialized run. Enumeration and controller tests do not establish desktop acceptance.
