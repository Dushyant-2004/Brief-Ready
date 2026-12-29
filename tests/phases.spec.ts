import { expect, test } from "@playwright/test";
import { buildAnalysisResult } from "../src/server/ai/analyze-request";
import { providerAnalysisSchema } from "../src/server/ai/analysis-schema";

const empty = {
  projectTitle: "Project",
  summary: "Invented summary",
  confirmedRequirements: [],
  unclearRequirements: [],
  missingInformation: [],
  contradictions: [],
  exclusions: [],
  clarificationQuestions: [],
};
function extraction(request: string, rows: string[][]) {
  const confirmedRequirements = rows.map(([category, sourceQuote], i) => ({
    id: "r" + i,
    category,
    description: sourceQuote,
    sourceQuote,
  }));
  return buildAnalysisResult(
    request,
    providerAnalysisSchema.parse({ ...empty, confirmedRequirements }),
  );
}

const cases: [string, string, string[][], string[]][] = [
  [
    "bakery",
    "Build a bakery website. Maybe add ordering. Can we launch by Friday?",
    [
      ["scope", "Build a bakery website"],
      ["feature", "ordering"],
      ["deadline", "by Friday"],
    ],
    ["confirmed", "unclear", "unclear"],
  ],
  [
    "clothing shop",
    "We need online payments. Maybe add a wishlist. My budget is around ₹40,000. I prefer Razorpay but alternatives are fine. I might need a mobile app later.",
    [
      ["feature", "online payments"],
      ["feature", "wishlist"],
      ["budget", "₹40,000"],
      ["integration", "Razorpay"],
      ["scope", "mobile app"],
    ],
    ["confirmed", "unclear", "unclear", "unclear", "unclear"],
  ],
  [
    "portfolio exclusions",
    "Build a portfolio. No login. Do not include payments. No dashboards.",
    [
      ["deliverable", "Build a portfolio"],
      ["feature", "login"],
      ["feature", "payments"],
      ["feature", "dashboards"],
    ],
    ["confirmed"],
  ],
  [
    "minimal",
    "Build me a modern website.",
    [["scope", "Build me a modern website."]],
    ["confirmed"],
  ],
  [
    "production milestones",
    "Client supplies the images. Studio edits the film. Use Vimeo. Deliver rough cut by Monday. Deliver final cut by Friday.",
    [
      ["responsibility", "Client supplies the images"],
      ["responsibility", "Studio edits the film"],
      ["integration", "Use Vimeo"],
      ["milestone", "Deliver rough cut by Monday"],
      ["milestone", "Deliver final cut by Friday"],
    ],
    Array(5).fill("confirmed"),
  ],
  [
    "mobile, design, video and marketing",
    "Design a logo. Build an Android app. Edit the promo video. Run the campaign if approved.",
    [
      ["deliverable", "Design a logo"],
      ["deliverable", "Build an Android app"],
      ["deliverable", "Edit the promo video"],
      ["feature", "Run the campaign"],
    ],
    ["confirmed", "confirmed", "confirmed", "unclear"],
  ],
  [
    "Hindi-English",
    "हमें logo चाहिए। Shayad add animation.",
    [
      ["deliverable", "हमें logo चाहिए"],
      ["feature", "animation"],
    ],
    ["confirmed", "unclear"],
  ],
];
for (const [name, request, rows, expected] of cases) {
  test("provider fixture classification: " + name, () => {
    const result = extraction(request, rows);
    expect(result.requirements.map((r) => r.classification)).toEqual(expected);
    expect(result.summary).not.toContain("Invented");
    for (const r of result.requirements)
      expect(request.slice(r.evidence!.start, r.evidence!.end)).toBe(
        r.evidence!.quote,
      );
    if (name === "portfolio exclusions")
      expect(result.exclusions).toHaveLength(3);
  });
}

test("recovers an omitted optional feature with its exact client quote", () => {
  const input = "Build a bakery website with a menu. Maybe add online ordering.";
  const result = extraction(input, [["deliverable", "Build a bakery website with a menu."]]);
  expect(result.requirements).toHaveLength(2);
  expect(result.requirements[1]).toMatchObject({
    classification: "unclear",
    evidence: { quote: "Maybe add online ordering.", start: 36, end: input.length },
  });
});

