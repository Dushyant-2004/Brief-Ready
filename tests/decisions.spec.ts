import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { buildAnalysisResult } from "../src/server/ai/analyze-request";
import { providerAnalysisSchema } from "../src/server/ai/analysis-schema";
import { briefDocument } from "../src/lib/brief-document";
import {
  normalizeQuestion,
  questionsFor,
  recordDecision,
  resolveAnswer,
  restoreReview,
  reviewedState,
} from "../src/lib/decisions";
import type {
  AnalysisResult,
  DecisionType,
  ExtractedRequirement,
} from "../src/lib/models";

const fitness =
  "We need a fitness studio website with class bookings and trainer profiles. Maybe add online payments later. No mobile app. Our maximum budget is ₹75,000. Can we launch by Friday?";
const expected = [
  "Develop the fitness studio website.",
  "Implement class booking functionality.",
  "Create trainer profile pages.",
];
function scenario(subject: string) {
  const feature: ExtractedRequirement = {
    id: "parent",
    description: "Include " + subject + ".",
    category: "feature",
    classification: "unclear",
    deliverable: true,
  };
  const question = normalizeQuestion(
    {
      id: "q",
      requirementId: "parent",
      prompt: "Should we include " + subject + "?",
      priority: "high",
      subject,
    },
    feature,
  );
  const initial: AnalysisResult = {
    request: { id: "project", text: subject, title: subject },
    requirements: [feature],
    questions: [question],
    answers: [],
    exclusions: [{ id: "x", description: "No analytics." }],
  };
  return { feature, question, initial };
}
for (const [project, subject, mode] of [
  ["e-commerce website", "wishlist", "no"],
  ["portfolio", "authentication", "no"],
  ["mobile project", "mobile application", "later"],
  ["film production", "additional camera shoot", "no"],
])
  test(project + " keeps the optional feature outside current scope", () => {
    const { initial, feature, question } = scenario(subject);
    const state = reviewedState(
      recordDecision(initial, question, feature, mode, mode),
    );
    const doc = briefDocument(state, []);
    expect(doc.checklist).toEqual([]);
    expect(state.summary).toBe("");
    expect(
      doc.groups
        .find(
          ([heading]) =>
            heading ===
            (mode === "later" ? "Deferred features" : "Explicit exclusions"),
        )?.[1][0]
        .description.toLowerCase(),
    ).toContain(subject);
    expect(doc.text).not.toContain(question.prompt);
  });

for (const [category, type, prompt, subject, state, statement] of [
  [
    "budget",
    "budget_confirmation",
    "Is ₹50,000 your maximum budget?",
    "₹50,000",
    "pending",
    "Maximum budget requires confirmation.",
  ],
  [
    "deadline",
    "deadline_confirmation",
    "Is Friday a fixed deadline?",
    "Friday",
    "confirmed",
    "Timeline is flexible.",
  ],
  [
    "responsibility",
    "responsibility_confirmation",
    "Will the client provide images?",
    "images",
    "pending",
    "The client will not supply images.",
  ],
] as const)
  test(category + " negative decision retains its meaning", () => {
    const { feature, question, initial } = scenario(subject);
    Object.assign(feature, { category });
    const q = normalizeQuestion({ ...question, type, prompt }, feature);
    const result = reviewedState(
      recordDecision({ ...initial, questions: [q] }, q, feature, "no", "no"),
    );
    expect(result.answers[0].state).toBe(state);
    const doc = briefDocument(result, []);
    expect(doc.checklist).toEqual([]);
    expect(doc.text).toContain(statement);
    expect(doc.text).not.toContain(prompt);
  });
