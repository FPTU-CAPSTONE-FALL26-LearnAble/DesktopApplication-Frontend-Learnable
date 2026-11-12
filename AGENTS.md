## Agent skills

### Issue tracker

Issues and specs use local Markdown under `.scratch/<feature>/`. Before reading or writing tickets, read `docs/agents/issue-tracker.md`.

### Triage labels

Triage uses the five default roles in local ticket status fields. Before triaging, read `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout: root `GLOSSARY.md` and `docs/adr/`. Before exploring domain concepts or decisions, read `docs/agents/domain.md`.

### Checks

Run `npm run check` (typecheck, source boundaries, full tests) before finishing. A pre-commit hook and CI run the same guardrails.
