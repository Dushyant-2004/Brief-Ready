import type { AnalysisResult } from "./models";
import { output } from "./analysis";

const headings: Record<string, string> = {
  scope: "Project overview",
  target_user: "Project overview",
  objective: "Objectives",
  feature: "Features and functionality",
  integration: "Features and functionality",
  budget: "Budget",
  deadline: "Timeline",
  milestone: "Timeline",
  responsibility: "Responsibilities",
  constraint: "Technical constraints",
  dependency: "Dependencies",
  design: "Design preferences",
};

export function briefDocument(
  result: AnalysisResult,
  done: string[],
  excluded: Set<string>,
) {
  const { brief, checklist: deliverables } = output(result, done);
  const checklist = deliverables.filter((row) => !excluded.has(row.id));
  const sections = new Map<string, { id: string; description: string }[]>();
  function add(heading: string, row: { id: string; description: string }) {
    const rows = sections.get(heading) ?? [];
    rows.push(row);
    sections.set(heading, rows);
  }
  for (const item of result.requirements) {
    if (item.rejected) continue;
    if (item.classification === "confirmed")
      add(
        excluded.has(item.id)
          ? "Explicit exclusions"
          : (headings[item.category ?? ""] ?? "Confirmed requirements"),
        item,
      );
  }
  for (const item of result.exclusions ?? []) add("Explicit exclusions", item);
  for (const item of result.requirements) {
    if (!item.rejected && item.classification !== "confirmed")
      add("Unresolved decisions", item);
  }
  const overview = result.requirements.find(
    (r) =>
      !r.rejected &&
      r.classification === "confirmed" &&
      r.category === "deliverable" &&
      !excluded.has(r.id),
  );
  if (overview && !sections.has("Project overview"))
    add("Project overview", overview);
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
        { text: doc.title, bold: true, fontSize: 26 },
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
            margin: [0, 0, 0, 5] as [number, number, number, number],
          })),
        ]),
      ],
      pageBreakBefore: (node, context) =>
        node.headlineLevel === 1 &&
        context.getFollowingNodesOnPage().length === 0,
    })
    .download(
      (doc.title
        .replace(/[^\p{L}\p{N} -]/gu, "")
        .trim()
        .slice(0, 90) || "Project brief") + ".pdf",
    );
}
