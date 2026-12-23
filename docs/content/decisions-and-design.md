---
title: "Design documents and technical Autopilot"
navTitle: Decisions and design
description: Learn when a change needs a design document, which decisions you can delegate to Autopilot and when the coding agent must ask for approval.
lastModified: "2026-12-20"
section: Deliver and maintain
order: 65
---

# Design documents and technical Autopilot

Cadre 4.3.0 adds conditional track design, implementation clarification, and
opt-in technical Autopilot. Start assesses the requested outcome, existing checkpoints, and risk before editing. Quick mode delivers a local change without a track or design. A simple Track puts its approach in the specification. A complex Track includes `design.md` in the same approval as the specification and plan.
See the [release notes](/release-notes#430---2026-12-03)
for installation and upgrade details.

## When Cadre asks

Implementation begins with the approved spec, plan, applicable design, and
repository evidence. Newly discovered uncertainty is handled according to the
kind of choice involved:

| Situation | Expected action |
|---|---|
| Routine detail supported by a local convention | Follow the convention without a new decision call. |
| Unknown fact, such as whether an adapter preserves errors | Inspect the implementation or run a focused check. |
| Unresolved material choice | Record the question and ask, unless that choice is explicitly delegated. |
| Approved requirements or design need to change | Use an approved revision before affected implementation. |

For example, an unspecified invitation expiry of one day versus seven days is a
product decision. Technical Autopilot must ask even if one option seems safer or
more familiar. Confidence is not authorization.

Workers report material uncertainty to the main agent before affected edits.
Main owns the question and its durable decision record. Pending decisions stop
affected tasks and their dependents; independent work can continue. Ordinary
follow-up questions remain separate handoff notes.

A resolution identifies the exact question and chosen option. Its digest binds
the current question and inspected evidence. Changed evidence or conflicting
answers require reassessment. The runtime enforces recorded decisions at
execution boundaries; it cannot detect every assumption an agent fails to report.

## When design.md is required

Track planning requires a separate design when work introduces or changes:

- architecture across components;
- public interfaces or contracts;
- persisted data or migrations;
- consequential reliability or security mechanisms.

A local helper following an established pattern can keep a short approach in
the spec. Track metadata records the assessment and rationale in either case.
When required, design covers approach, interfaces and data flow, failure
handling, alternatives, selected decisions, and verification implications.

Material planning questions must be resolved before one combined approval of
the spec, design, and plan. There is no mandatory extra design approval round.
Design becomes an approved baseline: implementation choices belong in the
execution journal, and changing that baseline requires revision.

## Acceptance criteria and verification approach

The three artifacts answer different questions:

| Artifact | Example |
|---|---|
| Spec acceptance criterion AC-003 | Retrying a payment request must not charge the customer twice. |
| Design verification approach | Exercise AC-003 with concurrent requests sharing a key and a crash between charging and recording the result. |
| Plan task T2.3 | Implement those tests and run the relevant commands before phase completion. |

Reference requirement, acceptance-criterion, and task IDs instead of repeating
their text. The design's verification approach describes evidence specific to
the chosen design, such as fault injection, migration checks, concurrency tests,
or performance measurements. If ordinary tests suffice, one sentence referencing
the relevant criteria is enough.

## Selecting technical Autopilot

Choose **Autopilot** explicitly when invoking implementation on an approved
track. It is a skill preset combining existing Autonomous execution with the
independent `technical-autopilot` decision policy. It does not delegate planning.

| Selection | Decision authority |
|---|---|
| Default implementation | `ask` |
| Autonomous or `auto` | `ask`, unless technical delegation was separately selected |
| Autopilot | Evidenced, in-scope internal technical choices within the approved stack, behavior, constraints, and design |

Autopilot still asks about unspecified product behavior, public contracts,
destructive data changes, security/privacy policy, new production dependencies
or services, spending, and scope changes. Insufficient factual evidence also
requires investigation or a question rather than an invented justification.

Autopilot never decides whether to promote or withdraw an
[experiment](/workflows#experiment-tracks); that is a human product decision.

Each consequential delegated selection records its option, rationale, evidence,
and delegated authority before dependent implementation. It is never labelled
human-approved. Verification, stalled-remediation limits, review, and final
human completion approval remain in force.

Delegation survives interruption and unchanged in-scope remediation. Changing
policy requires explicit authorization at a quiescent boundary; scope or design
revision requires reassessment. Revision approval does not itself answer an
unresolved decision.

## Adopting the v9 contract

Update the runtime and client integration, then use an approved [Refresh](/workflows#refresh)
to adopt the current template set while preserving custom project policy. The v11
workflow includes the design and decision policies introduced in v9. Do not change version labels manually.

New or substantively revised active tracks need a design assessment and any
required design. Refresh revisions enforce that same contract, including
design-aware dependency coverage. Context-only maintenance can preserve a
legacy active baseline. Completed and archived tracks retain their historical
artifacts; old journals do not acquire fabricated design or delegation records.
Missing decision policy means `ask`, and old free-text questions do not
automatically become blocking decisions.

For exact fields and events, see the
[decision API reference](/mcp-reference#decision-api-additions)
and [artifact reference](/configuration-reference#v9-design-and-decisions).

## Context and token cost

Aim for roughly 300–800 tokens for an ordinary design, as authoring guidance
rather than a truncation limit. Load the complete compact design initially.
Valid retained-context reuse suppresses its unchanged tool-response body; a
fresh worker or lost context needs it again.

Repeated sample measurements confirmed unchanged design-body suppression.
They measured structured payload bytes, not client input, cached-input, or
output tokens. Net token savings have not been established. Simple tracks need
no design file, and routine tasks need no extra decision calls.
