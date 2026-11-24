# Replace exam-day tabs with a connected stepper

Status: ready-for-agent

## Problem Statement

The student exam-day header currently presents preparation stages as rectangular, icon-based tabs with bottom borders. This looks like tab navigation even though students cannot select a stage. Students need a clear indication of their position in the exam-entry sequence, the stages already passed, and the stages still ahead.

## Solution

Replace the tab appearance with a horizontal stepper inspired by the supplied references: evenly spaced circular markers, thin connecting lines, checkmarks for previous stages, a prominent numbered marker for the current stage, and subdued numbered markers for future stages. Place each label below its marker, as in the first reference. Use LearnAble's theme colors and accessible contrast rather than copying the references' green palette or faint text.

Keep the existing five stages and their flow-controlled progression: Sign in, Confirm exam, Check-in, Check devices, and Exam entry.

## User Stories

1. As a student, I want to see all five preparation stages in order, so that I understand the path to exam entry.
2. As a student, I want numbered markers for the current and upcoming stages, so that I can locate my position in the sequence.
3. As a student, I want the current stage to have a prominent filled circle, so that I can identify it quickly.
4. As a student, I want the current stage's label to have stronger emphasis, so that I can associate progress with the page I am viewing.
5. As a student, I want earlier stages to display checkmarks, so that I can recognize the stages I have passed.
6. As a student, I want future stages to look quieter while remaining readable, so that I can distinguish upcoming tasks.
7. As a student, I want thin lines between consecutive markers, so that the header reads as one sequence.
8. As a student, I want completed portions of the connector to be emphasized, so that I can see how far I have progressed.
9. As a student, I want clear labels beneath the markers, so that I do not have to interpret feature icons.
10. As a student signing in, I want the first marker active and the remaining markers upcoming, so that the sequence has a clear beginning.
11. As a student at exam entry, I want the last marker active and the earlier markers checked, so that I know I have reached the final preparation stage.
12. As a student, I want the indicator to update when the exam-day flow changes stage, so that it stays consistent with the content.
13. As a student, I want the stepper to communicate progress without suggesting that I can skip required checks, so that I understand how to proceed.
14. As a screen-reader user, I want a named ordered sequence with the current step and earlier steps' done status exposed, so that I receive equivalent progress information.
15. As a keyboard user, I want passive progress markers excluded from the tab order, so that I can reach the actual page actions efficiently.
16. As a student using enlarged text, I want all labels and markers to remain legible without overlap or clipping, so that I can follow the process at my preferred scale.
17. As a student using a narrower window, I want the sequence to adapt while preserving its order, so that I can still understand progress.
18. As a student using dark mode, I want the stepper's markers, labels, and connectors to remain distinguishable, so that progress is readable in my selected theme.
19. As a student, I want identity, connection status, camera information, and the accessibility control to remain usable beside or below the stepper, so that I retain access to important exam-day information.

## Implementation Decisions

