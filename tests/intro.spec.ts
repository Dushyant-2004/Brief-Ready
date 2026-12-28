import { expect, test } from "@playwright/test";

const STORAGE_KEY = "briefready.intro.v1";
const ASK_TITLE = "I’m confused. Help me out.";

test("plays the full intro, types the ask, reveals the brand and fades to the homepage", async ({
  page,
}) => {
  test.setTimeout(45_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const artRequests: string[] = [];
  page.on("request", (request) => {
    if (/\/briefready\/art\./.test(request.url())) artRequests.push(request.url());
  });

  await page.goto("/");
  const intro = page.locator(".br-intro");
  await expect(intro).toBeVisible();
  await expect(intro).toHaveAttribute("data-open", "true");
  await expect(page.locator(".site-head")).toBeHidden();
  await expect(intro.locator(".br-label")).toHaveText("CLIENT");
  await expect(intro.getByRole("heading")).toContainText(
    "We need a new website.",
  );
  await expect(intro.getByRole("heading")).toContainText(
    "Maybe add a client portal?",
  );
  await expect(intro).toContainText("Could we launch by Friday?");
  await expect(intro).toContainText("01 / 05");
  await expect(intro.locator(".br-logo")).toHaveText("BriefReady");

  await expect(intro.locator(".br-label")).toHaveText("FREELANCER", {
    timeout: 6_000,
  });
  await expect(intro.getByRole("heading")).toContainText(
    "I can build the site.",
  );
  await expect(intro.getByRole("heading")).toContainText(
    "Is the portal part of the quote?",
  );
  await expect(intro).toContainText("And is Friday a firm deadline?");

  await expect(intro.locator(".br-label")).toHaveText("ASK BRIEFREADY", {
    timeout: 6_000,
  });
  const partialTitle = await intro.locator(".br-typed").textContent();
  expect(partialTitle?.length).toBeGreaterThan(0);
  expect(partialTitle?.length).toBeLessThan(ASK_TITLE.length);
  await expect(intro.locator(".br-typed")).toHaveText(ASK_TITLE, {
    timeout: 3_500,
  });

  await expect(intro.locator(".br-label")).toHaveText(
    /BRIEFREADY\s+\/\s+DRAFT BRIEF/,
    { timeout: 4_000 },
  );
  await expect(intro.getByRole("heading")).toHaveText("Here’s what to ask.");
  await expect(intro).toContainText("Confirmed");
  await expect(intro).toContainText("New website.");
  await expect(intro).toContainText(
    "Do you need the portal at launch? Is Friday flexible?",
  );

  const revealTitle = intro.locator(".br-reveal-title");
  await expect(revealTitle).toBeVisible({ timeout: 5_000 });
  await expect(intro.locator(".br-label")).toContainText("100 confusions.");
  await expect(intro.locator(".br-label")).toContainText("1 solution.");
  await expect(revealTitle).toHaveAccessibleName("Welcome to BriefReady");
  await page.waitForFunction(
    () =>
      document.querySelector(".br-intro")?.getAttribute("data-leaving") ===
      "true",
    undefined,
    { timeout: 5_000, polling: 50 },
  );
  await page.waitForTimeout(80);
  expect(
    await intro.evaluate((element) => Number(getComputedStyle(element).opacity)),
  ).toBeLessThan(1);

  await expect(intro).toBeHidden({ timeout: 2_500 });
  await expect(page.locator(".site-head")).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 1, name: /Turn vague requests/ }),
  ).toBeVisible();
  expect(await page.evaluate((key) => sessionStorage.getItem(key), STORAGE_KEY)).toBe(
    "seen",
  );
  expect(artRequests.some((url) => /\.(avif|webp)$/.test(url))).toBe(true);
  expect(errors).toEqual([]);
});

