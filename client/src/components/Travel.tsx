import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { useQueryClient } from "@tanstack/react-query";
import { Plane } from "lucide-react";
import { targetKey } from "@shared/workflow";
import { getAuthSessionToken } from "@/_core/authSession";
import {
  activeKey,
  api,
  download,
  empty,
  flush,
  projected,
  read,
  replace,
  write,
  type Card,
  type Edit,
  type Store,
  denied,
} from "@/lib/travel";

const labels = {
  not_started: "Não iniciada",
  in_progress: "Em andamento",
  blocked: "Com pendência",
  completed: "Concluída",
};
const colors = {
  not_started: "bg-slate-400",
  in_progress: "bg-blue-500",
  blocked: "bg-red-500",
  completed: "bg-green-600",
};
export const isIOS = Capacitor.getPlatform() === "ios";
export function TravelButton() {
  return isIOS ? (
    <button
      className="flex items-center gap-2 w-full text-sm font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2"
      onClick={() => window.dispatchEvent(new Event("travel-open"))}
    >
      <Plane size={17} />
      Tarefas offline
    </button>
  ) : null;
}
function active() {
  return getAuthSessionToken() ? Number(localStorage.getItem(activeKey)) : 0;
}
export function Travel({ url }: { url: string }) {
  const query = useQueryClient();
  const [id, user] = useState(active);
  const [state, show] = useState(() => (id ? read(id) : empty()));
  const [opened, open] = useState(!navigator.onLine && !!id);
  const [online, network] = useState(navigator.onLine);
  const [working, busy] = useState(false);
  const [error, warn] = useState("");
  const [search, filter] = useState("");
  const [editor, edit] = useState<Card>();
  const [body, comment] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const probing = useRef(false);
  const locked = useRef(false);
  const room = useRef<number | undefined>(undefined);
  const next = useRef(false);
  const sync = useRef<() => void>(() => {});
  const saving = useRef(false);
  saving.current = !!editor;
  function persist(owner: number, s: Store) {
    try {
      write(owner, s);
      show(structuredClone(s));
      warn("");
    } catch (e) {
      warn(
        "Sem espaço para salvar. Libere espaço no iPhone e tente novamente."
      );
      throw e;
    }
  }
  sync.current = async () => {
    const token = getAuthSessionToken();
    if (!token || !navigator.onLine || document.hidden || saving.current)
      return;
    if (locked.current) {
      next.current = true;
      return;
    }
    if (probing.current) {
      next.current = true;
      return;
    }
    probing.current = true;
    const client = api(token, url);
    function check() {
      if (getAuthSessionToken() !== token) throw Error("session");
    }
    try {
      const me = await client.auth.me.query();
      check();
      if (saving.current) return;
      locked.current = true;
      busy(true);
      if (!me) {
        localStorage.removeItem(activeKey);
        user(0);
        show(empty());
        open(false);
        return;
      }
      localStorage.setItem(activeKey, String(me.id));
      user(me.id);
      const s = read(me.id);
      const save = () => {
        check();
        persist(me.id, s);
      };
      show(structuredClone(s));
      network(true);
      const count = s.queue.length;
      await flush(client, me.id, s, save);
      if (count > s.queue.length) void query.invalidateQueries();
      if (s.queue.some(q => q.problem) && !state.queue.some(q => q.problem))
        open(true);
      const [mine, rooms] = await Promise.all([
        download(client, me.id),
        client.chat.rooms.query(),
      ]);
      const names = new Map(rooms.map(r => [r.id, r.name]));
      replace(s, mine);
      s.cards = s.cards.filter(c => !c.roomId || names.has(c.roomId));
      save();
      const rid = room.current;
      if (rid && names.has(rid)) {
        replace(s, await download(client, me.id, rid, names.get(rid)), rid);
        save();
      }
    } catch (e) {
      if (getAuthSessionToken() !== token) return;
      if (denied(e)) warn("Confira seu acesso à sala e entre novamente.");
      else if (
        !(e instanceof DOMException && e.name === "QuotaExceededError")
      ) {
        network(false);
        if (active() && online) open(true);
      }
    } finally {
      probing.current = false;
      locked.current = false;
      busy(false);
      if (next.current) {
        next.current = false;
        sync.current();
      }
    }
  };
  useEffect(() => {
    const run = () => sync.current();
    const lost = () => {
      network(false);
      if (active() && online) open(true);
    };
    const enter = () => {
      open(true);
      run();
    };
    const session = () => {
      user(0);
      show(empty());
      edit(undefined);
      comment("");
      filter("");
      open(false);
      room.current = undefined;
      run();
    };
    const scope = (e: Event) => {
      room.current = (e as CustomEvent).detail;
      run();
    };
    const timer = setInterval(() => {
      if (!online || state.queue.length) run();
    }, 12000);
    const refresh = setInterval(run, 90000);
    const events = {
      online: run,
      offline: lost,
      "travel-open": enter,
      "travel-session": session,
      "travel-room": scope,
      pageshow: run,
    };
    for (const [k, v] of Object.entries(events)) window.addEventListener(k, v);
    document.addEventListener("visibilitychange", run);
    return () => {
      clearInterval(timer);
      clearInterval(refresh);
      for (const [k, v] of Object.entries(events))
        window.removeEventListener(k, v);
      document.removeEventListener("visibilitychange", run);
    };
  }, [online, state.queue.length]);
  useEffect(
    () =>
      query.getMutationCache().subscribe(event => {
        if (
          event.type === "updated" &&
          event.action.type === "success" &&
          /tasks|workflow/i.test(
            JSON.stringify(event.mutation.options.mutationKey) || ""
          )
        )
          sync.current();
      }),
    [query]
  );
  useEffect(() => {
    sync.current();
  }, []);
  useEffect(() => {
    if (opened) dialog.current?.showModal();
    else dialog.current?.close();
  }, [opened]);
  function commit(s: Store) {
    if (!id || id !== active() || locked.current) return;
    persist(id, s);
    edit(undefined);
    comment("");
    saving.current = false;
    sync.current();
  }
  function submit() {
    if (!editor || !editor.description.trim()) return;
    const a = { ...editor, description: editor.description.trim() };
    const previous = projected(state).find(c => targetKey(c) === targetKey(a));
    if (
      previous &&
      previous.description === a.description &&
      previous.stage === a.stage &&
      !body.trim()
    ) {
      edit(undefined);
      sync.current();
      return;
    }
    const q: Edit = {
      before: previous ?? { ...a },
      after: a,
      body: body.trim(),
    };
    commit({ ...state, queue: [...state.queue, q] });
  }
  function resolve(q: Edit, retry: boolean) {
    const key = targetKey(q.after);
    const s = structuredClone(state);
    const i = state.queue.indexOf(q);
    if (retry) {
      const item = s.queue[i];
      if (q.remote) {
        if (item.before.description === item.after.description)
          item.after.description = q.remote.description;
        if (item.before.stage === item.after.stage)
          item.after.stage = q.remote.stage;
        item.before = q.remote;
      }
      delete item.problem;
      delete item.remote;
      delete item.sending;
    } else {
      if (
        !confirm(
          "Descartar todas as alterações locais desta tarefa, inclusive comentários pendentes?"
        )
      )
        return;
      s.queue = s.queue.filter(x => targetKey(x.after) !== key);
      s.cards = s.cards.filter(c => targetKey(c) !== key);
      if (q.remote) s.cards.push(q.remote);
    }
    commit(s);
  }
  const cards = projected(state)
    .filter(c =>
      (c.room + " " + c.description)
        .toLowerCase()
        .includes(search.toLowerCase())
    )
    .sort(
      (a, b) =>
        Number(a.stage === "completed") - Number(b.stage === "completed")
    );
  const btn =
    "rounded-xl bg-teal-700 text-white px-4 py-2 font-semibold disabled:opacity-50";
  const field =
    "rounded-xl w-full border border-slate-300 bg-white px-3 py-3 text-base";
  return (
    <>
      {!opened && id > 0 && (!!state.queue.length || !online || error) && (
        <button
          onClick={() => open(true)}
          className="fixed z-[9999] top-[env(safe-area-inset-top)] left-1/2 -translate-x-1/2 rounded-full bg-amber-100 text-amber-950 px-4 py-1 text-xs"
        >
          {online ? "Sincronização" : "Offline"} · {state.queue.length}{" "}
          pendentes
        </button>
      )}
      <dialog
        ref={dialog}
        onCancel={e => {
          e.preventDefault();
          if (!editor) open(false);
        }}
        className="m-0 w-screen h-[100dvh] max-w-none max-h-none bg-slate-50 text-slate-900 text-sm"
      >
        <div className="mx-auto max-w-2xl space-y-4 px-4 pt-[calc(env(safe-area-inset-top)+16px)] pb-[calc(env(safe-area-inset-bottom)+28px)]">
          <header className="flex justify-between items-center">
            <h1 className="font-bold text-xl">Tarefas offline</h1>
            <button
              className="p-2 text-teal-800"
              onClick={() => {
                if (editor) {
                  edit(undefined);
                  comment("");
                  saving.current = false;
                  sync.current();
                } else open(false);
              }}
            >
              {editor ? "Cancelar" : "Voltar ao app"}
            </button>
          </header>
          <div className="rounded-xl bg-teal-50 text-teal-950 p-3">
            <strong>
              {working
                ? "Sincronizando…"
                : online
                  ? "Com conexão"
                  : "Sem conexão"}{" "}
              · {state.queue.length} pendente(s)
            </strong>
            <p>
              {state.at
                ? "Última consulta de minhas tarefas em " +
                  new Date(state.at).toLocaleString("pt-BR")
                : "Conecte-se para carregar suas tarefas."}
            </p>
            {error && (
              <p role="alert" className="text-red-700">
                {error}
              </p>
            )}
          </div>
          {editor ? (
            <div className="space-y-3">
              <strong>{editor.room}</strong>
              <textarea
                aria-label="Descrição"
                className={field}
                placeholder="Descrição da tarefa"
                rows={4}
                maxLength={8000}
                value={editor.description}
                onChange={e => edit({ ...editor, description: e.target.value })}
              />
              {editor.taskId > 0 && (
                <>
                  <select
                    aria-label="Status"
                    className={field}
                    disabled={
                      projected(state).find(
                        c => targetKey(c) === targetKey(editor)
                      )?.stage === "completed"
                    }
                    value={editor.stage}
                    onChange={e =>
                      edit({
                        ...editor,
                        stage: e.target.value as Card["stage"],
                      })
                    }
                  >
                    {Object.entries(labels).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <textarea
                    aria-label="Comentário"
                    className={field}
                    placeholder="Adicionar comentário"
                    maxLength={2000}
                    value={body}
                    onChange={e => comment(e.target.value)}
                  />
                </>
              )}
              <button
                disabled={!editor.description.trim() || working}
                className={btn}
                onClick={submit}
              >
                Salvar no iPhone
              </button>
            </div>
          ) : (
            <>
              <p>
                Antes de viajar, abra as salas que quiser levar. As alterações
                salvas aqui serão enviadas com o app aberto assim que houver
                conexão. O histórico registra a hora do envio.
              </p>
              <div className="flex gap-3">
                <button
                  className={btn}
                  disabled={working || !id}
                  onClick={() =>
                    edit({
                      taskId: -Date.now(),
                      kind: "personal",
                      room: "Pessoal",
                      description: "",
                      stage: "not_started",
                      mine: true,
                    })
                  }
                >
                  + Tarefa pessoal
                </button>
                <button
                  disabled={working}
                  onClick={() => sync.current()}
                  className="text-teal-800 font-semibold"
                >
                  Sincronizar
                </button>
              </div>
              {state.queue.map(
                (q, i) =>
                  q.problem && (
                    <div
                      className="bg-amber-50 p-3 space-y-2 border border-amber-300 rounded-xl break-words"
                      key={i}
                    >
                      <strong>{q.problem}</strong>
                      <p>
                        No iPhone · {q.after.description} ·{" "}
                        {labels[q.after.stage]} {q.body}
                      </p>
                      {q.remote && (
                        <p>
                          Na equipe · {q.remote.description} ·{" "}
                          {labels[q.remote.stage]}
                        </p>
                      )}
                      <button
                        disabled={working}
                        className="mr-4 font-bold"
                        onClick={() => resolve(q, false)}
                      >
                        Descartar locais
                      </button>
                      {!(
                        q.remote?.stage === "completed" &&
                        q.after.stage !== "completed"
                      ) && (
                        <button
                          disabled={working}
                          className="font-bold"
                          onClick={() => resolve(q, true)}
                        >
                          {q.remote
                            ? "Usar minha alteração"
                            : "Tentar novamente"}
                        </button>
                      )}
                    </div>
                  )
              )}
              <input
                className={field}
                type="search"
                placeholder="Buscar tarefa ou sala"
                value={search}
                onChange={e => filter(e.target.value)}
              />
              {cards.length === 0 && (
                <p>Nenhuma tarefa disponível nesta seleção.</p>
              )}
              {cards.map(c => {
                const pending = state.queue.filter(
                  q => targetKey(q.after) === targetKey(c)
                );
                return (
                  <button
                    key={targetKey(c)}
                    disabled={
                      working || pending.some(q => q.problem) || c.taskId < 0
                    }
                    className="block w-full text-left p-4 bg-white rounded-xl border border-slate-200 space-y-2 break-words"
                    onClick={() => edit({ ...c })}
                  >
                    <div className="text-xs text-slate-600">
                      {c.room}
                      {!!pending.length && " · Aguardando envio"}
                    </div>
                    <div className="font-semibold">{c.description}</div>
                    <div className="flex gap-2 items-center">
                      <span
                        className={"size-2.5 rounded-full " + colors[c.stage]}
                      />
                      {labels[c.stage]}
                    </div>
                    {pending.map((q, i) => q.body && <p key={i}>{q.body}</p>)}
                  </button>
                );
              })}
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
