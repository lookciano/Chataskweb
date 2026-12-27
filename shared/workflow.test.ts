import { describe, expect, it } from "vitest";
import { getReportPeriodRange } from "./reportPeriod";
import { completedInWindow } from "./workflow";

describe("Kanban de concluídas", () => {
  const end = new Date(2026, 3, 15, 12);
  const range = getReportPeriodRange("month", end);
  const task = { status: "completed", completedAt: new Date(2026, 2, 16, 12) };

  it("inclui os dois limites dos últimos 30 dias", () => {
    expect(completedInWindow(task, range)).toBe(true);
    expect(completedInWindow({ ...task, completedAt: end }, range)).toBe(true);
  });

  it("mostra tarefas antigas e sem data apenas na visão completa", () => {
    for (const completedAt of [new Date(+range.start - 1), null]) {
      expect(completedInWindow({ ...task, completedAt }, range)).toBe(false);
      expect(completedInWindow({ ...task, completedAt }, null)).toBe(true);
    }
  });

  it("ignora tarefas reabertas e canceladas", () => {
    for (const status of ["pending", "cancelled"]) {
      expect(completedInWindow({ ...task, status }, range)).toBe(false);
      expect(completedInWindow({ ...task, status }, null)).toBe(false);
    }
  });
});