test("answer transitions retain history, explicit exclusions, and independent checklist edits", () => {
  const { feature, question, initial } = scenario("online payments");
  initial.requirements.push({
    ...feature,
    id: "independent",
    manual: true,
    description: "Reconcile cash payments.",
    checklistWording: "Audit cash payments.",
    classification: "confirmed",
  });
  let stored = initial;
  for (const [mode, text, state] of [
    ["yes", "yes", "confirmed"],
    ["no", "no", "excluded"],
    ["yes", "yes", "confirmed"],
    ["pending", "", "pending"],
    ["no", "no", "excluded"],
    ["later", "later", "deferred"],
    ["yes", "yes", "confirmed"],
    ["custom", "depends on the venue", "needs_review"],
    ["no", "no", "excluded"],
  ]) {
    stored = recordDecision(stored, question, feature, mode, text);
    const view = reviewedState(stored);
    expect(view.answers).toHaveLength(1);
    expect(view.answers[0].state).toBe(state);
    const doc = briefDocument(view, ["independent"]);
    expect(doc.checklist).toHaveLength(state === "confirmed" ? 2 : 1);
    expect(doc.listText).toContain("[x] Audit cash payments.");
    expect(doc.text).toContain("No analytics.");
    expect(doc.text).not.toContain(question.prompt);
  }
  expect(stored.answers[0].history).toHaveLength(8);
});
test("previously saved compound Q&A is replayed without exporting its transcript", () => {
  const { feature, initial, question } = scenario("online payments");
  const old = {
    ...question,
    prompt:
      "Do you want online payments at launch, or should they be deferred?",
  };
  const transcript = old.prompt + " — No.";
  const saved = {
    ...initial,
    questions: [old],
    answers: [{ questionId: old.id, text: transcript }],
    requirements: [
      {
        ...feature,
        classification: "confirmed" as const,
        description: transcript,
      },
    ],
  };
  const fixed = restoreReview(saved, [feature]);
  expect(fixed.answers[0].history?.[0].text).toBe(transcript);
  expect(briefDocument(reviewedState(fixed), []).text).not.toContain(
    transcript,
  );
  expect(fixed.requirements[0].excluded).toBe(true);
});
test("restoring a parent retains the child choice for revalidation and preserves conflicting wording", () => {
  const { feature, question, initial } = scenario("online payments");
  const provider = {
    ...feature,
    id: "gateway",
    classification: "missing" as const,
    category: "integration",
    description: "Provider",
    dependsOn: [feature.id],
  };
  const child = normalizeQuestion(
    {
      id: "gateway-q",
      requirementId: provider.id,
      prompt: "Which payment provider?",
      priority: "medium",
      type: "single_choice",
      subject: "Provider",
      requirementTemplate: "Process online payments using {value}.",
      checklistTemplate: "Integrate {value} payment processing.",
    },
    provider,
  );
  initial.requirements.push(provider);
  initial.questions.push(child);
  let stored = recordDecision(initial, question, feature, "yes", "yes");
  stored = recordDecision(stored, child, provider, "custom", "Razorpay");
  expect(briefDocument(reviewedState(stored), []).listText).toContain(
    "Integrate Razorpay payment processing.",
  );
  stored.requirements[0] = {
    ...stored.requirements[0],
    generatedWording: "Include online payments.",
    description: "Use the signed payment specification.",
  };
  stored = recordDecision(stored, question, feature, "no", "no");
  expect(reviewedState(stored).questions.map((q) => q.id)).toEqual([
    question.id,
  ]);
  expect(stored.requirements[0].reviewNote).toContain(
    "signed payment specification",
  );
  expect(briefDocument(reviewedState(stored), []).text).not.toContain(
    "Razorpay",
  );
  stored = recordDecision(stored, question, feature, "yes", "yes");
  expect(
    reviewedState(stored).answers.find((a) => a.questionId === child.id),
  ).toMatchObject({ state: "needs_review", text: "Razorpay" });
  expect(briefDocument(reviewedState(stored), []).listText).not.toContain(
    "Razorpay",
  );
  stored = recordDecision(stored, child, provider, "custom", "Razorpay");
  expect(briefDocument(reviewedState(stored), []).listText).toContain(
    "Integrate Razorpay payment processing.",
  );
  stored.requirements[0].rejected = true;
  expect(reviewedState(stored).questions).toEqual([]);
  stored.requirements[0].rejected = false;
  expect(reviewedState(stored).questions).toHaveLength(2);
});
test("generated questions and structured controls agree on semantics", () => {
  const { feature, initial, question } = scenario("animation");
  expect(questionsFor({ ...initial, questions: [] })[0].type).toBe("feature");
  for (const [type, text, wanted] of [
    ["numeric", "three", "needs_review"],
    ["numeric", "3", "confirmed"],
    ["date", "2027-02-30", "needs_review"],
    ["budget", "15000 INR", "confirmed"],
    ["multiple_choice", "A\nB", "confirmed"],
    ["multiple_choice", "A\nX", "needs_review"],
  ] as const) {
    expect(
      resolveAnswer(
        { ...question, type: type as DecisionType, options: ["A", "B"] },
        feature,
        type,
        text,
      ).state,
    ).toBe(wanted);
  }
});

