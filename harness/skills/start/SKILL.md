---
name: start
description: Start a Cadre change or continue existing work. Inspect scope and checkpoints, then deliver a bounded Quick change or prepare a Track specification and plan.
---

# Cadre Start

Read `.cadre/workflow.md` and repository instructions. Use Cadre's `project_status` with `view: "project"` and its embedded validation. If setup is missing, follow Create with the user. Stop on invalid state. Inspect relevant code, callers, tests, active and staged work, and pending operations. Follow status pagination when needed to establish ownership. Route before product edits, `begin_quick`, or preparing a track candidate.

1. **Existing work takes precedence.** Match the request to actual intent, paths, track scope, and checkpoint. Resume an interrupted Quick at its recorded step. For an approved pending operation, reconcile an existing commit or resume with its original approval. Resume a matching staged or drafting track through Track. Follow Implement for approved delivery, Review for work awaiting review, and Revise for changed approved scope or a successor. Resolve conflicting ownership before starting new work. Never recreate a checkpoint, repeat an approval, or silently adopt earlier edits.
2. **Honor explicit Track selection**, even for a small fix. Use Track for a migration, coordinated delivery, or work needing a specification and plan. Follow the installed Cadre Track skill in this conversation through its planning approval. On the v9 contract assess conditional `design.md` and include it in the same proposal when required.
3. **Use Quick** for one bounded outcome that can be verified locally, such as fixing and checking a broken README link. Read and follow `references/bounded-work.md` from the installed Quick skill directory (named `cadre-quick` in Zed). This is the shared procedure for both new and interrupted Quick work. Enter it directly, without invoking the compatibility command or showing its deprecation notice.
4. **Clarify only a material unknown.** If inspection leaves a choice that changes the route, scope, or acceptance, ask a focused question and wait before writing anything. Use the project's clarification policy. Reuse the answer when continuing.

Carry the original request and inspected evidence into the selected procedure in the same conversation. Routing needs no separate approval or second command.
