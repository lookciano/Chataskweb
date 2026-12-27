import { it, expect, vi } from "vitest";
import {
  conflict,
  empty,
  flush,
  projected,
  replace,
  type Card,
  type Store,
} from "../client/src/lib/travel";
const before: Card = {
  kind: "room",
  room: "Sala",
  roomId: 4,
  taskId: 8,
  mine: true,
  stage: "not_started",
  description: "Proposta",
};
const after: Card = { ...before, stage: "blocked" };
function fixture() {
  const s: Store = {
    ...empty(),
    cards: [before],
    queue: [{ before, after, body: "pendência" }],
  };
  const save = vi.fn(),
    update = vi.fn();
  const client = {
    tasks: {
      list: {
        query: async () => [
          {
            id: 8,
            chatRoomId: 4,
            assignedToId: 7,
            description: "Texto de outro usuário",
            status: "pending",
          },
        ],
      },
      updateStatus: { mutate: update },
    },
    workflow: { overview: { query: async () => [] }, save: { mutate: save } },
  } as any;
  return { s, save, client, update };
}
it("respeita alterações em outro campo", async () => {
  const { s, client, save } = fixture();
  await flush(client, 7, s, () => {});
  expect(save).toHaveBeenCalledTimes(1);
  expect(s.queue).toHaveLength(0);
  expect(s.cards[0].description).toBe("Texto de outro usuário");
});
it("bloqueia alteração concorrente no mesmo campo", () => {
  const { s } = fixture();
  expect(conflict(s.queue[0], { ...before, stage: "in_progress" })).toBe(true);
  expect(conflict(s.queue[0], after)).toBe(false);
});
it("não duplica comentários após queda durante o envio", async () => {
  const { s, client, save } = fixture();
  save.mockRejectedValueOnce(Error("offline"));
  await expect(flush(client, 7, s, () => {})).rejects.toThrow();
  const restart = structuredClone(s);
  await flush(client, 7, restart, () => {});
  expect(save).toHaveBeenCalledTimes(1);
  expect(restart.queue[0].problem).toBeTruthy();
});
it("mantém pendências mesmo após atualizar a lista", () => {
  const { s } = fixture();
  replace(s, []);
  expect(projected(s)).toEqual([after]);
});
it("conclui pela rota de status", async () => {
  const { s, client, update } = fixture();
  s.queue[0].after = { ...after, stage: "completed" };
  await flush(client, 7, s, () => {});
  expect(update).toHaveBeenCalledWith({ taskId: 8, status: "completed" });
});
it("não recria tarefa removida", async () => {
  const { s, client, save } = fixture();
  client.tasks.list.query = async () => [];
  await flush(client, 7, s, () => {});
  expect(save).not.toHaveBeenCalled();
  expect(s.queue[0].problem).toBeTruthy();
});
