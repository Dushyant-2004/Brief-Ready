import { readFile } from "node:fs/promises";
import { expect, test as base } from "@playwright/test";
import { examples } from "../src/fixtures/examples";

const test = base.extend<{ consoleCheck: void }>({
  consoleCheck: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      page.on("console", (msg) => {
        if (
          msg.type() === "error" &&
          // One test deliberately exercises the safe 503 error state.
          !msg.text().includes("status of 503")
        )
          errors.push(msg.text());
      });
      await use();
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

test("responsive landing, mobile navigation and interactive preview", async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    try {
      sessionStorage.setItem("briefready.intro.v1", "seen");
    } catch {
      // Storage is not needed for this landing regression test.
    }
  });
  for (const width of [320, 375, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (width === 375 || width === 1440)
      await page.screenshot({
        path: info.outputPath("landing-" + width + ".png"),
      });
  }
  await page.getByRole("button", { name: "by Friday" }).click();
  await expect(page.locator(".annotation")).toContainText("calendar date");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("link", { name: "How it works" }).click();
  await expect(page.locator('#how article[aria-hidden="false"]')).toContainText(
    "Meeting & briefing",
  );
  await page.getByRole("button", { name: "Step 3: Prototype in code" }).click();
  await expect(page.locator('#how article[aria-hidden="false"]')).toContainText(
    "Prototype in code",
  );
  await page.getByRole("link", { name: "Launch Brief Engine" }).click();
  await expect(page.getByLabel("Original request")).toHaveValue("");
});

for (const [index, fixture] of examples.entries()) {
  test(fixture.request.title + " guided journey", async ({ page }, info) => {
    const width = [1440, 375, 320][index];
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/workspace");
    const button = (name: string | RegExp) =>
      page.getByRole("button", { name, exact: true });
    async function inspect(step: number) {
      await expect(
        page
          .getByRole("navigation", { name: "Workspace progress" })
          .locator('[aria-current="step"]'),
      ).toHaveCount(1);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: info.outputPath("step-" + step + "-" + width + ".png"),
      });
    }
    let requests = 0;
    page.on("request", (r) => {
      if (r.url().endsWith("/api/analyze")) requests++;
    });
    await page.evaluate(
      (text) => navigator.clipboard.writeText(text),
      fixture.request.text,
    );
    await button("Paste").click();
    await expect(page.getByLabel("Original request")).toHaveValue(
      fixture.request.text,
    );
    await inspect(1);
    await button("Analyse request").focus();
    await page.keyboard.press("Enter");
    const first = fixture.requirements[0];
    await button(first.evidence!.quote).click();
    await expect(button(first.description)).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    for (const item of fixture.requirements.slice(1)) {
      await button(item.description).click();
      if (item.evidence)
        await expect(button(item.evidence.quote)).toHaveAttribute(
          "aria-pressed",
          "true",
        );
    }
    await inspect(2);
    await button("Continue to Client Questions →").click();
    await expect(page.locator("input[type=radio]:checked")).toHaveCount(0);
    await button("View All Questions").click();
    await button("Copy All Questions").click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
      fixture.questions[0].prompt,
    );
    await button("View All Questions").click();
    await page.getByLabel("Enter a custom response").check();
    const response = "The client approved the local launch plan.";
    await page.getByLabel("Client’s answer").fill(response);
    await button("Next").click();
    await button("Previous").click();
    await expect(page.getByLabel("Client’s answer")).toHaveValue(response);
    await button("Record Client Response").click();
    await expect(
      page.getByText("1 answered ·", { exact: false }),
    ).toBeVisible();
    await inspect(3);
    await button("Skip for now").click();
    await button("Continue to Final Brief →").click();
    await expect(
      page.getByRole("heading", { name: "Pending Client Decisions" }),
    ).toBeVisible();
    await button("Edit Brief").click();
    await page
      .getByLabel("Project title")
      .fill("Reviewed " + fixture.request.title);
    await button("Finish Editing").click();
    await page.getByLabel(first.description, { exact: true }).check();
    await button("Copy Checklist").click();
    const checklist = await page.evaluate(() => navigator.clipboard.readText());
    expect(checklist).toContain("[x] " + first.description);
    for (const item of fixture.requirements.filter(
      (r) => r.classification !== "confirmed",
    ))
      expect(checklist).not.toContain(item.description);
    await button("Copy Brief").click();
    const brief = await page.evaluate(() => navigator.clipboard.readText());
    expect(brief).toContain(response);
    expect(brief).toContain("Reviewed " + fixture.request.title);
    await inspect(4);
    const downloaded = page.waitForEvent("download");
    await button("Download PDF").click();
    const pdf = await downloaded;
    expect(pdf.suggestedFilename()).toBe(
      "BriefReady-Reviewed-" +
        fixture.request.title.replace(/\s+/g, "-") +
        "-Project-Brief.pdf",
    );
    await pdf.saveAs(info.outputPath("reviewed.pdf"));
    await button("Back to Clarification").click();
    await button(/Project Request$/).click();
    await button("Review analysis").click();
    await expect(button("Continue to Client Questions →")).toBeVisible();
    expect(requests).toBe(1);
    page.once("dialog", (d) => d.dismiss());
    await button("New analysis").click();
    await expect(button("Continue to Client Questions →")).toBeVisible();
    page.once("dialog", (d) => d.accept());
    await button("New analysis").click();
    await expect(button("Analyse request")).toBeDisabled();
  });
}