test("shows the intro shell before hydration so the homepage does not flash", async ({
  page,
}) => {
  let releaseJs!: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseJs = resolve;
  });
  await page.route(/\.js(\?|$)/, async (route) => {
    await gate;
    await route.continue();
  });

  await page.goto("/", { waitUntil: "commit" });
  const intro = page.locator(".br-intro");
  await expect(intro).toBeVisible({ timeout: 5_000 });
  expect(
    await page.evaluate(() => document.documentElement.dataset.brIntro),
  ).toBe("pending");
  expect(await intro.getAttribute("data-open")).toBeNull();
  await expect(page.locator(".site-head")).toBeHidden();
  await expect(page.locator("#main")).toBeHidden();
  await expect(intro).toContainText("Skip Intro");

  releaseJs();
  await expect(page.getByRole("dialog", { name: "Welcome to BriefReady" })).toBeVisible();
  await expect(intro).toHaveAttribute("data-open", "true");
  await expect(page.locator(".site-head")).toBeHidden();
  await page.getByRole("button", { name: /skip intro/i }).click();
  await expect(intro).toBeHidden();
  await expect(page.locator(".site-head")).toBeVisible();
});

test("keeps the homepage accessible when JavaScript is disabled", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator(".site-head")).toBeVisible();
  await expect(page.locator("#main")).toBeVisible();
  await expect(page.locator(".br-intro")).toBeHidden();
  await context.close();
});

test("keeps the intro closable when its artwork fails to load", async ({
  page,
}) => {
  await page.route("**/briefready/art.{png,webp,avif}", (route) => route.abort());
  await page.goto("/");
  const intro = page.locator(".br-intro");
  await expect(intro).toBeVisible();
  await expect(intro).toHaveAttribute("data-open", "true");
  await expect(intro.locator(".br-art")).toBeVisible();
  await page.getByRole("button", { name: /skip intro/i }).click();
  await expect(intro).toBeHidden();
  await expect(page.locator(".site-head")).toBeVisible();
  await expect(page.locator("#main")).toBeVisible();
});

test("skips once per session, never blocks workspace and replays from the footer", async ({
  page,
}) => {
  await page.goto("/");
  const intro = page.locator(".br-intro");
  await expect(intro).toBeVisible();
  await expect(intro).toHaveAttribute("data-open", "true");
  expect(
    await intro.evaluate(
      (element) =>
        element.clientWidth === innerWidth && element.clientHeight === innerHeight,
    ),
  ).toBe(true);

  await page.getByRole("button", { name: /skip intro/i }).click();
  await expect(intro).toBeHidden();
  await expect(page.locator(".site-head")).toBeVisible();
  expect(await page.evaluate((key) => sessionStorage.getItem(key), STORAGE_KEY)).toBe(
    "seen",
  );

  await page.reload();
  await expect(page.locator(".site-head")).toBeVisible();
  await expect(intro).toBeHidden();
  await page.waitForTimeout(300);
  await expect(intro).toBeHidden();
  expect(
    await page.evaluate(() => document.documentElement.dataset.brIntro),
  ).toBeUndefined();

  await page.goto("/workspace");
  await expect(page.getByLabel("Original request")).toBeVisible();
  await expect(page.locator(".br-intro")).toHaveCount(0);

  await page.goto("/");
  await expect(page.locator(".site-head")).toBeVisible();
  await expect(intro).toBeHidden();

  await page.getByRole("button", { name: "Replay Intro" }).click();
  await expect(intro).toBeVisible();
  await expect(intro).toHaveAttribute("data-open", "true");
  await expect(intro.locator(".br-label")).toHaveText("CLIENT");
  expect(await page.evaluate((key) => sessionStorage.getItem(key), STORAGE_KEY)).toBeNull();

  await page.getByRole("button", { name: /skip intro/i }).click();
  await expect(intro).toBeHidden();
  expect(await page.evaluate((key) => sessionStorage.getItem(key), STORAGE_KEY)).toBe(
    "seen",
  );
});

test("never mounts the intro on workspace or unknown internal pages", async ({
  page,
  request,
}) => {
  await page.goto("/workspace");
  await expect(page.getByLabel("Original request")).toBeVisible();
  await expect(page.locator(".br-intro")).toHaveCount(0);

  const workspaceHtml = await (await request.get("/workspace")).text();
  expect(workspaceHtml).not.toContain(STORAGE_KEY);
  const notFound = await request.get("/not-a-real-page");
  expect(notFound.status()).toBe(404);
  expect(await notFound.text()).not.toContain(STORAGE_KEY);
});

