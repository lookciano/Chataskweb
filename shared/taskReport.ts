import { filterReportTasks, type ReportTask } from "./reportPeriod";

export interface TaskReportEntry extends ReportTask {
  taskNumber: number;
  description: string;
  assignedToId: number | null;
  assignedToName: string | null;
}

export function buildTaskReport(
  tasks: TaskReportEntry[],
  now = new Date(),
  selectedKeys?: string[]
) {
  const { created, completed, range } = filterReportTasks(tasks, "month", now);
  const recent = new Set(created);
  const finished = new Set(completed);
  const groups = new Map<
    string,
    { name: string; id: number | null; rows: TaskReportEntry[] }
  >();
  for (const task of tasks) {
    if (!recent.has(task) && !finished.has(task) && task.status !== "pending")
      continue;
    const id = task.assignedToId;
    const name = task.assignedToName?.trim();
    const key =
      id != null
        ? "id-" + id
        : "name-" + (name || "").toLocaleLowerCase("pt-BR");
    const group = groups.get(key) ?? {
      name: name || "",
      id,
      rows: [] as TaskReportEntry[],
    };
    if (!group.name && name) group.name = name;
    group.rows.push(task);
    groups.set(key, group);
  }

  const people = Array.from(groups, ([key, { name, id, rows }]) => {
    const homonym =
      name &&
      Array.from(groups.values()).some(g => g.id !== id && g.name === name);
    const label = name || (id == null ? "Sem responsável" : "Usuário #" + id);
    const done = rows
      .filter(t => finished.has(t))
      .sort((a, b) => +new Date(b.completedAt!) - +new Date(a.completedAt!));
    const pending = rows
      .filter(t => t.status === "pending")
      .sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
    return {
      key,
      name: homonym && id != null ? label + " (#" + id + ")" : label,
      created: rows.filter(t => recent.has(t)).length,
      both: done.filter(t => recent.has(t)).length,
      done,
      pending,
      other: rows.filter(t => !finished.has(t) && t.status !== "pending"),
    };
  })
    .filter(person => !selectedKeys || selectedKeys.includes(person.key))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  if (
    selectedKeys &&
    (!selectedKeys.length || people.length !== selectedKeys.length)
  ) {
    throw new Error("Seleção de responsáveis inválida ou desatualizada");
  }
  const date = now.toLocaleDateString("pt-BR");
  const scope = !selectedKeys
    ? ""
    : people.length === 1
      ? people[0].name.replace(/[\\/:*?"<>|]/g, "-").slice(0, 80) + " - "
      : people.length + " responsáveis - ";
  const included = people.flatMap(p => [...p.done, ...p.pending, ...p.other]);
  return {
    people,
    range,
    recent: new Set(included.filter(t => recent.has(t))),
    date,
    fileName:
      "Relatório de Tarefas - " + scope + date.replaceAll("/", "-") + ".pdf",
    totals: people.reduce(
      (sum, p) => ({
        created: sum.created + p.created,
        done: sum.done + p.done.length,
        both: sum.both + p.both,
        pending: sum.pending + p.pending.length,
      }),
      { created: 0, done: 0, both: 0, pending: 0 }
    ),
  };
}
