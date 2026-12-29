import type { AnalysisResult } from "./models";
import { output } from "./analysis";

export const sectionHeadings: Record<string, string> = {
  scope: "Project overview",
  target_user: "Target audience",
  objective: "Objectives",
  feature: "Functional requirements",
  deliverable: "Confirmed features",
  integration: "Integrations",
  budget: "Budget",
  deadline: "Timeline",
  milestone: "Milestones",
  responsibility: "Responsibilities",
  constraint: "Technical constraints",
  dependency: "Client resources and dependencies",
  design: "Design preferences",
};

export function briefDocument(
  result: AnalysisResult,
  done: string[],
  includePending = true,
) {
  const { brief, checklist } = output(result, done);
  const sections = new Map<string, { id: string; description: string }[]>();
  function add(heading: string, row: { id: string; description: string }) {
    const rows = sections.get(heading) ?? [];
    rows.push(row);
    sections.set(heading, rows);
  }
  const approved = result.requirements.filter(
    (r) => !r.rejected && !r.excluded && r.classification === "confirmed",
  );
  const overview = approved.some((r) => r.category === "scope")
    ? undefined
    : approved.find((r) => r.category === "deliverable");
  for (const item of result.requirements) {
    if (item.rejected) continue;
    if (item.classification === "confirmed")
      add(
        item.excluded
          ? "Explicit exclusions"
          : item === overview
            ? "Project overview"
            : (sectionHeadings[item.category ?? ""] ??
              "Confirmed requirements"),
        item,
      );
  }
  for (const item of result.exclusions ?? []) add("Explicit exclusions", item);
  for (const item of result.requirements) {
    if (
      includePending &&
      !item.rejected &&
      item.classification !== "confirmed"
    ) {
      const open = result.questions.filter(
        (q) =>
          q.requirementId === item.id &&
          !result.answers.some((a) => a.questionId === q.id && !a.pending),
      );
      const notes = result.answers
        .filter((a) =>
          result.questions.some(
            (q) => q.id === a.questionId && q.requirementId === item.id,
          ),
        )
        .filter((a) => a.text)
        .map((a) => a.text);
      add("Pending Client Decisions", {
        id: item.id,
        description: [
          item.description,
          ...open.map((q) => q.prompt),
          ...notes,
        ].join(" "),
      });
    }
  }
  const groups = [...sections].sort(
    ([a], [b]) =>
      Number(b === "Project overview") - Number(a === "Project overview"),
  );
  const listText = checklist
    .map((row) => (row.done ? "[x] " : "[ ] ") + row.description)
    .join("\n");
  const text = [
    brief.title,
    ...groups.map(
      ([name, rows]) =>
        name + "\n" + rows.map((row) => "• " + row.description).join("\n"),
    ),
    "Deliverables checklist\n" + (listText || "No confirmed deliverables yet."),
  ].join("\n\n");
  return { title: brief.title, groups, checklist, listText, text };
}

export async function downloadBrief(doc: ReturnType<typeof briefDocument>) {
  const [{ default: pdf }, { default: fonts }] = await Promise.all([
    import("pdfmake/build/pdfmake"),
    import("pdfmake/build/vfs_fonts"),
  ]);
  pdf.addVirtualFileSystem(fonts);
  const groups = [
    ...doc.groups.map(([name, rows]) => ({
      name,
      lines: rows.map((row) => row.description),
    })),
    {
      name: "Deliverables checklist",
      lines: doc.listText
        .split("\n")
        .map((line) => line || "No confirmed deliverables yet."),
    },
  ];
  await pdf
    .createPdf({
      info: { title: doc.title },
      pageSize: "A4",
      background: (_page, size) => ({
        canvas: [
          {
            type: "rect",
            x: 0,
            y: 0,
            w: size.width,
            h: size.height,
            color: "#fffdf8",
          },
        ],
      }),
      pageMargins: [50, 62, 50, 54],
      defaultStyle: { fontSize: 11, lineHeight: 1.3, color: "#302e2b" },
      header: {
        text: "BriefReady  /  Project brief",
        margin: [50, 28, 0, 0],
        fontSize: 9,
        color: "#874021",
      },
      footer: (page, total) => ({
        text: page + " / " + total,
        alignment: "right",
        margin: [0, 14, 50, 0],
        fontSize: 9,
      }),
      content: [
        {
          text: doc.title,
          wordBreak: /\S{24}/u.test(doc.title) ? "break-all" : "normal",
          bold: true,
          fontSize: 26,
        },
        {
          text:
            "Generated " +
            new Date().toLocaleDateString(undefined, { dateStyle: "long" }),
          fontSize: 10,
          color: "#874021",
          margin: [0, 5, 0, 10],
        },
        ...groups.flatMap((group) => [
          {
            text: group.name,
            headlineLevel: 1,
            fontSize: 15,
            bold: true,
            margin: [0, 18, 0, 6] as [number, number, number, number],
          },
          ...group.lines.map((text) => ({
            text,
            wordBreak: /\S{40}/u.test(text)
              ? ("break-all" as const)
              : ("normal" as const),
            margin: [0, 0, 0, 5] as [number, number, number, number],
          })),
        ]),
      ],
      pageBreakBefore: (node, context) =>
        node.headlineLevel === 1 &&
        context.getFollowingNodesOnPage().length === 0,
    })
    .download(
      "BriefReady-" +
        (doc.title
          .normalize("NFKC")
          .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
          .slice(0, 90)
          .replace(/^-+|-+$/g, "") || "Project") +
        "-Project-Brief.pdf",
    );
}
