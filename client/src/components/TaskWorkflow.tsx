import { useState, useRef, type PointerEvent } from "react";
import { Capacitor } from "@capacitor/core";
import {
  GripVertical,
  History,
  Columns3,
  MessageCircle,
  CalendarDays,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { stages, targetKey, type Target, type Stage } from "@shared/workflow";

const columns = [...stages, "completed"] as const;
const labels = {
  completed: "Concluídas",
  not_started: "Não iniciada",
  in_progress: "Em andamento",
  blocked: "Com pendência",
};
const colors = {
  completed: "bg-emerald-500",
  not_started: "bg-gray-400",
  in_progress: "bg-blue-500",
  blocked: "bg-red-500",
};
function Dot({ stage }: { stage: (typeof columns)[number] }) {
  return (
    <span
      aria-hidden
      className={`inline-block size-2.5 shrink-0 rounded-full ${colors[stage]}`}
    />
  );
}
type Item = {
  id: number;
  description: string;
  status: string;
  taskNumber?: number;
  roomName?: string | null;
  assignedToName?: string | null;
  dueDate?: Date | null;
};
function target(task: Item): Target {
  return { kind: "taskNumber" in task ? "room" : "personal", taskId: task.id };
}

function Editor({
  task,
  stage,
  close,
}: {
  task: Item;
  stage: Stage;
  close: () => void;
}) {
  const input = target(task);
  const [body, setBody] = useState("");
  const [choice, setChoice] = useState<Stage>();
  const history = trpc.workflow.history.useQuery(input, { gcTime: 0 });
  const comments = trpc.workflow.comments.useQuery(input, {
    gcTime: 0,
    refetchOnMount: "always",
  });
  const utils = trpc.useUtils();
  const save = trpc.workflow.save.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.workflow.overview.invalidate(),
        utils.workflow.comments.invalidate(input),
        utils.workflow.activity.invalidate(),
        utils.workflow.history.invalidate(input),
      ]);
      toast.success("Tarefa atualizada", {
        position: "top-center",
        duration: 1600,
      });
      close();
    },
    onError: () => toast.error("Não foi possível salvar. Tente novamente."),
  });
  const active = task.status === "pending";
  const changed = active && choice && choice !== stage ? choice : undefined;
  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open && !save.isPending) close();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto p-5">
        <DialogTitle className="pr-6">
          {active ? "Status e comentários" : "Comentários"}
        </DialogTitle>
        <DialogDescription className="whitespace-pre-wrap break-words max-h-28 overflow-y-auto">
          {task.description}
        </DialogDescription>
        {active && (
          <fieldset className="flex flex-wrap gap-2">
            <legend className="sr-only">Status</legend>
            {stages.map(s => (
              <button
                key={s}
                type="button"
                aria-pressed={(choice ?? stage) === s}
                onClick={() => setChoice(s)}
                className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm aria-pressed:bg-teal-50 aria-pressed:border-teal-600"
              >
                <Dot stage={s} />
                {labels[s]}
              </button>
            ))}
          </fieldset>
        )}
        <label className="text-sm font-medium">
          Comentário
          <Textarea
            className="mt-2"
            maxLength={2000}
            placeholder="Explique o andamento ou a pendência…"
            value={body}
            onChange={e => setBody(e.target.value)}
          />
        </label>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500">
            {input.kind === "personal"
              ? "Só você pode ver"
              : "Visível para a sala"}
          </span>
          <Button
            className="bg-teal-700 hover:bg-teal-800"
            disabled={save.isPending || (!changed && !body.trim())}
            onClick={() =>
              save.mutate({
                ...input,
                stage: changed,
                body: body.trim() || undefined,
              })
            }
          >
            {save.isPending ? "Salvando…" : "Salvar"}
          </Button>
        </div>
        <div className="border-t pt-3 text-sm space-y-2">
          <h3 className="font-medium flex items-center gap-2">
            <History size={15} />
            Histórico de status
          </h3>
          {history.isError
            ? "Não foi possível carregar o histórico."
            : history.isLoading
              ? "Carregando…"
              : !history.data?.length
                ? "Nenhuma alteração registrada."
                : history.data.map(h => (
                    <div key={h.id} className="text-xs">
                      <div className="flex items-center gap-2">
                        <Dot stage={h.fromStage} />
                        {labels[h.fromStage]} → <Dot stage={h.toStage} />
                        {labels[h.toStage]}
                      </div>
                      <p className="text-slate-500 mt-1">
                        {h.displayName || h.name || "Usuário"} ·{" "}
                        {new Date(h.createdAt).toLocaleString("pt-BR")}
                      </p>
                    </div>
                  ))}
        </div>
        <div className="border-t pt-3 text-sm space-y-3">
          <h3 className="font-medium">Comentários</h3>
          {comments.isLoading
            ? "Carregando comentários…"
            : comments.isError
              ? "Não foi possível carregar os comentários."
              : !comments.data?.length
                ? "Nenhum comentário ainda."
                : comments.data.map(c => (
                    <article key={c.id}>
                      <div className="text-xs text-slate-500">
                        <strong>{c.displayName || c.name || "Usuário"}</strong>{" "}
                        · {new Date(c.createdAt).toLocaleString("pt-BR")}
                      </div>
                      <p className="mt-1 whitespace-pre-wrap break-words">
                        {c.body}
                      </p>
                    </article>
                  ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function useTaskWorkflow(
  userId: number | undefined,
  roomId: number | null,
  mine: boolean
) {
  const web = !Capacitor.isNativePlatform() && !!userId;
  const [board, setBoard] = useState(false);
  const [editing, setEditing] = useState<Item>();
  const overview = trpc.workflow.overview.useQuery(
    { viewerId: userId, roomId: mine ? undefined : (roomId ?? undefined) },
    {
      enabled: web && (mine || !!roomId),
      refetchInterval: 30000,
    }
  );
  const progress = new Map(
    overview.data?.map(row => [targetKey(row), row.stage])
  );
  const stageOf = (task: Item) =>
    progress.get(targetKey(target(task))) ?? "not_started";
  function indicator(task: Item) {
    if (!web) return null;
    const active = task.status === "pending";
    const title = active
      ? labels[stageOf(task)] + " · Alterar status ou comentar"
      : "Comentários";
    return (
      <button
        type="button"
        title={title}
        aria-label={title}
        className="inline-flex size-5 align-middle items-center justify-center rounded-full hover:bg-slate-100"
        onClick={e => {
          e.stopPropagation();
          if (active && !overview.data) {
            void overview.refetch();
            toast.message("Carregando status. Tente novamente em instantes.");
            return;
          }
          setEditing(task);
        }}
      >
        {active && overview.data ? (
          <Dot stage={stageOf(task)} />
        ) : (
          <MessageCircle className="size-4 text-slate-500" />
        )}
      </button>
    );
  }
  const button =
    web && (mine || roomId) ? (
      <button
        type="button"
        className="inline-flex items-center gap-1 rounded-lg bg-teal-50 px-2 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100"
        onClick={() => setBoard(true)}
      >
        <Columns3 className="size-4" />
        Kanban
      </button>
    ) : null;
  function dialogs(items: Item[], name: string) {
    if (!web) return null;
    const openCount = items.filter(t => t.status === "pending").length;
    return (
      <>
        {board && (
          <Dialog open onOpenChange={setBoard}>
            <DialogContent className="flex flex-col h-dvh max-w-full sm:max-w-full rounded-none bg-slate-50 p-0 gap-0">
              <header className="px-5 py-4 bg-white border-b pr-12">
                <DialogTitle className="text-xl">Kanban</DialogTitle>
                <DialogDescription className="truncate">
                  {name} · {openCount} em aberto
                </DialogDescription>
              </header>
              {!overview.data ? (
                <p className="p-5">
                  {overview.isError
                    ? "Não foi possível carregar os status."
                    : "Carregando…"}
                </p>
              ) : (
                <Board
                  items={items}
                  viewerId={userId!}
                  roomId={mine ? undefined : (roomId ?? undefined)}
                  stageOf={stageOf}
                  edit={setEditing}
                />
              )}
            </DialogContent>
          </Dialog>
        )}
        {editing && (
          <Editor
            task={editing}
            stage={stageOf(editing)}
            close={() => setEditing(undefined)}
          />
        )}
      </>
    );
  }
  return { button, indicator, dialogs };
}

function Board({
  items,
  viewerId,
  roomId,
  stageOf,
  edit,
}: {
  items: Item[];
  viewerId: number;
  roomId?: number;
  stageOf: (t: Item) => Stage;
  edit: (t: Item) => void;
}) {
  const activity = trpc.workflow.activity.useQuery(
    { viewerId, roomId },
    { gcTime: 0, refetchInterval: 30000 }
  );
  const utils = trpc.useUtils();
  const save = trpc.workflow.save.useMutation({
    onSuccess: async (_, v) => {
      await Promise.all([
        utils.workflow.overview.invalidate(),
        utils.workflow.activity.invalidate(),
        utils.workflow.history.invalidate({ kind: v.kind, taskId: v.taskId }),
      ]);
      toast.success("Tarefa movida para " + labels[v.stage!], {
        position: "top-center",
        duration: 1500,
      });
    },
    onError: () => {
      toast.error(
        "Não foi possível mover a tarefa. Atualize o quadro e tente novamente."
      );
      void utils.workflow.overview.invalidate();
    },
  });
  const comments = new Map<
    string,
    NonNullable<typeof activity.data>["comments"]
  >();
  for (const c of activity.data?.comments ?? []) {
    const key = targetKey(c);
    if (!comments.has(key)) comments.set(key, []);
    comments.get(key)!.push(c);
  }
  const latest = new Map<string, Date>();
  for (const h of activity.data?.history ?? [])
    if (!latest.has(targetKey(h))) latest.set(targetKey(h), h.createdAt);
  const pointer = useRef<{
    id: number;
    x: number;
    y: number;
    moving: boolean;
  } | null>(null);
  const skipClick = useRef(false);
  const [drag, setDrag] = useState<{
    item: Item;
    x: number;
    y: number;
    over?: Stage;
  }>();
  function destination(e: PointerEvent) {
    return document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>("[data-stage]")?.dataset.stage as
      | Stage
      | undefined;
  }
  function cancel() {
    pointer.current = null;
    setDrag(undefined);
  }
  function controls(t: Item) {
    return {
      onPointerDown(e: PointerEvent<HTMLButtonElement>) {
        skipClick.current = false;
        if (!e.isPrimary || e.button !== 0 || save.isPending) return;
        if (
          e.pointerType !== "mouse" &&
          !(e.target as Element).closest("[data-grip]")
        )
          return;
        pointer.current = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          moving: false,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove(e: PointerEvent<HTMLButtonElement>) {
        const start = pointer.current;
        if (!start || start.id !== e.pointerId) return;
        if (
          !start.moving &&
          Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6
        )
          return;
        start.moving = true;
        skipClick.current = true;
        setDrag({ item: t, x: e.clientX, y: e.clientY, over: destination(e) });
      },
      onPointerUp(e: PointerEvent<HTMLButtonElement>) {
        const start = pointer.current;
        if (!start || start.id !== e.pointerId) return;
        const stage = destination(e);
        cancel();
        if (start.moving && stage && stage !== stageOf(t) && !save.isPending)
          save.mutate({ ...target(t), stage });
      },
      onLostPointerCapture: cancel,
      onPointerCancel: cancel,
      onClick(e: React.MouseEvent) {
        if (e.detail && skipClick.current) {
          skipClick.current = false;
          return;
        }
        if (!save.isPending) edit(t);
      },
    };
  }
  return (
    <>
      {activity.isError && (
        <p role="alert" className="px-5 py-2 text-sm text-red-700">
          Não foi possível carregar os comentários e o histórico.
        </p>
      )}
      <div className="px-4 py-2 text-xs text-slate-600 bg-white" role="status">
        {save.isPending ? (
          "Salvando alteração…"
        ) : (
          <>
            <span className="hidden md:inline">
              Arraste tarefas abertas entre as três primeiras colunas. Para
              concluir ou reabrir, use a lista.
            </span>
            <span className="md:hidden">
              Arraste tarefas abertas pela alça ⠿. Conclua ou reabra pela lista.
            </span>
          </>
        )}
      </div>
      {drag && (
        <>
          <div className="fixed z-20 bottom-0 inset-x-0 grid grid-cols-3 gap-1 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] bg-white shadow-lg border-t md:hidden">
            {stages.map(s => (
              <div
                key={s}
                data-stage={s}
                className={`p-2 rounded-lg min-h-20 flex flex-col items-center justify-center gap-1 text-center text-xs font-medium ${drag.over === s ? "bg-teal-100 ring-2 ring-teal-600" : "bg-slate-100"}`}
              >
                <Dot stage={s} />
                {labels[s]}
              </div>
            ))}
          </div>
          <div
            aria-hidden
            className="pointer-events-none absolute z-30 rounded-xl shadow-xl border-2 border-teal-500 bg-white text-sm p-3 w-56 truncate"
            style={{
              left: Math.max(
                4,
                Math.min(window.innerWidth - 230, drag.x - 105)
              ),
              top: Math.max(4, drag.y - 70),
            }}
          >
            {drag.item.description}
          </div>
        </>
      )}
      <div className="grid flex-1 min-h-0 gap-4 p-4 overflow-y-auto md:grid-cols-4 content-start md:content-stretch">
        {columns.map(s => {
          const done = s === "completed";
          const cards = items.filter(t =>
            done
              ? t.status === "completed"
              : t.status === "pending" && stageOf(t) === s
          );
          return (
            <section
              key={s}
              data-stage={done ? undefined : s}
              className={`min-w-0 rounded-xl p-3 md:overflow-y-auto ${drag?.over === s ? "bg-teal-100 ring-2 ring-teal-600" : "bg-slate-200/60"}`}
            >
              <h3 className="flex items-center gap-2 font-semibold text-sm mb-3">
                <Dot stage={s} />
                {labels[s]}
                <span className="ml-auto rounded-full bg-white px-2 text-slate-600">
                  {cards.length}
                </span>
              </h3>
              {!cards.length && (
                <p className="text-sm text-slate-500 py-3 text-center">
                  Sem tarefas
                </p>
              )}
              {cards.map(t => (
                <button
                  key={targetKey(target(t))}
                  {...(done ? { onClick: () => edit(t) } : controls(t))}
                  data-card={targetKey(target(t))}
                  style={{ opacity: drag?.item === t ? 0.45 : 1 }}
                  className={`select-none block w-full rounded-xl border border-slate-200 p-4 mb-3 bg-white shadow-sm text-left hover:border-teal-500 ${done ? "" : "cursor-grab active:cursor-grabbing"}`}
                >
                  {!done && (
                    <span
                      data-grip
                      title="Arrastar tarefa"
                      className="float-right flex items-center justify-center size-5 ml-2 touch-none rounded-lg bg-slate-50 text-slate-500"
                    >
                      <GripVertical className="pointer-events-none" size={20} />
                    </span>
                  )}
                  <span className="block truncate text-xs font-semibold text-teal-700">
                    {target(t).kind === "personal"
                      ? "Pessoal"
                      : (t.roomName ? t.roomName + " · " : "") +
                        "Tarefa " +
                        t.taskNumber}
                  </span>
                  <span className="block my-2 text-sm whitespace-pre-wrap break-words">
                    {t.description}
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    {t.assignedToName}
                    {t.dueDate && (
                      <>
                        <CalendarDays className="size-3" />
                        {t.dueDate.toLocaleDateString("pt-BR")}
                      </>
                    )}
                    <MessageCircle className="size-4 ml-auto" />
                  </span>
                  {latest.has(targetKey(target(t))) && (
                    <span className="flex items-center gap-1 mt-2 text-xs text-slate-500">
                      <History size={13} />
                      Status alterado em{" "}
                      {new Date(
                        latest.get(targetKey(target(t)))!
                      ).toLocaleString("pt-BR")}
                    </span>
                  )}
                  {comments.get(targetKey(target(t)))?.map(c => (
                    <span
                      key={c.id}
                      className="block border-l-2 border-teal-300 rounded-r-lg bg-teal-50/60 mt-2 px-3 py-2 text-xs break-words"
                    >
                      <span className="block text-slate-500">
                        <strong className="text-teal-800">
                          {c.displayName || c.name || "Usuário"}
                        </strong>{" "}
                        · {new Date(c.createdAt).toLocaleString("pt-BR")}
                      </span>
                      <span className="block mt-1 whitespace-pre-wrap text-slate-800 leading-relaxed">
                        {c.body}
                      </span>
                    </span>
                  ))}
                </button>
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}
