import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { sql } from "drizzle-orm";
import type {
  AuthenticationState,
  WASocket,
  WAMessage,
} from "@whiskeysockets/baileys";
import { getDb } from "./db";
import QRCode from "qrcode";

const key = () => Buffer.from(process.env.WA_DEVICE_KEY || "", "hex");
export const configured = () => key().length === 32;
export function seal(plain: string, scope: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(scope));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
export function unseal(value: string, scope: string) {
  const bytes = Buffer.from(value, "base64");
  const cipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(scope));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([
    cipher.update(bytes.subarray(28)),
    cipher.final(),
  ]).toString("utf8");
}
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export async function setupDevice() {
  const db = await getDb();
  await db.execute(
    sql`CREATE TABLE IF NOT EXISTS waDeviceKeys(ownerId INT NOT NULL,k CHAR(64) NOT NULL,v MEDIUMTEXT NOT NULL,PRIMARY KEY(ownerId,k))`
  );
  await db.execute(
    sql`CREATE TABLE IF NOT EXISTS waInbox(token VARCHAR(40) NOT NULL,msg CHAR(64) NOT NULL,received INT NOT NULL,payload MEDIUMTEXT NOT NULL,PRIMARY KEY(token,msg),INDEX waWindow(token,received))`
  );
  await db.execute(
    sql`CREATE TABLE IF NOT EXISTS waSocketOwner(ownerId INT PRIMARY KEY,epoch CHAR(36) NOT NULL)`
  );
}
const silent = {
  level: "silent",
  child() {
    return this;
  },
  trace() {},
  debug() {},
  info() {},
  warn() {},
  error() {},
};
export async function credentialStore(id: number, epoch: string) {
  const db = await getDb();
  const { BufferJSON, initAuthCreds, proto } = await import(
    "@whiskeysockets/baileys"
  );
  const encode = (v: unknown, k: string) =>
    seal(JSON.stringify(v, BufferJSON.replacer), id + ":" + k);
  const decode = (v: string, k: string) =>
    JSON.parse(unseal(v, id + ":" + k), BufferJSON.reviver);
  const [data] = await db.execute(
    sql`SELECT v FROM waDeviceKeys WHERE ownerId=${id} AND k=${hash("creds")}`
  );
  const creds = data[0] ? decode(data[0].v, "creds") : initAuthCreds();
  let writes = Promise.resolve();
  function save(pairs: [string, unknown][]) {
    const batch = pairs.map(([k, v]) => ({
      k: hash(k),
      v: v == null ? null : encode(v, k),
    }));
    if (!batch.length) return Promise.resolve();
    const promise = writes.then(() =>
      db.transaction(async (tx: any) => {
        const [guard] = await tx.execute(
          sql`SELECT epoch FROM waSocketOwner WHERE ownerId=${id} FOR UPDATE`
        );
        if (guard[0]?.epoch !== epoch) throw Error("Sessão substituída");
        for (let i = 0; i < batch.length; i += 100) {
          const part = batch.slice(i, i + 100);
          const remove = part.filter(p => !p.v).map(p => p.k);
          if (remove.length)
            await tx.execute(
              sql`DELETE FROM waDeviceKeys WHERE ownerId=${id} AND k IN ${remove}`
            );
          const values = part
            .filter(p => p.v)
            .map(p => sql`(${id},${p.k},${p.v})`);
          if (values.length)
            await tx.execute(
              sql`INSERT INTO waDeviceKeys(ownerId,k,v) VALUES ${sql.join(values, sql`,`)} ON DUPLICATE KEY UPDATE v=VALUES(v)`
            );
        }
      })
    );
    writes = promise.catch(() => {});
    return promise;
  }
  const state: AuthenticationState = {
    creds,
    keys: {
      async get(type, ids) {
        if (!ids.length) return {};
        await writes;
        const lookup = new Map(ids.map(k => [hash(type + ":" + k), k]));
        const [rows] = await db.execute(
          sql`SELECT k,v FROM waDeviceKeys WHERE ownerId=${id} AND k IN ${Array.from(lookup.keys())}`
        );
        const result: any = Object.create(null);
        for (const r of rows) {
          const k = lookup.get(r.k)!;
          const v = decode(r.v, type + ":" + k);
          result[k] =
            type === "app-state-sync-key"
              ? proto.Message.AppStateSyncKeyData.fromObject(v)
              : v;
        }
        return result;
      },
      async set(data) {
        const pairs: [string, unknown][] = [];
        for (const [type, records] of Object.entries(data))
          for (const [name, v] of Object.entries(records || {}))
            pairs.push([type + ":" + name, v]);
        await save(pairs);
      },
    },
  };
  return {
    state,
    saveCreds: () => save([["creds", creds]]),
    flush: () => writes,
  };
}
export function textEvent(m: WAMessage, group: string) {
  if (
    !group.endsWith("@g.us") ||
    m.key.remoteJid !== group ||
    !m.key.id ||
    !m.message
  )
    return;
  const text = m.message.conversation || m.message.extendedTextMessage?.text;
  if (
    !text?.trim() ||
    m.message.extendedTextMessage?.contextInfo?.expiration ||
    m.message.protocolMessage
  )
    return;
  const timestamp = Number(m.messageTimestamp);
  if (!Number.isSafeInteger(timestamp)) return;
  return {
    chatId: group,
    id: hash(m.key.id),
    timestamp,
    fromMe: !!m.key.fromMe,
    pushName: m.pushName || undefined,
    body: text,
  };
}
type Binding = {
  token: string;
  account: string;
  groupId: string;
  startSec: number;
};
let socket: WASocket | undefined,
  qr = "",
  state = "STOPPED",
  current = "",
  timer: ReturnType<typeof setTimeout> | undefined,
  starting = false;
