import type { ExecutionJournal, ExecutionNode } from "./execution.js";

/** Preserve plan order when multiple members are runnable. */
function orderedTasks(members: ExecutionNode[]): string[] {
  const pending = new Set(members.map((member) => member.id)), ordered: string[] = [];
  while (pending.size) {
    const next = members.find((member) => pending.has(member.id) && member.dependencies.every((id) => !pending.has(id)));
    if (!next) throw new Error("Commit group contains a dependency cycle");
    ordered.push(next.id);
    pending.delete(next.id);
  }
  return ordered;
}

export function groupTaskOrder(journal: ExecutionJournal, node: ExecutionNode): string[] {
  return orderedTasks(Object.values(journal.nodes).filter((candidate) => candidate.kind === "task"
    && candidate.phaseId === node.phaseId && candidate.commitGroup === node.commitGroup));
}

/** Compute each group's order and external dependencies once per scheduler view. */
export function readyGroupLeaders(journal: ExecutionJournal, nodes: ExecutionNode[], completed: Set<string>, blocked: Set<string>) {
  const groups = new Map<string, ExecutionNode[]>();
  for (const node of nodes) {
    if (!node.commitGroup || node.kind !== "task" || journal.nodes[node.phaseId]?.status !== "running") continue;
    const key = JSON.stringify([node.phaseId, node.commitGroup]);
    const members = groups.get(key) ?? [];
    members.push(node);
    groups.set(key, members);
  }
  const leaders = new Map<string, string[]>();
  for (const members of groups.values()) {
    if (!members.some((member) => member.status === "pending" && !blocked.has(member.id))) continue;
    const tasks = orderedTasks(members), ids = new Set(tasks);
    if (members.every((member) => member.dependencies.every((id) => ids.has(id) || completed.has(id)))) {
      leaders.set(tasks[0]!, tasks);
    }
  }
  return leaders;
}