test("keeps conditions and decimal prices together in the quoted evidence", () => {
  const input = "Build a site. Maybe spend $49.95 per month on hosting. Include backups.";
  const result = extraction(input, [["budget", "95 per month"], ["feature", "Include backups."]]);
  expect(result.requirements[0]).toMatchObject({
    classification: "unclear",
    evidence: { quote: "Maybe spend $49.95 per month on hosting.", start: 14 },
    description: "Maybe spend $49.95 per month on hosting.",
  });
  expect(result.requirements[1].classification).toBe("confirmed");
});

test("competing fixed budgets and launch dates retain both sides", () => {
  const rows = [
    ["budget", "Budget is ₹30,000"],
    ["budget", "Budget is ₹40,000"],
    ["deadline", "Launch on Monday"],
    ["deadline", "Launch on Friday"],
  ];
  const result = extraction(rows.map((r) => r[1]).join(". "), rows);
  expect(result.requirements).toHaveLength(2);
  expect(result.questions).toHaveLength(2);
  for (const r of result.requirements) {
    expect(r.references).toHaveLength(2);
    expect(r.classification).toBe("unclear");
  }
});

test("repeated phrases resolve by occurrence including UTF-16 offsets", () => {
  const text = "🧵 Maybe add tags. We require tags.";
  const rows = [1, 2].map((i) => ({
    id: "r" + i,
    category: "feature",
    sourceQuote: "tags",
    sourceOccurrence: i,
    description: "Tags " + (i === 1 ? "suggested" : "required"),
  }));
  const result = buildAnalysisResult(
    text,
    providerAnalysisSchema.parse({ ...empty, confirmedRequirements: rows }),
  );
  expect(result.requirements.map((r) => r.classification)).toEqual([
    "unclear",
    "confirmed",
  ]);
  expect(result.requirements[1].evidence?.start).toBe(text.lastIndexOf("tags"));
});

test("manual checklist, uncertain answer, copy failure and answer reversal", async ({
  page,
}) => {
  await page.goto("/workspace?example=bakery");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Analyse request").click();
  await button("Continue to Client Questions →").click();
  await page.getByLabel("Enter a custom response").check();
  await page.getByLabel("Client’s answer").fill("maybe later");
  await button("Record Client Response").click();
  await expect(page.getByText("0 answered · 4 pending")).toBeVisible();
  await page.getByLabel(/Include in scope/).check();
  await button("Record Client Response").click();
  await button("Continue to Final Brief →").click();
  await expect(
    page.getByLabel("Support online ordering.", { exact: true }),
  ).toBeVisible();
  await button("Edit Brief").click();
  await page
    .getByLabel("Manually confirmed information")
    .fill("Hand over the signed proof.");
  await button("Add checklist item").click();
  await page.getByLabel("Hand over the signed proof.", { exact: true }).check();
  await button("Finish Editing").click();
  await button("Back to Clarification").click();
  await page.getByLabel(/Exclude from scope/).check();
  await button("Record Client Response").click();
  await button("Continue to Final Brief →").click();
  await expect(
    page.getByLabel("Support online ordering.", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByLabel("Hand over the signed proof.", { exact: true }),
  ).toBeChecked();
  await page.evaluate(() =>
    Object.defineProperty(navigator.clipboard, "writeText", {
      value: () => Promise.reject(new Error("denied")),
    }),
  );
  await button("Copy Brief").click();
  await expect(page.getByText(/Clipboard access failed/)).toBeVisible();
});

test("an inclusion and its explicit exclusion become one decision", () => {
  const result = extraction("Include login. Do not include login.", [
    ["feature", "Include login"],
    ["feature", "Do not include login"],
  ]);
  expect(result.requirements).toHaveLength(1);
  expect(result.requirements[0]).toMatchObject({
    classification: "unclear",
    conflict: true,
    negativeOptions: ["Do not include login."],
  });
  expect(result.exclusions).toBeUndefined();
});

test("export wraps long text, omits pending decisions on request and recovers from download failure", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const title = "Édition / " + "Client".repeat(18);
  const input = "Budget ₹35,000. Maybe print brochures.";
  const requirements = [
    {
      id: "b",
      category: "budget",
      description: "Approved budget ₹35,000.",
      classification: "confirmed",
      deliverable: false,
    },
    {
      id: "u",
      category: "feature",
      description: "Print brochures.",
      classification: "unclear",
      deliverable: true,
    },
  ];
  await page.route("**/api/analyze", (route) =>
    route.fulfill({
      json: {
        request: { id: "r", title, text: input },
        requirements,
        questions: [],
        answers: [],
      },
    }),
  );
  await page.goto("/workspace");
  await page.getByLabel("Original request").fill(input);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Analyse request").click();
  await button("Continue to Client Questions →").click();
  await button("Skip for now").click();
  await page.getByLabel("Include pending decisions in PDF").uncheck();
  await page.evaluate(() => {
    const create = URL.createObjectURL;
    URL.createObjectURL = function (blob) {
      URL.createObjectURL = create;
      if (blob instanceof Blob && blob.type === "application/pdf")
        throw Error("Simulated download failure");
      return create.call(URL, blob);
    };
  });
  await button("Download PDF").click();
  await expect(
    page.getByText("PDF export failed. Please try again."),
  ).toBeVisible();
  const download = page.waitForEvent("download");
  await button("Download PDF").click();
  await (await download).saveAs(info.outputPath("verified-currency.pdf"));
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await button("Edit Brief").click();
  await page.getByLabel("Project title").fill("Discarded title");
  await button("Cancel brief edits").click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
});

