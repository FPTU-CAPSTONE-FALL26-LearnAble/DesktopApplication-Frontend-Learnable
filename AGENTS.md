## Agent skills

### Issue tracker

Issues and specs use local Markdown under `.scratch/<feature>/`. Before reading or writing tickets, read `docs/agents/issue-tracker.md`.

### Triage labels

Triage uses the five default roles in local ticket status fields. Before triaging, read `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout: root `GLOSSARY.md` and `docs/adr/`. Before exploring domain concepts or decisions, read `docs/agents/domain.md`.

### Copy

User-facing text never goes inline. Renderer code imports it from `@/strings`, which merges the synced web catalog (`src/renderer/shared/strings/en.ts`, never edit it here) with the desktop catalog (`src/shared/strings/desktop.ts`). New desktop copy goes into `desktop.ts`. Files headed `SYNCED FROM learnable-web` keep importing `@/shared/strings/en`; change their copy in learnable-web.

### Checks

Run `npm run check` (typecheck, source boundaries, full tests) before finishing. A pre-commit hook and CI run the same guardrails.
