import { expect, test, type Page } from "@playwright/test";

interface CacheRequest {
  method: string;
  user: string | null;
  action: string | null;
}

/** Records every /api/cache call and answers 404 so the app falls back to an empty /api/games. */
async function mockApis(page: Page): Promise<CacheRequest[]> {
  const cacheRequests: CacheRequest[] = [];
  await page.route("**/api/cache**", async (route) => {
    const req = route.request();
    const params = new URL(req.url()).searchParams;
    cacheRequests.push({
      method: req.method(),
      user: params.get("chesscom") ?? params.get("lichess"),
      action: params.get("action"),
    });
    await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
  await page.route("**/api/games**", async (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ games: [], cursors: {}, hasMore: false }),
    })
  );
  return cacheRequests;
}

async function confirmAction(page: Page, button: string, confirm: string): Promise<void> {
  await page.getByRole("button", { name: button }).click();
  await page.getByRole("dialog").getByRole("button", { name: confirm, exact: true }).click();
}

async function search(page: Page, username: string): Promise<void> {
  await page.getByPlaceholder(/hikaru/i).fill(username);
  await page.getByRole("button", { name: "Search" }).click();
  await page.waitForURL(new RegExp(`chesscom=${username}`));
}

/**
 * The cache endpoint only accepts mutating actions (refresh / rebuild) over
 * POST, so crawlers and link previews can't trigger them with a plain GET.
 */
test.describe("Fetch actions", () => {
  for (const { button, confirm, action } of [
    { button: "Fetch more games", confirm: "Fetch", action: "refresh" },
    { button: "Re-fetch all", confirm: "Re-fetch all", action: "rebuild" },
  ]) {
    test(`${action} is sent to /api/cache as POST`, async ({ page }) => {
      const cacheRequests = await mockApis(page);

      await page.goto("/stats?lichess=alice");
      await confirmAction(page, button, confirm);

      await expect.poll(() => cacheRequests.find((r) => r.action === action)).toEqual({
        method: "POST",
        user: "alice",
        action,
      });
      expect(cacheRequests.filter((r) => r.action === null).every((r) => r.method === "GET")).toBe(
        true
      );
    });
  }

  test("direct-fetch fallback retries throttled /api/games requests", async ({ page }) => {
    await mockApis(page);
    let calls = 0;
    await page.route("**/api/games**", async (route) => {
      calls++;
      await (calls <= 2
        ? route.fulfill({ status: 429, contentType: "application/json", body: '{"message":"Rate Exceeded."}' })
        : route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ games: [], cursors: {}, hasMore: false }),
          }));
    });

    await page.goto("/stats?lichess=alice");
    await expect(page.getByRole("button", { name: "Fetch more games" })).toBeVisible({
      timeout: 15_000,
    });
    expect(calls).toBe(3);
    await expect(page.getByText(/Rate Exceeded|Too Many Requests/)).toHaveCount(0);
  });

  test("a refresh does not carry over to the next player loaded in the same layout", async ({
    page,
  }) => {
    const cacheRequests = await mockApis(page);

    await page.goto("/");
    await search(page, "alice");
    await page.getByRole("link", { name: /Search/i }).first().click();
    await search(page, "bob");
    await confirmAction(page, "Fetch more games", "Fetch");
    await expect.poll(() => cacheRequests.some((r) => r.action === "refresh")).toBe(true);

    // Jump straight back to alice without passing through "/", as a
    // long-press on the browser back button does, so PlayerLayout stays mounted.
    const before = cacheRequests.length;
    await page.evaluate(() => history.go(-2));
    await page.waitForURL(/chesscom=alice/);

    await expect.poll(() => cacheRequests.slice(before).find((r) => r.user === "alice")).toEqual({
      method: "GET",
      user: "alice",
      action: null,
    });
  });
});
