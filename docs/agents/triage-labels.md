# Triage labels

Use these exact strings in the `Status:` field of local implementation issues.

| Canonical role | Local status | Meaning |
| --- | --- | --- |
| `needs-triage` | `needs-triage` | Maintainer needs to evaluate the issue |
| `needs-info` | `needs-info` | Waiting for more information |
| `ready-for-agent` | `ready-for-agent` | Fully specified and ready for an agent |
| `ready-for-human` | `ready-for-human` | Requires human implementation |
| `wontfix` | `wontfix` | Will not be actioned |
| — | `done` | Implemented; the feature folder moves to `.scratch/_done/` |

When a skill names a triage role, use the corresponding local status above.
Wayfinding lifecycle states are documented separately in `issue-tracker.md`.
