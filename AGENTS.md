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

### Previewing UI

Most renderer screens can be checked in a plain browser (with `VITE_BROWSER_DEMO=true` so sign-in keeps the token in memory) alongside the Node mock API (`npm run mock:backend`, http://127.0.0.1:4000/api/v1):

- The router is a hash router: open `http://localhost:5173/#/desktop-demos/<name>` (`home`, `device-check`, `assessment-player`, `test-day-shell`, `coding-workspace`, `plantuml-workspace`, `submission-receipt`, `audio-cues`, `question-audio`, `presence`). A path without `#/` falls back to the welcome screen.
- The browser has no `window.learnable` bridge, so lockdown, preflight, admission, recording, screen-reader detection, exam audio clips, PlantUML preview, and secure token storage are absent there. Verify anything that touches them in Electron (`npm run dev`). Real exam entry also requires a preflight review first (Main's lockdown coordinator), which only Electron can do.

### Shared UI

`src/renderer/shared/` is synced from `Web-Frontend-LearnAble` (see `UI_SYNC.md`). Edit shared UI in web first, then run `npm run sync:ui -- <path-to-Web-Frontend-LearnAble>` here and commit `src/renderer/shared/` with `.ui-sync.json` in one commit. A UI change shown in both apps is therefore two PRs: web first, then the desktop sync.

Primitive usage: wrap `SelectItem`s in a `SelectGroup`; use `Switch` for on/off settings and the shared `Select` rather than a native `<select>`; don't override a primitive's size.

### Branches and worktrees

Check `git branch --show-current` before editing, especially when using multiple git worktrees on different branches, and edit only the checkout the task names.