for (const width of [1440, 375])
  test(
    "fitness studio complete clipboard and PDF journey at " + width + "px",
    async ({ page }, info) => {
      // Isolate this simulated client from the existing rate-limit and workspace journeys.
      await page.setExtraHTTPHeaders({
        "x-forwarded-for": width === 375 ? "192.0.2.51" : "192.0.2.52",
      });
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/workspace");
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      await page.evaluate(
        (text) => navigator.clipboard.writeText(text),
        fitness,
      );
      await button("Paste").click();
      await expect(page.getByLabel("Original request")).toHaveValue(fitness);
      await button("Analyse request").click();
      await button("Continue to Client Questions →").click();
      const heading = page.getByRole("heading", {
        name: /Should the project include online payments at launch/,
      });
      await expect(heading).toBeVisible();
      for (const mode of ["no", "yes", "no"]) {
        await page
          .getByLabel(mode === "no" ? /Exclude from scope/ : /Include in scope/)
          .check();
        await button("Record Client Response").click();
        await button("View All Questions").click();
        await expect(page.locator(".question-index")).toBeVisible();
        if (mode === "yes")
          await expect(page.locator(".question-index")).toContainText(
            "Which payment provider",
          );
        else
          await expect(page.locator(".question-index")).not.toContainText(
            "Which payment provider",
          );
        await button("View All Questions").click();
        await button("Continue to Final Brief →").click();
        const paper = page.locator(".brief-paper");
        await expect(paper).toContainText("No mobile app.");
        await button("Copy Brief").click();
        const brief = await page.evaluate(() => navigator.clipboard.readText());
        await button("Copy Checklist").click();
        const checklist = await page.evaluate(() =>
          navigator.clipboard.readText(),
        );
        const lines = [
          ...expected,
          ...(mode === "yes" ? ["Implement online payments."] : []),
        ];
        expect(checklist.split(/\r?\n/)).toEqual([
          "Deliverables checklist",
          ...lines.map((s) => "[ ] " + s),
        ]);
        expect(brief).toContain(checklist);
        expect(brief).not.toContain("Decision whether online payments");
        expect(brief).not.toContain(
          "Exact calendar date for the desired launch (which Friday).",
        );
        expect(brief).not.toContain("Should the project include");
        if (mode === "no") {
          await expect(paper).toContainText(
            "Online payments are excluded from the current scope.",
          );
          expect(brief).not.toContain("Payment provider");
        } else {
          expect(brief).toContain("Customers can pay online.");
          expect(brief).not.toContain("Online payments are excluded");
        }
        const download = page.waitForEvent("download");
        await button("Download PDF").click();
        const path = info.outputPath("fitness-" + mode + ".pdf");
        await (await download).saveAs(path);
        const windowsTool = "C:/Program Files/Git/mingw64/bin/pdftotext.exe";
        const pdf = execFileSync(
          existsSync(windowsTool) ? windowsTool : "pdftotext",
          ["-enc", "UTF-8", path, "-"],
          { encoding: "utf8" },
        ).replace(/\s+/g, " ");
        for (const line of lines) expect(pdf).toContain(line);
        expect(pdf).toContain("75,000");
        expect(pdf).not.toContain("Should the project include");
        if (mode === "no") {
          expect(pdf).toContain(
            "Online payments are excluded from the current scope.",
          );
          expect(pdf).not.toContain("Implement online payments.");
        }
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        await button("Back to Clarification").click();
      }
    },
  );

for (const [parent, child] of [
  ["Authentication", "Login provider"],
  ["Mobile app", "Supported platforms"],
  ["Shipping", "Delivery provider"],
  ["Notifications", "Notification channels"],
  ["Subscriptions", "Billing cycle"],
  ["AI transcription", "Model preference"],
]) {
  test(parent + " gates only its linked decisions", () => {
    const { initial, feature, question } = scenario(parent);
    initial.requirements.push({
      ...feature,
      id: "child",
      description: child,
      dependsOn: [feature.id],
      classification: "missing",
    });
    const yes = recordDecision(initial, question, feature, "yes", "yes");
    expect(reviewedState(yes).requirements.map((r) => r.description)).toContain(
      child,
    );
    for (const mode of ["no", "later", "pending"]) {
      const view = reviewedState(
        recordDecision(yes, question, feature, mode, mode),
      );
      expect(view.requirements.map((r) => r.description)).not.toContain(child);
      expect(view.questions.map((q) => q.requirementId)).not.toContain("child");
    }
  });
}
test("explicit exclusion blocks a provider's duplicate feature and its dependent questions", () => {
  const result = buildAnalysisResult(
    "Build a portfolio. No authentication.",
    providerAnalysisSchema.parse({
      exclusions: [
        {
          id: "excluded",
          decisionKey: "auth",
          description: "No authentication.",
          sourceQuote: "No authentication.",
        },
      ],
      missingInformation: [
        {
          id: "auth",
          decisionKey: "auth",
          category: "feature",
          description: "Authentication inclusion",
        },
        {
          id: "provider",
          category: "integration",
          description: "Login provider",
          dependsOn: ["auth"],
        },
      ],
      clarificationQuestions: [
        {
          id: "q",
          relatedRequirementId: "auth",
          type: "feature",
          subject: "authentication",
          question: "Should authentication be included?",
        },
      ],
    }),
  );
  expect(reviewedState(result).questions).toHaveLength(0);
  expect(briefDocument(reviewedState(result), []).text).toContain(
    "No authentication.",
  );
  expect(reviewedState({ ...result, exclusions: [] }).questions).toHaveLength(
    1,
  );
});

test("live response replay removes future-phase wording when work is approved for launch", () => {
  const { question, feature } = scenario("online payments");
  feature.description = "Add online payment processing at a later stage.";
  const yes = resolveAnswer(
    {
      ...question,
      requirementTemplate: feature.description,
      checklistTemplate: feature.description,
    },
    feature,
    "yes",
    "yes",
  );
  expect(yes.statement).toBe("Implement online payments.");
  expect(yes.checklist).toBe("Implement online payments.");
  const owner = normalizeQuestion(
    {
      ...question,
      type: "responsibility",
      subject: "class schedules and trainer profile content",
      prompt:
        "Will you provide the class schedules and trainer profile content, or should we create placeholder content?",
    },
    { ...feature, category: "responsibility" },
  );
  expect(owner.prompt).toBe("Who will provide the required content?");
});
