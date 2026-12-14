# Issue tracker: Local Markdown

Issues and specs for this repo live as Markdown files in `.scratch/`.
Paths below are relative to the repository root.

## Conventions

- One feature per directory: `.scratch/<feature-slug>/`.
- The spec is `.scratch/<feature-slug>/spec.md`.
- Implementation issues are one file per ticket at `.scratch/<feature-slug>/issues/<NN>-<slug>.md`, numbered from `01`.
- Triage state is a `Status:` line near the top of each issue. Use the role strings in `docs/agents/triage-labels.md`.
- Append conversation history under a `## Comments` heading.
- When a feature ships, set its spec and issues to `Status: done` and move its folder to `.scratch/_done/<feature-slug>/`. Keep `_done` for reference; do not reopen tickets there.
- Build and test logs under `.scratch` are gitignored. Do not rely on them as evidence.

## When a skill says "publish to the issue tracker"

Create the spec or individual ticket file using the paths above. Create its directory if needed.

## When a skill says "fetch the relevant ticket"

Read the referenced file. Resolve a bare ticket number within the specified feature; if it is ambiguous, ask which feature.

## Wayfinding operations

Used by `/wayfinder`. A map has one child file per ticket.

- Map: `.scratch/<effort>/map.md`, containing Notes, Decisions-so-far and Fog.
- Child ticket: `.scratch/<effort>/issues/NN-<slug>.md`, numbered from `01`, with the question in the body.
- Type: a `Type:` line records `research`, `prototype`, `grilling` or `task`.
- Lifecycle: wayfinding tickets use `Status: claimed` or `Status: resolved`; these are separate from the triage role vocabulary.
- Blocking: a `Blocked by: NN, NN` line near the top names blockers in the same effort. A ticket is unblocked when every listed ticket is resolved.
- Frontier: scan the effort's issues for open, unblocked and unclaimed tickets; first by number wins.
- Claim: save `Status: claimed` before starting work.
- Resolve: append the result under `## Answer`, set `Status: resolved`, then append a brief result and ticket link to the map's Decisions-so-far.
