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
  await expect(
    page.locator('#how article[aria-hidden="false"]'),
  ).toContainText("Meeting & briefing");
  await page
    .getByRole("button", { name: "Step 3: Prototype in code" })
    .click();
  await expect(
    page.locator('#how article[aria-hidden="false"]'),
  ).toContainText("Prototype in code");
  await page.getByRole("link", { name: "Try an example" }).click();
  await expect(page.getByLabel("Original request")).toHaveValue(
    examples[0].request.text,
  );
});

for (const fixture of examples)
  test(
    fixture.request.title + " evidence and initial exports",
    async ({ page }, info) => {
      await page.goto("/workspace");
      await page.getByLabel("Example request").selectOption(fixture.request.id);
      await page.getByRole("button", { name: "Analyse request" }).click();
      for (const item of fixture.requirements) {
        await page
          .getByRole("button", { name: item.description, exact: true })
          .click();
        if (item.evidence)
          await expect(page.locator(".source mark")).toHaveText(
            item.evidence.quote,
          );
        else await expect(page.locator(".source mark")).toHaveCount(0);
      }
      for (const width of [320, 375, 768, 1024, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        if (
          fixture.request.id === "bakery" &&
          (width === 375 || width === 1440)
        )
          await page.screenshot({
            path: info.outputPath("review-" + width + ".png"),
          });
      }
      await page.getByRole("button", { name: "Brief & checklist" }).click();
      await page.getByRole("button", { name: "Copy complete brief" }).click();
      const copy = await page.evaluate(() => navigator.clipboard.readText());
      for (const item of fixture.requirements)
        expect(copy.includes(item.description)).toBe(
          item.classification === "confirmed",
        );
    },
  );

test("human review, updates, checklist, clipboard and discard protection", async ({
  page,
}) => {
  await page.goto("/workspace?example=bakery");
  await page.getByRole("button", { name: "Analyse request" }).click();
  const row = page
    .locator(".req")
    .filter({
      has: page.getByRole("button", { name: "Support online ordering." }),
    });
  await row.getByRole("button", { name: "Confirm", exact: true }).click();
  await page.getByRole("button", { name: "Brief & checklist" }).click();
  await expect(page.getByLabel("Support online ordering.")).toBeVisible();
  await page.getByRole("button", { name: "Requirements", exact: true }).click();
  await row.getByRole("button", { name: "Reject" }).click();
  await page.getByRole("button", { name: "Questions", exact: true }).click();
  await page
    .getByLabel("Who will supply the menu content?")
    .fill("The bakery owner supplies the menu.");
  await page
    .locator(".question")
    .filter({ hasText: "Who will supply" })
    .getByRole("button", { name: "Confirm answer" })
    .click();
  await page.getByRole("button", { name: "Brief & checklist" }).click();
  const menu = page
    .locator(".output-line")
    .filter({ hasText: "Display the bakery menu." });
  await menu.getByRole("button", { name: "Edit brief item" }).click();
  await page.getByLabel("Reviewed wording").fill("Publish the bakery menu.");
  await page.getByRole("button", { name: "Confirm wording" }).click();
  await page.getByLabel("Publish the bakery menu.").check();
  await page.getByRole("button", { name: "Copy complete brief" }).click();
  const copy = await page.evaluate(() => navigator.clipboard.readText());
  expect(copy).toContain("[x] Publish the bakery menu.");
  expect(copy).toContain("The bakery owner supplies the menu.");
  expect(copy).not.toMatch(/ordering|Exact launch|Deadline flexibility/i);
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: "Reset analysis" }).click();
  await expect(
    page.getByRole("button", { name: "Copy complete brief" }),
  ).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Reset analysis" }).click();
  await expect(page.getByText("Sent to Groq for AI analysis")).toBeVisible();
  await page.evaluate(() => navigator.clipboard.writeText("A custom request"));
  await page.getByRole("button", { name: "Paste", exact: true }).click();
  await expect(page.getByLabel("Original request")).toHaveValue(
    "A custom request",
  );
  await page.getByRole("button", { name: "Analyse request" }).click();
  await expect(
    page.getByRole("button", { name: "Deliver the requested work.", exact: true }),
  ).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Reset analysis" }).click();
  await expect(
    page.getByRole("button", { name: "Analyse request" }),
  ).toBeDisabled();
  await page.evaluate(() =>
    navigator.clipboard.writeText("MOCK_SERVER_ERROR request"),
  );
  await page.getByRole("button", { name: "Paste", exact: true }).click();
  await page.getByRole("button", { name: "Analyse request" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "temporarily unavailable",
  );
  await expect(page.getByLabel("Original request")).toHaveValue(
    "MOCK_SERVER_ERROR request",
  );
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Clear input" }).click();
  await expect(
    page.getByRole("button", { name: "Analyse request" }),
  ).toBeDisabled();
});
