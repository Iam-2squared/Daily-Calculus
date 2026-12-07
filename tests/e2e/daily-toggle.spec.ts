import { expect, test } from "@playwright/test";

test("Today loads its three questions only after opening the button", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let requests = 0;
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/api/problems") requests++;
  });
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "今日の3問", exact: true });
  await expect(page.locator(".stats-strip")).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#learning-calendar")).toBeVisible();
  await expect(page.locator(".problem-card")).toHaveCount(0);
  expect(requests).toBe(0);
  const response = page.waitForResponse(r => new URL(r.url()).pathname === "/api/problems");
  await toggle.click();
  expect((await response).ok()).toBe(true);
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".problem-card")).toHaveCount(3);
  await expect(page.locator(".daily-category")).toHaveText(["微分", "積分", "応用"]);
  await page.locator(".problem-card").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "閉じる", exact: true }).click();
  await toggle.click();
  await expect(page.locator(".problem-card")).toHaveCount(0);
  await expect(page.locator("#learning-calendar")).toBeVisible();
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".problem-card")).toHaveCount(0);
  expect(requests).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
