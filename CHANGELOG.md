# Changelog

Notable changes to this artifact are recorded in this file. The format follows Keep a Changelog 1.1.0 and the versions follow Semantic Versioning.

## [Unreleased]

## [0.8.0] - 2026-12-28

### Added

- `question_undo_apply` tool — called on the turn after a send committed the stage, it returns the re-presentation instruction and the model re-runs the question exactly as it says. This makes the redo reachable on surfaces where commands cannot arrive, such as the 2.6.x GUI (the full flow was measured on the 2.6.7 Web UI). It is registered only where the version gate warns (a server newer than the verified set, unverified inside it, or unparseable); verified versions behave exactly as before
- The stage-completion notice now describes the tool-based redo next to the commands, on environments where that tool is registered

### Changed

- The version shown in the re-presentation instruction is now `[q_undo v0.8.0]`

## [0.7.4] - 2026-12-28

### Changed

- README — the contract requirement is relaxed to "do not include other tool calls in the step that calls the question tool" (body text in the same step is allowed; measured on 2.6.7, the body text of the same step is not lost at the default boundary and no other tools appear in the re-presentation step)
- README — the per-path table and the boundary-fallback note are rewritten around the condition "when the boundary becomes a message containing the question" (the fallback mode puts the question step's body text into the revert range too)
- The version shown in the re-presentation instruction is now `[q_undo v0.7.4]`

## [0.7.3] - 2026-12-27

### Added

- The cancel command now detects the accident where a send already committed the stage and warns, naming the boundary and noting that `/undo-answer-apply` can still re-present the question
- CLI `--send-probe` — measures whether a send commits the stage (`--disposable` required; the regression check of the three-surface re-verification ritual)

### Changed

- README — recorded the per-surface status for the OpenCode 2.6.x series (a send from the GUI composer commits the stage before commands run, whether body text or a slash command; clear and re-presentation must go through the TUI or the CLI; on Desktop slash commands never reach the server and do not appear in the command palette)
- The stage-completion notice now states that reversibility does not survive a new send from any surface
- The version shown in the re-presentation instruction is now `[q_undo v0.7.3]`

## [0.7.2] - 2026-11-30

### Changed

- The re-presentation instruction now asks only that the step calling the question tool contain no other tool calls (the README's dedicated-step requirement was unchanged)
- The re-presentation instruction no longer references operating rules specific to one runtime
- The `--mode question` guidance now states that the message containing the question enters the revert range, so the body text of the question's own step is lost too
- The version shown in the re-presentation instruction is now `[q_undo v0.7.2]`

## [0.7.1] - 2026-11-24

### Changed

- README — corrected what the docs claimed about upstream handling of question answers: the separate issue is only a suggestion inside #8689, no such issue exists, and the two issues that asked for it were auto-closed for inactivity (English and Japanese)
- The version shown in the re-presentation instruction is now `[q_undo v0.7.1]`

## [0.7.0] - 2026-11-24

### Changed

- The version gate now accepts a set of verified OpenCode versions (2.3.2 / 2.4.0 / 2.4.1); a verified version runs silently
- Versions newer than the verified ones and unverified versions inside the verified range now warn and run (versions such as 2.4.0 used to be refused)
- Only versions older than the oldest verified one are refused; the escape hatch remains the CLI's `--allow-version-drift`
- With file rollback enabled, the "restore semantics are unmeasured on this server" notice now also appears on the older verified versions
- The version shown in the re-presentation instruction is now `[q_undo v0.7.0]`

## [0.6.2] - 2026-11-24

### Changed

- The version shown in the re-presentation instruction is now `[q_undo v0.6.2]`
- README — the top warning is narrowed to four bullets, ordered from the general fact to the specific one
- README — removed statements that were repeated across the introduction, "Why" and the scenario text
- README — added a "Requirements" table that gathers the OpenCode version, the harness rule, Git, CLI resolution and Node.js/Python in one place (English and Japanese)
- README — the version gate is now described as "a version newer than the verified one" and "a version older than the verified one" (English and Japanese)
- README.ja — the whole file now uses polite form

## [0.6.1] - 2026-11-24

### Changed

- The version shown in the re-presentation instruction now tracks the tool's own version (`[q_undo v0.6.1]`)

## [0.6.0] - 2026-11-24

### Added

- Opt-in file rollback (default OFF) — when enabled, the files touched by the work after the question are returned to the boundary point (hand edits or other sessions' changes made after the question are lost)
- CLI `--files` flag and the `undo-files.on` enable marker (consulted by both the three surfaces and the CLI; precedence: CLI flag > marker > constant)
- When staging with file rollback enabled, a "nothing to restore" notice if the project is not a Git repository or the snapshot capture failed
- On cancel with file rollback enabled, a notice that file changes made while staged are not returned
- A warning that the meaning of file rollback may change upstream when it is enabled on an unverified server (#15391)

### Changed

- README — file rollback reworded from "not offered" to "opt-in (default OFF)", with how to enable it and the risk (English and Japanese)

## [0.5.3] - 2026-11-24

### Changed

- OpenCode 2.4.1 measured — the version gate's verified version moves to 2.4.1
- Upstream issue #8689 — confirmed still unimplemented (open as of 2026-11-24)
- README — the top warning is now a bullet list of conclusions, with a pointer to the dedicated-question-step requirement (English and Japanese)
- README — moved the "Requirement" section above "Install" (English and Japanese)
- README — merged duplicated statements across sections (file rollback, stage reversibility, message granularity, concurrent staging)
- README — the purpose/method framing now reads: re-answer the question by undoing the work done after it and having the same question output again
- README — expanded the rationale for why file rollback is not offered (Git-based shadow snapshots, preconditions, exclusions, and the three reasons)
- README — rewrote the provenance section: the author's personal harness based on feature-dev, the Qwen-family model running locally on Strata, and the author/AI double-check loop (English and Japanese)

## [0.5.2] - 2026-11-23

### Changed

- README — clarified why file rollback is not offered: file-snapshot rewind is verified upstream, but it also overwrites edits you or another session made after the question; to roll back files, use OpenCode's built-in `/undo` (requires Git)
- README (Japanese) — unified the writing style
- README (Japanese) — removed English wording that was not a necessary technical term
- README — moved the "Requirement" section to right after "Safety" in both the English and Japanese READMEs
- README — merged the duplicated file-rollback statements into one

## [0.5.1] - 2026-11-23

### Changed

- OpenCode 2.4.0 measured — the version gate's verified version moves to 2.4.0
- Upstream issue #8689 — confirmed still unimplemented (open as of 2026-11-23)
- README — the point of the tool is re-answering a wrongly answered question; re-presenting the question is only the means, and the tool never rethinks the question itself
- README — prominent warnings that the tool is destructive to a session, rewinds only the session timeline (never files) and comes with no support; stop the response as early as possible after noticing a wrong answer
- README — "question in a dedicated step" upgraded from recommendation to requirement, with a per-path loss table and paste-ready harness rule text
- README — the development tool and AI model are now described precisely
- LICENSE — the copyright line now names `yuru-komono`

### Fixed

- CLI session list — no longer crashes when a session title contains characters the console code page cannot encode

## [0.5.0] - 2026-11-23

### Changed

- Runtime version gate — OpenCode versions newer than the verified one warn and run; older versions are refused
- CLI `--allow-version-drift` — now the escape hatch for running on an older server (newer versions run by default)
- Upstream issue #8689 — confirmed still unimplemented (open as of 2026-11-23)

## [0.4.0] - 2026-11-23

### Added

- `/undo-answer` — stages a revert right after the latest answered question; the asking step and the answered question survive (history is not deleted)
- `/undo-answer-apply` — the server sends the stored re-prompt instruction, so the exact same question is re-presented
- `/undo-answer-cancel` — clears the staged revert and restores the timeline (valid only before a new send)
- The three commands work on all three surfaces: Desktop, Web UI and TUI
- CLI `python tools/smoke.py` — session list, stage, clear, inspect, print the instruction, reversible boundary measurement, and (only with explicit flags) delete-and-re-send

Initial public release.
