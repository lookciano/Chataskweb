import { describe, expect, it } from "vitest";
import { buildTaskReport, type TaskReportEntry } from "./taskReport";

const now = new Date(2026, 4, 31, 12);
const start = new Date(2026, 4, 1, 12);
const old = new Date(start.getTime() - 1);
function task(
  taskNumber: number,
  changes: Partial<TaskReportEntry> = {}
): TaskReportEntry {
  return {
    taskNumber,
    description: "Atividade",
    assignedToId: 1,
    assignedToName: "Ana",
    createdAt: start,
    status: "pending",
    ...changes,
  };
}

describe("Relatório de Tarefas", () => {
  it("separa as duas datas e mantém pendências antigas em ordem de criação", () => {
    const done = { status: "completed", completedAt: now };
    const report = buildTaskReport(
      [
        task(1),
        task(2, { createdAt: old }),
        task(3, done),
        task(4, { ...done, createdAt: old, completedAt: start }),
        task(5, { ...done, createdAt: old, completedAt: old }),
      ],
      now
    );
    expect(report.totals).toEqual({ created: 2, done: 2, both: 1, pending: 2 });
    expect(report.people[0].pending.map(t => t.taskNumber)).toEqual([2, 1]);
    expect(report.people[0].done.map(t => t.taskNumber)).toEqual([3, 4]);
    expect(report.fileName).toBe("Relatório de Tarefas - 31-05-2026.pdf");
  });
  it("separa homônimos e tarefas sem responsável", () => {
    const { people } = buildTaskReport(
      [
        task(1),
        task(2, { assignedToId: 2 }),
        task(3, { assignedToId: null, assignedToName: null }),
      ],
      now
    );
    expect(people.map(p => p.name)).toEqual([
      "Ana (#1)",
      "Ana (#2)",
      "Sem responsável",
    ]);
  });
  it("preserva criações canceladas ou sem data de conclusão fora das pendências", () => {
    const { people, totals } = buildTaskReport(
      [
        task(1, { status: "cancelled" }),
        task(2, { status: "completed", completedAt: null }),
      ],
      now
    );
    expect(totals).toEqual({ created: 2, done: 0, both: 0, pending: 0 });
    expect(people[0].other).toHaveLength(2);
  });
  it("aceita salas vazias", () => {
    expect(buildTaskReport([], now).people).toEqual([]);
  });
});

describe("Seleção de responsáveis do PDF", () => {
  const tasks = [
    task(1, { createdAt: old }),
    task(2, { assignedToId: 2, status: "completed", completedAt: now }),
    task(3, { assignedToId: null, assignedToName: null }),
    task(4, { assignedToId: null, assignedToName: "João / SP" }),
  ];
  it("isola homônimos inclusive nos totais e no nome do arquivo", () => {
    const r = buildTaskReport(tasks, now, ["id-1"]);
    expect(r.people.map(p => p.name)).toEqual(["Ana (#1)"]);
    expect(r.totals).toEqual({ created: 0, done: 0, both: 0, pending: 1 });
    expect(r.recent.size).toBe(0);
    expect(r.fileName).toBe("Relatório de Tarefas - Ana (#1) - 31-05-2026.pdf");
  });
  it("combina apenas os grupos selecionados", () => {
    const r = buildTaskReport(tasks, now, ["id-2", "name-"]);
    expect(r.people.map(p => p.name)).toEqual(["Ana (#2)", "Sem responsável"]);
    expect(r.totals).toEqual({ created: 2, done: 1, both: 1, pending: 1 });
  });
  it("aceita nomes sem cadastro e remove barras do arquivo", () => {
    expect(buildTaskReport(tasks, now, ["name-joão / sp"]).fileName).toContain(
      "João - SP"
    );
  });
  it("não gera relatório geral com seleção vazia ou desatualizada", () => {
    expect(() => buildTaskReport(tasks, now, [])).toThrow();
    expect(() => buildTaskReport(tasks, now, ["id-1", "id-9"])).toThrow();
  });
});