test("all rejected and reopened decisions stay out of the brief", async ({
  page,
}) => {
  await page.route("**/api/analyze", (route) =>
    route.fulfill({
      json: {
        request: { id: "r", title: "Campaign", text: "Create posters." },
        requirements: [
          {
            id: "r1",
            description: "Create posters.",
            category: "feature",
            deliverable: true,
            classification: "confirmed",
          },
        ],
        answers: [],
        questions: [],
      },
    }),
  );
  await page.goto("/workspace");
  await page.getByLabel("Original request").fill("Create posters.");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Analyse request").click();
  await button("Create posters.").click();
  await button("Mark pending").click();
  await button("Continue to Client Questions →").click();
  await page.getByLabel(/Include in scope/).check();
  await button("Record Client Response").click();
  await expect(page.getByText("1 answered · 0 pending")).toBeVisible();
  await page.getByRole("button", { name: /Review Analysis$/ }).click();
  await button("Reject").click();
  await button("Continue to Client Questions →").click();
  await expect(
    page.getByRole("heading", { name: "No client questions remain" }),
  ).toBeVisible();
  await button("Continue to Final Brief →").click();
  await expect(page.getByText("No requirements confirmed yet.")).toBeVisible();
  await expect(page.getByText("No confirmed deliverables yet.")).toBeVisible();
});

test("duplicate provider ids are tolerated and absent decisions carry no quote", () => {
  const row = {
    id: "same",
    category: "feature",
    description: "Display a menu.",
    sourceQuote: "Display a menu.",
  };
  const provider = providerAnalysisSchema.parse({
    ...empty,
    confirmedRequirements: [row, row],
  });
  const duplicated = buildAnalysisResult("Display a menu.", provider);
  expect(duplicated.requirements).toHaveLength(1);
  expect(duplicated.requirements[0]).toMatchObject({
    classification: "confirmed",
    description: "Display a menu.",
  });
  const result = buildAnalysisResult(
    "Build a site without login.",
    providerAnalysisSchema.parse({
      ...empty,
      confirmedRequirements: [
        {
          ...row,
          description: "Build a site.",
          sourceQuote: "Build a site without login.",
        },
      ],
      missingInformation: [
        {
          id: "m",
          description: "Target audience",
          category: "target_user",
          impact: "Affects the design.",
        },
      ],
    }),
  );
  expect(result.requirements[0]).toMatchObject({
    classification: "confirmed",
    description: "Build a site",
  });
  expect(result.exclusions?.[0].evidence?.quote).toBe("without login.");
  expect(result.requirements[1].evidence).toBeUndefined();
});
