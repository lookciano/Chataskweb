// Outbound-only local connector. Never proxy arbitrary URLs or return raw session records.
import { setTimeout as wait } from "node:timers/promises";
const { WAHA_API_KEY, WA_BRIDGE_KEY, WA_BRIDGE_SERVER } = process.env;
const server = WA_BRIDGE_SERVER || "https://chataskweb.onrender.com";
if (
  !["https://chataskweb.onrender.com", "http://127.0.0.1:14328"].includes(
    server
  ) ||
  !WAHA_API_KEY ||
  !WA_BRIDGE_KEY
)
  throw Error("Verifique o arquivo de configuração do piloto.");
const id = v => (typeof v === "string" ? v : v?._serialized || "");
async function run({ method, path, optional }) {
  const qr = path === "default/auth/qr";
  const groups = path === "default/groups?exclude=participants";
  const history =
    /^default\/chats\/\d+(-\d+)?%40g\.us\/messages\?downloadMedia=false&limit=501&filter\.timestamp\.gte=\d+&filter\.timestamp\.lte=\d+$/.test(
      path
    );
  if (
    !(
      (method === "GET" &&
        (path === "sessions/default" || groups || qr || history)) ||
      (method === "POST" &&
        [
          "sessions",
          "sessions/default/start",
          "sessions/default/restart",
        ].includes(path)) ||
      (method === "DELETE" && path === "sessions/default")
    )
  )
    throw Error("Operação não permitida");
  const r = await fetch("http://127.0.0.1:14327/api/" + path, {
    method,
    headers: {
      "X-Api-Key": WAHA_API_KEY,
      Accept: qr ? "image/png" : "application/json",
      ...(path === "sessions" ? { "Content-Type": "application/json" } : {}),
    },
    body:
      path === "sessions"
        ? JSON.stringify({ name: "default", start: true })
        : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(23000),
  });
  if (optional && r.status === 404) return null;
  if (!r.ok) throw Error("WAHA offline");
  if (method !== "GET") return null;
  if (qr) {
    if (!r.headers.get("content-type")?.includes("image/png"))
      throw Error("QR");
    return (
      "data:image/png;base64," +
      Buffer.from(await r.arrayBuffer()).toString("base64")
    );
  }
  const d = await r.json();
  if (groups)
    return Object.values(d)
      .map(g => ({ id: id(g.id), name: g.name || g.subject }))
      .filter(g => g.id.endsWith("@g.us"));
  if (history) {
    if (d.length >= 501) throw Error("Limite do piloto");
    const group = decodeURIComponent(path.split("/")[2]);
    const f = new URLSearchParams(path.split("?")[1]);
    return d
      .filter(
        m =>
          (id(m.chatId) || id(m.fromMe ? m.to : m.from)) === group &&
          m.timestamp >= Number(f.get("filter.timestamp.gte")) &&
          m.timestamp <= Number(f.get("filter.timestamp.lte")) &&
          !m.hasMedia &&
          !m.isViewOnce &&
          !m._data?.isViewOnce &&
          !m._data?.isEphemeral &&
          !m.isEphemeral &&
          typeof m.body === "string"
      )
      .map(m => ({
        id: m.id,
        chatId: group,
        timestamp: m.timestamp,
        fromMe: m.fromMe,
        body: m.body,
        pushName: m._data?.notifyName || m.pushName,
      }));
  }
  return { status: d.status, me: { id: id(d.me?.id) } };
}
async function send(v) {
  const body = JSON.stringify(v);
  if (Buffer.byteLength(body) > 245000) throw Error("Resposta excedeu limite");
  const r = await fetch(server + "/api/wa-bridge", {
    method: "POST",
    signal: AbortSignal.timeout(26000),
    redirect: "error",
    headers: {
      Authorization: "Bearer " + WA_BRIDGE_KEY,
      "Content-Type": "application/json",
    },
    body,
  });
  if (!r.ok) throw Error("Servidor indisponível");
  return r.status === 204 ? null : r.json();
}
let online = false;
while (true) {
  try {
    const j = await send({});
    if (!online) console.log("Conector ativo. Mantenha esta janela aberta.");
    online = true;
    if (j) {
      try {
        await send({ id: j.id, ok: true, data: await run(j) });
      } catch {
        await send({ id: j.id, ok: false });
      }
    }
  } catch {
    if (online) console.log("Reconectando…");
    online = false;
    await wait(5000);
  }
}
