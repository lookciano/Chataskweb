import { beforeEach, describe, expect, it, vi } from "vitest";
import { workflowRouter } from "./workflow";
import * as db from "./db";
import { taskComments, taskProgress } from "../drizzle/schema";
import { targetKey } from "../shared/workflow";
import type { TrpcContext } from "./_core/context";

vi.mock("./db", () => ({
  getDb: vi.fn(),
  getPersonalTaskById: vi.fn(),
  getTaskById: vi.fn(),
  isRoomMember: vi.fn(),
}));
const caller = workflowRouter.createCaller({ user: { id: 7 } } as TrpcContext);
const room = { kind: "room", taskId: 5 } as const;
const personal = { kind: "personal", taskId: 5 } as const;
const values = vi.fn(() => ({ onDuplicateKeyUpdate: vi.fn() }));
const insert = vi.fn(() => ({ values }));
const transaction = vi.fn(fn => fn({ insert }));
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(db.getDb).mockResolvedValue({ transaction });
  vi.mocked(db.getPersonalTaskById).mockResolvedValue({ userId: 7 });
  vi.mocked(db.getTaskById).mockResolvedValue({ chatRoomId: 42 });
  vi.mocked(db.isRoomMember).mockResolvedValue(true);
});
describe("Web task workflow", () => {
  it("separates overlapping personal and room IDs", () => {
    expect(targetKey(room)).not.toBe(targetKey(personal));
  });
  it("requires membership for reads and writes", async () => {
    vi.mocked(db.isRoomMember).mockResolvedValue(false);
    await expect(caller.comments(room)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(caller.overview({ roomId: 42 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      caller.save({ ...room, stage: "blocked" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.getDb).not.toHaveBeenCalled();
  });
  it("protects a different owner's comments", async () => {
    vi.mocked(db.getPersonalTaskById).mockResolvedValue({ userId: 8 });
    await expect(caller.comments(personal)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      caller.save({ ...personal, body: "texto" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.getDb).not.toHaveBeenCalled();
  });
  it("saves both changes in one transaction without writing to users or tasks", async () => {
    await caller.save({ ...room, stage: "in_progress", body: "  Iniciei  " });
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(insert.mock.calls).toEqual([[taskProgress], [taskComments]]);
    expect(values.mock.calls).toEqual([
      [{ ...room, stage: "in_progress" }],
      [{ ...room, authorId: 7, body: "Iniciei" }],
    ]);
  });
  it("does not reset progress when commenting", async () => {
    await caller.save({ ...personal, body: "Revisado" });
    expect(insert.mock.calls).toEqual([[taskComments]]);
  });
  it("rejects empty, oversized and completion updates", async () => {
    for (const input of [
      {},
      { body: "   " },
      { body: "a".repeat(2001) },
      { stage: "completed" as never },
    ]) {
      await expect(caller.save({ ...room, ...input })).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
    }
    expect(transaction).not.toHaveBeenCalled();
  });
});
