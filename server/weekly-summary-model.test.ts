import { expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import { handleWeeklySummarySchedule } from "./scheduled-weekly-summary";
import * as db from "./db";

vi.mock("./_core/env", async importOriginal => {
  const { ENV } = await importOriginal<typeof import("./_core/env")>();
  return {
    ENV: {
      ...ENV,
      openrouterModel: "deepseek/deepseek-v4.1-flash-1214",
      openrouterApiKey: "test",
    },
  };
});
vi.mock("./_core/sdk", () => ({
  sdk: { authenticateRequest: async () => ({ id: 1, isCron: true }) },
}));
vi.mock("./db", () => {
  const room = { id: 7, name: "Teste" };
  return {
    isRoomMember: async () => true,
    getChatRooms: async () => [room],
    getChatRoomById: async () => room,
    getTasksForSummary: async () => [
      {
        id: 1,
        taskNumber: 1,
        description: "Revisar documento",
        status: "completed",
        assignedToName: "Ana",
        createdAt: new Date(),
        completedAt: new Date(),
      },
    ],
    createMessage: vi.fn(),
  };
});

it("uses the configured OpenRouter model for manual and scheduled weekly summaries", async () => {
  const request = vi.fn(async (_url: string, _options: RequestInit) =>
    Response.json({ choices: [{ message: { content: "Resumo de teste" } }] })
  );
  vi.stubGlobal("fetch", request);
  try {
    const caller = appRouter.createCaller({ user: { id: 1 } } as Parameters<
      typeof appRouter.createCaller
    >[0]);
    const result = await caller.summary.generate({ chatRoomId: 7 });
    expect(result.summary).toBe("Resumo de teste");

    await handleWeeklySummarySchedule({} as never, { json: vi.fn() } as never);
    expect(db.createMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        chatRoomId: 7,
        content: expect.stringContaining("Resumo de teste"),
      })
    );
    expect(request).toHaveBeenCalledTimes(2);
    for (const [, options] of request.mock.calls) {
      expect(JSON.parse(String(options.body)).model).toBe(
        "deepseek/deepseek-v4.1-flash-1214"
      );
    }
  } finally {
    vi.unstubAllGlobals();
  }
});
