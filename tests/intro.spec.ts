import { expect, test } from "@playwright/test";

test("the homepage is available before hydration", async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto("/");
  await expect(page.locator(".site-head")).toBeInViewport();
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
  await expect(page.getByRole("link", { name: "Start Brief Analysis" })).toBeEnabled();
  await page.close();
});

test("plays in view, pauses offscreen and holds the final reveal", async ({ page }) => {
  test.setTimeout(60_000);
  const artwork: string[] = [];
  page.on("request", r => {
    if (r.url().includes("/briefready/art.")) artwork.push(r.url());
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  const story = page.locator("#how");
  const bar = story.locator(".br-bar");
  const position = () => bar.evaluate(el => el.style.width);
  const jump = (id: string) => page.locator(id).evaluate(el => el.scrollIntoView({ behavior: "instant" }));
  expect(artwork).toHaveLength(0);
  await story.evaluate(el => window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - innerHeight + el.clientHeight * .4, behavior: "instant" }));
  await expect(story.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  expect(await position()).toBe("");
  await page.getByRole("link", { name: "How it works" }).click();
  await expect(page).toHaveURL(/#how$/);
  const pause = story.getByRole("button", { name: "Pause" });
  const play = story.getByRole("button", { name: "Play", exact: true });
  await expect(pause).toBeVisible();
  await expect.poll(() => story.evaluate(el => Math.round(el.getBoundingClientRect().top))).toBe(82);
  expect(artwork.length).toBe(1);
  await expect(story.locator(".br-label")).toHaveText("CLIENT");
  await pause.click();
  const paused = await position();
  await jump("#intro");
  await jump("#how");
  await expect(play).toBeVisible();
  expect(await position()).toBe(paused);
  await play.click();
  await expect.poll(position).not.toBe(paused);
  await jump("#intro");
  await expect(play).toBeVisible();
  const offscreen = await position();
  await page.waitForTimeout(200);
  expect(await position()).toBe(offscreen);
  await jump("#how");
  await expect(pause).toBeVisible();
  await expect(story.locator(".br-label")).toHaveText("FREELANCER");
  await expect(story.locator(".br-typed")).toHaveText(/^.{1,12}$/);
  await expect(story.locator(".br-typed")).toHaveText("I’m confused. Help me out.");
  await expect(story.getByRole("heading", { name: "Here’s what to ask." })).toBeVisible();
  await expect(story.getByRole("heading", { name: "Welcome to BriefReady" })).toBeVisible();
  await expect(story.locator(".br-label")).toHaveText("100 Confusions. 1 Solution.");
  await expect.poll(position).toBe("100%");
  await jump("#intro");
  await jump("#how");
  await expect(play).toBeVisible();
  expect(await position()).toBe("100%");
  await page.getByRole("link", { name: "Replay Intro" }).click();
  await expect(story.locator(".br-label")).toHaveText("CLIENT");
  await expect(pause).toBeInViewport();
  await story.getByRole("button", { name: "Fullscreen", exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.className)).toBe("br-intro");
  await story.getByRole("button", { name: "Exit fullscreen" }).click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
  await story.getByRole("button", { name: "Replay", exact: true }).click();
  await expect(story.locator(".br-label")).toHaveText("CLIENT");
  await story.getByRole("link", { name: /Try BriefReady yourself/ }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  await page.reload();
  await expect(page.getByLabel("Original request")).toBeVisible();
  await expect(page.locator(".br-intro")).toHaveCount(0);
});

test("fits small screens and respects reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [width, height] of [[768, 1024], [375, 812], [320, 568], [667, 375]]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.goto("/#how");
    const player = page.locator(".br-intro");
    const play = player.getByRole("button", { name: "Play", exact: true });
    await expect(player).toHaveAttribute("data-loaded", "true");
    await expect(play).toBeVisible();
    expect(await player.evaluate(el => {
      const frame = el.getBoundingClientRect();
      return [...el.querySelectorAll(".br-art, h3, .br-controls button")].every(child => {
        const box = child.getBoundingClientRect();
        return box.left >= frame.left && box.right <= frame.right &&
          box.top >= frame.top && box.bottom <= frame.bottom;
      });
    })).toBe(true);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(player.getByRole("button", { name: "Pause" })).toBeVisible();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(play).toBeVisible();
    await play.click();
    await expect(player.getByRole("button", { name: "Pause" })).toBeVisible();
  }
});
