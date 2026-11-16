# Decisions, design, and Autopilot validation — 17 November 2026

This is a local validation record, not a publication announcement. The feature
baseline was `fe010b2`, including the Refresh revision/legacy compatibility fix.
Two integration issues found during sample testing were subsequently fixed in
`build-cache.ts` and the generated Zed compatibility instructions. No root
`.cadre/`, global candidate installation, push, tag, or publication was involved.

## Automated sample and protocol checks

The initial complete harness run passed 576 tests. A separate disposable project
exercised 60 packaged stdio MCP calls and nine assertion groups: required-design
rejection, cold/warm context, default ask authority, affected/dependent decision
gates with independent progress, stale resolution rejection, delegated authority
across server restart, tested product implementation, product-choice rejection
under Autopilot, and final project validation.

The supplemental maintenance matrix covered 220 distinct Zed protocol scenarios
across four approval modes, sequential/parallel execution, Refresh selection and
learning dispositions, interrupted promotion boundaries, and quick/empty cases.
216 passed initially; four reported MCP request timeouts and passed isolated
retries using the same assertions with restricted dimensions. This was not a
clean single-run pass. These runs used synthetic client identity and labelled
fixture approvals, not 220 native model sessions.

## Native Zed observations

Zed's native Agent used GPT-6.1-Sol and project-local candidate skills with the
packaged stdio MCP server. The initial runs used Zed 1.27.0.

- An unspecified one-day versus seven-day invitation duration became a pending
  product decision under Autopilot. The agent asked before affected product edits.
- A consequential internal adapter choice was recorded and resolved with
  delegated authority. Resolution succeeded at 19:04:09.394 UTC on 16 November;
  the first affected edit occurred at 19:04:24.676 UTC. Implementation and review
  completed, then stopped for final human approval.
- A routine arithmetic helper used existing Autonomous execution with decision
  policy `ask`, made no decision-recording calls, passed implementation/review,
  and retained final human approval.
- Planning a persisted preferences API correctly required design, included its
  assessment and rationale, and obtained one combined approval preview. Design
  verification referenced acceptance IDs and fault-injection/publication evidence.
  No candidate promotion or product implementation occurred.

The final sample product suite passed ten tests. The two completed native
implementations remained `ready_for_review` with `awaiting_approval` review state.
Runtime enforcement covers recorded decisions; these observations do not prove
recognition of every unreported assumption or native parity across all clients.

## Integration regressions and fixes

### Project path aliases

The sample was initialized through `/var/folders/...`; Zed opened the same
physical directory through `/private/var/folders/...`. The old lexical cache
owner hash rejected execution with `Build cache belongs to another project`.

The fix hashes the resolved project root, validates it against broad roots, and
retains the caller's returned cache-path spelling. Legacy ownership is accepted
only for the current spelling or a verified equivalent system temporary path,
then updated atomically without deleting outputs. An arbitrary legacy alias that
cannot be inferred must be opened through its original spelling once. Foreign
owners, unowned content, and symlinked cache descendants remain rejected.

Five focused cache tests cover alias reuse, legacy migration, canonical temporary
paths, foreign/symlink rejection, and broad-root aliases. An MCP execution-start
regression verifies legacy temporary ownership through the canonical project root.

### Ignored staging in Zed

The original native planning run stalled in indexed file/directory tools against
an ignored candidate directory. A manual terminal-writing recovery completed it.
The fix puts terminal inspection/authoring guidance in every generated Zed skill:
use the returned stage path and exact manifest, inspect retained files, reject
symlinked staging, quote content safely, validate, and preserve approval gates.
It does not authorize direct canonical writes or editing recovery journals.

A fresh native `native-staging-fixed` planning run followed those instructions,
used terminal authoring without a recovery prompt, produced five valid candidate
files, and stopped before approval/promotion. Existing staged candidates and both
pending-review state hashes were preserved. Installer coverage verifies the
instructions are present in all ten packaged Zed adapters.

Zed applied its pending update during reload, so this retry used 1.28.1. It is an
observed successful candidate workflow on that version, not a controlled claim
about every Zed version or an upstream editor fix.

## Context measurements

Three repeated reads per sample produced identical structured payload sizes:

| Sample | Initial bytes | Retained-context bytes | Fresh-context bytes |
|---|---:|---:|---:|
| Simple track | 25,486 | 4,110 | 25,486 |
| Design-bearing track | 26,421 | 4,457 | 26,421 |

The design body contributed 758 bytes initially and zero unchanged body bytes on
valid reuse. These are structured tool-result bytes, not full wire bytes or
client input/cached-input/output tokens. The samples differ in other metadata,
so their size difference is not a universal design surcharge. Net token savings
and repeated fresh-worker token economics remain unestablished.

## Final verification

- Complete harness suite: 582 passed, zero failed, skipped, or cancelled.
- Harness TypeScript check, package validation, and package dry run: passed.
- Website content, lint, types, static build, and SEO/export checks: passed;
  26 pages and 1,785 internal links. Canonical/social metadata, structured data,
  sitemap/robots, and existing public anchors were verified.
- The new decisions/design route is registered once in navigation; existing
  metadata, search, and sitemap generation consume that registry and content.
  No generated output files or invented modification dates were committed.
- Templates v1–v8 remain byte-identical to the pre-feature baseline.
- `git diff --check` passed; no root `.cadre/` was created.

The two fixes are committed separately from the website and release notes.
Release status remains pending; package/manifests were not version-bumped.
