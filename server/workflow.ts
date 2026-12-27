import { inArray, and, desc, eq, getTableColumns, or } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { stages, type Target, type Stage } from "../shared/workflow";
import {
  taskStageHistory,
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
type Author = { displayName: string | null; name: string | null };
type Change = typeof taskStageHistory.$inferSelect & Author;
type Comment = typeof taskComments.$inferSelect & Author;
const author = { displayName: users.displayName, name: users.name };
function changes(
  db: Awaited<ReturnType<typeof database>>,
  filter: ReturnType<typeof and>
): Promise<Change[]> {
  return db
    .select({ ...getTableColumns(taskStageHistory), ...author })
    .from(taskStageHistory)
    .leftJoin(users, eq(users.id, taskStageHistory.authorId))
    .where(filter)
    .orderBy(desc(taskStageHistory.createdAt), desc(taskStageHistory.id));
}
const scope = z.object({
  viewerId: z.number().int().positive().optional(),
  roomId: z.number().int().positive().optional(),
});
async function checkScope(userId: number, input: z.infer<typeof scope>) {
  if (input.viewerId !== undefined && input.viewerId !== userId)
    throw new TRPCError({ code: "FORBIDDEN" });
  if (input.roomId && !(await isRoomMember(input.roomId, userId)))
    throw new TRPCError({ code: "FORBIDDEN" });
}
// Both overview and activity use the same authorized task IDs. A prior assignment
// alone never grants access after leaving a room.
function visibleTasks(
  db: Awaited<ReturnType<typeof database>>,
  userId: number,
  roomId?: number
) {
  const roomIds = db
    .select({ id: tasks.id })
    .from(tasks)
    .where(
      and(
        eq(tasks.status, "pending"),
        roomId
          ? eq(tasks.chatRoomId, roomId)
          : and(
              eq(tasks.assignedToId, userId),
              or(
                inArray(
                  tasks.chatRoomId,
                  db
                    .select({ id: roomMembers.chatRoomId })
                    .from(roomMembers)
                    .where(
                      and(
                        eq(roomMembers.userId, userId),
                        eq(roomMembers.status, "approved")
                      )
                    )
                ),
                inArray(
                  tasks.chatRoomId,
                  db
                    .select({ id: chatRoomParticipants.chatRoomId })
                    .from(chatRoomParticipants)
                    .where(eq(chatRoomParticipants.userId, userId))
                )
              )
            )
      )
    );
  const personalIds = db
    .select({ id: personalTasks.id })
    .from(personalTasks)
    .where(
      and(eq(personalTasks.userId, userId), eq(personalTasks.status, "pending"))
    );
  return (
    table: typeof taskProgress | typeof taskComments | typeof taskStageHistory
  ) =>
    or(
      and(eq(table.kind, "room"), inArray(table.taskId, roomIds)),
      roomId
        ? undefined
        : and(eq(table.kind, "personal"), inArray(table.taskId, personalIds))
    );
}
export const workflowRouter = router({
  overview: protectedProcedure
    .input(scope)
    .query(async ({ ctx, input }): Promise<Progress[]> => {
      await checkScope(ctx.user.id, input);
      const db = await database();
      return db
        .select(fields)
        .from(taskProgress)
        .where(visibleTasks(db, ctx.user.id, input.roomId)(taskProgress));
    }),
  activity: protectedProcedure
    .input(scope)
    .query(
      async ({
        ctx,
        input,
      }): Promise<{ comments: Comment[]; history: Change[] }> => {
        await checkScope(ctx.user.id, input);
        const db = await database();
        const visible = visibleTasks(db, ctx.user.id, input.roomId);
        const [comments, history] = await Promise.all([
          db
            .select({ ...getTableColumns(taskComments), ...author })
            .from(taskComments)
            .leftJoin(users, eq(users.id, taskComments.authorId))
            .where(visible(taskComments))
            .orderBy(desc(taskComments.id)),
          changes(db, visible(taskStageHistory)),
        ]);
        return { comments, history };
      }
    ),
  history: protectedProcedure.input(target).query(async ({ ctx, input }) => {
    await authorize(ctx.user.id, input);
    return changes(
      await database(),
      and(
        eq(taskStageHistory.kind, input.kind),
        eq(taskStageHistory.taskId, input.taskId)
      )
    );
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
        if (stage) {
          // Lock the parent even on the first move, when progress has no row yet.
          const parent = kind === "room" ? tasks : personalTasks;
          const [task] = await tx
            .select({ status: parent.status })
            .from(parent)
            .where(eq(parent.id, taskId))
            .for("update");
          if (task?.status !== "pending")
            throw new TRPCError({
              code: "CONFLICT",
              message: "A tarefa não está mais aberta.",
            });
          const [current] = await tx
            .select({ stage: taskProgress.stage })
            .from(taskProgress)
            .where(
              and(eq(taskProgress.kind, kind), eq(taskProgress.taskId, taskId))
            )
            .for("update");
          const fromStage: Stage = current?.stage ?? "not_started";
          if (stage !== fromStage) {
            await tx
              .insert(taskProgress)
              .values({ kind, taskId, stage })
              .onDuplicateKeyUpdate({ set: { stage } });
            await tx
              .insert(taskStageHistory)
              .values({
                kind,
                taskId,
                authorId: ctx.user.id,
                fromStage,
                toStage: stage,
              });
          }
        }
        if (body)
          await tx
            .insert(taskComments)
            .values({ kind, taskId, body, authorId: ctx.user.id });
      });
    }),
});
