export const stages = ["not_started", "in_progress", "blocked"] as const;
export type Stage = (typeof stages)[number];
export type Target = { kind: "room" | "personal"; taskId: number };
export const targetKey = ({ kind, taskId }: Target) => `${kind}-${taskId}`;

// Legacy completions without a timestamp belong only in the all-time view.
export function completedInWindow(
  task: { status: string; completedAt?: Date | null },
  range: { start: Date; end: Date } | null
): boolean {
  if (task.status !== "completed") return false;
  if (!range) return true;
  const date = task.completedAt;
  return !!date && date >= range.start && date <= range.end;
}
