import { and, desc, eq, isNotNull, or } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { stages, type Target, type Stage } from "../shared/workflow";
import {
  taskComments,
  taskProgress,
  chatRoomParticipants,
  roomMembers,
  personalTasks,
  tasks,
  users,
} from "../drizzle/schema";
import { getDb, getPersonalTaskById, getTaskById, isRoomMember } from "./db";
import { protectedProcedure, router } from "./_core/trpc";

const target = z.object({
  kind: z.enum(["room", "personal"]),
  taskId: z.number().int().positive(),
});
async function authorize(userId: number, input: Target) {
  const allowed =
    input.kind === "personal"
      ? (await getPersonalTaskById(input.taskId))?.userId === userId
      : await roomAccess(userId, input.taskId);
  if (!allowed)
    throw new TRPCError({ code: "FORBIDDEN", message: "Tarefa indisponível." });
}
async function roomAccess(userId: number, id: number) {
  const task = await getTaskById(id);
  return !!task && isRoomMember(task.chatRoomId, userId);
}
async function database() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
  return db;
}
type Progress = Target & { stage: Stage };
const fields = {
  kind: taskProgress.kind,
  taskId: taskProgress.taskId,
  stage: taskProgress.stage,
};
export const workflowRouter = router({
  overview: protectedProcedure
    .input(
      z.object({
        viewerId: z.number().int().positive().optional(),
        roomId: z.number().int().positive().optional(),
      })
    )
    .query(async ({ ctx, input }): Promise<Progress[]> => {
      const userId = ctx.user.id;
      // Scope the browser cache to the current identity. Only the session grants access.
      if (input.viewerId !== undefined && input.viewerId !== userId)
        throw new TRPCError({ code: "FORBIDDEN" });
      if (input.roomId && !(await isRoomMember(input.roomId, userId)))
        throw new TRPCError({ code: "FORBIDDEN" });
      const db = await database();
      if (input.roomId) {
        return db
          .select(fields)
          .from(taskProgress)
          .innerJoin(tasks, eq(tasks.id, taskProgress.taskId))
          .where(
            and(
              eq(taskProgress.kind, "room"),
              eq(tasks.chatRoomId, input.roomId)
            )
          );
      }
      // An assignment alone does not grant access after leaving a room.
      const assigned = await db
        .selectDistinct(fields)
        .from(taskProgress)
        .innerJoin(tasks, eq(tasks.id, taskProgress.taskId))
        .leftJoin(
          roomMembers,
          and(
            eq(roomMembers.chatRoomId, tasks.chatRoomId),
            eq(roomMembers.userId, userId),
            eq(roomMembers.status, "approved")
          )
        )
        .leftJoin(
          chatRoomParticipants,
          and(
            eq(chatRoomParticipants.chatRoomId, tasks.chatRoomId),
            eq(chatRoomParticipants.userId, userId)
          )
        )
        .where(
          and(
            eq(taskProgress.kind, "room"),
            eq(tasks.assignedToId, userId),
            or(isNotNull(roomMembers.id), isNotNull(chatRoomParticipants.id))
          )
        );
      const own = await db
        .select(fields)
        .from(taskProgress)
        .innerJoin(personalTasks, eq(personalTasks.id, taskProgress.taskId))
        .where(
          and(
            eq(taskProgress.kind, "personal"),
            eq(personalTasks.userId, userId)
          )
        );
      return [...assigned, ...own];
    }),
  comments: protectedProcedure.input(target).query(
    async ({
      ctx,
      input,
    }): Promise<
      {
        id: number;
        body: string;
        createdAt: Date;
        displayName: string | null;
        name: string | null;
      }[]
    > => {
      await authorize(ctx.user.id, input);
      const db = await database();
      return db
        .select({
          id: taskComments.id,
          body: taskComments.body,
          createdAt: taskComments.createdAt,
          displayName: users.displayName,
          name: users.name,
        })
        .from(taskComments)
        .leftJoin(users, eq(users.id, taskComments.authorId))
        .where(
          and(
            eq(taskComments.kind, input.kind),
            eq(taskComments.taskId, input.taskId)
          )
        )
        .orderBy(desc(taskComments.id));
    }
  ),
  save: protectedProcedure
    .input(
      target
        .extend({
          stage: z.enum(stages).optional(),
          body: z.string().trim().min(1).max(2000).optional(),
        })
        .refine(v => v.stage || v.body)
    )
    .mutation(async ({ ctx, input }) => {
      await authorize(ctx.user.id, input);
      const db = await database();
      const { kind, taskId, stage, body } = input;
      await db.transaction(async (tx: typeof db) => {
        if (stage)
          await tx
            .insert(taskProgress)
            .values({ kind, taskId, stage })
            .onDuplicateKeyUpdate({ set: { stage } });
        if (body)
          await tx
            .insert(taskComments)
            .values({ kind, taskId, body, authorId: ctx.user.id });
      });
    }),
});