test("workspace progress survives reload until a new analysis starts", async ({
  page,
}) => {
  await page.goto("/workspace?example=bakery");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Analyse request").click();
  await button("Continue to Client Questions →").click();
  await page.getByLabel("Decision pending").check();
  await button("Record Client Response").click();
  await expect(page.locator(".recorded")).toContainText(
    "Recorded · Decision pending",
  );
  await button("Next").click();
  await page.getByLabel("Enter a custom response").check();
  await page
    .getByLabel("Client’s answer")
    .fill("Draft answer survives a refresh");
  await page.reload();
  await expect(page.getByLabel("Client’s answer")).toHaveValue(
    "Draft answer survives a refresh",
  );
  await button("Previous").click();
  await expect(page.locator(".recorded")).toContainText(
    "Recorded · Decision pending",
  );
  await expect(page.getByLabel("Decision pending")).toBeChecked();
  await button("Next").click();
  await page.reload();
  await expect(page.getByLabel("Client’s answer")).toHaveValue(
    "Draft answer survives a refresh",
  );
  await button("Continue to Final Brief →").click();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Final project brief" }),
  ).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await button("Start New Analysis").click();
  await expect(page.getByLabel("Original request")).toHaveValue("");
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "What does your client need?" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Review the analysis" }),
  ).toBeHidden();
  const keys = await page.evaluate(() => Object.keys(sessionStorage));
  expect(keys).not.toContain("briefready.review.v1");
  expect(keys).not.toContain("briefready.questionnaire.v1");
});

test("reject, restore, confirm and revise a requirement", async ({ page }) => {
  await page.goto("/workspace?example=bakery");
  await page.getByRole("button", { name: "Analyse request" }).click();
  const row = page
    .locator(".req")
    .filter({ hasText: "Support online ordering." });
  await row.getByRole("button", { name: "Support online ordering." }).click();
  await row.getByRole("button", { name: "Reject" }).click();
  await expect(page.locator(".scope-counts")).toContainText(
    "0Needs Clarification",
  );
  await row.getByRole("button", { name: "Restore" }).click();
  await row.getByRole("button", { name: "Confirm", exact: true }).click();
  await row.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Reviewed wording").fill("Offer pre-orders.");
  await page.getByRole("button", { name: "Confirm wording" }).click();
  await page
    .getByRole("button", { name: "Continue to Client Questions →" })
    .click();
  await page.getByRole("button", { name: "Continue to Final Brief →" }).click();
  await expect(page.getByLabel("Offer pre-orders.")).toBeVisible();
});

