import { expect, it, vi } from "vitest";
import { lastClose, selectText, waRouter } from "./wa-pilot";
const groupId = "1234@g.us";
const link = {
  startSec: 200,
  token: "abc",
  account: "owner",
  room: 1,
  groupId,
  groupName: "Teste",
};
const msg = {
  from: groupId,
  id: "1",
  timestamp: 200,
  body: "Revisar proposta",
};
it("fecha 19h em São Paulo e aguarda 5 minutos", () => {
  const cutoff = Date.parse("2027-01-01T19:00:00-03:00") / 1000;
  expect(lastClose(cutoff + 299)).toBe(cutoff - 86400);
  expect(lastClose(cutoff + 300)).toBe(cutoff);
});
it("mantém apenas grupo vinculado e janela semiaberta", () => {
  const rows = [
    msg,
    { ...msg, id: "2", from: "1@c.us" },
    { ...msg, id: "3", from: "5678@g.us" },
    { ...msg, id: "4", timestamp: 199 },
    { ...msg, id: "5", timestamp: 300 },
  ];
  expect(selectText(rows, link, 300)).toHaveLength(1);
});
it("inclui mensagens próprias e elimina repetições", () => {
  const own = { ...msg, fromMe: true, from: "x@c.us", to: groupId };
  expect(selectText([own, own], link, 300).map(m => m.author)).toEqual([
    "Administrador",
  ]);
});
it("descarta mídia e mensagens temporárias marcadas", () => {
  expect(
    selectText(
      [
        { ...msg, hasMedia: true },
        { ...msg, isViewOnce: true },
        { ...msg, _data: { isEphemeral: true } },
      ],
      link,
      300
    )
  ).toEqual([]);
});
it("bloqueia acesso fora da conta ativada antes de consultar o WAHA", async () => {
  vi.stubEnv("WA_OWNER", "4");
  vi.stubEnv("WAHA_API_KEY", "test");
  vi.stubEnv("WAHA_URL", "http://localhost");
  try {
    const c = waRouter.createCaller({ user: { id: 1 } } as any);
    expect(await c.available()).toBe(false);
    await expect(c.connect()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(c.state()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(c.disconnect()).rejects.toMatchObject({ code: "FORBIDDEN" });
  } finally {
    vi.unstubAllEnvs();
  }
});