- Restyle the existing StepTabs module as the exam-day stepper. Retain its current-step input, exported stage type, and exported stage order; a rename or general-purpose stepper library is unnecessary for this change.
- Derive previous, current, and future states from the supplied current stage and the existing stage order. Add no independent progress state or persistence.
- Use one consistent design across all five stages, rather than offering three variants. The first reference supplies the marker-and-label layout; the other references reinforce connected progress and clear state emphasis.
- Replace the individual stage pictograms and small completion badges with circular step markers. Earlier markers contain a checkmark; current and future markers display their one-based position.
- Use a filled brand-colored circle and contrasting numeral for the current stage, with an emphasized label. Use outlined circles with checkmarks for earlier stages and neutral outlined circles with numerals for future stages. Keep non-current labels readable.
- Connect adjacent marker centers with thin lines behind or between the circles. Emphasize segments whose destination stage has been reached, including the segment ending at the current stage; later segments remain neutral. Do not draw a connector before the first or after the last marker.
- Remove the tab-shaped background blocks and bottom-border selection treatment. Use consistent circle sizes, spacing, and alignment, with labels below their respective markers.
- Reuse semantic theme tokens for light and dark mode. Do not copy low-contrast gray labels or introduce hard-coded reference colors. State must remain understandable through numbers, checkmarks, label emphasis, and accessibility semantics as well as color.
- Preserve the named navigation region, ordered list, exactly one aria-current="step", and localized done text for previous stages. Decorative connectors and visual marker contents must not create duplicate screen-reader announcements.
- Keep markers non-interactive: no buttons, links, tab roles, click handlers, keyboard navigation, pointer affordances, or new focus stops. Existing footer actions and the flow controller remain responsible for progression.
- Permit limited header layout adjustments in TestDayShell to allocate space for the stepper alongside identity and accessibility controls. At insufficient widths, stack header groups and allow labels to wrap; if needed, present the same ordered steps vertically with appropriately oriented connectors. Preserve DOM order and avoid horizontal page scrolling, clipped labels, or broken multi-row connectors.
- Preserve the shell's existing whole-page scrolling behavior at text scales of 150% and above. Check the largest supported scale as well as the default scale.
- Previous markers mean earlier stages in the current sequence, matching existing behavior; they do not introduce a new backend claim of successful completion. Exam entry remains the active final preparation stage until the flow leaves the shell.
- No API, schema, admission, attempt-outcome, or restriction-policy changes are needed. Existing architectural decisions about exam authority and restriction ownership remain unaffected.

## Testing Decisions

- The user confirmed extending the existing TestDayShell tests, supplemented by visual checks for layout and text scaling. Use this existing rendered-shell boundary as the single automated test seam.
- Extend the current step-status test with parameterized cases covering all five current stages. Verify the five labels in order, exactly one current step, earlier stages announced as done, and future stages not announced as done.
- Verify that the stepper exposes no links, buttons, or tab roles. Verify that rendering a different current-stage input updates the visible and accessible progression without retaining stale state.
- Preserve existing shell assertions for identity, camera warning, pre-sign-in behavior, primary actions, and keyboard shortcuts. Reuse the existing axe helper for the changed shell, covering at least the initial, middle, and final stages.
- Assert externally observable behavior and accessible semantics. Avoid tests for Tailwind class strings, private state derivation, SVG paths, or DOM structure beyond the semantic ordered sequence.
- Visual review must cover the first, middle, and final stages; light and dark themes; a typical desktop window and a narrow window; default text size, 150%, and the largest supported text scale. Verify marker/label alignment, connector endpoints and state, readable contrast, and absence of clipping or overlap with identity and accessibility controls.
- Use visual review to validate connector appearance and responsive layout; DOM tests alone cannot establish those properties. Do not introduce a snapshot system or a new browser-test framework for this styling change.
- Run the existing focused shell test suite and TypeScript check after implementation. Broaden validation only if the implementation changes shared behavior or reveals failures.

## Out of Scope

- Changing stage order, stage wording, eligibility rules, route guards, automatic progression, check-in, device checks, or exam admission.
- Clicking earlier stages to revisit them or clicking ahead to bypass requirements.
- Redesigning the preparation-page content, footer, identity information, or accessibility settings.
- Adding a numerical completion percentage, progress animations, alternate stepper styles, dependencies, or a shared design-system stepper API.
- Changes to the web application, backend, native restrictions, exam player, or submission flow.

## Further Notes

Design review: [Five-state stepper preview in learnable-ui](https://www.figma.com/design/0gueh15u1sjEBJfy4MVkeO/learnable-ui?node-id=25-204). The adjacent [check-in screen preview](https://www.figma.com/design/0gueh15u1sjEBJfy4MVkeO/learnable-ui?node-id=25-418) shows the proposed header in context. These are editable Figma previews awaiting the user's design review, not approved implementation evidence.

The three attached images are visual references. Their sample labels and unrelated product flows are not requirements for LearnAble. The chosen synthesis is a proposed design based on those references, not a claim that the user selected every visual detail individually.

This specification is published in the project's local Markdown issue tracker with the ready-for-agent status. It authorizes a bounded presentation change for a subsequent implementation task; application source is not changed by this spec-writing task.