test("recover from a failed analysis without losing the request", async ({
  page,
}) => {
  await page.goto("/workspace");
  await page.getByLabel("Original request").fill("MOCK_SERVER_ERROR request");
  await page.getByRole("button", { name: "Analyse request" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "temporarily unavailable",
  );
  await expect(page.getByLabel("Original request")).toHaveValue(
    "MOCK_SERVER_ERROR request",
  );
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Clear input" }).click();
  await expect(
    page.getByRole("button", { name: "Analyse request" }),
  ).toBeDisabled();
});

test("client decisions stay linked across partial answers and multi-page export", async ({
  page,
}, info) => {
  const req = examples[1].request;
  const feature = {
    id: "flag",
    description: "Offer a product feed.",
    classification: "unclear",
    deliverable: true,
    category: "feature",
  };
  const longRows = Array.from({ length: 45 }, (_, i) => ({
    id: "r" + i,
    description:
      "Catalogue item " +
      i +
      " — document the approved display fields, responsibility and acceptance criteria for this product.",
    classification: "confirmed",
    deliverable: true,
    category: "deliverable",
  }));
  await page.route("**/api/analyze", (route) =>
    route.fulfill({
      json: {
        request: req,
        requirements: [feature, ...longRows],
        questions: [
          {
            id: "a",
            requirementId: "flag",
            priority: "high",
            prompt: "Should the shop include a product feed?",
          },
          {
            id: "b",
            requirementId: "flag",
            priority: "low",
            prompt: "Who maintains the feed?",
          },
        ],
        answers: [],
      },
    }),
  );
  await page.goto("/workspace?example=shop");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Analyse request").click();
  await button("Continue to Client Questions →").click();
  await page.getByLabel("Exclude from scope · Offer a product feed.").check();
  await button("Record Client Response").click();
  await button("Continue to Final Brief →").click();
  await expect(page.locator(".open-decisions")).toContainText(
    "Offer a product feed.",
  );
  await expect(
    page.getByLabel("Offer a product feed.", { exact: true }),
  ).toHaveCount(0);
  await button("Back to Clarification").click();
  await button("Next").click();
  await page.getByLabel("Enter a custom response").check();
  await page
    .getByLabel("Client’s answer")
    .fill("The client manages the catalogue.");
  await button("Record Client Response").click();
  await button("Continue to Final Brief →").click();
  await expect(
    page.getByRole("heading", { name: "Explicit exclusions" }),
  ).toBeVisible();
  await expect(page.locator(".open-decisions")).toHaveCount(0);
  await button("Copy Checklist").click();
  expect(
    await page.evaluate(() => navigator.clipboard.readText()),
  ).not.toContain("product feed");
  const download = page.waitForEvent("download");
  await button("Download PDF").click();
  const pdf = await download;
  const path = info.outputPath("long-brief.pdf");
  await pdf.saveAs(path);
  const bytes = (await readFile(path)).toString("latin1");
  expect(bytes.startsWith("%PDF-")).toBe(true);
  expect(bytes.match(/\/Type\s*\/Page\b/g)!.length).toBeGreaterThan(1);
  await button("Back to Clarification").click();
  await page.getByLabel("Decision pending").check();
  await button("Record Client Response").click();
  await expect(page.getByText("1 answered · 1 pending")).toBeVisible();
  await expect(page.locator(".recorded")).toContainText(
    "Recorded · Decision pending",
  );
  await expect(button("Record Client Response")).toBeDisabled();
  await button("Previous").click();
  await button("Next").click();
  await expect(page.getByLabel("Decision pending")).toBeChecked();
  await expect(page.locator(".recorded")).toContainText(
    "Recorded · Decision pending",
  );
});

test("editing during analysis cancels stale results and permits retry", async ({
  page,
}) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let calls = 0;
  await page.route("**/api/analyze", async (route) => {
    const request = route.request().postDataJSON().request;
    calls++;
    if (calls === 1) await held;
    await route.fulfill({
      json: {
        request: { id: "ai", text: request, title: request },
        requirements: [],
        questions: [],
        answers: [],
      },
    });
  });
  await page.goto("/workspace");
  const editor = page.getByLabel("Original request");
  const analyse = page.getByRole("button", {
    name: "Analyse request",
    exact: true,
  });
  await editor.fill("First project");
  await analyse.click();
  await expect(
    page.getByText(
      "Checking the request for requirements, evidence and open decisions…",
    ),
  ).toBeVisible();
  await editor.fill("Revised project");
  await analyse.click();
  await expect(page.locator(".source blockquote")).toHaveText(
    "Revised project",
  );
  release();
  await expect(page.locator(".source blockquote")).toHaveText(
    "Revised project",
  );
});

test("records dated and monetary decisions and preserves edits on the way back", async ({
  page,
}) => {
  await page.route("**/api/analyze", (route) =>
    route.fulfill({
      json: {
        request: examples[0].request,
        answers: [],
        requirements: [
          {
            id: "b",
            category: "budget",
            description: "Project budget",
            classification: "missing",
            deliverable: false,
          },
          {
            id: "d",
            category: "deadline",
            description: "Launch date",
            classification: "missing",
            deliverable: false,
          },
        ],
        questions: [
          {
            id: "q1",
            requirementId: "b",
            prompt: "What budget has been approved?",
            priority: "high",
          },
          {
            id: "q2",
            requirementId: "d",
            prompt: "What date is agreed for launch?",
            priority: "high",
          },
        ],
      },
    }),
  );
  await page.goto("/workspace?example=bakery");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Analyse request").click();
  await button("Continue to Client Questions →").click();
  await page.getByLabel("Enter amount and currency").check();
  await page.getByLabel("Budget amount").fill("15000");
  await page.getByLabel("Currency", { exact: true }).click();
  await page.getByRole("option", { name: "INR (₹)" }).click();
  await button("Record Client Response").click();
  await button("Next").click();
  await page.getByLabel("Enter a date").check();
  await page.getByLabel("Client’s answer").fill("2027-03-14");
  await button("Record Client Response").click();
  await button("Continue to Final Brief →").click();
  await expect(page.locator(".brief-paper")).toContainText("15000 INR");
  await expect(page.locator(".brief-paper")).toContainText("2027-03-14");
  await button("Edit Brief").click();
  const budget = page.locator(".brief-paper section").filter({
    has: page.getByRole("heading", { name: "Budget", exact: true }),
  });
  await budget.getByRole("button", { name: "Edit wording" }).click();
  await page
    .getByLabel("Reviewed wording")
    .fill("Approved budget is INR 15,000.");
  await button("Confirm wording").click();
  await button("Back to Clarification").click();
  await button("Continue to Final Brief →").click();
  await expect(budget).toContainText("Approved budget is INR 15,000.");
});
