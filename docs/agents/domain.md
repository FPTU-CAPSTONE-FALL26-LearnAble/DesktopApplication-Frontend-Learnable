# Domain docs

This repository uses a single-context domain documentation layout.
Paths below are relative to the repository root.

## Before exploring

- Read `GLOSSARY.md` for the project's domain vocabulary.
- Read relevant architectural decisions under `docs/adr/`.

If these files do not exist, proceed silently. Domain modeling creates them
when terms or decisions are resolved; setup does not create placeholder documents.

## Layout

- `GLOSSARY.md`: repository-wide domain terms.
- `docs/adr/NNNN-<decision>.md`: architectural decisions.

## Vocabulary and decisions

Use glossary terms in issue titles, proposals, hypotheses and tests.
If a needed concept is missing, reconsider whether the term belongs to this
project or note the gap for domain modeling.

When a proposal conflicts with an existing ADR, cite that ADR and explain
why the decision should be reconsidered.
