import { Capacitor, registerPlugin } from "@capacitor/core";
import pdfMake from "pdfmake/build/pdfmake";
import fonts from "pdfmake/build/vfs_fonts";
import type {
  Content,
  TableCell,
  TDocumentDefinitions,
} from "pdfmake/interfaces";
import { buildTaskReport, type TaskReportEntry } from "@shared/taskReport";

pdfMake.addVirtualFileSystem(fonts);
const teal = "#086C66";
const ink = "#142F42";
const muted = "#486577";
const date = (value: Date | string) =>
  new Date(value).toLocaleDateString("pt-BR");
const timestamp = (value: Date) =>
  date(value) +
  " às " +
  value.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

function table(
  columns: string[],
  widths: (number | "*")[],
  rows: TableCell[][],
  section?: string
): Content {
  const heads: TableCell[][] = [];
  if (section)
    heads.push([
      {
        text: section,
        colSpan: columns.length,
        color: teal,
        fontSize: 12,
        bold: true,
      },
      ...columns.slice(1).map(() => ({})),
    ]);
  heads.push(
    columns.map(text => ({
      text,
      bold: true,
      color: "#FFFFFF",
      fillColor: ink,
      fontSize: 9,
    }))
  );
  return {
    margin: [0, 12, 0, 4],
    table: { headerRows: heads.length, widths, body: [...heads, ...rows] },
    layout: {
      hLineWidth: () => 0,
      vLineWidth: () => 0,
      paddingLeft: () => 7,
      paddingRight: () => 7,
      paddingTop: () => 7,
      paddingBottom: () => 7,
      fillColor: i =>
        i >= heads.length && (i - heads.length) % 2 === 0 ? "#EFF5F6" : null,
    },
  };
}

export async function downloadTaskReport(
  tasks: TaskReportEntry[],
  room: string,
  selectedKeys?: string[]
) {
  const report = buildTaskReport(tasks, new Date(), selectedKeys);
  const { totals, people, range, recent } = report;
  const title = "Relatório de Tarefas";
  const content: Content[] = [
    { text: title, fontSize: 26, bold: true },
    {
      text: selectedKeys
        ? room +
          " · " +
          (people.length === 1
            ? people[0].name
            : people.length + " responsáveis selecionados")
        : room,
      fontSize: 15,
      color: teal,
      bold: true,
      margin: [0, 5, 0, 12],
    },
    { text: "Últimos 30 dias", fontSize: 11, bold: true },
    {
      text: timestamp(range.start) + " até " + timestamp(range.end),
      color: muted,
      margin: [0, 3, 0, 14],
    },
    {
      columns: [
        { label: "Criadas", value: totals.created },
        { label: "Concluídas", value: totals.done },
        { label: "Criadas e concluídas", value: totals.both },
        { label: "Em aberto hoje", value: totals.pending },
      ].map(({ label, value }) => ({
        stack: [
          { text: String(value), fontSize: 23, bold: true, color: teal },
          { text: label, fontSize: 9, color: muted },
        ],
      })),
    },
    {
      text: "Resumo por responsável",
      fontSize: 15,
      bold: true,
      margin: [0, 26, 0, 0],
    },
    people.length
      ? table(
          ["Responsável", "Criadas", "Concluídas", "Ambas¹", "Em aberto"],
          ["*", 52, 63, 48, 58],
          people.map(person => [
            person.name,
            String(person.created),
            String(person.done.length),
            String(person.both),
            String(person.pending.length),
          ])
        )
      : {
          text: "Nenhuma criação ou conclusão no período e nenhuma tarefa em aberto.",
          margin: [0, 10, 0, 0],
        },
    {
      text: "¹ Ambas indica tarefas criadas e concluídas dentro do período. Cada uma já está incluída nas duas primeiras contagens.",
      color: muted,
      margin: [0, 12, 0, 6],
    },
    {
      text: "As conclusões incluem tarefas criadas antes do período. As pendências incluem todas as tarefas em aberto, da mais antiga à mais recente.",
      color: muted,
    },
  ];

  for (const person of people) {
    content.push(
      {
        text: "RESPONSÁVEL",
        pageBreak: "before",
        fontSize: 9,
        bold: true,
        color: teal,
        characterSpacing: 1,
      },
      { text: person.name, fontSize: 22, bold: true, margin: [0, 3, 0, 6] },
      { text: room, color: muted },
      {
        text: `Criadas: ${person.created}     Concluídas: ${person.done.length}     Criadas e concluídas: ${person.both}     Em aberto: ${person.pending.length}`,
        bold: true,
        margin: [0, 10, 0, 5],
      },
      {
        text: "Datas de criação em destaque indicam tarefas criadas nos últimos 30 dias.",
        fontSize: 9,
        color: muted,
      }
    );
    const list = (
      label: string,
      rows: TaskReportEntry[],
      kind: "done" | "open" | "other"
    ) => {
      if (!rows.length) {
        content.push({
          text: label + " · 0",
          color: muted,
          margin: [7, 18, 0, 0],
          bold: true,
        });
        return;
      }
      const open = kind === "open";
      content.push(
        table(
          [
            "Nº",
            "Atividade",
            "Criação",
            ...(open ? [] : [kind === "done" ? "Conclusão" : "Situação"]),
          ],
          open ? [33, "*", 70] : [33, "*", 70, 78],
          rows.map(t => [
            String(t.taskNumber),
            t.description,
            {
              text: date(t.createdAt),
              bold: recent.has(t),
              color: recent.has(t) ? teal : muted,
            },
            ...(open
              ? []
              : [
                  kind === "done"
                    ? date(t.completedAt!)
                    : t.status === "cancelled"
                      ? "Cancelada"
                      : "Conclusão sem data",
                ]),
          ]),
          person.name + "  /  " + label + " · " + rows.length
        )
      );
    };
    list("Concluídas nos últimos 30 dias", person.done, "done");
    list("Pendentes de qualquer data", person.pending, "open");
    if (person.other.length)
      list("Outras criações do período", person.other, "other");
  }
  const document: TDocumentDefinitions = {
    info: { title: title + " - " + report.date, author: "ChaTask" },
    pageSize: "A4",
    pageMargins: [38, 65, 38, 58],
    defaultStyle: { fontSize: 10, color: ink, lineHeight: 1.18 },
    header: {
      margin: [38, 26, 38, 0],
      columns: [
        { text: "ChaTask", color: teal, bold: true, fontSize: 13 },
        {
          text: "Gerado em " + timestamp(range.end),
          alignment: "right",
          color: muted,
          fontSize: 9,
        },
      ],
    },
    footer: (page, count) => ({
      margin: [38, 20, 38, 0],
      color: muted,
      fontSize: 9,
      columns: [
        { text: title + " · " + report.date },
        { text: `Página ${page} de ${count}`, alignment: "right" },
      ],
    }),
    content,
  };
  const pdf = pdfMake.createPdf(document);
  if (Capacitor.getPlatform() === "ios") {
    const share = registerPlugin<{
      present(options: { fileName: string; base64: string }): Promise<void>;
    }>("TaskReportShare");
    await share.present({
      fileName: report.fileName,
      base64: await pdf.getBase64(),
    });
    return;
  }
  await pdf.download(report.fileName);
}
