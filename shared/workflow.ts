export const stages = ["not_started", "in_progress", "blocked"] as const;
export type Stage = (typeof stages)[number];
export type Target = { kind: "room" | "personal"; taskId: number };
export const targetKey = ({ kind, taskId }: Target) => `${kind}-${taskId}`;
