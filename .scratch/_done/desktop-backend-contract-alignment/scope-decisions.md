# Contract-alignment scope decisions

Status: scope confirmed
Confirmed: 2026-11-06

This records the completed scope interview, not implementation progress. The user confirmed Q2, Q3 and Q5 individually and approved Q1, Q4, Q6 and Q7 with "yes to all". No application implementation was started.

## Q1 — Completion is verified test-host compatibility

The tickets can finish when desktop HTTP contracts and the agreed recovery behavior are verified against backend test-host responses, with the specified UI/controller and persistence checks. A working protected production exam flow is not required for this milestone. Production signing, deployment, normal unlock authority and production readiness remain separate work. The contract milestone cannot bypass protected admission.

## Q2 — Backend changes are test-only

The user answered "tests only, no changes allowed" to the proposed allowance of tests and response additions.

Only backend test code and test fixtures may change. Production code, DTOs/projections, routes, business rules, authorization, persistence/schema/migrations, project/dependency files, and application/build/deployment configuration remain unchanged. A missing capability or production defect is a blocker to report, not authority to fix it. Earlier permission for additive response extensions is withdrawn.

## Q3 — One active desktop in the first stage

The user specified "one active desktop is the first stage, multiple devices later".

Taking and recovering an attempt on one active desktop is the supported first-stage use. Multiple-device workflows, device handover and concurrent-edit merging are deferred.

## Q4 — Unverifiable legacy records are preserved without replay

Migrate only records with verified account, attempt and question identity matches and safely reconciled operation outcomes. Retain unverifiable records and explain the recovery problem. Do not replay them under guessed identities. Manual remapping, export tools, guessed conversion and recovery dashboards are outside scope.

## Q5 — Missing exam details display Unknown

The user specified "show these details as *Unknown*".

Keep the existing detail labels and display the exact text Unknown when existing authorized server data does not supply a value. Replace it when the real value becomes available. Do not infer duration from shift length or add backend fields. Unknown is a display label, not an outgoing value or a replacement for a required numeric value in an HTTP contract.

## Q6 — Unsupported-paper detection can follow attempt creation

The existing student contract exposes question types only after an attempt exists. The user accepts that detecting an unsupported paper may leave an active attempt with a running deadline. Block editing and explain the unsupported paper; preserve its identity and deadline. Do not cancel the attempt, reset its deadline, create a replacement attempt, or add a capability-preview endpoint.

## Q7 — Single-desktop support is not exclusive-device enforcement

The first stage makes no guarantee that the backend rejects another desktop accessing the same attempt. No server-enforced device lock, device lease or handover protocol is included. Hard enforcement would require separately approved work and cannot be added under the backend test-only restriction.

## Documentation outcome

The spec, ten tickets and index contain these limits. The desktop glossary defines active desktop. No new ADR was needed: existing authority/recovery ADRs remain in force, and these delivery-scope decisions are recorded here and in the spec.

There are no unanswered scope questions from this interview. Implementation details remain subject to the existing contracts and stop conditions; they do not authorize scope expansion.

