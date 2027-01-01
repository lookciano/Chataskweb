import type { Express } from "express";
import { createHash, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";

export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const bridgeEnabled = () =>
  /^[0-9a-f]{64}$/.test(process.env.WA_RELAY_SHA256 || "");
type Job = { id: string; path: string; method: string; optional: boolean };
type Result = { ok: boolean; data?: unknown };
const pending = new Map<
  string,
  { job: Job; resolve: (v: Result) => void; sent: boolean }
>();
let wake: (() => void) | undefined;
let seen = 0;
export async function relay(path: string, method: string, optional: boolean) {
  if (!seen || Date.now() - seen > 45000 || pending.size >= 10)
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Conector local indisponível. Abra o piloto no Mac.",
    });
  const id = randomUUID();
  const result = await new Promise<Result>(resolve => {
    const timer = setTimeout(() => {
      pending.delete(id);
      resolve({ ok: false });
    }, 30000);
    pending.set(id, {
      job: { id, path, method, optional },
      sent: false,
      resolve: v => {
        clearTimeout(timer);
        pending.delete(id);
        resolve(v);
      },
    });
    wake?.();
  });
  if (!result.ok)
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Falha na consulta do WAHA. Tente novamente.",
    });
  return result.data as any;
}
export function mountBridge(app: Express) {
  if (!bridgeEnabled()) return;
  app.post("/api/wa-bridge", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const auth = req.headers.authorization;
    if (
      !auth?.startsWith("Bearer ") ||
      digest(auth.slice(7)) !== process.env.WA_RELAY_SHA256
    ) {
      res.sendStatus(403);
      return;
    }
    seen = Date.now();
    if (req.body?.id) {
      pending.get(req.body.id)?.resolve(req.body);
      res.sendStatus(204);
      return;
    }
    const next = () => Array.from(pending.values()).find(e => !e.sent);
    if (!next())
      await new Promise<void>(resolve => {
        const done = () => {
          clearTimeout(timer);
          if (wake === done) wake = undefined;
          resolve();
        };
        const timer = setTimeout(done, 18000);
        wake?.();
        wake = done;
        res.once("close", done);
      });
    if (res.destroyed) return;
    const entry = next();
    if (!entry) {
      res.sendStatus(204);
      return;
    }
    entry.sent = true;
    res.json(entry.job);
  });
}
