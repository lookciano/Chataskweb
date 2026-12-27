import { useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Columns3, MessageCircle, CalendarDays } from "lucide-react";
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

const labels = {
  not_started: "Não iniciada",
  in_progress: "Em andamento",
  blocked: "Com pendência",
};
const colors = {
  not_started: "bg-gray-400",
  in_progress: "bg-blue-500",
  blocked: "bg-red-500",
};
function Dot({ stage }: { stage: Stage }) {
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
        <div className="border-t pt-3 text-sm space-y-3">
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
        className="inline-flex size-7 align-middle items-center justify-center rounded-full hover:bg-slate-100"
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
    const pending = board ? items.filter(t => t.status === "pending") : [];
    return (
      <>
        {board && (
          <Dialog open onOpenChange={setBoard}>
            <DialogContent className="flex flex-col h-dvh max-w-full sm:max-w-full rounded-none bg-slate-50 p-0 gap-0">
              <header className="px-5 py-4 bg-white border-b pr-12">
                <DialogTitle className="text-xl">Kanban</DialogTitle>
                <DialogDescription className="truncate">
                  {name} · {pending.length} em aberto
                </DialogDescription>
              </header>
              {!overview.data ? (
                <p className="p-5">
                  {overview.isError
                    ? "Não foi possível carregar os status."
                    : "Carregando…"}
                </p>
              ) : (
                <div className="grid flex-1 min-h-0 gap-4 p-4 overflow-y-auto md:grid-cols-3 content-start md:content-stretch">
                  {stages.map(s => {
                    const cards = pending.filter(t => stageOf(t) === s);
                    return (
                      <section
                        key={s}
                        className="min-w-0 rounded-xl bg-slate-200/60 p-3 md:overflow-y-auto"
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
                            onClick={() => setEditing(t)}
                            className="block w-full rounded-xl border border-slate-200 p-4 mb-3 bg-white shadow-sm text-left hover:border-teal-500"
                          >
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
                          </button>
                        ))}
                      </section>
                    );
                  })}
                </div>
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
