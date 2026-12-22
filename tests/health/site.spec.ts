import { expect, test } from "@playwright/test";

/**
 * Health check against the deployed CloudFront URL. Run via:
 *   npm run test:health
 *   HEALTH_CHECK_URL=https://example.com npm run test:health
 */

test.describe("Deployed site health check", () => {
  test("home page returns 200 and renders the headline", async ({ page }) => {
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole("heading", { name: /Look up Chess.com and Lichess games/i })
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Search" })).toBeVisible();
  });

  test("API /api/games is reachable and validates input", async ({ request }) => {
    // No query params → handler returns 400 with an error message. This proves
    // the Lambda is wired to CloudFront and responding, without depending on
    // Chess.com or Lichess being up.
    const response = await request.get("/api/games");
    expect(response.status()).toBe(400);
    const body = await response.json();
    expect(body.error).toBeTruthy();
  });

  test("unknown /api paths return 404 instead of hitting the games proxy", async ({ request }) => {
    const response = await request.get("/api/does-not-exist?lichess=x");
    expect(response.status()).toBe(404);
  });

  test("cache rebuild is refused over GET", async ({ request }) => {
    const response = await request.get("/api/cache?lichess=health-check-no-such-user&action=rebuild");
    expect(response.status()).toBe(405);
  });

  test("cache shard requests reject a month that isn't YYYY-MM", async ({ request }) => {
    const response = await request.get(
      "/api/cache?shard=1&platform=lichess&username=health-check-no-such-user&month=manifest"
    );
    expect(response.status()).toBe(400);
  });

  test("client-side routes are served the app shell", async ({ request }) => {
    const response = await request.get("/stats?lichess=x");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/html");
  });

  test("static assets are served (favicon)", async ({ request }) => {
    const response = await request.get("/wq.png");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("image/png");
  });
});
