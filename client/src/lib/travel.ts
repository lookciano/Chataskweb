import { createTRPCClient, httpBatchLink, TRPCClientError } from "@trpc/client";
import superjson from "superjson";
import type { AppRouter } from "../../../server/routers";
import { targetKey, type Stage, type Target } from "@shared/workflow";
import { getAuthSessionToken } from "@/_core/authSession";

export type Card = Target & {
  roomId?: number;
  room: string;
  description: string;
  stage: Stage | "completed";
  mine: boolean;
};
export type Edit = {
  before: Card;
  after: Card;
  body: string;
  sending?: boolean;
  problem?: string;
  remote?: Card;
};
export type Store = { cards: Card[]; queue: Edit[]; at: number };
export const empty = (): Store => ({ cards: [], queue: [], at: 0 });
export const activeKey = "chatask.travel.active";
const key = (id: number) => "chatask.travel.v1." + id;
export function read(id: number): Store {
  const raw = localStorage.getItem(key(id));
  return raw ? JSON.parse(raw) : empty();
}
export function write(id: number, s: Store) {
  localStorage.setItem(key(id), JSON.stringify(s));
}
export function projected(s: Store) {
  const cards = new Map(s.cards.map(c => [targetKey(c), c]));
  for (const q of s.queue) cards.set(targetKey(q.after), q.after);
  return Array.from(cards.values());
}
export function conflict({ before: b, after: a }: Edit, r: Card) {
  return (
    (b.description !== a.description &&
      r.description !== b.description &&
      r.description !== a.description) ||
    (b.stage !== a.stage && r.stage !== b.stage && r.stage !== a.stage) ||
    (b.stage !== "completed" &&
      r.stage === "completed" &&
      a.stage !== "completed" &&
      b.description !== a.description)
  );
}
export function api(token: string, url: string) {
  return createTRPCClient<AppRouter>({
    links: [
      httpBatchLink({
        url,
        transformer: superjson,
        headers: { authorization: "Bearer " + token },
        fetch(input, init) {
          if (getAuthSessionToken() !== token) throw Error("session");
          return fetch(input, {
            ...init,
            credentials: "omit",
            signal: AbortSignal.timeout?.(18000),
          });
        },
      }),
    ],
  });
}
type API = ReturnType<typeof api>;
export async function download(
  client: API,
  viewerId: number,
  roomId?: number,
  roomName?: string
) {
  const [list, personal, progress] = await Promise.all([
    roomId
      ? client.tasks.list.query({ chatRoomId: roomId })
      : client.tasks.myTasks.query({}),
    roomId ? [] : client.personalTasks.list.query({}),
    client.workflow.overview.query({ viewerId, roomId }),
  ]);
  const stages = new Map(progress.map(p => [targetKey(p), p.stage]));
  const cards: Card[] = [];
  for (const t of [...list, ...personal]) {
    if (t.status !== "pending" && t.status !== "completed") continue;
    const room = "chatRoomId" in t;
    const target: Target = { kind: room ? "room" : "personal", taskId: t.id };
    cards.push({
      ...target,
      roomId: room ? t.chatRoomId : undefined,
      room: room
        ? roomName ||
          ("roomName" in t && String(t.roomName || "")) ||
          "Sala " + t.chatRoomId
        : "Pessoal",
      mine: !room || t.assignedToId === viewerId,
      description: t.description,
      stage:
        t.status === "completed"
          ? "completed"
          : (stages.get(targetKey(target)) ?? "not_started"),
    });
  }
  return cards;
}
export function replace(s: Store, cards: Card[], roomId?: number) {
  const keys = new Set(cards.map(targetKey));
  s.cards = [
    ...cards,
    ...s.cards.filter(
      c => !keys.has(targetKey(c)) && (roomId ? c.roomId !== roomId : !c.mine)
    ),
  ];
  if (!roomId) s.at = Date.now();
}
export function denied(e: unknown) {
  return (
    e instanceof TRPCClientError &&
    ["FORBIDDEN", "UNAUTHORIZED", "NOT_FOUND", "BAD_REQUEST"].includes(
      e.data?.code
    )
  );
}
// Persist the intent before each non-idempotent call. A lost acknowledgement
// must never automatically create a second task or post a second comment.
export async function flush(
  client: API,
  id: number,
  s: Store,
  persist: () => void
) {
  const blocked = new Set<string>();
  for (const q of [...s.queue]) {
    const a = q.after,
      b = q.before,
      k = targetKey(a);
    if (blocked.has(k)) continue;
    if (q.sending)
      q.problem = "Envio sem confirmação. Confira no app antes de reenviar.";
    if (q.problem) {
      blocked.add(k);
      continue;
    }
    try {
      const rows = await download(client, id, a.roomId, a.room);
      const r = rows.find(c => targetKey(c) === k);
      const personal = a.kind === "personal";
      if (a.taskId < 0) {
        q.sending = true;
        persist();
        const created = await client.personalTasks.create.mutate({
          description: a.description,
          priority: "medium",
        });
        if (!created?.id) throw Error("no id");
        const old = a.taskId;
        for (const edit of s.queue) {
          for (const t of [edit.before, edit.after])
            if (t.taskId === old) t.taskId = created.id;
        }
        s.cards.unshift({ ...a });
      } else {
        if (!r || conflict(q, r)) {
          q.problem = r
            ? "Outra pessoa alterou esta tarefa."
            : "Tarefa indisponível ou removida.";
          q.remote = r;
          blocked.add(k);
          persist();
          continue;
        }
        const { kind, taskId } = a;
        if (
          b.description !== a.description &&
          r.description !== a.description
        ) {
          if (personal)
            await client.personalTasks.update.mutate({
              id: taskId,
              description: a.description,
            });
          else
            await client.tasks.updateDescription.mutate({
              taskId,
              description: a.description,
            });
          r.description = a.description;
        }
        const change = b.stage !== a.stage && r.stage !== a.stage;
        const stage = change && a.stage !== "completed" ? a.stage : undefined;
        if (stage || q.body) {
          if (q.body) {
            q.sending = true;
            persist();
          }
          await client.workflow.save.mutate({
            kind,
            taskId,
            stage,
            body: q.body || undefined,
          });
          q.body = "";
          q.sending = false;
          persist();
        }
        if (change && a.stage === "completed") {
          if (personal)
            await client.personalTasks.updateStatus.mutate({
              id: taskId,
              status: "completed",
            });
          else
            await client.tasks.updateStatus.mutate({
              taskId,
              status: "completed",
            });
        }
        if (change) r.stage = a.stage;
        s.cards = [r, ...s.cards.filter(c => targetKey(c) !== k)];
      }
      s.queue.splice(s.queue.indexOf(q), 1);
      persist();
    } catch (e) {
      if (!denied(e)) throw e;
      q.problem = "Verifique a permissão e o conteúdo da tarefa.";
      blocked.add(k);
      persist();
    }
  }
}