test("fits desktop, tablet, mobile and landscape viewports", async ({
  page,
}, info) => {
  test.setTimeout(60_000);
  await page.addInitScript((key) => {
    try {
      sessionStorage.removeItem(key);
    } catch {
      // Fresh intro per viewport for this responsive check.
    }
  }, STORAGE_KEY);
  const sizes = [
    { name: "desktop", width: 1440, height: 900 },
    { name: "tablet", width: 768, height: 1024 },
    { name: "mobile", width: 375, height: 812 },
    { name: "small", width: 320, height: 568 },
    { name: "landscape", width: 667, height: 375 },
  ];

  for (const size of sizes) {
    await page.setViewportSize(size);
    await page.goto("/");
    const intro = page.locator(".br-intro");
    const pause = intro.getByRole("button", { name: "Pause" });
    await expect(intro).toBeVisible();
    await expect(pause).toBeVisible();
    const skip = intro.getByRole("button", { name: /skip intro/i });
    const box = await skip.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(size.width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);
    const initialMetrics = await intro.evaluate((element) => ({
      docWidth: document.documentElement.scrollWidth,
      innerWidth,
      introWidth: element.scrollWidth,
      introClientWidth: element.clientWidth,
      introHeight: element.scrollHeight,
      introClientHeight: element.clientHeight,
    }));
    expect(initialMetrics.docWidth).toBeLessThanOrEqual(initialMetrics.innerWidth);
    expect(initialMetrics.introWidth).toBeLessThanOrEqual(
      initialMetrics.introClientWidth,
    );
    expect(initialMetrics.introHeight).toBeLessThanOrEqual(
      initialMetrics.introClientHeight,
    );

    await pause.click();
    for (let step = 0; step < 4; step++) {
      await intro.getByRole("button", { name: /next/i }).click();
    }
    await expect(intro).toHaveAttribute("data-reveal", "true");
    await expect(intro.locator(".br-reveal-title")).toBeVisible();
    await page.waitForTimeout(150);
    const revealMetrics = await intro.evaluate((element) => ({
      docWidth: document.documentElement.scrollWidth,
      innerWidth,
      introWidth: element.scrollWidth,
      introClientWidth: element.clientWidth,
      introHeight: element.scrollHeight,
      introClientHeight: element.clientHeight,
    }));
    expect(revealMetrics.docWidth).toBeLessThanOrEqual(revealMetrics.innerWidth);
    expect(revealMetrics.introWidth).toBeLessThanOrEqual(
      revealMetrics.introClientWidth,
    );
    expect(revealMetrics.introHeight).toBeLessThanOrEqual(
      revealMetrics.introClientHeight,
    );
    const stepBox = await intro.locator("footer > span").boundingBox();
    expect(stepBox?.height).toBeLessThan(30);
    await page.screenshot({
      path: info.outputPath(`intro-reveal-${size.name}.png`),
    });

    await skip.click();
    await expect(intro).toBeHidden();
    await expect(page.locator(".site-head")).toBeVisible();
  }
});

test("respects reduced motion and supports manual replay", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const intro = page.locator(".br-intro");
  await expect(page.locator(".site-head")).toBeVisible();
  await expect(intro).toBeHidden();
  expect(await page.evaluate((key) => sessionStorage.getItem(key), STORAGE_KEY)).toBeNull();

  await page.getByRole("button", { name: "Replay Intro" }).click();
  await expect(intro).toBeVisible();
  await expect(intro).toHaveAttribute("data-open", "true");
  expect(await page.evaluate((key) => sessionStorage.getItem(key), STORAGE_KEY)).toBeNull();
  await expect(intro.getByRole("button", { name: "Pause" })).toHaveCount(0);
  const next = intro.getByRole("button", { name: /next/i });
  await expect(next).toBeVisible();
  await next.click();
  await expect(intro.locator(".br-label")).toHaveText("FREELANCER");
  await next.click();
  await expect(intro.locator(".br-label")).toHaveText("ASK BRIEFREADY");
  await expect(intro.locator(".br-typed")).toHaveText(ASK_TITLE);
  await next.click();
  await expect(intro.locator(".br-label")).toHaveText(
    /BRIEFREADY\s+\/\s+DRAFT BRIEF/,
  );
  await next.click();
  await expect(intro.locator(".br-reveal-title")).toBeVisible();
  await intro.getByRole("button", { name: "Finish" }).click();
  await expect(intro).toBeHidden();
  expect(await page.evaluate((key) => sessionStorage.getItem(key), STORAGE_KEY)).toBe(
    "seen",
  );
  await expect(page.locator(".site-head")).toBeVisible();
});
