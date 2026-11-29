import { expect, test } from "@playwright/test";

test.describe("public authentication boundary", () => {
  test.setTimeout(90_000);
  test("sign-in page is available without granting workspace access", async ({ page }) => {
    const response = await page.goto("/sign-in");
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(/\/sign-in/);
    await expect(page.locator("body")).not.toContainText(/Application error|Unhandled Runtime Error/i);
  });

  test("unauthenticated users are redirected away from protected workspaces", async ({ page }) => {
    for (const path of ["/", "/patients", "/doctor", "/departments", "/staff"]) {
      await page.goto(path, { waitUntil: "domcontentloaded", timeout: 60_000 }).catch((error) => {
        if (!/ERR_ABORTED/.test(String(error))) {
          throw error;
        }
      });
      await expect(page).toHaveURL(/\/sign-in/);
    }
  });

  test("access-denied page is explicit and no public bootstrap route exists", async ({ page }) => {
    const denied = await page.goto("/access-denied");
    expect(denied?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
    const bootstrap = await page.goto("/bootstrap");
    expect(bootstrap?.status()).toBe(404);
  });
});