let binding: Binding | undefined;
let readyAt = 0;
export function target(v?: Binding) {
  binding = v;
}
export const status = () => ({ status: state, me: { id: socket?.user?.id } });
export async function groups() {
  const s = socket;
  if (!s || state !== "WORKING") return [];
  const list = await s.groupFetchAllParticipating();
  return Object.values(list)
    .filter(
      g =>
        g.id.endsWith("@g.us") &&
        !g.isCommunity &&
        !g.isCommunityAnnounce &&
        !g.ephemeralDuration
    )
    .map(g => ({ id: g.id, name: g.subject || g.id }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
async function clear(id: number, epoch: string) {
  const db = await getDb();
  await db.transaction(async (tx: any) => {
    const [g] = await tx.execute(
      sql`SELECT epoch FROM waSocketOwner WHERE ownerId=${id} FOR UPDATE`
    );
    if (g[0]?.epoch !== epoch) return;
    await tx.execute(sql`DELETE FROM waDeviceKeys WHERE ownerId=${id}`);
    await tx.execute(sql`DELETE FROM waSocketOwner WHERE ownerId=${id}`);
  });
}
async function collect(
  batch: WAMessage[],
  s: WASocket,
  id: number,
  permitted: () => Promise<boolean>
) {
  const b = binding;
  if (!b || s !== socket || s.user?.id !== b.account) return;
  const texts = batch
    .map(m => textEvent(m, b.groupId))
    .filter(m => m && m.timestamp >= b.startSec);
  if (!texts.length || !(await permitted())) return;
  const db = await getDb();
  for (const m of texts) {
    if (!m || s !== socket || binding?.token !== b.token) return;
    const payload = seal(JSON.stringify(m), b.token + ":" + m.id);
    await db.execute(
      sql`INSERT INTO waInbox(token,msg,received,payload) SELECT token,${m.id},${m.timestamp},${payload} FROM waPilot WHERE ownerId=${id} AND token=${b.token} AND startSec<=${m.timestamp} ON DUPLICATE KEY UPDATE msg=VALUES(msg)`
    );
  }
}
export async function captured(b: Binding, end: number) {
  const db = await getDb();
  const [data] = await db.execute(
    sql`SELECT msg,payload FROM waInbox WHERE token=${b.token} AND received>=${b.startSec} AND received<${end} ORDER BY received,msg LIMIT 501`
  );
  return data.map((r: any) =>
    JSON.parse(unseal(r.payload, b.token + ":" + r.msg))
  );
}
export async function connect(
  id: number,
  permitted: () => Promise<boolean>,
  restore = false
) {
  if (socket || starting) return qr || null;
  const epoch = (current = randomUUID());
  clearTimeout(timer);
  starting = true;
  state = "STARTING";
  try {
    const db = await getDb();
    if (restore) {
      const [rows] = await db.execute(
        sql`SELECT k FROM waDeviceKeys WHERE ownerId=${id} AND k=${hash("creds")}`
      );
      if (!rows.length) {
        state = "STOPPED";
        return null;
      }
    }
    const { default: makeSocket, DisconnectReason } = await import(
      "@whiskeysockets/baileys"
    );
    const store = await credentialStore(id, epoch);
    if (current !== epoch) return null;
    await db.execute(
      sql`INSERT INTO waSocketOwner(ownerId,epoch) VALUES(${id},${epoch}) ON DUPLICATE KEY UPDATE epoch=VALUES(epoch)`
    );
    if (current !== epoch) return null;
    const s = (socket = makeSocket({
      auth: store.state,
      logger: silent,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      shouldIgnoreJid: jid => jid.endsWith("@g.us") && jid !== binding?.groupId,
      emitOwnEvents: false,
    }));
    s.ev.on("creds.update", () => {
      if (s === socket)
        void store
          .saveCreds()
          .catch(() => s.end(new Error("Falha ao salvar sessão")));
    });
    s.ev.on("messages.upsert", ({ messages }) => {
      void collect(messages, s, id, permitted).catch(() => {
        if (socket === s) s.end(new Error("Ingestão interrompida"));
      });
    });
    s.ev.on("connection.update", update => {
      if (socket !== s) return;
      if (update.qr) {
        const value = update.qr;
        void QRCode.toDataURL(value, { width: 320, margin: 3 })
          .then(image => {
            if (socket === s && state !== "WORKING") {
              qr = image;
              state = "SCAN_QR_CODE";
            }
          })
          .catch(() => s.end(undefined));
      }
      if (update.connection === "open") {
        state = "WORKING";
        qr = "";
        readyAt = Date.now();
        void store.saveCreds().catch(() => s.end(undefined));
      }
      if (update.connection === "close") {
        const code = (update.lastDisconnect?.error as any)?.output?.statusCode;
        socket = undefined;
        qr = "";
        state = "STOPPED";
        if (code === DisconnectReason.loggedOut) {
          void clear(id, epoch).catch(() => {});
          return;
        }
        if (code === DisconnectReason.connectionReplaced) return;
        if (store.state.creds.me || code === DisconnectReason.restartRequired) {
          state = "STARTING";
          timer = setTimeout(
            () => {
              if (current === epoch)
                void store
                  .flush()
                  .then(() => connect(id, permitted, true))
                  .catch(() => {
                    state = "FAILED";
                  });
            },
            code === DisconnectReason.restartRequired ? 1500 : 15000
          );
        } else state = "FAILED";
      }
    });
    return null;
  } catch {
    state = "FAILED";
    throw Error("Não foi possível iniciar o WhatsApp.");
  } finally {
    starting = false;
  }
}
export async function restore(id: number, permitted: () => Promise<boolean>) {
  await connect(id, permitted, true);
}
export const settled = () => Date.now() - readyAt > 30000;
export async function disconnect(id: number) {
  const s = socket,
    epoch = current;
  current = randomUUID();
  socket = undefined;
  qr = "";
  binding = undefined;
  state = "STOPPED";
  clearTimeout(timer);
  try {
    await s?.logout();
  } catch {
  } finally {
    s?.end(undefined);
    await clear(id, epoch);
  }
}
